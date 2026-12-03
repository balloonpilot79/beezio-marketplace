import type { Config } from '@netlify/functions';
import { pushConfig } from './_lib/following';
import { handler } from './following-push-worker';

export default async function deliverFollowingPush() {
  const push = pushConfig();
  if (!push) return Response.json({ processed: 0, skipped: 'push_disabled' });

  const result = await handler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer ' + push.workerSecret },
  } as Parameters<typeof handler>[0], {} as Parameters<typeof handler>[1], () => undefined);

  if (!result || result.statusCode >= 400) {
    throw new Error('Could not run browser push delivery.');
  }
  return new Response(result.body, {
    status: result.statusCode,
    headers: { 'Content-Type': 'application/json' },
  });
}

export const config: Config = { schedule: '*/5 * * * *' };
