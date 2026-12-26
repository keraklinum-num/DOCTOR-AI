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

GRANT EXECUTE ON FUNCTION private.is_verified_doctor(UUID) TO authenticated, service_role;
