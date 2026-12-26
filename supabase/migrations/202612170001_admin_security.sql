CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'patient';

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check CHECK (role IN ('patient', 'doctor', 'admin'));

UPDATE public.profiles
SET role = CASE
  WHEN login IN ('FirdavsDoctorAdmin', 'AzizbekModerator') THEN 'admin'
  WHEN is_doctor_mode IS TRUE THEN 'doctor'
  ELSE 'patient'
END;

UPDATE public.profiles
SET password = crypt(password, gen_salt('bf'))
WHERE role IN ('admin', 'doctor')
  AND password IS NOT NULL
  AND password NOT LIKE '$2%';

CREATE OR REPLACE FUNCTION public.prevent_client_profile_role_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.role <> 'patient' OR NEW.is_doctor_mode IS TRUE THEN
        RAISE EXCEPTION 'Profile role assignment is restricted';
      END IF;
    END IF;
    IF TG_OP = 'UPDATE' THEN
      IF NEW.role IS DISTINCT FROM OLD.role
        OR NEW.is_doctor_mode IS DISTINCT FROM OLD.is_doctor_mode THEN
        RAISE EXCEPTION 'Profile role changes are restricted';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_client_profile_role_change ON public.profiles;
CREATE TRIGGER prevent_client_profile_role_change
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.prevent_client_profile_role_change();

DROP POLICY IF EXISTS "Users can manage own profile" ON public.profiles;
DROP POLICY IF EXISTS "Public can read patient profiles" ON public.profiles;
DROP POLICY IF EXISTS "Public can register patient profiles" ON public.profiles;
DROP POLICY IF EXISTS "Public can update patient profiles" ON public.profiles;
DROP POLICY IF EXISTS "Public can delete patient profiles" ON public.profiles;

CREATE POLICY "Public can read patient profiles"
ON public.profiles FOR SELECT USING (role = 'patient');
CREATE POLICY "Public can register patient profiles"
ON public.profiles FOR INSERT WITH CHECK (role = 'patient');
CREATE POLICY "Public can update patient profiles"
ON public.profiles FOR UPDATE USING (role = 'patient') WITH CHECK (role = 'patient');
CREATE POLICY "Public can delete patient profiles"
ON public.profiles FOR DELETE USING (role = 'patient');

CREATE TABLE IF NOT EXISTS public.admin_login_attempts (
  attempt_key TEXT PRIMARY KEY,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_until TIMESTAMPTZ
);

ALTER TABLE public.admin_login_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_login_attempts FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_login_is_locked(p_key TEXT)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  current_attempt public.admin_login_attempts%ROWTYPE;
BEGIN
  DELETE FROM public.admin_login_attempts
  WHERE window_started_at <= now() - INTERVAL '24 hours';

  SELECT * INTO current_attempt
  FROM public.admin_login_attempts
  WHERE attempt_key = p_key
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  IF current_attempt.window_started_at <= now() - INTERVAL '15 minutes' THEN
    DELETE FROM public.admin_login_attempts WHERE attempt_key = p_key;
    RETURN 0;
  END IF;

  IF current_attempt.locked_until > now() THEN
    RETURN CEIL(EXTRACT(EPOCH FROM current_attempt.locked_until - now()))::INTEGER;
  END IF;

  RETURN 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_login_record_failure(p_key TEXT)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  failure_count INTEGER;
  lock_expiry TIMESTAMPTZ;
BEGIN
  INSERT INTO public.admin_login_attempts (attempt_key, failed_attempts, window_started_at)
  VALUES (p_key, 1, now())
  ON CONFLICT (attempt_key) DO UPDATE
  SET failed_attempts = CASE
        WHEN public.admin_login_attempts.window_started_at <= now() - INTERVAL '15 minutes' THEN 1
        ELSE public.admin_login_attempts.failed_attempts + 1
      END,
      window_started_at = CASE
        WHEN public.admin_login_attempts.window_started_at <= now() - INTERVAL '15 minutes' THEN now()
        ELSE public.admin_login_attempts.window_started_at
      END,
      locked_until = CASE
        WHEN public.admin_login_attempts.window_started_at <= now() - INTERVAL '15 minutes' THEN NULL
        WHEN public.admin_login_attempts.failed_attempts + 1 >= 5 THEN now() + INTERVAL '15 minutes'
        ELSE NULL
      END
  RETURNING failed_attempts, locked_until INTO failure_count, lock_expiry;

  IF failure_count >= 5 AND lock_expiry IS NULL THEN
    UPDATE public.admin_login_attempts
    SET locked_until = now() + INTERVAL '15 minutes'
    WHERE attempt_key = p_key
    RETURNING locked_until INTO lock_expiry;
  END IF;

  IF lock_expiry > now() THEN
    RETURN CEIL(EXTRACT(EPOCH FROM lock_expiry - now()))::INTEGER;
  END IF;

  RETURN 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_login_reset(p_key TEXT)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
  DELETE FROM public.admin_login_attempts WHERE attempt_key = p_key;
$$;

CREATE OR REPLACE FUNCTION public.admin_verify_credentials(p_login TEXT, p_password TEXT)
RETURNS TABLE (id UUID, login TEXT, role TEXT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p.id, p.login, p.role
  FROM public.profiles AS p
  WHERE lower(p.login) = lower(p_login)
    AND p.role IN ('admin', 'doctor')
    AND p.password = crypt(p_password, p.password);
$$;

REVOKE ALL ON FUNCTION public.admin_login_is_locked(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_login_record_failure(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_login_reset(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_verify_credentials(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_login_is_locked(TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_login_record_failure(TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_login_reset(TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_verify_credentials(TEXT, TEXT) TO service_role;
