import { ConsoleLogger, INestApplication, Logger, LoggerService } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { waitUntil } from '@vercel/functions';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { FileLogger } from './common/file-logger';
import { StorageLogger } from './common/storage-logger';
import { Env } from './config/env';
import { PrismaService } from './prisma/prisma.service';
import { setupApp } from './setup-app';
import { StorageService } from './storage/storage.service';

/**
 * Where log lines go besides the console (LOG_DRIVER; `storage` is the default on Vercel):
 * - `file`: app.log and app.copy.log in LOG_DIR. Needs a writable disk.
 * - `storage`: batched objects under `logs/` in R2, plus a copy of each batch in the LogBatch table.
 * - `console`: nothing else.
 */
function createLogger(app: INestApplication, config: ConfigService<Env, true>): LoggerService {
  const driver =
    config.get('LOG_DRIVER', { infer: true }) ??
    (config.get('VERCEL', { infer: true }) ? 'storage' : 'file');
  if (driver === 'storage') {
    const prisma = app.get(PrismaService);
    return new StorageLogger(app.get(StorageService), (b) => prisma.logBatch.create({ data: b }));
  }
  const dir = config.get('LOG_DIR', { infer: true });
  if (driver === 'console' || !dir) return new ConsoleLogger();
  try {
    return new FileLogger(dir);
  } catch (err) {
    const logger = new ConsoleLogger();
    logger.warn(`File logging disabled, cannot write to "${dir}": ${(err as Error).message}`);
    return logger;
  }
}

async function bootstrap() {
  // rawBody: webhook signatures are computed over the exact bytes received.
  const app = await NestFactory.create(AppModule, { rawBody: true, bufferLogs: true });
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const logger = createLogger(app, config);
  app.useLogger(logger);
  if (logger instanceof StorageLogger) {
    // A serverless function may be frozen once it has answered: ship the log lines before that.
    app.use((_req: unknown, res: { on(e: string, f: () => void): void }, next: () => void) => {
      res.on('finish', () => {
        const done = logger.flush();
        if (process.env.VERCEL) waitUntil(done);
      });
      next();
    });
    process.once('beforeExit', () => void logger.close());
  }
  setupApp(app);

  if (config.get('NODE_ENV', { infer: true }) !== 'production') {
    const doc = new DocumentBuilder()
      .setTitle('NeoWell API')
      .setDescription('Newborn home monitoring, danger-sign triage, referral and teleconsultation.')
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();
    // Serverless bundles do not ship swagger-ui-dist's static files, so load them from a CDN there.
    const cdn = 'https://cdn.jsdelivr.net/npm/swagger-ui-dist@5';
    SwaggerModule.setup(
      'docs',
      app,
      SwaggerModule.createDocument(app, doc),
      process.env.VERCEL
        ? {
            customCssUrl: `${cdn}/swagger-ui.css`,
            customJs: [`${cdn}/swagger-ui-bundle.js`, `${cdn}/swagger-ui-standalone-preset.js`],
          }
        : undefined,
    );
  }

  const port = config.get('PORT', { infer: true });
  await app.listen(port);
  Logger.log(`NeoWell API listening on :${port}`, 'Bootstrap');
}

void bootstrap();
