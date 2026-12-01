import { connectDb, disconnectDb } from '../config/db';
import { anonymizeUser } from '../services/privacy';

/**
 * Usage: npm run anonymize-user --workspace server -- person@example.com --confirm
 * Without --confirm nothing is changed. This cannot be undone.
 */
async function main() {
  const [email, flag] = process.argv.slice(2);
  if (!email) throw new Error('Usage: npm run anonymize-user --workspace server -- <email> --confirm');
  if (flag !== '--confirm') {
     
    console.log(`DRY RUN: would permanently remove the name, email, Google id, picture, Student ID and notifications of ${email}. Re-run with --confirm to do it.`);
    return;
  }
  await connectDb();
  const r = await anonymizeUser(email);
  await disconnectDb();
  if (!r.ok) throw new Error(r.reason);
   
  console.log(`Done. Account ${r.id} anonymized and deactivated; ${r.notificationsDeleted} notification(s) deleted.`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
