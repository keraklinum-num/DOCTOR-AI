import { z } from "zod";
import { isValidCalendarDate } from "@/lib/api-validation";

export const UuidSchema = z.string().uuid();
const NonEmptyText = (max: number) => z.string().trim().min(1).max(max);

export const AppointmentAvailabilityQuerySchema = z.object({
  doctorId: UuidSchema,
  date: z.string().refine(isValidCalendarDate),
}).strict();

export const AppointmentCreateSchema = z.object({
  doctorId: UuidSchema,
  startsAt: z.string().datetime({ offset: true }),
  locale: z.enum(["uz", "ru", "en"]),
}).strict();

export const AppointmentIdSchema = z.object({ appointmentId: UuidSchema }).strict();
export const AppointmentCompleteSchema = AppointmentIdSchema;

export const DoctorApplicationSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("upload-url"),
    mimeType: z.enum(["application/pdf", "image/jpeg", "image/png"]),
    sizeBytes: z.number().int().min(1).max(10 * 1024 * 1024),
  }).strict(),
  z.object({
    action: z.literal("submit"),
    fullName: NonEmptyText(160),
    specialty: NonEmptyText(120),
    experienceYears: z.number().int().min(0).max(80),
    price: z.number().finite().min(0).max(100_000_000),
    bio: z.string().trim().max(2000),
    licensePath: z.string().min(1).max(512),
  }).strict(),
]);

export const DoctorProfileUpdateSchema = z.object({
  full_name: NonEmptyText(160),
  specialty: NonEmptyText(120),
  experience_years: z.number().int().min(0).max(80),
  price: z.number().finite().min(0).max(100_000_000),
  bio: z.string().trim().max(2000),
}).strict();

export const DoctorSchedulesSchema = z.object({
  schedules: z.array(z.object({
    weekday: z.number().int().min(0).max(6),
    start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    end_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    slot_minutes: z.number().int().min(5).max(240),
  }).strict()).max(28),
}).strict();

export const PatientConsentSchema = z.object({ accepted: z.literal(true) }).strict();
export const AccountDeleteSchema = z.object({ confirmation: z.literal("DELETE") }).strict();
export const MedicalDocumentUploadSchema = z.object({
  fileName: NonEmptyText(200).refine((value) => !/[\\/]/.test(value)),
  mimeType: z.enum(["application/pdf", "image/jpeg", "image/png"]),
  sizeBytes: z.number().int().min(1).max(10 * 1024 * 1024),
}).strict();
export const PatientLoginSchema = z.object({
  identifier: NonEmptyText(100),
  password: z.string().min(1).max(256),
}).strict();
export const PatientTelegramLoginSchema = z.object({
  initData: z.string().min(1).max(8192),
}).strict();
export const PatientRegisterSchema = z.object({
  phone: z.string().regex(/^\+\d{10,15}$/),
  firstName: NonEmptyText(100),
  lastName: z.string().trim().max(100),
  login: NonEmptyText(80).min(3),
  password: z.string().min(8).max(256),
  age: z.number().int().min(1).max(120).nullable(),
  gender: z.enum(["Erkak", "Ayol", ""]).optional(),
  concerns: z.string().trim().max(5000),
  initData: z.string().max(8192).optional().default(""),
  consent: z.literal(true),
}).strict();
export const PatientMessageSchema = z.object({
  content: NonEmptyText(10_000),
  doctorId: UuidSchema.optional(),
}).strict();
export const PatientProfileUpdateSchema = z.object({
  first_name: z.string().trim().min(1).max(100).optional(),
  last_name: z.string().trim().max(100).nullable().optional(),
  gender: z.enum(["Erkak", "Ayol", ""]).nullable().optional(),
  avatar_url: z.string().url().max(2048).nullable().optional(),
  notifications_enabled: z.boolean().optional(),
  theme: z.enum(["dark", "light", "system"]).optional(),
  blood_type: z.enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", "unknown"]).nullable().optional(),
  allergies: z.string().trim().max(1000).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

export const AdminLoginSchema = z.object({
  username: NonEmptyText(80),
  password: z.string().min(1).max(256),
}).strict();
export const AdminMessageSchema = z.object({
  consultation_id: UuidSchema,
  content: NonEmptyText(10_000),
}).strict();
export const AdminBroadcastSchema = z.object({ consultation_id: UuidSchema }).strict();
export const DoctorReviewSchema = z.object({
  status: z.enum(["verified", "rejected", "blocked"]),
  reason: z.string().trim().max(1000).optional(),
}).strict().refine(({ status, reason }) => status !== "rejected" || Boolean(reason));
export const ConsultationReviewSchema = z.object({ status: z.literal("reviewed") }).strict();
export const AdminMessageEditSchema = z.object({ content: NonEmptyText(10_000) }).strict();
export const AdminProfileUpdateSchema = z.object({
  first_name: z.string().trim().min(1).max(100).optional(),
  last_name: z.string().trim().max(100).nullable().optional(),
  phone: z.string().regex(/^\+\d{10,15}$/).optional(),
  age: z.number().int().min(1).max(120).nullable().optional(),
  gender: z.enum(["Erkak", "Ayol"]).nullable().optional(),
  login: NonEmptyText(80).optional(),
  concerns: z.string().trim().max(5000).nullable().optional(),
  avatar_url: z.string().url().max(2048).nullable().optional(),
  is_doctor_mode: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

export const TelegramWebhookSchema = z.object({
  message: z.object({
    text: z.string().max(10_000).optional(),
    from: z.object({ id: z.number().int().positive().safe() }).passthrough().optional(),
    reply_to_message: z.object({ text: z.string().max(20_000).optional() }).passthrough().optional(),
  }).passthrough().optional(),
  edited_message: z.object({
    text: z.string().max(10_000).optional(),
    from: z.object({ id: z.number().int().positive().safe() }).passthrough().optional(),
    reply_to_message: z.object({ text: z.string().max(20_000).optional() }).passthrough().optional(),
  }).passthrough().optional(),
}).passthrough();

export const TelegramSendSchema = z.object({
  text: NonEmptyText(4096),
  chatId: z.union([z.string().regex(/^-?\d{1,20}$/), z.number().int().safe()]).optional(),
}).strict();
export const BearerAuthorizationSchema = z.string().max(2048).regex(/^Bearer \S+$/);
