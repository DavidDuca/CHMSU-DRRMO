import { env } from '../../config/env';
import type { NotificationType, Severity } from '../../config/constants';
import { SAFETY_ADVISORY_DEFAULTS } from '../../config/constants';
import { EmailContent, formatDateTime } from '../email/templates';

export interface ReportCtx {
  id: string;
  referenceNumber: string;
  title: string;
  description: string;
  categoryName: string;
  buildingName: string;
  floorName: string;
  roomName: string;
  severity?: Severity | null;
  safetyAdvisory?: string | null;
  publishedAt?: Date | null;
  status: string;
}

export interface Built {
  subject: string;
  title: string;
  message: string;
  link: string;
  content: EmailContent;
}

const base = () => env.CLIENT_URL.replace(/\/$/, '');
export const links = {
  studentReport: (id: string) => `${base()}/student/reports/${id}`,
  hazard: (id: string) => `${base()}/student/hazards/${id}`,
  staffReport: (id: string) => `${base()}/admin/reports/${id}`,
  profile: () => `${base()}/student/profile`,
  dashboard: () => `${base()}/student`,
};

const where = (r: ReportCtx) => `${r.buildingName}, ${r.floorName}, ${r.roomName}`;
const sevLabel = (s?: Severity | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Unrated');

function reportDetails(r: ReportCtx): [string, string][] {
  return [
    ['Reference no.', r.referenceNumber],
    ['Hazard', r.title],
    ['Category', r.categoryName],
    ['Location', where(r)],
  ];
}

export interface BuildArgs {
  type: NotificationType;
  report?: ReportCtx;
  recipientName?: string;
  reason?: string;
  previousSeverity?: Severity | null;
  accountNote?: string;
}

/** Builds the in-app text and the email content for one notification. All free text is escaped at render time. */
export function buildNotification(a: BuildArgs): Built {
  const r = a.report;
  const greeting = a.recipientName ? `Hello, ${a.recipientName}` : undefined;
  const need = () => {
    if (!r) throw new Error(`Report context required for ${a.type}`);
    return r;
  };

  switch (a.type) {
    case 'report_submitted': {
      const x = need();
      return mk(`Report received: ${x.referenceNumber}`, 'Report submitted', `Your report "${x.title}" was received by DRRMO (${x.referenceNumber}).`, links.studentReport(x.id), {
        greeting, heading: 'We received your hazard report', intro: 'Thank you for helping keep the campus safe. Your report was submitted successfully and has been received by DRRMO. You will be notified as it is reviewed.',
        details: reportDetails(x), ctaLabel: 'Track your report', ctaUrl: links.studentReport(x.id),
      });
    }
    case 'report_under_review': {
      const x = need();
      return mk(`Under review: ${x.referenceNumber}`, 'Report under review', `DRRMO is now reviewing your report ${x.referenceNumber}.`, links.studentReport(x.id), {
        greeting, heading: 'Your report is under review', intro: 'A DRRMO officer has started reviewing your report. We will let you know the outcome.', details: reportDetails(x), ctaLabel: 'Track your report', ctaUrl: links.studentReport(x.id),
      });
    }
    case 'report_verified': {
      const x = need();
      return mk(`Verified: ${x.referenceNumber}`, 'Report verified', `Your report ${x.referenceNumber} was verified as a valid hazard.`, links.studentReport(x.id), {
        greeting, heading: 'Your report was verified', intro: 'DRRMO confirmed the hazard you reported. Thank you. Response actions will be coordinated and you will be notified of progress.', details: reportDetails(x), ctaLabel: 'Track your report', ctaUrl: links.studentReport(x.id),
      });
    }
    case 'report_rejected': {
      const x = need();
      return mk(`Report not accepted: ${x.referenceNumber}`, 'Report rejected', `Your report ${x.referenceNumber} was not accepted. Reason: ${a.reason}`, links.studentReport(x.id), {
        greeting, heading: 'Your report could not be accepted', intro: 'After review, DRRMO was unable to accept this report. If you believe this is a mistake, you may submit a new report with more details.', details: reportDetails(x),
        bodyTitle: 'Reason from DRRMO', body: a.reason, ctaLabel: 'View report', ctaUrl: links.studentReport(x.id),
      });
    }
    case 'info_requested': {
      const x = need();
      return mk(`Action needed: ${x.referenceNumber}`, 'More information needed', `DRRMO needs more information about report ${x.referenceNumber}: ${a.reason}`, links.studentReport(x.id), {
        greeting, heading: 'DRRMO needs more information', intro: 'Please provide the details below so your report can be reviewed.', details: reportDetails(x),
        bodyTitle: 'What DRRMO asked', body: a.reason, ctaLabel: 'Provide information', ctaUrl: links.studentReport(x.id),
      });
    }
    case 'severity_assigned': {
      const x = need();
      return mk(`Severity assigned: ${x.referenceNumber}`, 'Severity assigned', `Your report ${x.referenceNumber} was classified as ${sevLabel(x.severity)} severity.`, links.studentReport(x.id), {
        greeting, heading: 'Severity assigned to your report', intro: `DRRMO classified this hazard as ${sevLabel(x.severity)} severity.`, severity: x.severity ?? undefined, details: reportDetails(x), ctaLabel: 'Track your report', ctaUrl: links.studentReport(x.id),
      });
    }
    case 'severity_reclassified': {
      const x = need();
      return mk(`Severity updated: ${x.referenceNumber}`, 'Severity reclassified', `Severity for ${x.referenceNumber} changed from ${sevLabel(a.previousSeverity)} to ${sevLabel(x.severity)}.`, links.studentReport(x.id), {
        greeting, heading: 'Severity updated for your report', intro: `DRRMO changed the severity from ${sevLabel(a.previousSeverity)} to ${sevLabel(x.severity)}.`, severity: x.severity ?? undefined, details: reportDetails(x),
        ...(a.reason ? { bodyTitle: 'Reason', body: a.reason } : {}), ctaLabel: 'Track your report', ctaUrl: links.studentReport(x.id),
      });
    }
    case 'status_in_progress': {
      const x = need();
      return mk(`In progress: ${x.referenceNumber}`, 'Response in progress', `Work on your report ${x.referenceNumber} is now in progress.`, links.studentReport(x.id), {
        greeting, heading: 'Response is in progress', intro: 'DRRMO and the responsible unit are now working on the hazard you reported.', details: reportDetails(x), ctaLabel: 'Track your report', ctaUrl: links.studentReport(x.id),
      });
    }
    case 'status_resolved': {
      const x = need();
      return mk(`Resolved: ${x.referenceNumber}`, 'Hazard resolved', `The hazard in your report ${x.referenceNumber} was resolved.`, links.studentReport(x.id), {
        greeting, heading: 'The hazard has been resolved', intro: 'DRRMO marked the hazard you reported as resolved. Thank you for reporting it.', details: reportDetails(x),
        ...(a.reason ? { bodyTitle: 'Resolution notes', body: a.reason } : {}), ctaLabel: 'View report history', ctaUrl: links.studentReport(x.id),
      });
    }
    case 'report_closed': {
      const x = need();
      return mk(`Closed: ${x.referenceNumber}`, 'Report closed', `Your report ${x.referenceNumber} was closed.`, links.studentReport(x.id), {
        greeting, heading: 'Your report has been closed', intro: 'This report is now closed. You can still view its complete history at any time.', details: reportDetails(x), ctaLabel: 'View report history', ctaUrl: links.studentReport(x.id),
      });
    }
    case 'drrmo_new_report': {
      const x = need();
      return mk(`New hazard report: ${x.referenceNumber}`, 'New hazard report', `New report ${x.referenceNumber}: ${x.title}`, links.staffReport(x.id), {
        greeting, heading: 'A new hazard report needs review', intro: 'A student submitted a new hazard report.', details: [...reportDetails(x)], bodyTitle: 'Description', body: x.description, ctaLabel: 'Review report', ctaUrl: links.staffReport(x.id),
      });
    }
    case 'drrmo_info_provided': {
      const x = need();
      return mk(`Information provided: ${x.referenceNumber}`, 'Student provided information', `The reporter answered your information request for ${x.referenceNumber}.`, links.staffReport(x.id), {
        greeting, heading: 'Additional information received', intro: 'The reporter responded to your request. The report is ready for another look.', details: reportDetails(x), ctaLabel: 'Review report', ctaUrl: links.staffReport(x.id),
      });
    }
    case 'campus_hazard_alert': {
      const x = need();
      const advisory = x.safetyAdvisory || (x.severity ? SAFETY_ADVISORY_DEFAULTS[x.severity] : undefined);
      const published = x.publishedAt ? formatDateTime(x.publishedAt) : formatDateTime(new Date());
      return mk(`Campus hazard alert (${sevLabel(x.severity)}): ${x.title}`, `${sevLabel(x.severity)} hazard: ${x.title}`, `${x.title} - ${where(x)}. ${advisory ?? ''}`.trim(), links.hazard(x.id), {
        greeting, heading: x.title, intro: 'DRRMO verified a new hazard on campus. Please read the advisory below and take the necessary precautions.', severity: x.severity ?? undefined,
        details: [['Category', x.categoryName], ['Severity', sevLabel(x.severity)], ['Building', x.buildingName], ['Floor / room', `${x.floorName} / ${x.roomName}`], ['Verified & published', published]],
        bodyTitle: 'Description', body: x.description, advisory, ctaLabel: 'View hazard details', ctaUrl: links.hazard(x.id),
      });
    }
    case 'campus_severity_escalation': {
      const x = need();
      const advisory = x.safetyAdvisory || (x.severity ? SAFETY_ADVISORY_DEFAULTS[x.severity] : undefined);
      return mk(`Hazard escalated to ${sevLabel(x.severity)}: ${x.title}`, `Hazard escalated: ${x.title}`, `Severity increased from ${sevLabel(a.previousSeverity)} to ${sevLabel(x.severity)} at ${where(x)}.`, links.hazard(x.id), {
        greeting, heading: `Hazard escalated to ${sevLabel(x.severity)} severity`, intro: `DRRMO increased the severity of an active campus hazard from ${sevLabel(a.previousSeverity)} to ${sevLabel(x.severity)}.`, severity: x.severity ?? undefined,
        details: [['Hazard', x.title], ['Category', x.categoryName], ['Location', where(x)], ['Previous severity', sevLabel(a.previousSeverity)], ['New severity', sevLabel(x.severity)]],
        advisory, ctaLabel: 'View hazard details', ctaUrl: links.hazard(x.id),
      });
    }
    case 'campus_hazard_resolved': {
      const x = need();
      return mk(`Hazard resolved: ${x.title}`, `Hazard resolved: ${x.title}`, `The hazard at ${where(x)} has been resolved.`, links.hazard(x.id), {
        greeting, heading: 'A campus hazard has been resolved', intro: 'DRRMO reported that the following hazard is no longer active.', details: [['Hazard', x.title], ['Category', x.categoryName], ['Location', where(x)]], ctaLabel: 'View details', ctaUrl: links.hazard(x.id),
      });
    }
    case 'account_approved':
      return mk('Your account is approved', 'Account approved', 'Your Student ID was verified. You can now submit and track hazard reports.', links.dashboard(), {
        greeting, heading: 'Your account is approved', intro: 'Your Student ID was verified. You can now submit hazard reports, track their progress, and view verified campus hazards.', ctaLabel: 'Open the portal', ctaUrl: links.dashboard(),
      });
    case 'account_rejected':
      return mk('Student ID could not be verified', 'Verification declined', `Your Student ID could not be verified. ${a.accountNote ?? ''}`.trim(), links.profile(), {
        greeting, heading: 'We could not verify your Student ID', intro: 'An administrator reviewed your Student ID and could not verify it. You can correct it and submit again from your profile.',
        ...(a.accountNote ? { bodyTitle: 'Note from the administrator', body: a.accountNote } : {}), ctaLabel: 'Update my Student ID', ctaUrl: links.profile(),
      });
    default:
      throw new Error(`Unsupported notification type: ${a.type}`);
  }

  function mk(subject: string, title: string, message: string, link: string, content: EmailContent): Built {
    return { subject, title, message, link, content };
  }
}
