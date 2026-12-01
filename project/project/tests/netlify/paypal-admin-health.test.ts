import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  mode: vi.fn(async () => 'live'),
  token: vi.fn(),
}));
vi.mock('../../netlify/functions/_lib/auth', () => ({ requireAdmin: mocks.auth }));
vi.mock('../../netlify/functions/_lib/paypal', () => ({
  getPayPalEnv: mocks.mode,
  getPayPalAuthorization: mocks.token,
  getPayPalBaseUrl: async () => 'https://api-m.paypal.com',
  isPayPalEnabled: () => true,
}));

import { handler } from '../../netlify/functions/paypal-admin-config';

const check = async () => handler({ httpMethod: 'POST', body: '{}', headers: {} } as never, {} as never, () => {});
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('PAYPAL_LIVE_CLIENT_ID', 'test-id');
  vi.stubEnv('PAYPAL_LIVE_CLIENT_SECRET', 'test-secret');
});

afterEach(() => vi.unstubAllEnvs());

it('routes admin checks before the app fallback', () => {
  const rewrites = readFileSync('public/_redirects', 'utf8');
  for (const [path, target] of [
    ['/api/paypal-admin-config', 'paypal-admin-config'],
    ['/api/payouts/admin-stats', 'payouts-admin-stats'],
    ['/api/paypal-admin-transactions', 'paypal-admin-transactions'],
    ['/api/payouts/export-manual', 'payouts-export-manual'],
    ['/api/payouts/run-batch', 'payouts-run-batch'],
    ['/api/payouts/approve-batch', 'payouts-approve-batch'],
    ['/api/payouts/sync-status', 'payouts-sync-status'],
  ]) {
    const rule = rewrites.split('\n').find(line => line.startsWith(path + ' '));
    expect(rule?.trim().split(/\s+/)).toEqual([path, '/.netlify/functions/' + target, '200!']);
    expect(rewrites.indexOf(rule!)).toBeLessThan(rewrites.search(/^\/\*\s/m));
  }
});

it('reports the live mode and OAuth payout scope without attempting a transfer', async () => {
  mocks.token.mockResolvedValue({ token: 'private-bearer', scopes: ['https://uri.paypal.com/payments/payouts'] });
  const result = await check();
  expect(result).toMatchObject({ statusCode: 200 });
  const body = (result as { body: string }).body;
  expect(JSON.parse(body)).toMatchObject({
    env: 'live', configured: { clientId: true, clientSecret: true },
    payoutsApi: { auth_ok: true, access_ok: true },
  });
  expect(body).not.toContain('test-secret');
  expect(body).not.toContain('private-bearer');
});

it('separates successful authentication from an unconfirmed payout permission', async () => {
  mocks.token.mockResolvedValue({ token: 'private-bearer', scopes: [] });
  const result = await check();
  expect(JSON.parse((result as { body: string }).body).payoutsApi).toMatchObject({ auth_ok: true, access_ok: false });
});
