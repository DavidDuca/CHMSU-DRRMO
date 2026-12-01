import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import pinoHttp from 'pino-http';
import { env, isTest } from './config/env';
import { logger } from './config/logger';
import { errorHandler, notFound } from './middleware/errorHandler';
import { csrfGuard } from './middleware/auth';
import authRoutes from './routes/auth.routes';
import adminRoutes from './routes/admin.routes';
import catalogRoutes from './routes/catalog.routes';
import drrmoRoutes from './routes/drrmo.routes';
import notificationRoutes from './routes/notifications.routes';
import analyticsRoutes from './routes/analytics.routes';
import { hazardsRouter, reportsRouter } from './routes/reports.routes';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // Render sits behind a proxy

  const allowedOrigins = new Set([env.CLIENT_URL.replace(/\/$/, ''), ...env.CORS_EXTRA_ORIGINS]);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, cb) {
        // Allow same-origin / server-to-server (no Origin header) and whitelisted origins only
        if (!origin || allowedOrigins.has(origin)) return cb(null, true);
        return cb(new Error('Origin not allowed by CORS'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-Requested-With'],
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  if (!isTest) app.use(pinoHttp({ logger }));

  app.use(
    rateLimit({
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      max: env.RATE_LIMIT_MAX,
      standardHeaders: true,
      legacyHeaders: false,
      skip: () => isTest,
    }),
  );

  app.get('/api/v1/health', (_req, res) => {
    res.json({ success: true, data: { status: 'ok', time: new Date().toISOString() } });
  });

  app.use('/api/v1', csrfGuard);
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/admin', adminRoutes);
  app.use('/api/v1/lookups', catalogRoutes);
  app.use('/api/v1/reports', reportsRouter);
  app.use('/api/v1/hazards', hazardsRouter);
  app.use('/api/v1/drrmo', drrmoRoutes);
  app.use('/api/v1/notifications', notificationRoutes);
  app.use('/api/v1/analytics', analyticsRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
