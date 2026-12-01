import { z } from 'zod';

export const googleLoginSchema = z.object({
  credential: z.string().min(20, 'Missing Google credential').max(8192),
});

/** Accepts letters, digits and hyphens; normalized to upper case. Length is intentionally generic (format is institution-specific). */
export const studentIdSchema = z.object({
  studentId: z
    .string()
    .trim()
    .min(4, 'Student ID is too short')
    .max(20, 'Student ID is too long')
    .regex(/^[A-Za-z0-9-]+$/, 'Student ID may only contain letters, numbers, and hyphens')
    .transform((v) => v.toUpperCase()),
});
