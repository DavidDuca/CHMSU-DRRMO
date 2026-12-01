import type { Request } from 'express';
import { AuditLog } from '../models/AuditLog';
import { logger } from '../config/logger';

interface AuditInput {
  action: string;
  entityType: string;
  entityId?: string;
  summary?: string;
  metadata?: Record<string, unknown>;
}

/** Records an audit entry. Never throws: auditing must not break the request. */
export async function logAudit(req: Request | null, input: AuditInput, actorOverride?: { id?: unknown; email?: string; role?: string }) {
  try {
    const actor = actorOverride ?? (req?.user ? { id: req.user._id, email: req.user.email, role: req.user.role } : undefined);
    await AuditLog.create({
      actorId: actor?.id,
      actorEmail: actor?.email,
      actorRole: actor?.role,
      ...input,
      ip: req?.ip,
      userAgent: req?.get('user-agent')?.slice(0, 300),
    });
  } catch (err) {
    logger.error({ err }, 'Failed to write audit log');
  }
}
