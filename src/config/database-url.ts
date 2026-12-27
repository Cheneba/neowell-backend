/**
 * Picks the Postgres connection string from the environment.
 *
 * Hosted databases hand out their own variable names (the Vercel integration here prefixes them
 * with `NEOWELL_`), so the first variable that holds a usable URL wins and `DATABASE_URL` is the
 * fallback, which is what a local `.env` sets. The order can be overridden with
 * `DATABASE_URL_SOURCES` (comma-separated variable names) to connect any other provider
 * without a code change.
 *
 * Two lists exist because pooled URLs (PgBouncer) suit serverless request handlers but break
 * migrations, which need a direct connection.
 */
export const RUNTIME_SOURCES = [
  'NEOWELL_DATABASE_URL_POOLED',
  'NEOWELL_DATABASE_URL',
  'NEOWELL_POSTGRES_URL',
  'DATABASE_URL',
] as const;

export const DIRECT_SOURCES = [
  'NEOWELL_DATABASE_URL',
  'NEOWELL_POSTGRES_URL',
  'DATABASE_URL',
] as const;

export interface ResolvedDatabaseUrl {
  url: string;
  /** Name of the variable the URL came from (never its value). */
  source: string;
}

type Raw = Record<string, unknown>;

const isPostgresUrl = (v: string) => /^postgres(ql)?:\/\//i.test(v);

export function resolveDatabaseUrl(
  raw: Raw,
  { direct = false }: { direct?: boolean } = {},
): ResolvedDatabaseUrl {
  const custom = String(raw.DATABASE_URL_SOURCES ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const names: readonly string[] = custom.length
    ? custom
    : direct
      ? DIRECT_SOURCES
      : RUNTIME_SOURCES;

  const skipped: string[] = [];
  for (const name of names) {
    const value = typeof raw[name] === 'string' ? (raw[name] as string).trim() : '';
    if (!value) continue;
    if (isPostgresUrl(value)) return { url: value, source: name };
    // e.g. prisma+postgres:// (Accelerate) cannot be used with the pg driver.
    skipped.push(`${name} (not a postgres:// URL)`);
  }
  throw new Error(
    `No database URL found. Set one of: ${names.join(', ')}.` +
      (skipped.length ? ` Skipped: ${skipped.join(', ')}.` : ''),
  );
}
