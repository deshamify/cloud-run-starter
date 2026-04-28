import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { auth } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import { requestContext } from './middleware/requestContext.js';
import { rootRouter } from './routes/index.js';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', true);

  app.use(requestContext);
  app.use(auth);
  app.use(helmet());

  const corsOrigins =
    config.NODE_ENV === 'development' && config.CORS_ORIGINS.length === 0
      ? '*'
      : config.CORS_ORIGINS;
  app.use(cors({ origin: corsOrigins, credentials: false }));

  app.use(express.json({ limit: '1mb' }));

  app.use(rootRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
