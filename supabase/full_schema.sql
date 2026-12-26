-- avtomatik hosil qilingan, qo'lda tahrirlama
-- Sources are included in order: schema.sql, then migrations sorted by filename.

BEGIN;

-- ============================================================================
-- Source: schema.sql
-- ============================================================================

-- ============================================================
-- UROLOG DOCTOR WEB APP — TO'LIQ SUPABASE SCHEMA
-- Barcha jadvallar, indekslar, siyosatlar va real-time sozlamalari
-- ============================================================

-- 1. Foydalanuvchi profillari jadvali
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone TEXT UNIQUE NOT NULL,
    first_name TEXT,
    last_name TEXT,
    login TEXT UNIQUE,
    password TEXT,
    age INTEGER,
    gender TEXT CHECK (gender IN ('Erkak', 'Ayol')),
    concerns TEXT,
    telegram_id BIGINT,
    notifications_enabled BOOLEAN DEFAULT true,
    theme TEXT DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
    is_doctor_mode BOOLEAN DEFAULT false,
    avatar_url TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Shifokorlar jadvali
CREATE TABLE IF NOT EXISTS public.doctors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name TEXT NOT NULL,
    specialty TEXT NOT NULL,
    experience INTEGER,
    rating DECIMAL(3,2) DEFAULT 5.0,
    image_url TEXT,
    is_online BOOLEAN DEFAULT true,
    location TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Konsultatsiyalar jadvali (AI Assistant orqali kelgan murojaatlar)
