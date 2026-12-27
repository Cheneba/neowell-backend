import { resolveDatabaseUrl } from './database-url';

const pg = (h: string) => `postgresql://u:p@${h}/db`;

describe('resolveDatabaseUrl', () => {
  it('prefers the pooled Vercel URL at runtime and falls back to DATABASE_URL', () => {
    const env = {
      NEOWELL_DATABASE_URL_POOLED: pg('pooled'),
      NEOWELL_DATABASE_URL: pg('direct'),
      DATABASE_URL: pg('local'),
    };
    expect(resolveDatabaseUrl(env)).toEqual({
      url: pg('pooled'),
      source: 'NEOWELL_DATABASE_URL_POOLED',
    });
    expect(resolveDatabaseUrl({ DATABASE_URL: pg('local') }).source).toBe('DATABASE_URL');
  });
  it('uses a direct (non-pooled) URL for migrations', () => {
    const env = { NEOWELL_DATABASE_URL_POOLED: pg('pooled'), NEOWELL_POSTGRES_URL: pg('direct') };
    expect(resolveDatabaseUrl(env, { direct: true }).source).toBe('NEOWELL_POSTGRES_URL');
  });
  it('skips empty values and non-postgres schemes', () => {
    const env = {
      NEOWELL_DATABASE_URL_POOLED: '',
      NEOWELL_DATABASE_URL: 'prisma+postgres://accelerate.prisma-data.net/?api_key=x',
      DATABASE_URL: pg('local'),
    };
    expect(resolveDatabaseUrl(env).source).toBe('DATABASE_URL');
  });
  it('honours DATABASE_URL_SOURCES for any other provider', () => {
    const env = {
      DATABASE_URL_SOURCES: 'MY_NEON_URL, DATABASE_URL',
      MY_NEON_URL: pg('neon'),
      DATABASE_URL: pg('local'),
    };
    expect(resolveDatabaseUrl(env)).toEqual({ url: pg('neon'), source: 'MY_NEON_URL' });
  });
  it('names what it tried, never the values, when nothing is usable', () => {
    const env = {
      NEOWELL_PRISMA_DATABASE_URL: pg('x'),
      NEOWELL_DATABASE_URL: 'mysql://secret:pw@h/db',
    };
    let msg = '';
    try {
      resolveDatabaseUrl(env);
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toContain('NEOWELL_DATABASE_URL_POOLED');
    expect(msg).toContain('NEOWELL_DATABASE_URL (not a postgres:// URL)');
    expect(msg).not.toContain('secret');
  });
});
