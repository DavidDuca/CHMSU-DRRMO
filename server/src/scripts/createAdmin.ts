import { connectDb, disconnectDb } from '../config/db';
import { promoteToAdmin } from '../services/adminBootstrap';

/** Usage: npm run create-admin --workspace server -- someone@example.com */
async function main() {
  const email = process.argv[2];
  if (!email) throw new Error('Usage: npm run create-admin --workspace server -- <email>');
  await connectDb();
  const r = await promoteToAdmin(email);
  await disconnectDb();
  if (!r.ok) throw new Error(r.reason);
   
  console.log(r.alreadyAdmin ? `${r.email} is already an active administrator.` : `${r.email} is now a System Administrator.`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