CREATE TABLE IF NOT EXISTS public.consultations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    user_phone TEXT,                -- Tezkor qidiruv uchun
    symptoms JSONB,                 -- AI yig'gan javoblar: { reason, duration, pain, urination_symptoms }
    summary TEXT,                   -- Shifokorga yuborilgan yakuniy matn
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'completed')),
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 4. Xabarlar jadvali (Foydalanuvchi <-> Admin/Shifokor yozishmalar)
CREATE TABLE IF NOT EXISTS public.messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    consultation_id UUID REFERENCES public.consultations(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- SECURITY: Row Level Security (RLS) yoqish
-- ============================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consultations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doctors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- POLICIES: Har bir jadval uchun siyosatlar
-- ============================================================

-- Broad legacy policies are omitted; later migrations install the restricted policies.
DROP POLICY IF EXISTS "Users can manage own profile" ON public.profiles;
DROP POLICY IF EXISTS "Public read doctors" ON public.doctors;
DROP POLICY IF EXISTS "Users can create consultations" ON public.consultations;
DROP POLICY IF EXISTS "Users can manage own messages" ON public.messages;

-- ============================================================
-- INDEXES: Tezkor qidiruv va ishlash uchun indekslar
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_profiles_phone ON public.profiles(phone);
CREATE INDEX IF NOT EXISTS idx_profiles_telegram_id ON public.profiles(telegram_id);
CREATE INDEX IF NOT EXISTS idx_consultations_profile_id ON public.consultations(profile_id);
CREATE INDEX IF NOT EXISTS idx_consultations_user_phone ON public.consultations(user_phone);
CREATE INDEX IF NOT EXISTS idx_consultations_status ON public.consultations(status);
CREATE INDEX IF NOT EXISTS idx_consultations_created_at ON public.consultations(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_consultation_id ON public.messages(consultation_id);
CREATE INDEX IF NOT EXISTS idx_messages_created_at ON public.messages(created_at DESC);

-- ============================================================
-- REAL-TIME: Supabase Real-time Publication yoqish
-- Messages va consultations jadvallarida real-time o'zgarishlar kuzatiladi
-- ============================================================

-- Avval mavjud bo'lsa olib tashlaymiz, so'ng qo'shamiz
DO $$
BEGIN
    -- messages jadvalini real-time publication'ga qo'shish
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables 
        WHERE pubname = 'supabase_realtime' AND tablename = 'messages'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
    END IF;

    -- consultations jadvalini real-time publication'ga qo'shish
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables 
        WHERE pubname = 'supabase_realtime' AND tablename = 'consultations'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.consultations;
    END IF;
END $$;

-- ============================================================
-- MIGRATION: Agar jadvallar allaqachon mavjud bo'lsa, yangi ustunlar qo'shish
-- (Bu qismni faqat mavjud bazani yangilash kerak bo'lganda ishlatiladi)
-- ============================================================

-- profiles jadvaliga telegram_id ustuni qo'shish (agar yo'q bo'lsa)
-- ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS telegram_id BIGINT;

-- profiles jadvaliga password ustuni qo'shish (agar yo'q bo'lsa)
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS password TEXT;

-- profiles jadvaliga login ustuni qo'shish (agar yo'q bo'lsa)
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS login TEXT UNIQUE;

-- telegram_id indeksi (agar yo'q bo'lsa)
-- CREATE INDEX IF NOT EXISTS idx_profiles_telegram_id ON public.profiles(telegram_id);

-- ============================================================
-- ADMIN ACCOUNTS: Panel uchun ma'lum ikki hisob
-- ============================================================
DO $seed_admin_profiles$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger AS trigger_row
    JOIN pg_class AS relation ON relation.oid = trigger_row.tgrelid
    JOIN pg_namespace AS schema_namespace ON schema_namespace.oid = relation.relnamespace
    WHERE schema_namespace.nspname = 'public'
      AND relation.relname = 'profiles'
      AND trigger_row.tgname = 'prevent_client_profile_role_change'
      AND NOT trigger_row.tgisinternal
  ) THEN
    INSERT INTO public.profiles (
      phone, first_name, last_name, login, password, is_doctor_mode,
      notifications_enabled, theme
    ) VALUES (
      '998900000001', 'Firdavs', 'Doctor', 'FirdavsDoctorAdmin',
      NULL, true, true, 'dark'
    ) ON CONFLICT (login) DO NOTHING;

    INSERT INTO public.profiles (
      phone, first_name, last_name, login, password, is_doctor_mode,
      notifications_enabled, theme
    ) VALUES (
      '998900000002', 'Azizbek', 'Moderator', 'AzizbekModerator',
      NULL, true, true, 'dark'
    ) ON CONFLICT (login) DO NOTHING;
  END IF;
END;
$seed_admin_profiles$;

-- ============================================================================
-- Source: migrations/202612170001_admin_security.sql
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'patient';

DO $role_constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_role_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_role_check CHECK (role IN ('patient', 'doctor', 'admin'));
  END IF;
END;
$role_constraint$;

DO $profile_role_backfill$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger AS trigger_row
    JOIN pg_class AS relation ON relation.oid = trigger_row.tgrelid
    JOIN pg_namespace AS schema_namespace ON schema_namespace.oid = relation.relnamespace
    WHERE schema_namespace.nspname = 'public'
      AND relation.relname = 'profiles'
      AND trigger_row.tgname = 'prevent_client_profile_role_change'
      AND NOT trigger_row.tgisinternal
  ) THEN
    UPDATE public.profiles
    SET role = CASE
      WHEN login IN ('FirdavsDoctorAdmin', 'AzizbekModerator') THEN 'admin'
      WHEN is_doctor_mode IS TRUE THEN 'doctor'
      ELSE 'patient'
    END;
  END IF;
END;
$profile_role_backfill$;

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

-- These transitional policies are superseded by restricted policies in migration 002.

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
SET search_path = public, extensions, pg_temp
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

-- ============================================================================
-- Source: migrations/202612170002_data_privacy.sql
-- ============================================================================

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
DROP POLICY IF EXISTS profiles_read_authorized ON public.profiles;
CREATE POLICY profiles_read_authorized
  ON public.profiles FOR SELECT TO authenticated
  USING (private.can_access_patient(id));
DROP POLICY IF EXISTS profiles_insert_self ON public.profiles;
CREATE POLICY profiles_insert_self
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (auth_user_id = auth.uid() AND role = 'patient');
DROP POLICY IF EXISTS profiles_update_self_or_admin ON public.profiles;
CREATE POLICY profiles_update_self_or_admin
  ON public.profiles FOR UPDATE TO authenticated
  USING (auth_user_id = auth.uid() OR private.is_admin())
  WITH CHECK (
    private.is_admin()
    OR (auth_user_id = auth.uid() AND role = 'patient')
  );
DROP POLICY IF EXISTS profiles_delete_admin ON public.profiles;
CREATE POLICY profiles_delete_admin
  ON public.profiles FOR DELETE TO authenticated
  USING (private.is_admin());

DROP POLICY IF EXISTS "Public read doctors" ON public.doctors;
DROP POLICY IF EXISTS doctors_read_self_or_admin ON public.doctors;
CREATE POLICY doctors_read_self_or_admin
  ON public.doctors FOR SELECT TO authenticated
  USING (profile_id = private.current_profile_id() OR private.is_admin());
DROP POLICY IF EXISTS doctors_admin_manage ON public.doctors;
CREATE POLICY doctors_admin_manage
  ON public.doctors FOR ALL TO authenticated
  USING (private.is_admin()) WITH CHECK (private.is_admin());

DROP POLICY IF EXISTS "Users can create consultations" ON public.consultations;
DROP POLICY IF EXISTS consultations_read_authorized ON public.consultations;
CREATE POLICY consultations_read_authorized
  ON public.consultations FOR SELECT TO authenticated
  USING (private.can_access_patient(profile_id));
DROP POLICY IF EXISTS consultations_insert_self ON public.consultations;
CREATE POLICY consultations_insert_self
  ON public.consultations FOR INSERT TO authenticated
  WITH CHECK (profile_id = private.current_profile_id());
DROP POLICY IF EXISTS consultations_update_assigned ON public.consultations;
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
DROP POLICY IF EXISTS consultations_delete_self_or_admin ON public.consultations;
CREATE POLICY consultations_delete_self_or_admin
  ON public.consultations FOR DELETE TO authenticated
  USING (profile_id = private.current_profile_id() OR private.is_admin());

DROP POLICY IF EXISTS "Users can manage own messages" ON public.messages;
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
    OR (role = 'assistant' AND private.can_access_consultation(consultation_id)
      AND (private.is_admin() OR EXISTS (
        SELECT 1
        FROM public.consultations c
        JOIN public.doctor_patient_assignments a ON a.patient_id = c.profile_id
        JOIN public.profiles d ON d.id = a.doctor_id
        WHERE c.id = consultation_id AND d.auth_user_id = auth.uid() AND d.role = 'doctor'
      )))
  );
