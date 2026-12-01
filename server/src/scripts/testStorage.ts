import { env } from '../config/env';
import { getStorage } from '../services/storage';

/** Deployment self-test: uploads a tiny image to Cloudinary, prints its URL, then deletes it. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
async function main() {
  const img = await getStorage().upload(PNG, { folder: `${env.CLOUDINARY_FOLDER}/selftest` });
   
  console.log(`Upload OK: ${img.url}`);
  const out = await getStorage().destroy([img.publicId]);
  const failed = out && 'failed' in out ? out.failed : [];
   
  console.log(failed.length ? `Delete FAILED for ${failed.join(', ')}` : 'Delete OK: storage upload and deletion both work.');
  process.exit(failed.length ? 1 : 0);
}
main().catch((e) => { console.error(`Storage test failed: ${e.message}`); process.exit(1); });
