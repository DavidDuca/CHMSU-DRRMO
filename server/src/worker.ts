import { connectDb, disconnectDb } from './config/db';
import { env } from './config/env';
import { logger } from './config/logger';
import { startWorker } from './jobs/notificationWorker';
import { getEmailProvider } from './services/email/provider';

/** Dedicated background worker entry (Render "Background Worker"): sends queued notification emails. */
async function main() {
  getEmailProvider(); // fail fast on missing email configuration
  await connectDb();
  const worker = startWorker();
  logger.info({ provider: env.EMAIL_PROVIDER }, 'Dedicated notification worker running');
  const shutdown = async (signal: string) => {
    logger.info(`${signal} received, stopping worker`);
    await worker.stop();
    await disconnectDb();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}
main().catch((err) => {
  logger.error({ err }, 'Worker failed to start');
  process.exit(1);
});
