ALTER VIEW public.verified_doctors OWNER TO postgres;
ALTER VIEW public.verified_doctors
  SET (security_barrier = true, security_invoker = false);
GRANT SELECT ON public.verified_doctors TO anon, authenticated;
