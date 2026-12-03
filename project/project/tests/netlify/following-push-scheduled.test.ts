import { beforeEach, expect, it, vi } from 'vitest';
import deliverFollowingPush, { config } from '../../netlify/functions/following-push-scheduled.mts';

const { pushConfig, handler } = vi.hoisted(() => ({ pushConfig: vi.fn(), handler: vi.fn() }));
vi.mock('../../netlify/functions/_lib/following', () => ({ pushConfig }));
vi.mock('../../netlify/functions/following-push-worker', () => ({ handler }));

beforeEach(() => vi.resetAllMocks());

it('runs the authorized worker every five minutes', async () => {
  expect(config.schedule).toBe('*/5 * * * *');
  pushConfig.mockReturnValue({ workerSecret: 'worker-test-secret' });
  handler.mockResolvedValue({ statusCode: 200, body: '{"processed":2,"sent":2,"failed":0}' });
  const response = await deliverFollowingPush();
  expect(handler).toHaveBeenCalledExactlyOnceWith({
    httpMethod: 'POST', headers: { authorization: 'Bearer worker-test-secret' },
  }, {}, expect.any(Function));
  expect(await response.json()).toEqual({ processed: 2, sent: 2, failed: 0 });
});

it('skips delivery if push is disabled', async () => {
  pushConfig.mockReturnValue(null);
  expect(await (await deliverFollowingPush()).json()).toMatchObject({ processed: 0, skipped: 'push_disabled' });
  expect(handler).not.toHaveBeenCalled();
});

it('marks failed worker runs as failed in the scheduler', async () => {
  pushConfig.mockReturnValue({ workerSecret: 'worker-test-secret' });
  handler.mockResolvedValue({ statusCode: 503, body: '{"error":"worker error"}' });
  await expect(deliverFollowingPush()).rejects.toThrow('Could not run browser push delivery.');
});
