// End-to-end test harness (NOT part of the product). Runs the real API + MongoDB + email worker,
// replaces image storage with an in-memory fake (photos become data URIs) and creates ready-made sessions
// so the browser test does not need real Google sign-in.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const SRC = resolve(__dirname, '../server/src');
const WORK = process.env.E2E_WORK ?? '/tmp/chmsu-e2e';

async function main() {
  const { createApp } = await import(`${SRC}/app`);
  const { connectDb } = await import(`${SRC}/config/db`);
  const { User } = await import(`${SRC}/models`);
  const { signSession } = await import(`${SRC}/services/auth/session`);
  const { setStorage } = await import(`${SRC}/services/storage`);
  const { registerNotificationSubscribers } = await import(`${SRC}/services/notifications/subscribers`);
  const { startWorker } = await import(`${SRC}/jobs/notificationWorker`);

  await connectDb();
  setStorage({
    upload: async (buf: Buffer) => ({ url: `data:image/png;base64,${buf.toString('base64')}`, publicId: `e2e/${Math.random()}`, width: 640, height: 480, format: 'png', bytes: buf.length }),
    destroy: async () => undefined,
  });
  registerNotificationSubscribers();
  startWorker();

  const mk = (n: string, role: string, extra = {}) => User.create({ googleId: `g-${n}`, fullName: n, email: `${n.toLowerCase().replace(/ /g, '.')}@example.com`, role, verificationStatus: 'verified', ...extra });
  const ana = await mk('Ana Reyes', 'student', { studentId: '2023-0001' });
  const ben = await mk('Ben Santos', 'student', { verificationStatus: 'pending' });
  let n = 2000;
  for (const name of ['Carla Mendoza', 'Dino Cruz', 'Ella Ramos']) await mk(name, 'student', { studentId: `2023-${n++}` });
  await mk('Fay Lim', 'student', { studentId: '2023-9999', verificationStatus: 'pending' });
  const dora = await mk('Dora Villanueva', 'drrmo');
  const ada = await mk('Ada Lopez', 'admin');

  const cookies: Record<string, string> = {};
  for (const [k, u] of Object.entries({ ana, ben, dora, ada })) cookies[k] = signSession(String((u as { _id: unknown })._id));
  mkdirSync(WORK, { recursive: true });
  writeFileSync(join(WORK, 'cookies.json'), JSON.stringify(cookies));

  createApp().listen(4000, () => console.log('E2E API ready'));
}
main().catch((e) => { console.error(e); process.exit(1); });
