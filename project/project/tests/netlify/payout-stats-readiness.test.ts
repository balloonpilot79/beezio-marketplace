import { expect, it, vi } from 'vitest';

const ids = ['qualified', 'unverified', 'below-minimum', 'disputed'];
const snapshot = (user: string, amount: number) => ({
  id: 'snapshot-' + user, order_id: 'order-' + user, payee_user_id: user, payee_role: 'SELLER',
  status: 'PENDING_HOLD', hold_release_at: '2026-12-01T12:00:00Z', amount,
});
const records: Record<string, unknown[]> = {
  payout_snapshots: ids.map(user => snapshot(user, user === 'below-minimum' ? 4.99 : 6)),
  orders: ids.map(user => ({
    id: 'order-' + user, payment_status: 'paid', fulfillment_method: 'digital', paid_at: '2026-11-17T12:00:00Z',
    provider_capture_id: 'CAPTURE', status: 'completed', dispute_status: 'NONE',
  })),
  disputes: [{ order_id: 'order-disputed' }],
  profiles: [],
  paypal_accounts: ids.map(user => ({
    user_id: user, role: 'SELLER', paypal_email: user + '@example.test', is_verified: user !== 'unverified',
  })),
  payout_ledger: [],
  payout_batches: [],
};

vi.mock('../../netlify/functions/_lib/auth', () => ({ requireAdmin: vi.fn() }));
vi.mock('../../netlify/functions/_lib/supabase', () => ({
  createSupabaseAdmin: () => ({
    from(table: string) {
      const query = {
        select: () => query, in: () => query, or: () => query, order: () => query, limit: () => query,
        then: (resolve: (value: { data: unknown[]; error: null }) => void) => resolve({ data: records[table], error: null }),
      };
      return query;
    },
  }),
}));

import { handler } from '../../netlify/functions/payouts-admin-stats';

it('shows only eligible payout roles after verification, disputes, and the minimum', async () => {
  const result = await handler({
    httpMethod: 'POST', body: JSON.stringify({ payout_date: '2026-12-15' }), headers: {},
  } as never, {} as never, () => {}) as { statusCode: number; body: string };
  expect(result.statusCode).toBe(200);
  expect(JSON.parse(result.body)).toMatchObject({
    ok: true, payout_date: '2026-12-15', counts: { ready_to_pay: 1 },
    payees: [{ user_id: 'qualified', total: 6 }],
  });
});
