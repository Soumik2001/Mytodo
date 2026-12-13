import { NestFactory } from '@nestjs/core';

// Must run before AppModule is imported, because Db reads the DB_* settings when it is created.
try {
  process.loadEnvFile();
} catch {
  // No .env file: the settings come from the real environment.
}

const { AppModule } = await import('./app.module.js');
const { allowOrigin } = await import('./origin.js');
const app = await NestFactory.create(AppModule);
// Uploads and file downloads come straight from the browser (not through the web app's proxy,
// which cannot carry large files), so the browser needs permission to send the sign-in cookie.
app.enableCors({ origin: allowOrigin, credentials: true });
await app.listen(process.env.PORT ?? 4000);
