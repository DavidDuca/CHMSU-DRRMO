import { createApp } from './app';
import { connectDb } from './config/db';
import { env } from './config/env';
import { logger } from './config/logger';
import { startWorker } from './jobs/notificationWorker';
import { getEmailProvider } from './services/email/provider';
import { drainDomainEvents } from './services/events';
import { registerNotificationSubscribers } from './services/notifications/subscribers';

async function main() {
  getEmailProvider(); // fail fast if the email provider is misconfigured
  await connectDb();
  registerNotificationSubscribers();
  const worker = env.RUN_WORKER_IN_PROCESS ? startWorker() : null;
  const app = createApp();
  const server = app.listen(env.PORT, () => logger.info(`API listening on port ${env.PORT}`));

  const shutdown = (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    server.close(() => {
      void (async () => {
        await drainDomainEvents();
        await worker?.stop();
        process.exit(0);
      })();
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.error({ err }, 'Failed to start server');
  process.exit(1);
});