DROP POLICY IF EXISTS messages_update_assigned ON public.messages;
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
DROP POLICY IF EXISTS messages_delete_admin ON public.messages;
CREATE POLICY messages_delete_admin
  ON public.messages FOR DELETE TO authenticated
  USING (private.is_admin());

DROP POLICY IF EXISTS assignments_read_participant_or_admin ON public.doctor_patient_assignments;
CREATE POLICY assignments_read_participant_or_admin
  ON public.doctor_patient_assignments FOR SELECT TO authenticated
  USING (
    private.is_admin()
    OR patient_id = private.current_profile_id()
    OR doctor_id = private.current_profile_id()
  );
DROP POLICY IF EXISTS assignments_admin_manage ON public.doctor_patient_assignments;
CREATE POLICY assignments_admin_manage
  ON public.doctor_patient_assignments FOR ALL TO authenticated
  USING (private.is_admin()) WITH CHECK (private.is_admin());

DROP POLICY IF EXISTS medical_documents_read_authorized ON public.medical_documents;
CREATE POLICY medical_documents_read_authorized
  ON public.medical_documents FOR SELECT TO authenticated
  USING (private.can_access_patient(patient_id));
DROP POLICY IF EXISTS medical_documents_delete_self_or_admin ON public.medical_documents;
CREATE POLICY medical_documents_delete_self_or_admin
  ON public.medical_documents FOR DELETE TO authenticated
  USING (patient_id = private.current_profile_id() OR private.is_admin());

