import 'reflect-metadata';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { DatabaseRuleErrorFilter } from './database-rule-error';
import { bootstrapAdminFromEnvironment } from './bootstrap-admin';
import { bootstrapPartnerAccessFromEnvironment } from './bootstrap-partner-access';

async function bootstrap() {
  const bootstrapResult = await bootstrapAdminFromEnvironment();
  if (bootstrapResult) console.log(`BBOS admin bootstrap ${bootstrapResult.created ? "created" : "verified"} for configured account.`);
  const partnerRecovery = await bootstrapPartnerAccessFromEnvironment();
  if (partnerRecovery) console.log(`BBOS partner access recovered for ${partnerRecovery.email}.`);
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  app.set('trust proxy', 1);
  app.useBodyParser('json', { limit: '2mb' });
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new DatabaseRuleErrorFilter(app.get(HttpAdapterHost).httpAdapter));
  const configuredOrigins = process.env.WEB_URL?.split(',').map((origin) => origin.trim()).filter(Boolean);
  app.enableCors({ origin: configuredOrigins?.length ? configuredOrigins : process.env.NODE_ENV === 'production' ? false : true, credentials: true });
  const port = Number.parseInt(process.env.PORT ?? '', 10) || 3001;
  const host = process.env.HOST?.trim() || '0.0.0.0';
  await app.listen(port, host);
  console.log(`BBOS API listening on ${host}:${port}`);
}

void bootstrap().catch((error: unknown) => {
  console.error('BBOS API failed to start', error);
  process.exitCode = 1;
});
