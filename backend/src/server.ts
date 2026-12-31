import http from 'http';
import { env } from './config/env';
import { connectDatabase, disconnectDatabase } from './config/db';
import { ensureMasterAdminSeeded } from './scripts/seedMasterAdmin';
import { createApp } from './app';
import { initSocketServer } from './sockets';

async function bootstrap() {
  await connectDatabase();
  await ensureMasterAdminSeeded();

  const app = createApp();
  const httpServer = http.createServer(app);
  initSocketServer(httpServer);

  httpServer.listen(env.PORT, () => {
    console.log(`[GEQ Academy API] Running on port ${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = async (signal: string) => {
    console.log(`[GEQ Academy API] Received ${signal}, shutting down...`);
    httpServer.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[Fatal Startup Error]', err);
  process.exit(1);
});
