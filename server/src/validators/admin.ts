import { z } from 'zod';
import { ACCOUNT_STATUSES, ROLES, VERIFICATION_STATUSES } from '../config/constants';

export const verificationDecisionSchema = z
  .object({
    action: z.enum(['approve', 'reject']),
    note: z.string().trim().max(1000).optional(),
  })
  .refine((v) => v.action !== 'reject' || (v.note && v.note.length >= 3), {
    message: 'A reason is required when rejecting',
    path: ['note'],
  });

export const roleChangeSchema = z.object({
  role: z.enum(ROLES),
  canSubmitReports: z.boolean().optional(),
});

export const accountStatusSchema = z.object({
  // 'deleted' is not settable here: use DELETE /admin/users/:id
  accountStatus: z.enum(['active', 'suspended', 'deactivated']),
});

export const userListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  role: z.enum(ROLES).optional(),
  verificationStatus: z.enum(VERIFICATION_STATUSES).optional(),
  accountStatus: z.enum(ACCOUNT_STATUSES).optional(),
  page: z.string().optional(),
  limit: z.string().optional(),
});

export const rosterImportSchema = z.object({
  students: z
    .array(
      z.object({
        studentId: z.string().trim().min(4).max(20).regex(/^[A-Za-z0-9-]+$/).transform((v) => v.toUpperCase()),
        email: z.string().trim().email().optional(),
        fullName: z.string().trim().max(200).optional(),
        program: z.string().trim().max(100).optional(),
      }),
    )
    .min(1)
    .max(5000),
});
