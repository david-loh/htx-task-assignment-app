import { createApp } from './app.js';
import { sql } from './config/db.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { startGenerationWorker } from './services/generationWorker.js';

const DB_SHUTDOWN_TIMEOUT_SECONDS = 5;

async function startServer(): Promise<void> {
  try {
    await sql`SELECT 1`;
    logger.info('Database connection verified');

    const app = createApp();
    const stopWorker = startGenerationWorker();
    const server = app.listen(env.PORT, () => {
      logger.info(`Server listening on port ${env.PORT}`);
    });

    const shutdown = (signal: string): void => {
      logger.info({ signal }, 'Shutting down gracefully');
      stopWorker();
      server.close(() => {
        void sql.end({ timeout: DB_SHUTDOWN_TIMEOUT_SECONDS }).then(() => {
          logger.info('Database connection closed');
          process.exit(0);
        });
      });
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (err) {
    logger.fatal({ err }, 'Failed to start server');
    process.exit(1);
  }
}

void startServer();
