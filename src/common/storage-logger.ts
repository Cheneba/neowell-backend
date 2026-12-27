import { ConsoleLogger, LogLevel } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { StorageService } from '../storage/storage.service';

/** Optional second copy of every batch (the database). */
export type LogCopy = (batch: { key: string; lines: number; content: string }) => Promise<unknown>;

const FLUSH_MS = 10_000;
const MAX_LINES = 500;
const MAX_BUFFER = 5_000;

/**
 * Prints every log line to the console and also stores it as plain-text objects under `logs/`
 * in the storage driver (R2 in production), for hosts with no writable disk.
 *
 * Objects cannot be appended to, so lines are buffered and written in batches named
 * `logs/YYYY-MM-DD/<HHmmss>-<instance>-<n>.log`. A batch goes out every few seconds, when it is
 * large, and whenever `flush()` is called (the HTTP layer does so after each response, because a
 * serverless function may be frozen once it has answered).
 */
export class StorageLogger extends ConsoleLogger {
  private buffer: string[] = [];
  private readonly instance = randomBytes(3).toString('hex');
  private seq = 0;
  private inFlight: Promise<void> = Promise.resolve();
  private readonly timer: NodeJS.Timeout;

  constructor(
    private readonly storage: StorageService,
    private readonly copy?: LogCopy,
  ) {
    super();
    this.timer = setInterval(() => void this.flush(), FLUSH_MS);
    this.timer.unref();
  }

  log(message: unknown, ...rest: unknown[]) {
    super.log(message, ...rest);
    this.add('LOG', message, rest);
  }
  error(message: unknown, ...rest: unknown[]) {
    super.error(message, ...rest);
    this.add('ERROR', message, rest);
  }
  warn(message: unknown, ...rest: unknown[]) {
    super.warn(message, ...rest);
    this.add('WARN', message, rest);
  }
  debug(message: unknown, ...rest: unknown[]) {
    super.debug(message, ...rest);
    this.add('DEBUG', message, rest);
  }
  verbose(message: unknown, ...rest: unknown[]) {
    super.verbose(message, ...rest);
    this.add('VERBOSE', message, rest);
  }

  /** Writes the buffered lines as one object. Never rejects: a log failure must not break a request. */
  flush(): Promise<void> {
    if (this.buffer.length) {
      const lines = this.buffer;
      this.buffer = [];
      const now = new Date();
      const iso = now.toISOString();
      const key = `logs/${iso.slice(0, 10)}/${iso.slice(11, 19).replace(/:/g, '')}-${this.instance}-${this.seq++}.log`;
      const content = lines.join('');
      this.inFlight = this.inFlight.then(async () => {
        const results = await Promise.allSettled([
          this.storage.putAt(key, Buffer.from(content, 'utf8'), 'text/plain; charset=utf-8'),
          this.copy?.({ key, lines: lines.length, content }),
        ]);
        const failed = results.flatMap((r, i) =>
          r.status === 'rejected'
            ? [`${i === 0 ? 'storage' : 'database'}: ${(r.reason as Error).message}`]
            : [],
        );
        if (failed.length)
          super.error(`Could not store log batch ${key} (${failed.join('; ')})`, 'StorageLogger');
        // Lost everywhere: keep the lines for the next attempt (bounded).
        if (results[0].status === 'rejected' && (!this.copy || results[1].status === 'rejected'))
          this.buffer = lines.concat(this.buffer).slice(-MAX_BUFFER);
      });
    }
    return this.inFlight;
  }

  async close(): Promise<void> {
    clearInterval(this.timer);
    await this.flush();
  }

  private add(level: string, message: unknown, rest: unknown[]) {
    if (!this.isLevelEnabled(level.toLowerCase() as LogLevel)) return;
    const params = [...rest];
    const last = params[params.length - 1];
    const context =
      typeof last === 'string' && params.length > 0 ? (params.pop() as string) : this.context;
    const text = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));
    const parts = [new Date().toISOString(), level, context ? `[${context}]` : '', text(message)];
    for (const p of params) parts.push(text(p));
    this.buffer.push(parts.filter(Boolean).join(' ') + '\n');
    if (this.buffer.length >= MAX_LINES) void this.flush();
  }
}
