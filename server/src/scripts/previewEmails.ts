import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildNotification, ReportCtx } from '../services/notifications/content';
import { renderEmail } from '../services/email/templates';

/** Writes sample emails to ../docs/email-previews so the designs can be opened in a browser. Sample data only. */
const sample: ReportCtx = {
  id: '000000000000000000000001', referenceNumber: 'HZ-2026-000123', title: 'Exposed wiring near the entrance',
  description: 'Several wires are exposed beside the door frame and sparks were seen when the door was opened.',
  categoryName: 'Electrical Hazard', buildingName: 'Building 1 (Placeholder)', floorName: '2nd Floor', roomName: 'Room 201 (Placeholder)',
  severity: 'high', safetyAdvisory: null, publishedAt: new Date(), status: 'verified',
};
const out = join(__dirname, '../../../docs/email-previews');
mkdirSync(out, { recursive: true });
const cases = [
  ['campus-hazard-alert', buildNotification({ type: 'campus_hazard_alert', report: sample, recipientName: 'Juan Dela Cruz' })],
  ['campus-severity-escalation', buildNotification({ type: 'campus_severity_escalation', report: { ...sample, severity: 'critical' }, previousSeverity: 'moderate', recipientName: 'Juan Dela Cruz' })],
  ['report-submitted', buildNotification({ type: 'report_submitted', report: sample, recipientName: 'Juan Dela Cruz' })],
  ['info-requested', buildNotification({ type: 'info_requested', report: sample, reason: 'Please upload a closer photo of the wiring.', recipientName: 'Juan Dela Cruz' })],
  ['drrmo-new-report', buildNotification({ type: 'drrmo_new_report', report: sample, recipientName: 'DRRMO Officer' })],
] as const;
for (const [name, b] of cases) writeFileSync(join(out, `${name}.html`), renderEmail(b.content, b.subject).html);
 
console.log(`Wrote ${cases.length} previews to ${out}`);
