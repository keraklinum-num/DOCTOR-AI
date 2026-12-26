ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS consent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS consent_version TEXT;

ALTER TABLE public.audit_logs
  ALTER COLUMN target_user_id DROP NOT NULL;

CREATE OR REPLACE FUNCTION public.prevent_client_profile_role_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.role <> 'patient' OR NEW.is_doctor_mode IS TRUE
        OR NEW.consent_at IS NOT NULL OR NEW.consent_version IS NOT NULL THEN
        RAISE EXCEPTION 'Profile role and consent assignment are restricted';
      END IF;
    END IF;
    IF TG_OP = 'UPDATE' THEN
      IF NEW.role IS DISTINCT FROM OLD.role
        OR NEW.is_doctor_mode IS DISTINCT FROM OLD.is_doctor_mode
        OR NEW.consent_at IS DISTINCT FROM OLD.consent_at
        OR NEW.consent_version IS DISTINCT FROM OLD.consent_version THEN
        RAISE EXCEPTION 'Profile role and consent changes are restricted';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP FUNCTION IF EXISTS public.register_patient_profile(
  TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, BIGINT
);

CREATE OR REPLACE FUNCTION public.register_patient_profile(
  p_phone TEXT,
  p_first_name TEXT,
  p_last_name TEXT,
  p_login TEXT,
  p_password TEXT,
  p_age INTEGER,
  p_gender TEXT,
  p_concerns TEXT,
  p_telegram_id BIGINT,
  p_consent_version TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  new_profile_id UUID;
BEGIN
  IF p_consent_version IS NULL OR length(p_consent_version) > 40 THEN
    RAISE EXCEPTION 'A valid consent version is required';
  END IF;

  INSERT INTO public.profiles (
    phone, first_name, last_name, login, password, age, gender, concerns,
    telegram_id, role, is_doctor_mode, consent_at, consent_version
  )
  VALUES (
    p_phone, p_first_name, p_last_name, p_login,
    crypt(p_password, gen_salt('bf')), p_age, p_gender, p_concerns,
    p_telegram_id, 'patient', false, now(), p_consent_version
  )
  RETURNING id INTO new_profile_id;

  RETURN new_profile_id;
END;
$$;

REVOKE ALL ON FUNCTION public.register_patient_profile(
  TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, BIGINT, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_patient_profile(
  TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, BIGINT, TEXT
) TO service_role;

CREATE OR REPLACE FUNCTION public.delete_patient_account(p_patient_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_patient_id AND role = 'patient'
  ) THEN
    RAISE EXCEPTION 'Patient account not found';
  END IF;

  DELETE FROM public.consultations WHERE profile_id = p_patient_id;
  DELETE FROM public.medical_documents WHERE patient_id = p_patient_id;
  DELETE FROM public.doctor_patient_assignments
    WHERE patient_id = p_patient_id OR doctor_id = p_patient_id;

  UPDATE public.audit_logs
  SET actor_id = NULL, target_user_id = NULL, resource = 'account'
  WHERE actor_id = p_patient_id OR target_user_id = p_patient_id;

  DELETE FROM public.profiles
  WHERE id = p_patient_id AND role = 'patient';
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  IF deleted_count <> 1 THEN
    RAISE EXCEPTION 'Patient account could not be deleted';
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, target_user_id, resource)
  VALUES (NULL, 'account_deleted', NULL, 'account');

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_patient_account(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_patient_account(UUID) TO service_role;
