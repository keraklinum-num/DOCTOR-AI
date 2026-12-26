DO $$
DECLARE
  target_profile_id UUID;
  target_role TEXT;
BEGIN
  SELECT id, role
  INTO target_profile_id, target_role
  FROM public.profiles
  WHERE login = 'FirdavsDoctorAdmin';

  IF target_profile_id IS NULL THEN
    RAISE EXCEPTION 'FirdavsDoctorAdmin account was not found.';
  END IF;
  IF target_role <> 'admin' THEN
    RAISE EXCEPTION 'FirdavsDoctorAdmin must remain an admin account.';
  END IF;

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
$$;
