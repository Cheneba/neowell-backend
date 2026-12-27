import { StorageService } from '../storage/storage.service';
import { StorageLogger } from './storage-logger';

describe('StorageLogger', () => {
  const make = (putAt: jest.Mock, copy?: jest.Mock) => {
    const logger = new StorageLogger({ putAt } as unknown as StorageService, copy);
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
    return logger;
  };
  afterEach(() => jest.restoreAllMocks());

  it('stores buffered lines as one dated object under logs/', async () => {
    const putAt = jest.fn().mockResolvedValue(undefined);
    const logger = make(putAt);
    logger.log('hello', 'Ctx');
    logger.error('boom', undefined, 'Other');
    await logger.close();
    expect(putAt).toHaveBeenCalledTimes(1);
    const [key, data, type] = putAt.mock.calls[0];
    expect(key).toMatch(/^logs\/\d{4}-\d{2}-\d{2}\/\d{6}-[0-9a-f]{6}-0\.log$/);
    expect(type).toContain('text/plain');
    const text = (data as Buffer).toString();
    expect(text).toMatch(/LOG \[Ctx\] hello\n/);
    expect(text).toMatch(/ERROR \[Other\] boom\n/);
  });

  it('does nothing when there is nothing to write', async () => {
    const putAt = jest.fn();
    await make(putAt).close();
    expect(putAt).not.toHaveBeenCalled();
  });

  it('never rejects and keeps the lines when storage fails', async () => {
    const putAt = jest.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(undefined);
    const logger = make(putAt);
    logger.log('first');
    await expect(logger.flush()).resolves.toBeUndefined();
    await logger.close();
    expect(putAt).toHaveBeenCalledTimes(2);
    expect((putAt.mock.calls[1][1] as Buffer).toString()).toContain('first');
  });

  it('also hands each batch to the database copy, and survives either side failing', async () => {
    const putAt = jest.fn().mockRejectedValue(new Error('r2 down'));
    const copy = jest.fn().mockResolvedValue(undefined);
    const logger = make(putAt, copy);
    logger.log('kept');
    await logger.close();
    expect(copy).toHaveBeenCalledWith(
      expect.objectContaining({ lines: 1, content: expect.stringContaining('kept') }),
    );
    expect(putAt).toHaveBeenCalledTimes(1); // saved in the DB, so not retried
  });
});
