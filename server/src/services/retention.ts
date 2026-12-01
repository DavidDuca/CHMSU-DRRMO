import { logger } from '../config/logger';
import { HazardReport } from '../models/HazardReport';
import { ResponseAction } from '../models/History';
import { logAudit } from './audit';
import { getStorage } from './storage';

export interface PurgeOptions {
  /** Delete photos of reports that were closed (or rejected) more than this many days ago. */
  olderThanDays: number;
  /** Report what would be deleted without touching storage or the database. */
  dryRun: boolean;
  now?: Date;
}

export interface PurgeResult {
  cutoff: Date;
  reportsAffected: number;
  imagesFound: number;
  imagesDeleted: number;
  imagesFailed: number;
  dryRun: boolean;
}

/**
 * Retention policy for photographs. Only CLOSED reports are touched (rejected reports are stored as closed),
 * so evidence for active hazards is never removed. The report record, history and audit trail are kept;
 * only the image files are deleted from storage, and each deleted image is stamped `purgedAt`.
 * A failed deletion is left unmarked so the next run retries it.
 */
export async function purgeExpiredImages(opts: PurgeOptions): Promise<PurgeResult> {
  const now = opts.now ?? new Date();
  const cutoff = new Date(now.getTime() - opts.olderThanDays * 24 * 60 * 60 * 1000);
  const result: PurgeResult = { cutoff, reportsAffected: 0, imagesFound: 0, imagesDeleted: 0, imagesFailed: 0, dryRun: opts.dryRun };

  const unpurgedPhoto = { photos: { $elemMatch: { purgedAt: { $exists: false } } } };
  const closedBefore = { status: 'closed', closedAt: { $lt: cutoff } };
  const withEvidence = await ResponseAction.find({ evidence: { $elemMatch: { purgedAt: { $exists: false } } } }).select('reportId').lean();
  const evidenceReportIds = [...new Set(withEvidence.map((a) => String(a.reportId)))];

  const cursor = HazardReport.find({ ...closedBefore, $or: [unpurgedPhoto, { _id: { $in: evidenceReportIds } }] }).select('referenceNumber photos').cursor();

  for await (const report of cursor) {
    const photoIds = report.photos.filter((p) => !p.purgedAt).map((p) => p.publicId);
    const actions = await ResponseAction.find({ reportId: report._id, evidence: { $elemMatch: { purgedAt: { $exists: false } } } });
    const evidenceIds = actions.flatMap((a) => a.evidence.filter((e) => !e.purgedAt && e.publicId).map((e) => e.publicId as string));
    const ids = [...photoIds, ...evidenceIds];
    if (ids.length === 0) continue;

    result.reportsAffected += 1;
    result.imagesFound += ids.length;
    if (opts.dryRun) continue;

    const outcome = await getStorage().destroy(ids);
    const failed = new Set(outcome && 'failed' in outcome ? outcome.failed : []);
    const deleted = ids.filter((id) => !failed.has(id));
    result.imagesDeleted += deleted.length;
    result.imagesFailed += failed.size;

    if (deleted.length > 0) {
      await HazardReport.updateOne({ _id: report._id }, { $set: { 'photos.$[p].purgedAt': now } }, { arrayFilters: [{ 'p.publicId': { $in: deleted } }] });
      for (const a of actions) {
        await ResponseAction.updateOne({ _id: a._id }, { $set: { 'evidence.$[e].purgedAt': now } }, { arrayFilters: [{ 'e.publicId': { $in: deleted } }] });
      }
      await logAudit(null, {
        action: 'retention.images_purged', entityType: 'HazardReport', entityId: String(report._id),
        summary: `${report.referenceNumber}: ${deleted.length} image(s) deleted under the ${opts.olderThanDays}-day retention policy`,
        metadata: { deleted: deleted.length, failed: failed.size },
      }, { email: 'system@retention', role: 'system' });
    }
  }
  logger.info(result, 'Image retention run finished');
  return result;
}
