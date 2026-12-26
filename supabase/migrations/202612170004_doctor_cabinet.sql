ALTER TABLE public.doctors
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS experience_years INTEGER CHECK (experience_years >= 0),
  ADD COLUMN IF NOT EXISTS price NUMERIC(10, 2) CHECK (price >= 0),
  ADD COLUMN IF NOT EXISTS bio TEXT,
  ADD COLUMN IF NOT EXISTS license_file_path TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'verified', 'rejected', 'blocked')),
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

UPDATE public.doctors
SET user_id = profile_id
WHERE user_id IS NULL AND profile_id IS NOT NULL;

UPDATE public.doctors d
SET status = 'verified',
    verified_at = COALESCE(d.verified_at, d.created_at, now())
FROM public.profiles p
WHERE d.user_id = p.id AND p.role = 'doctor';

CREATE UNIQUE INDEX IF NOT EXISTS doctors_user_id_key
  ON public.doctors(user_id)
  WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS doctors_status_created_idx
  ON public.doctors(status, created_at DESC);

ALTER TABLE public.consultations
  ADD COLUMN IF NOT EXISTS doctor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

UPDATE public.consultations c
SET doctor_id = a.doctor_id
FROM public.doctor_patient_assignments a
JOIN public.profiles doctor_profile ON doctor_profile.id = a.doctor_id
JOIN public.doctors doctor_record ON doctor_record.user_id = a.doctor_id
WHERE c.profile_id = a.patient_id
  AND c.doctor_id IS NULL
  AND doctor_profile.role = 'doctor'
  AND doctor_record.status = 'verified'
  AND (
    SELECT count(*)
    FROM public.doctor_patient_assignments a2
    JOIN public.profiles p2 ON p2.id = a2.doctor_id AND p2.role = 'doctor'
    JOIN public.doctors d2 ON d2.user_id = a2.doctor_id AND d2.status = 'verified'
    WHERE a2.patient_id = c.profile_id
  ) = 1;

CREATE INDEX IF NOT EXISTS consultations_doctor_created_idx
  ON public.consultations(doctor_id, created_at DESC);

CREATE OR REPLACE FUNCTION private.is_verified_doctor(p_doctor_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.doctors d ON d.user_id = p.id
    WHERE p.id = p_doctor_id
      AND p.role = 'doctor'
      AND d.status = 'verified'
  );
$$;

