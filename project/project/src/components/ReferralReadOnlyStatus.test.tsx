import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import ReferralReadOnlyStatus from './ReferralReadOnlyStatus';
const { identity, fetchMock } = vi.hoisted(() => ({ identity: { user: { id:'owner-a' }, session: { access_token:'token-a' } }, fetchMock: vi.fn() }));
vi.mock('../contexts/AuthContextMultiRole', () => ({ useAuth: () => identity }));
const sample = { referredShoppers:2, referredBusinesses:1, qualifyingOrders:1,
  balances: {pending:100,disputed:0,ready:50,paid:0,review:900}, paidBeforeReviewCents:900,
  recentActivity: [{ status:'pending', amountCents:100, recordedAt:'2026-12-10', holdReleaseAt:'2026-12-24', paidAt:null }] };
let view: ReactTestRenderer;
const html = () => JSON.stringify(view.toJSON());
beforeEach(() => {
  identity.user.id='owner-a'; identity.session.access_token='token-a';
  vi.stubGlobal('fetch', fetchMock); fetchMock.mockReset();
});
afterEach(async () => { if (view) await act(async () => view.unmount()); vi.unstubAllGlobals(); });
describe('read-only referral account on free hosting', () => {
  it('displays backend-derived referral and hold data without charging', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(sample)));
    await act(async () => { view=create(<ReferralReadOnlyStatus />); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/.netlify/functions/referral-account-summary');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({method:'GET',cache:'no-store',headers:{Authorization:'Bearer token-a'}});
    expect(html()).toContain('Marketplace payments are paused');
    expect(html()).toContain('Without a valid prior referral, no new referral commission is owed.');
    expect(html()).toContain('Optional advertising referral rewards are not active; no rate has been approved.');
    expect(html()).toContain('Qualifying orders');
    expect(html()).toContain('$9.00');
    expect(html()).toContain('not included in qualifying earnings');
    expect(view.root.findAllByType('button')).toHaveLength(0);
  });
  it('does not invent a $0 balance after an endpoint error; new identity cannot inherit old balance', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(sample)));
    await act(async () => { view=create(<ReferralReadOnlyStatus />); });
    expect(html()).toContain('$9.00');
    identity.user.id='owner-b'; identity.session.access_token='token-b';
    fetchMock.mockResolvedValueOnce(new Response('{}',{status:503}));
    await act(async () => { view.update(<ReferralReadOnlyStatus />); });
    expect(html()).toContain('No balance is shown');
    expect(html()).not.toContain('$9.00');
    expect(html()).not.toContain('$0.00');
  });
});
