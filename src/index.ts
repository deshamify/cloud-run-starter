import { createApp } from './app.js';
import { config, isRunningOnCloudRun } from './config.js';
import { logger } from './logger.js';

async function loadDotenvIfLocal(): Promise<void> {
  if (isRunningOnCloudRun()) return;
  const dotenv = await import('dotenv');
  dotenv.config();
}

async function main(): Promise<void> {
  await loadDotenvIfLocal();

  const app = createApp();
  const server = app.listen(config.PORT, () => {
    logger.event('server.started', {
      port: config.PORT,
      node_env: config.NODE_ENV,
      log_level: config.LOG_LEVEL,
    });
  });

  const shutdown = (signal: NodeJS.Signals): void => {
    logger.event('server.shutdown.start', { signal });
    const timer = setTimeout(() => {
      logger.event('server.shutdown.forced', { signal });
      process.exit(1);
    }, 10_000);
    timer.unref();

    server.close((err) => {
      if (err) {
        logger.error({ err }, 'server.shutdown.error');
        process.exit(1);
      }
      logger.event('server.shutdown.done', { signal });
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.fatal({ err }, 'server.fatal');
  process.exit(1);
});
