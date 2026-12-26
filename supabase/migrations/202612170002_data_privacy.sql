CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO anon, authenticated, service_role;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS auth_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS profiles_auth_user_id_key
  ON public.profiles(auth_user_id)
  WHERE auth_user_id IS NOT NULL;

ALTER TABLE public.doctors
  ADD COLUMN IF NOT EXISTS profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS doctors_profile_id_key
  ON public.doctors(profile_id)
  WHERE profile_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.doctor_patient_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT doctor_patient_assignments_pair_key UNIQUE (doctor_id, patient_id),
  CONSTRAINT doctor_patient_assignments_not_self CHECK (doctor_id <> patient_id)
);

CREATE TABLE IF NOT EXISTS public.medical_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  storage_path TEXT NOT NULL UNIQUE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'uploaded')),
  upload_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_user_id UUID NOT NULL,
  resource TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

UPDATE public.profiles
SET password = crypt(password, gen_salt('bf'))
WHERE password IS NOT NULL
  AND password NOT LIKE '$2%';

CREATE INDEX IF NOT EXISTS doctor_patient_assignments_patient_idx
  ON public.doctor_patient_assignments(patient_id);
CREATE INDEX IF NOT EXISTS doctor_patient_assignments_doctor_idx
  ON public.doctor_patient_assignments(doctor_id);
CREATE INDEX IF NOT EXISTS medical_documents_patient_created_idx
  ON public.medical_documents(patient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_target_created_idx
  ON public.audit_logs(target_user_id, created_at DESC);

CREATE OR REPLACE FUNCTION private.current_profile_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p.id FROM public.profiles p WHERE p.auth_user_id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.auth_user_id = auth.uid() AND p.role = 'admin'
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
      WHERE a.patient_id = p_patient_id
        AND d.auth_user_id = auth.uid()
        AND d.role = 'doctor'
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
    SELECT 1 FROM public.consultations c
    WHERE c.id = p_consultation_id AND private.can_access_patient(c.profile_id)
  );
$$;

CREATE OR REPLACE FUNCTION private.is_pending_medical_upload(p_storage_path TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.medical_documents d
    WHERE d.storage_path = p_storage_path
      AND d.status = 'pending'
      AND d.upload_expires_at > now()
  );
$$;

