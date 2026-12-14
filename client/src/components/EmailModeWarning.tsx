import { useQuery } from '@tanstack/react-query';
import { MailWarning } from 'lucide-react';
import { staffApi } from '../services/endpoints';

/**
 * Shown to DRRMO/admin when the server is in "console" email mode, so nobody wonders why no email arrives:
 * in that mode emails are only written to the server log and are never delivered.
 */
export function EmailModeWarning() {
  const q = useQuery({ queryKey: ['delivery-summary'], queryFn: staffApi.deliverySummary, staleTime: 60_000 });
  if (q.data?.emailProvider !== 'console') return null;
  return (
    <div role="alert" className="mb-5 flex gap-3 rounded-2xl border border-accent-orange/50 bg-orange-50/95 p-4 text-sm text-orange-950 shadow-glass">
      <MailWarning className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      <div>
        <p className="font-semibold">Emails are NOT being delivered</p>
        <p className="mt-0.5 leading-relaxed">The server is running in log-only email mode, so students and staff receive no email notifications (in-app notifications still work). To turn email on, configure Resend or SMTP as described in the deployment guide, or use <code className="rounded bg-white/70 px-1">EMAIL_PROVIDER=gmail-api</code> with a dedicated sender mailbox and its OAuth credentials. Gmail API is intended for small demos; Testing-mode tokens expire after 7 days and daily sending limits apply.</p>
      </div>
    </div>
  );
}
