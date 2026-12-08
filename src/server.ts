import http from 'node:http';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import {
  ensureDemoReviews,
  ensureSpaceCoordinates,
  seedIfEmpty,
} from './modules/seed/seed.service.js';

async function bootstrap(): Promise<void> {
  await connectDatabase();
  await seedIfEmpty();
  await ensureSpaceCoordinates();
  await ensureDemoReviews();

  const app = createApp();
  const server = http.createServer(app);

  server.listen(env.PORT, () => {
    console.log(
      `[server] ${env.NODE_ENV} server listening on port ${env.PORT} (${env.API_PREFIX})`,
    );
  });

  const shutdown = async (signal: string) => {
    console.log(`[server] Received ${signal}. Shutting down gracefully...`);

    server.close(async (closeError) => {
      if (closeError) {
        console.error('[server] Error while closing HTTP server:', closeError);
      }

      try {
        await disconnectDatabase();
        console.log('[server] Shutdown complete');
        process.exit(0);
      } catch (error) {
        console.error('[server] Error during database disconnect:', error);
        process.exit(1);
      }
    });
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

bootstrap().catch((error: unknown) => {
  console.error('[server] Failed to start:', error);
  process.exit(1);
});