DROP POLICY IF EXISTS audit_logs_admin_read ON public.audit_logs;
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

-- ============================================================================
-- Source: migrations/202612170003_consent_and_account_deletion.sql
-- ============================================================================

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

-- ============================================================================
-- Source: migrations/202612170004_doctor_cabinet.sql
-- ============================================================================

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
      AND p.role IN ('doctor', 'admin')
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
DROP POLICY IF EXISTS doctors_read_self_or_admin ON public.doctors;
CREATE POLICY doctors_read_self_or_admin
  ON public.doctors FOR SELECT TO authenticated
  USING (user_id = private.current_profile_id() OR private.is_admin());
DROP POLICY IF EXISTS doctors_update_self_or_admin ON public.doctors;
CREATE POLICY doctors_update_self_or_admin
  ON public.doctors FOR UPDATE TO authenticated
  USING (user_id = private.current_profile_id() OR private.is_admin())
  WITH CHECK (user_id = private.current_profile_id() OR private.is_admin());

REVOKE ALL ON public.doctors FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.doctors TO authenticated;
GRANT UPDATE (full_name, specialty, experience_years, price, bio)
  ON public.doctors TO authenticated;

CREATE OR REPLACE VIEW public.verified_doctors
WITH (security_barrier = true, security_invoker = false)
AS
SELECT id, full_name, specialty, experience_years, price, bio
FROM public.doctors
WHERE status = 'verified';
ALTER VIEW public.verified_doctors OWNER TO postgres;
ALTER VIEW public.verified_doctors
  SET (security_barrier = true, security_invoker = false);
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

-- ============================================================================
-- Source: migrations/202612170005_appointments.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.doctor_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  slot_minutes SMALLINT NOT NULL CHECK (slot_minutes BETWEEN 5 AND 240),
  CONSTRAINT doctor_schedules_time_order CHECK (start_time < end_time),
  CONSTRAINT doctor_schedules_unique_period UNIQUE (doctor_id, weekday, start_time, end_time)
);

CREATE INDEX IF NOT EXISTS doctor_schedules_doctor_weekday_idx
  ON public.doctor_schedules (doctor_id, weekday, start_time);

CREATE OR REPLACE FUNCTION private.prevent_doctor_schedule_overlap()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, private, pg_temp
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(NEW.doctor_id::TEXT), NEW.weekday);
  IF EXISTS (
    SELECT 1
    FROM public.doctor_schedules s
    WHERE s.doctor_id = NEW.doctor_id
      AND s.weekday = NEW.weekday
      AND s.id IS DISTINCT FROM NEW.id
      AND s.start_time < NEW.end_time
      AND NEW.start_time < s.end_time
  ) THEN
    RAISE EXCEPTION 'doctor_schedule_overlap';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS doctor_schedules_prevent_overlap ON public.doctor_schedules;
CREATE TRIGGER doctor_schedules_prevent_overlap
  BEFORE INSERT OR UPDATE ON public.doctor_schedules
  FOR EACH ROW EXECUTE FUNCTION private.prevent_doctor_schedule_overlap();

