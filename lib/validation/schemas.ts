import { z } from "zod";

const uuidSchema = z.string().uuid();
const nonEmptyText = z.string().trim().min(1, "Required");
const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

export const contactPhoneSchema = z
  .string()
  .trim()
  .refine(
    (val) => {
      if (!/^[+\d\s\-()]+$/.test(val)) return false;
      const digits = val.replace(/\D/g, "");
      return digits.length >= 10 && digits.length <= 15;
    },
    { message: "Contact number must contain 10 to 15 digits" }
  );

export const optionalContactPhoneSchema = z
  .string()
  .trim()
  .nullable()
  .optional()
  .refine(
    (val) => {
      if (!val) return true;
      if (!/^[+\d\s\-()]+$/.test(val)) return false;
      const digits = val.replace(/\D/g, "");
      return digits.length >= 10 && digits.length <= 15;
    },
    { message: "Guardian contact must contain 10 to 15 digits" }
  );

export const enquiryStatusSchema = z.enum([
  "new",
  "contacted",
  "interested",
  "converted",
  "lost",
]);

export const createEnquirySchema = z.object({
  fullName: nonEmptyText.max(120),
  contact: contactPhoneSchema,
  interestedCourseId: uuidSchema.nullable().optional(),
  source: nonEmptyText.max(40).default("walk_in"),
  notes: z.string().trim().max(1000).default(""),
});

export const updateEnquirySchema = z.object({
  fullName: nonEmptyText.max(120).optional(),
  contact: contactPhoneSchema.optional(),
  interestedCourseId: uuidSchema.nullable().optional(),
  source: nonEmptyText.max(40).optional(),
  notes: z.string().trim().max(1000).optional(),
  status: z.enum(["new", "contacted", "interested", "lost"]).optional(),
});

export const convertEnquirySchema = z.object({
  admissionNo: nonEmptyText.max(40),
  batchId: uuidSchema,
  guardianName: z.string().trim().max(120).nullable().optional(),
  guardianContact: optionalContactPhoneSchema,
  admittedOn: isoDateSchema.optional(),
  feePaise: z.number().int().min(0).default(0),
  dueDate: isoDateSchema.optional(),
  feeLabel: nonEmptyText.max(80).default("Course Fee"),
});

export const createCourseSchema = z.object({
  name: nonEmptyText.max(120),
  description: z.string().trim().max(500).default(""),
  active: z.boolean().default(true),
});

export const updateCourseSchema = z.object({
  name: nonEmptyText.max(120).optional(),
  description: z.string().trim().max(500).optional(),
  active: z.boolean().optional(),
});

export const createBatchSchema = z.object({
  courseId: uuidSchema,
  name: nonEmptyText.max(120),
  scheduleText: z.string().trim().max(200).default(""),
  feePaise: z.number().int().min(0),
  active: z.boolean().default(true),
});

export const updateBatchSchema = z.object({
  name: nonEmptyText.max(120).optional(),
  scheduleText: z.string().trim().max(200).optional(),
  feePaise: z.number().int().min(0).optional(),
  active: z.boolean().optional(),
});

export const directAdmissionSchema = z.object({
  admissionNo: nonEmptyText.max(40),
  fullName: nonEmptyText.max(120),
  contact: contactPhoneSchema,
  batchId: uuidSchema,
  guardianName: z.string().trim().max(120).nullable().optional(),
  guardianContact: optionalContactPhoneSchema,
  admittedOn: isoDateSchema.optional(),
  feePaise: z.number().int().min(0).default(0),
  dueDate: isoDateSchema.optional(),
  feeLabel: nonEmptyText.max(80).default("Course Fee"),
});

export const updateStudentSchema = z.object({
  fullName: nonEmptyText.max(120).optional(),
  contact: contactPhoneSchema.optional(),
  guardianName: z.string().trim().max(120).nullable().optional(),
  guardianContact: optionalContactPhoneSchema,
  active: z.boolean().optional(),
});

export const attendanceStatusSchema = z.enum([
  "present",
  "absent",
  "late",
  "leave",
]);

export const saveAttendanceSchema = z.object({
  batchId: uuidSchema,
  attendanceDate: isoDateSchema,
  records: z
    .array(
      z.object({
        enrollmentId: uuidSchema,
        status: attendanceStatusSchema,
      })
    )
    .min(1, "At least one attendance record is required"),
});

export const paymentMethodSchema = z.enum([
  "cash",
  "upi",
  "bank_transfer",
  "card",
  "other",
]);

export const recordPaymentSchema = z.object({
  obligationId: uuidSchema,
  amountPaise: z.number().int().positive("Amount must be greater than zero"),
  method: paymentMethodSchema,
  reference: nonEmptyText.max(80),
  idempotencyKey: nonEmptyText.max(100),
});

export const voidPaymentSchema = z.object({
  reason: nonEmptyText.max(300),
});