CREATE OR REPLACE FUNCTION private.can_access_patient(p_patient_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT private.is_admin()
    OR p_patient_id = private.current_profile_id()
    OR EXISTS (
      SELECT 1
      FROM public.doctor_patient_assignments a
      JOIN public.profiles d ON d.id = a.doctor_id
      JOIN public.doctors doctor_record ON doctor_record.user_id = d.id
      WHERE a.patient_id = p_patient_id
        AND d.auth_user_id = auth.uid()
        AND d.role = 'doctor'
        AND doctor_record.status = 'verified'
    );
$$;

CREATE OR REPLACE FUNCTION private.can_access_consultation(p_consultation_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.consultations c
    WHERE c.id = p_consultation_id
      AND (
        private.is_admin()
        OR c.profile_id = private.current_profile_id()
        OR (
          c.doctor_id = private.current_profile_id()
          AND private.is_verified_doctor(c.doctor_id)
        )
      )
  );
$$;

GRANT EXECUTE ON FUNCTION private.is_verified_doctor(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.can_access_patient(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.can_access_consultation(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_review_doctor_application(
  p_doctor_id UUID,
  p_status TEXT,
  p_actor_id UUID,
  p_rejection_reason TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  target_user_id UUID;
  current_status TEXT;
BEGIN
  IF p_status NOT IN ('verified', 'rejected', 'blocked') THEN
    RAISE EXCEPTION 'Invalid doctor status.';
  END IF;
  IF p_status = 'rejected'
    AND (p_rejection_reason IS NULL OR length(btrim(p_rejection_reason)) = 0) THEN
    RAISE EXCEPTION 'A rejection reason is required.';
  END IF;

  SELECT d.user_id, d.status INTO target_user_id, current_status
  FROM public.doctors d
  WHERE d.id = p_doctor_id
  FOR UPDATE;
  IF target_user_id IS NULL THEN
    RAISE EXCEPTION 'Doctor application not found.';
  END IF;
  IF (current_status = 'pending' AND p_status NOT IN ('verified', 'rejected'))
    OR (current_status = 'verified' AND p_status <> 'blocked')
    OR current_status NOT IN ('pending', 'verified') THEN
    RAISE EXCEPTION 'Invalid doctor status transition.';
  END IF;

  UPDATE public.doctors
  SET status = p_status,
      verified_at = CASE WHEN p_status = 'verified' THEN now() ELSE NULL END,
      rejection_reason = CASE WHEN p_status = 'rejected' THEN btrim(p_rejection_reason) ELSE NULL END
  WHERE id = p_doctor_id;

  UPDATE public.profiles
  SET role = CASE WHEN p_status = 'verified' THEN 'doctor' ELSE 'patient' END,
      is_doctor_mode = (p_status = 'verified')
  WHERE id = target_user_id;

  INSERT INTO public.audit_logs (actor_id, action, target_user_id, resource)
  VALUES (p_actor_id, 'doctor_' || p_status, target_user_id, 'doctors:' || p_doctor_id::TEXT);

  RETURN target_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_doctor_application(UUID, TEXT, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_doctor_application(UUID, TEXT, UUID, TEXT)
  TO service_role;

ALTER TABLE public.doctors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consultations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS doctors_read_self_or_admin ON public.doctors;
DROP POLICY IF EXISTS doctors_admin_manage ON public.doctors;
CREATE POLICY doctors_read_self_or_admin
  ON public.doctors FOR SELECT TO authenticated
  USING (user_id = private.current_profile_id() OR private.is_admin());
CREATE POLICY doctors_update_self_or_admin
  ON public.doctors FOR UPDATE TO authenticated
  USING (user_id = private.current_profile_id() OR private.is_admin())
  WITH CHECK (user_id = private.current_profile_id() OR private.is_admin());

REVOKE ALL ON public.doctors FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.doctors TO authenticated;
GRANT UPDATE (full_name, specialty, experience_years, price, bio)
  ON public.doctors TO authenticated;

CREATE OR REPLACE VIEW public.verified_doctors
WITH (security_barrier = true)
AS
SELECT id, full_name, specialty, experience_years, price, bio
FROM public.doctors
WHERE status = 'verified';
GRANT SELECT ON public.verified_doctors TO anon, authenticated;

DROP POLICY IF EXISTS consultations_read_authorized ON public.consultations;
CREATE POLICY consultations_read_authorized
  ON public.consultations FOR SELECT TO authenticated
  USING (private.can_access_consultation(id));
DROP POLICY IF EXISTS consultations_insert_self ON public.consultations;
CREATE POLICY consultations_insert_self
  ON public.consultations FOR INSERT TO authenticated
  WITH CHECK (
    profile_id = private.current_profile_id()
    AND (doctor_id IS NULL OR private.is_verified_doctor(doctor_id))
  );
DROP POLICY IF EXISTS consultations_update_assigned ON public.consultations;
CREATE POLICY consultations_update_assigned
  ON public.consultations FOR UPDATE TO authenticated
  USING (
    private.is_admin()
    OR (doctor_id = private.current_profile_id() AND private.is_verified_doctor(doctor_id))
  )
  WITH CHECK (
    private.is_admin()
    OR (doctor_id = private.current_profile_id() AND private.is_verified_doctor(doctor_id))
  );

DROP POLICY IF EXISTS messages_read_authorized ON public.messages;
CREATE POLICY messages_read_authorized
  ON public.messages FOR SELECT TO authenticated
  USING (private.can_access_consultation(consultation_id));
DROP POLICY IF EXISTS messages_insert_authorized ON public.messages;
CREATE POLICY messages_insert_authorized
  ON public.messages FOR INSERT TO authenticated
  WITH CHECK (
    (role = 'user' AND EXISTS (
      SELECT 1 FROM public.consultations c
      WHERE c.id = consultation_id AND c.profile_id = private.current_profile_id()
    ))
    OR (role = 'assistant' AND EXISTS (
      SELECT 1
      FROM public.consultations c
      WHERE c.id = consultation_id
        AND (
          private.is_admin()
          OR (c.doctor_id = private.current_profile_id() AND private.is_verified_doctor(c.doctor_id))
        )
    ))
  );
DROP POLICY IF EXISTS messages_update_assigned ON public.messages;
CREATE POLICY messages_update_assigned
  ON public.messages FOR UPDATE TO authenticated
  USING (
    role = 'assistant'
    AND EXISTS (
      SELECT 1
      FROM public.consultations c
      WHERE c.id = consultation_id
        AND (
          private.is_admin()
          OR (c.doctor_id = private.current_profile_id() AND private.is_verified_doctor(c.doctor_id))
        )
    )
  )
  WITH CHECK (role = 'assistant' AND private.can_access_consultation(consultation_id));

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'doctor-licenses',
  'doctor-licenses',
  false,
  10485760,
  ARRAY['application/pdf', 'image/jpeg', 'image/png']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png']::text[];

REVOKE ALL ON public.doctors FROM anon;
REVOKE ALL ON public.consultations FROM anon;
REVOKE ALL ON public.messages FROM anon;
