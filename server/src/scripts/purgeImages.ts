import { connectDb, disconnectDb } from '../config/db';
import { env } from '../config/env';
import { purgeExpiredImages } from '../services/retention';

/**
 * Usage:
 *   npm run purge-images --workspace server -- --days 730            (dry run: lists what would be deleted)
 *   npm run purge-images --workspace server -- --days 730 --apply    (actually deletes the image files)
 * --days defaults to IMAGE_RETENTION_DAYS. Only photos of reports closed longer ago than that are affected.
 */
async function main() {
  const args = process.argv.slice(2);
  const i = args.indexOf('--days');
  const days = i >= 0 ? Number(args[i + 1]) : env.IMAGE_RETENTION_DAYS;
  const apply = args.includes('--apply');
  if (!days || !Number.isFinite(days) || days < 1) throw new Error('Provide --days <number> or set IMAGE_RETENTION_DAYS.');

  await connectDb();
  const r = await purgeExpiredImages({ olderThanDays: days, dryRun: !apply });
   
  console.log(`${apply ? 'APPLIED' : 'DRY RUN'}: cutoff ${r.cutoff.toISOString()} | reports ${r.reportsAffected} | images found ${r.imagesFound} | deleted ${r.imagesDeleted} | failed ${r.imagesFailed}`);
  if (!apply && r.imagesFound > 0) console.log('Re-run with --apply to delete these images.');  
  await disconnectDb();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