GRANT EXECUTE ON FUNCTION private.current_profile_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.can_access_patient(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.can_access_consultation(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_pending_medical_upload(TEXT) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.verify_patient_credentials(p_identifier TEXT, p_password TEXT)
RETURNS TABLE (id UUID)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
  SELECT p.id
  FROM public.profiles p
  WHERE p.role = 'patient'
    AND (lower(p.login) = lower(p_identifier) OR p.phone = p_identifier)
    AND p.password = crypt(p_password, p.password)
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.register_patient_profile(
  p_phone TEXT,
  p_first_name TEXT,
  p_last_name TEXT,
  p_login TEXT,
  p_password TEXT,
  p_age INTEGER,
  p_gender TEXT,
  p_concerns TEXT,
  p_telegram_id BIGINT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  new_profile_id UUID;
BEGIN
  INSERT INTO public.profiles (
    phone, first_name, last_name, login, password, age, gender, concerns,
    telegram_id, role, is_doctor_mode
  )
  VALUES (
    p_phone, p_first_name, p_last_name, p_login,
    crypt(p_password, gen_salt('bf')), p_age, p_gender, p_concerns,
    p_telegram_id, 'patient', false
  )
  RETURNING id INTO new_profile_id;

  RETURN new_profile_id;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_patient_credentials(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.register_patient_profile(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, BIGINT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_patient_credentials(TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.register_patient_profile(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, BIGINT) TO service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consultations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctor_patient_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medical_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_login_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own profile" ON public.profiles;
DROP POLICY IF EXISTS "Public can read patient profiles" ON public.profiles;
DROP POLICY IF EXISTS "Public can register patient profiles" ON public.profiles;
DROP POLICY IF EXISTS "Public can update patient profiles" ON public.profiles;
DROP POLICY IF EXISTS "Public can delete patient profiles" ON public.profiles;
CREATE POLICY profiles_read_authorized
  ON public.profiles FOR SELECT TO authenticated
  USING (private.can_access_patient(id));
CREATE POLICY profiles_insert_self
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (auth_user_id = auth.uid() AND role = 'patient');
CREATE POLICY profiles_update_self_or_admin
  ON public.profiles FOR UPDATE TO authenticated
  USING (auth_user_id = auth.uid() OR private.is_admin())
  WITH CHECK (
    private.is_admin()
    OR (auth_user_id = auth.uid() AND role = 'patient')
  );
CREATE POLICY profiles_delete_admin
  ON public.profiles FOR DELETE TO authenticated
  USING (private.is_admin());

DROP POLICY IF EXISTS "Public read doctors" ON public.doctors;
CREATE POLICY doctors_read_self_or_admin
  ON public.doctors FOR SELECT TO authenticated
  USING (profile_id = private.current_profile_id() OR private.is_admin());
CREATE POLICY doctors_admin_manage
  ON public.doctors FOR ALL TO authenticated
  USING (private.is_admin()) WITH CHECK (private.is_admin());

DROP POLICY IF EXISTS "Users can create consultations" ON public.consultations;
CREATE POLICY consultations_read_authorized
  ON public.consultations FOR SELECT TO authenticated
  USING (private.can_access_patient(profile_id));
CREATE POLICY consultations_insert_self
  ON public.consultations FOR INSERT TO authenticated
  WITH CHECK (profile_id = private.current_profile_id());
CREATE POLICY consultations_update_assigned
  ON public.consultations FOR UPDATE TO authenticated
  USING (
    private.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.doctor_patient_assignments a
      JOIN public.profiles d ON d.id = a.doctor_id
      WHERE a.patient_id = consultations.profile_id
        AND d.auth_user_id = auth.uid()
        AND d.role = 'doctor'
    )
  )
  WITH CHECK (private.can_access_patient(profile_id));
CREATE POLICY consultations_delete_self_or_admin
  ON public.consultations FOR DELETE TO authenticated
  USING (profile_id = private.current_profile_id() OR private.is_admin());

DROP POLICY IF EXISTS "Users can manage own messages" ON public.messages;
CREATE POLICY messages_read_authorized
  ON public.messages FOR SELECT TO authenticated
  USING (private.can_access_consultation(consultation_id));
CREATE POLICY messages_insert_authorized
  ON public.messages FOR INSERT TO authenticated
  WITH CHECK (
    (role = 'user' AND EXISTS (
      SELECT 1 FROM public.consultations c
      WHERE c.id = consultation_id AND c.profile_id = private.current_profile_id()
    ))
    OR (role = 'assistant' AND private.can_access_consultation(consultation_id)
      AND (private.is_admin() OR EXISTS (
        SELECT 1
        FROM public.consultations c
        JOIN public.doctor_patient_assignments a ON a.patient_id = c.profile_id
        JOIN public.profiles d ON d.id = a.doctor_id
        WHERE c.id = consultation_id AND d.auth_user_id = auth.uid() AND d.role = 'doctor'
      )))
  );
CREATE POLICY messages_update_assigned
  ON public.messages FOR UPDATE TO authenticated
  USING (
    role = 'assistant'
    AND (private.is_admin() OR EXISTS (
      SELECT 1
      FROM public.consultations c
      JOIN public.doctor_patient_assignments a ON a.patient_id = c.profile_id
      JOIN public.profiles d ON d.id = a.doctor_id
      WHERE c.id = consultation_id AND d.auth_user_id = auth.uid() AND d.role = 'doctor'
    ))
  )
  WITH CHECK (role = 'assistant' AND private.can_access_consultation(consultation_id));
CREATE POLICY messages_delete_admin
  ON public.messages FOR DELETE TO authenticated
  USING (private.is_admin());

CREATE POLICY assignments_read_participant_or_admin
  ON public.doctor_patient_assignments FOR SELECT TO authenticated
  USING (
    private.is_admin()
    OR patient_id = private.current_profile_id()
    OR doctor_id = private.current_profile_id()
  );
CREATE POLICY assignments_admin_manage
  ON public.doctor_patient_assignments FOR ALL TO authenticated
  USING (private.is_admin()) WITH CHECK (private.is_admin());

CREATE POLICY medical_documents_read_authorized
  ON public.medical_documents FOR SELECT TO authenticated
  USING (private.can_access_patient(patient_id));
CREATE POLICY medical_documents_delete_self_or_admin
  ON public.medical_documents FOR DELETE TO authenticated
  USING (patient_id = private.current_profile_id() OR private.is_admin());

CREATE POLICY audit_logs_admin_read
  ON public.audit_logs FOR SELECT TO authenticated
  USING (private.is_admin());
REVOKE ALL ON public.audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.audit_logs TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.audit_logs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.audit_logs TO service_role;
REVOKE ALL ON public.admin_login_attempts FROM PUBLIC, anon, authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'medical-documents',
  'medical-documents',
  false,
  10485760,
  ARRAY['application/pdf', 'image/jpeg', 'image/png']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png']::text[];

DROP POLICY IF EXISTS medical_documents_signed_upload ON storage.objects;
CREATE POLICY medical_documents_signed_upload
  ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK (
    bucket_id = 'medical-documents'
    AND private.is_pending_medical_upload(name)
  );

DROP POLICY IF EXISTS medical_documents_direct_read ON storage.objects;
DROP POLICY IF EXISTS medical_documents_direct_update ON storage.objects;
DROP POLICY IF EXISTS medical_documents_direct_delete ON storage.objects;

REVOKE ALL ON public.doctor_patient_assignments FROM anon;
REVOKE ALL ON public.medical_documents FROM anon;
REVOKE ALL ON public.audit_logs FROM anon;
REVOKE ALL ON public.admin_login_attempts FROM anon;
