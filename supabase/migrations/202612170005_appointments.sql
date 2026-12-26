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
