-- Read-only schema inspection. This file contains SELECT statements only.

SELECT object_name, to_regclass(object_name) IS NOT NULL AS present
FROM (VALUES
  ('public.profiles'),
  ('public.doctors'),
  ('public.consultations'),
  ('public.messages'),
  ('public.admin_login_attempts'),
  ('public.doctor_patient_assignments'),
  ('public.medical_documents'),
  ('public.audit_logs'),
  ('public.verified_doctors'),
  ('public.doctor_schedules'),
  ('public.appointments'),
  ('storage.buckets'),
  ('storage.objects')
) AS expected_objects(object_name)
ORDER BY object_name;

SELECT expected.stage, expected.table_name, expected.column_name,
       column_info.is_nullable
FROM (VALUES
  ('001', 'profiles', 'role'),
  ('002', 'profiles', 'auth_user_id'),
  ('003', 'profiles', 'consent_at'),
  ('003', 'profiles', 'consent_version'),
  ('004', 'doctors', 'profile_id'),
  ('004', 'doctors', 'user_id'),
  ('004', 'doctors', 'status'),
  ('004', 'consultations', 'doctor_id'),
  ('005', 'doctor_schedules', 'doctor_id'),
  ('005', 'appointments', 'doctor_id'),
  ('006', 'profiles', 'blood_type'),
  ('006', 'profiles', 'allergies')
) AS expected(stage, table_name, column_name)
LEFT JOIN information_schema.columns AS column_info
  ON column_info.table_schema = 'public'
  AND column_info.table_name = expected.table_name
  AND column_info.column_name = expected.column_name
ORDER BY expected.stage, expected.table_name, expected.column_name;

SELECT t.tgname AS trigger_name,
       pg_get_triggerdef(t.oid) AS trigger_definition,
       pg_get_functiondef(t.tgfoid) AS trigger_function
FROM pg_trigger AS t
JOIN pg_class AS relation ON relation.oid = t.tgrelid
JOIN pg_namespace AS schema_namespace ON schema_namespace.oid = relation.relnamespace
WHERE NOT t.tgisinternal
  AND schema_namespace.nspname = 'public'
  AND relation.relname = 'profiles'
  AND t.tgname = 'prevent_client_profile_role_change';

SELECT policies.schemaname, policies.tablename, policies.policyname,
       policies.roles, policies.cmd
FROM pg_policies AS policies
WHERE policies.schemaname IN ('public', 'storage')
  AND policies.tablename IN (
    'profiles', 'doctors', 'consultations', 'messages',
    'doctor_patient_assignments', 'medical_documents', 'audit_logs',
    'doctor_schedules', 'appointments', 'objects'
  )
ORDER BY policies.schemaname, policies.tablename, policies.policyname;

SELECT e.extname, extension_namespace.nspname AS extension_schema
FROM pg_extension AS e
JOIN pg_namespace AS extension_namespace
  ON extension_namespace.oid = e.extnamespace
WHERE e.extname = 'pgcrypto';