CREATE TABLE IF NOT EXISTS public.appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  doctor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'booked'
    CHECK (status IN ('booked', 'cancelled', 'done')),
  cancelled_at TIMESTAMPTZ,
  reminder_sent_at TIMESTAMPTZ,
  notification_locale TEXT NOT NULL DEFAULT 'uz'
    CHECK (notification_locale IN ('uz', 'ru', 'en')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT appointments_time_order CHECK (starts_at < ends_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS appointments_one_active_doctor_slot
  ON public.appointments (doctor_id, starts_at)
  WHERE status = 'booked';
CREATE INDEX IF NOT EXISTS appointments_patient_starts_idx
  ON public.appointments (patient_id, starts_at DESC);
CREATE INDEX IF NOT EXISTS appointments_doctor_starts_idx
  ON public.appointments (doctor_id, starts_at DESC);

ALTER TABLE public.doctor_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS doctor_schedules_read_own_or_admin ON public.doctor_schedules;
CREATE POLICY doctor_schedules_read_own_or_admin
  ON public.doctor_schedules FOR SELECT TO authenticated
  USING (
    doctor_id = private.current_profile_id()
    AND private.is_verified_doctor(doctor_id)
    OR private.is_admin()
  );
DROP POLICY IF EXISTS doctor_schedules_insert_own ON public.doctor_schedules;
CREATE POLICY doctor_schedules_insert_own
  ON public.doctor_schedules FOR INSERT TO authenticated
  WITH CHECK (
    doctor_id = private.current_profile_id()
    AND private.is_verified_doctor(doctor_id)
  );
DROP POLICY IF EXISTS doctor_schedules_update_own ON public.doctor_schedules;
CREATE POLICY doctor_schedules_update_own
  ON public.doctor_schedules FOR UPDATE TO authenticated
  USING (
    doctor_id = private.current_profile_id()
    AND private.is_verified_doctor(doctor_id)
    OR private.is_admin()
  )
  WITH CHECK (
    doctor_id = private.current_profile_id()
    AND private.is_verified_doctor(doctor_id)
    OR private.is_admin()
  );
DROP POLICY IF EXISTS doctor_schedules_delete_own ON public.doctor_schedules;
CREATE POLICY doctor_schedules_delete_own
  ON public.doctor_schedules FOR DELETE TO authenticated
  USING (
    doctor_id = private.current_profile_id()
    AND private.is_verified_doctor(doctor_id)
    OR private.is_admin()
  );

DROP POLICY IF EXISTS appointments_read_authorized ON public.appointments;
CREATE POLICY appointments_read_authorized
  ON public.appointments FOR SELECT TO authenticated
  USING (
    patient_id = private.current_profile_id()
    OR (
      doctor_id = private.current_profile_id()
      AND private.is_verified_doctor(doctor_id)
    )
    OR private.is_admin()
  );

REVOKE ALL ON public.doctor_schedules, public.appointments FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.doctor_schedules TO authenticated;
GRANT SELECT ON public.appointments TO authenticated;

CREATE OR REPLACE FUNCTION public.replace_doctor_schedules(
  p_doctor_id UUID,
  p_schedules JSONB
)
RETURNS SETOF public.doctor_schedules
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  weekday_to_lock INTEGER;
BEGIN
  IF NOT private.is_verified_doctor(p_doctor_id) THEN
    RAISE EXCEPTION 'verified_doctor_required';
  END IF;
  IF p_schedules IS NULL OR jsonb_typeof(p_schedules) <> 'array'
    OR jsonb_array_length(p_schedules) > 28 THEN
    RAISE EXCEPTION 'invalid_schedule';
  END IF;

  FOR weekday_to_lock IN 0..6 LOOP
    PERFORM pg_advisory_xact_lock(hashtext(p_doctor_id::TEXT), weekday_to_lock);
  END LOOP;

  DELETE FROM public.doctor_schedules WHERE doctor_id = p_doctor_id;
  INSERT INTO public.doctor_schedules (doctor_id, weekday, start_time, end_time, slot_minutes)
  SELECT p_doctor_id, s.weekday, s.start_time, s.end_time, s.slot_minutes
  FROM jsonb_to_recordset(p_schedules) AS s(
    weekday SMALLINT,
    start_time TIME,
    end_time TIME,
    slot_minutes SMALLINT
  );

  RETURN QUERY
  SELECT * FROM public.doctor_schedules
  WHERE doctor_id = p_doctor_id
  ORDER BY weekday, start_time;
END;
$$;

CREATE OR REPLACE FUNCTION public.book_appointment(
  p_patient_id UUID,
  p_doctor_id UUID,
  p_starts_at TIMESTAMPTZ,
  p_notification_locale TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  local_start TIMESTAMP;
  local_time TIME;
  local_weekday SMALLINT;
  matching_schedule public.doctor_schedules%ROWTYPE;
  offset_minutes INTEGER;
  appointment_id UUID;
BEGIN
  IF p_notification_locale NOT IN ('uz', 'ru', 'en') THEN
    RAISE EXCEPTION 'invalid_locale';
  END IF;
  IF p_starts_at IS NULL OR p_starts_at <= now() THEN
    RAISE EXCEPTION 'appointment_must_be_future';
  END IF;
  IF NOT private.is_verified_doctor(p_doctor_id) THEN
    RAISE EXCEPTION 'verified_doctor_required';
  END IF;

  local_start := p_starts_at AT TIME ZONE 'Asia/Tashkent';
  local_time := local_start::TIME;
  local_weekday := EXTRACT(DOW FROM local_start)::SMALLINT;

  PERFORM 1
  FROM public.doctor_schedules s
  WHERE s.doctor_id = p_doctor_id AND s.weekday = local_weekday
  ORDER BY s.start_time
  FOR UPDATE;

  SELECT s.* INTO matching_schedule
  FROM public.doctor_schedules s
  WHERE s.doctor_id = p_doctor_id
    AND s.weekday = local_weekday
    AND local_time >= s.start_time
    AND local_time + make_interval(mins => s.slot_minutes) <= s.end_time
  ORDER BY s.start_time
  LIMIT 1;
  IF matching_schedule.id IS NULL THEN
    RAISE EXCEPTION 'appointment_slot_unavailable';
  END IF;

  offset_minutes := FLOOR(EXTRACT(EPOCH FROM (local_time - matching_schedule.start_time)) / 60)::INTEGER;
  IF offset_minutes < 0 OR MOD(offset_minutes, matching_schedule.slot_minutes) <> 0 THEN
    RAISE EXCEPTION 'appointment_slot_unavailable';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.appointments a
    WHERE a.doctor_id = p_doctor_id
      AND a.status = 'booked'
      AND a.starts_at < p_starts_at + make_interval(mins => matching_schedule.slot_minutes)
      AND a.ends_at > p_starts_at
  ) THEN
    RAISE EXCEPTION 'appointment_slot_unavailable';
  END IF;

  INSERT INTO public.appointments (
    patient_id, doctor_id, starts_at, ends_at, notification_locale
  )
  VALUES (
    p_patient_id,
    p_doctor_id,
    p_starts_at,
    p_starts_at + make_interval(mins => matching_schedule.slot_minutes),
    p_notification_locale
  )
  RETURNING id INTO appointment_id;

  INSERT INTO public.audit_logs (actor_id, action, target_user_id, resource)
  VALUES (p_patient_id, 'appointment_booked', p_patient_id, 'appointments:' || appointment_id::TEXT);
  RETURN appointment_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_appointment(
  p_appointment_id UUID,
  p_patient_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  appointment_row public.appointments%ROWTYPE;
BEGIN
  SELECT * INTO appointment_row
  FROM public.appointments
  WHERE id = p_appointment_id AND patient_id = p_patient_id
  FOR UPDATE;
  IF appointment_row.id IS NULL THEN
    RAISE EXCEPTION 'appointment_not_found';
  END IF;
  IF appointment_row.status <> 'booked' THEN
    RAISE EXCEPTION 'appointment_not_cancellable';
  END IF;
  IF appointment_row.starts_at < now() + INTERVAL '2 hours' THEN
    RAISE EXCEPTION 'cancellation_deadline_passed';
  END IF;

  UPDATE public.appointments
  SET status = 'cancelled', cancelled_at = now()
  WHERE id = appointment_row.id;
  INSERT INTO public.audit_logs (actor_id, action, target_user_id, resource)
  VALUES (p_patient_id, 'appointment_cancelled', p_patient_id, 'appointments:' || appointment_row.id::TEXT);
  RETURN appointment_row.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_appointment(
  p_appointment_id UUID,
  p_doctor_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  appointment_row public.appointments%ROWTYPE;
BEGIN
  IF NOT private.is_verified_doctor(p_doctor_id) THEN
    RAISE EXCEPTION 'verified_doctor_required';
  END IF;
  SELECT * INTO appointment_row
  FROM public.appointments
  WHERE id = p_appointment_id AND doctor_id = p_doctor_id
  FOR UPDATE;
  IF appointment_row.id IS NULL THEN
    RAISE EXCEPTION 'appointment_not_found';
  END IF;
  IF appointment_row.status <> 'booked' OR appointment_row.ends_at > now() THEN
    RAISE EXCEPTION 'appointment_not_completeable';
  END IF;

  UPDATE public.appointments SET status = 'done' WHERE id = appointment_row.id;
  RETURN appointment_row.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_appointment_reminder(p_appointment_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.appointments
  SET reminder_sent_at = now()
  WHERE id = p_appointment_id
    AND status = 'booked'
    AND reminder_sent_at IS NULL
    AND starts_at > now()
    AND starts_at BETWEEN now() + INTERVAL '55 minutes' AND now() + INTERVAL '65 minutes';
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.replace_doctor_schedules(UUID, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.book_appointment(UUID, UUID, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_appointment(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_appointment(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_appointment_reminder(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_doctor_schedules(UUID, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION public.book_appointment(UUID, UUID, TIMESTAMPTZ, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_appointment(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_appointment(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_appointment_reminder(UUID) TO service_role;

-- ============================================================================
-- Source: migrations/202612170006_profile_health_data.sql
-- ============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS blood_type TEXT,
  ADD COLUMN IF NOT EXISTS allergies TEXT;

DO $configure_firdavs_doctor$
DECLARE
  target_profile_id UUID;
  target_role TEXT;
BEGIN
  SELECT id, role
  INTO target_profile_id, target_role
  FROM public.profiles
  WHERE login = 'FirdavsDoctorAdmin';

  IF target_profile_id IS NULL THEN
    RAISE NOTICE 'FirdavsDoctorAdmin account was not found; doctor profile was not added.';
    RETURN;
  END IF;
  IF target_role <> 'admin' THEN
    RAISE NOTICE 'FirdavsDoctorAdmin is not an admin account; doctor profile was not added.';
    RETURN;
  END IF;

  UPDATE public.profiles
  SET first_name = 'Firdavs',
      last_name = 'Ilhomov'
  WHERE id = target_profile_id;

  UPDATE public.doctors
  SET full_name = 'Firdavs Ilhomov',
      specialty = 'Urolog',
      status = 'verified',
      verified_at = now(),
      rejection_reason = NULL
  WHERE user_id = target_profile_id;

  IF NOT FOUND THEN
    INSERT INTO public.doctors (user_id, full_name, specialty, status, verified_at)
    VALUES (target_profile_id, 'Firdavs Ilhomov', 'Urolog', 'verified', now());
  END IF;
END;
$configure_firdavs_doctor$;

COMMIT;

-- WARNING: Every full-schema run resets this admin password. Save the result.
SET search_path TO public, extensions;

WITH generated AS MATERIALIZED (
  SELECT encode(gen_random_bytes(24), 'hex') AS generated_password
),
updated AS (
  UPDATE profiles AS profile
  SET password = crypt(generated.generated_password, gen_salt('bf'))
  FROM generated
  WHERE profile.login = 'FirdavsDoctorAdmin'
    AND profile.role = 'admin'
  RETURNING profile.login
)
SELECT updated.login, generated.generated_password
FROM updated
CROSS JOIN generated;
