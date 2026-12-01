import { AuthorizedStudent } from '../../models/AuthorizedStudent';

export interface RosterResult {
  configured: boolean;
  matched: boolean;
  reason?: string;
}

/**
 * Compares a submitted Student ID with the optional authorized roster.
 * - Roster empty            -> not configured (account stays pending for admin approval)
 * - Roster has a match      -> matched (auto-verify); if the roster entry lists an email it must match too
 * - Roster configured, none -> not matched (stays pending with a note for admin review)
 */
export async function evaluateRoster(studentId: string, email: string): Promise<RosterResult> {
  const configured = (await AuthorizedStudent.exists({ active: true })) !== null;
  if (!configured) return { configured: false, matched: false };

  const entry = await AuthorizedStudent.findOne({ studentId, active: true });
  if (!entry) return { configured: true, matched: false, reason: 'Student ID not found on the authorized roster' };
  if (entry.email && entry.email.toLowerCase() !== email.toLowerCase()) {
    return { configured: true, matched: false, reason: 'Google email does not match the roster entry for this Student ID' };
  }
  return { configured: true, matched: true };
}
