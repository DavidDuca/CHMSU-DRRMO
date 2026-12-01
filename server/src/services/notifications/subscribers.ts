import { Setting } from '../../models/Setting';
import { logger } from '../../config/logger';
import type { Severity } from '../../config/constants';
import { DomainEvent, onDomainEvent } from '../events';
import { buildNotification } from './content';
import { enqueueCampusAlert, enqueueNotifications, getStaffRecipients, loadReportCtx } from './service';

async function escalationOnly(): Promise<boolean> {
  const s = await Setting.findOne({ key: 'alerts.escalationOnly' }).lean();
  return s ? s.value !== false : true;
}

/**
 * Notification rules. Individual notices carry the event timestamp in their dedupe key (each distinct
 * action is notified once). Campus-wide alerts are deduplicated per report so republishing never re-spams.
 */
export async function handleDomainEvent(e: DomainEvent): Promise<void> {
  const loaded = await loadReportCtx(e.reportId);
  if (!loaded) return;
  const { ctx, reporter } = loaded;
  const at = e.at.getTime();
  const key = (type: string) => `${type}:${e.reportId}:${reporter.id}:${at}`;
  const toReporter = (type: Parameters<typeof buildNotification>[0]['type'], extra: Partial<Parameters<typeof buildNotification>[0]> = {}) =>
    enqueueNotifications([{ recipient: reporter, type, reportId: e.reportId, dedupeKey: key(type), built: buildNotification({ type, report: ctx, recipientName: reporter.name, ...extra }) }]);

  switch (e.name) {
    case 'report.submitted': {
      await toReporter('report_submitted');
      const staff = (await getStaffRecipients()).filter((s) => s.id !== reporter.id);
      await enqueueNotifications(
        staff.map((s) => ({ recipient: s, type: 'drrmo_new_report' as const, reportId: e.reportId, dedupeKey: `drrmo_new_report:${e.reportId}:${s.id}`, built: buildNotification({ type: 'drrmo_new_report', report: ctx, recipientName: s.name }) })),
      );
      break;
    }
    case 'report.under_review': await toReporter('report_under_review'); break;
    case 'report.verified': await toReporter('report_verified'); break;
    case 'report.rejected': await toReporter('report_rejected', { reason: String(e.data.reason ?? '') }); break;
    case 'report.info_requested': await toReporter('info_requested', { reason: String(e.data.reason ?? '') }); break;
    case 'report.info_provided': {
      const staff = await getStaffRecipients();
      await enqueueNotifications(
        staff.map((s) => ({ recipient: s, type: 'drrmo_info_provided' as const, reportId: e.reportId, dedupeKey: `drrmo_info_provided:${e.reportId}:${s.id}:${at}`, built: buildNotification({ type: 'drrmo_info_provided', report: ctx, recipientName: s.name }) })),
      );
      break;
    }
    case 'report.severity_changed': {
      const previous = (e.data.previous as Severity | null) ?? null;
      const reclassified = e.data.reclassified === true;
      await toReporter(reclassified ? 'severity_reclassified' : 'severity_assigned', { previousSeverity: previous });
      // Published hazards: tell the campus only about escalations (or any change if the admin turned escalationOnly off)
      if (e.data.published === true && ctx.severity && reclassified && (e.data.escalated === true || !(await escalationOnly()))) {
        await enqueueCampusAlert({
          type: 'campus_severity_escalation', ctx, previousSeverity: previous,
          keyPrefix: `campus_severity_escalation:${e.reportId}:${ctx.severity}`, campaignId: `campus_severity_escalation:${e.reportId}:${ctx.severity}`,
        });
      }
      break;
    }
    case 'report.status_changed': {
      const status = String(e.data.status);
      if (status === 'in_progress') await toReporter('status_in_progress');
      else if (status === 'resolved') {
        await toReporter('status_resolved');
        if (ctx.severity && (await isPublished(e.reportId))) {
          await enqueueCampusAlert({ type: 'campus_hazard_resolved', ctx, keyPrefix: `campus_hazard_resolved:${e.reportId}`, campaignId: `campus_hazard_resolved:${e.reportId}` });
        }
      } else if (status === 'closed') await toReporter('report_closed');
      break;
    }
    case 'hazard.published':
      await enqueueCampusAlert({ type: 'campus_hazard_alert', ctx, keyPrefix: `campus_hazard_alert:${e.reportId}`, campaignId: `campus_hazard_alert:${e.reportId}` });
      break;
    case 'hazard.withdrawn':
      break; // no email on withdrawal by design
  }
}

async function isPublished(reportId: string): Promise<boolean> {
  const { HazardReport } = await import('../../models/HazardReport');
  return (await HazardReport.exists({ _id: reportId, publicationStatus: 'published' })) !== null;
}

let registered = false;
/** Registers the notification rules once. Call from the web process (where workflow events are emitted). */
export function registerNotificationSubscribers() {
  if (registered) return;
  registered = true;
  onDomainEvent(async (e) => {
    try {
      await handleDomainEvent(e);
    } catch (err) {
      logger.error({ err, event: e.name, reportId: e.reportId }, 'Failed to queue notifications');
      throw err;
    }
  });
}
