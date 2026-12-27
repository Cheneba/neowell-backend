import { validateEnv } from './env';

const base = {
  DATABASE_URL: 'postgresql://x',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  OTP_SECRET: 'b'.repeat(32),
  FILE_URL_SECRET: 'c'.repeat(32),
  PAYMENTS_WEBHOOK_SECRET: 'd'.repeat(32),
};

describe('validateEnv drivers', () => {
  it('accepts the defaults', () => expect(() => validateEnv(base)).not.toThrow());
  it('requires some database URL', () => {
    const { DATABASE_URL: _unused, ...noDb } = base;
    expect(() => validateEnv(noDb)).toThrow('No database URL found');
  });
  it('resolves NEOWELL_* before DATABASE_URL', () =>
    expect(validateEnv({ ...base, NEOWELL_DATABASE_URL: 'postgres://h/d' })).toMatchObject({
      DATABASE_URL: 'postgres://h/d',
      DATABASE_SOURCE: 'NEOWELL_DATABASE_URL',
    }));
  it.each([
    [{ SMS_PROVIDER: 'twilio' }, 'TWILIO_ACCOUNT_SID'],
    [{ SMS_PROVIDER: 'twilio', TWILIO_ACCOUNT_SID: 'a', TWILIO_AUTH_TOKEN: 'b' }, 'TWILIO_FROM'],
    [{ EMAIL_PROVIDER: 'smtp' }, 'SMTP_HOST'],
    [{ PUSH_DRIVER: 'fcm' }, 'FIREBASE_SERVICE_ACCOUNT'],
    [{ STORAGE_DRIVER: 'r2' }, 'R2_BUCKET'],
    [{ PAYMENT_PROVIDER: 'CAMPAY' }, 'CAMPAY_APP_USERNAME'],
  ])('rejects %j without credentials', (extra, missing) =>
    expect(() => validateEnv({ ...base, ...extra })).toThrow(missing),
  );
  it.each([
    [{ VERCEL: '1' }, 'STORAGE_DRIVER=local'],
    [
      {
        VERCEL: '1',
        STORAGE_DRIVER: 'r2',
        R2_ACCOUNT_ID: 'a',
        R2_ACCESS_KEY_ID: 'k',
        R2_SECRET_ACCESS_KEY: 's',
        R2_BUCKET: 'b',
        LOG_DRIVER: 'file',
      },
      'LOG_DRIVER=file',
    ],
  ])('refuses disk drivers on Vercel %j', (extra, msg) =>
    expect(() => validateEnv({ ...base, ...extra })).toThrow(msg),
  );
  it('accepts Vercel with R2 storage', () =>
    expect(() =>
      validateEnv({
        ...base,
        VERCEL: '1',
        STORAGE_DRIVER: 'r2',
        R2_ACCOUNT_ID: 'a',
        R2_ACCESS_KEY_ID: 'k',
        R2_SECRET_ACCESS_KEY: 's',
        R2_BUCKET: 'b',
      }),
    ).not.toThrow());
  it('accepts Campay with just a permanent token', () =>
    expect(() =>
      validateEnv({ ...base, PAYMENT_PROVIDER: 'CAMPAY', CAMPAY_PERMANENT_TOKEN: 't' }),
    ).not.toThrow());
  it('accepts a fully configured Twilio driver', () =>
    expect(() =>
      validateEnv({
        ...base,
        SMS_PROVIDER: 'twilio',
        TWILIO_ACCOUNT_SID: 'a',
        TWILIO_AUTH_TOKEN: 'b',
        TWILIO_FROM: '+1555',
        NODE_ENV: 'production',
      }),
    ).not.toThrow());
});
