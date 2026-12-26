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

-- Profiles: Hamma o'qishi va yozishi mumkin (Telegram Web App anonim foydalanuvchilar uchun)
DROP POLICY IF EXISTS "Users can manage own profile" ON public.profiles;
CREATE POLICY "Users can manage own profile" ON public.profiles FOR ALL USING (true);

-- Doctors: Faqat o'qish
DROP POLICY IF EXISTS "Public read doctors" ON public.doctors;
CREATE POLICY "Public read doctors" ON public.doctors FOR SELECT USING (true);

-- Consultations: Hamma yaratishi va o'qishi mumkin
DROP POLICY IF EXISTS "Users can create consultations" ON public.consultations;
CREATE POLICY "Users can create consultations" ON public.consultations FOR ALL USING (true);

-- Messages: Hamma yozishi va o'qishi mumkin (real-time chat uchun zarur)
DROP POLICY IF EXISTS "Users can manage own messages" ON public.messages;
CREATE POLICY "Users can manage own messages" ON public.messages FOR ALL USING (true);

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
INSERT INTO public.profiles (
    phone,
    first_name,
    last_name,
    login,
    password,
    is_doctor_mode,
    notifications_enabled,
    theme
) VALUES (
    '998900000001',
    'Firdavs',
    'Doctor',
    'FirdavsDoctorAdmin',
    NULL,
    true,
    true,
    'dark'
) ON CONFLICT (login) DO NOTHING;

INSERT INTO public.profiles (
    phone,
    first_name,
    last_name,
    login,
    password,
    is_doctor_mode,
    notifications_enabled,
    theme
) VALUES (
    '998900000002',
    'Azizbek',
    'Moderator',
    'AzizbekModerator',
    NULL,
    true,
    true,
    'dark'
) ON CONFLICT (login) DO NOTHING;
