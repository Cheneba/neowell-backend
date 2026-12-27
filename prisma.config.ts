import 'dotenv/config';
import { defineConfig } from 'prisma/config';
import { resolveDatabaseUrl } from './src/config/database-url';

/** Migrations need a direct (non-pooled) connection. Empty when none is set, so `generate` still works. */
function databaseUrl() {
  try {
    return resolveDatabaseUrl(process.env, { direct: true }).url;
  } catch {
    return '';
  }
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Read directly (not via `env()`) so `prisma generate` works without a database,
    // e.g. during `npm ci` in the Docker build.
    url: databaseUrl(),
  },
});
