import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FoundingReferralEnrollment from './FoundingReferralEnrollment';
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../lib/supabase', () => ({ supabase: { rpc } }));
const open = { enrollment_open: true, terms_version: 'launch-v1', enrolled_at: null as string | null };
const status = (value = open) => ({ data: [value], error: null });
let view: ReactTestRenderer;
const enrollDate = '2026-12-09T14:00:00Z';
const mount = async () => { await act(async () => { view = create(<FoundingReferralEnrollment />); }); };
const consent = () => act(() => view.root.findByType('input').props.onChange({ target: { checked: true } }));
const markup = () => JSON.stringify(view.toJSON());
beforeEach(() => rpc.mockReset());
afterEach(() => act(() => view?.unmount()));
describe('founding referral opt-in', () => {
  it('writes only after consent and reports only confirmed enrollment', async () => {
    rpc.mockResolvedValueOnce(status()).mockResolvedValueOnce({ data: enrollDate, error: null });
    await mount();
    expect(view.root.findByType('button').props.disabled).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
    consent();
    await act(async () => view.root.findByType('button').props.onClick());
    expect(markup()).toContain('You’re enrolled');
    expect(rpc).toHaveBeenLastCalledWith('enroll_founding_referral', { p_terms_version: 'launch-v1' });
  });
  it('preserves the enrolled state when signup closes', async () => {
    rpc.mockResolvedValue(status({ ...open, enrollment_open: false, enrolled_at: enrollDate }));
    await mount();
    expect(markup()).toContain('You’re enrolled');
    expect(view.root.findAllByType('button')).toHaveLength(0);
  });
  it('hides enrollment for unseen terms or absent status', async () => {
    rpc.mockResolvedValue(status({ ...open, terms_version: 'unexpected' }));
    await mount();
    expect(view.toJSON()).toBeNull();
  });
  it('does not treat an ambiguous response as enrollment', async () => {
    rpc.mockResolvedValueOnce(status()).mockRejectedValueOnce(new Error('offline'));
    await mount();
    consent();
    await act(async () => view.root.findByType('button').props.onClick());
    expect(view.root.findByProps({ role: 'alert' })).toBeTruthy();
    expect(markup()).not.toContain('You’re enrolled');
  });
});
