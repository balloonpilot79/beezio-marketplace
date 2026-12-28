import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ verify: vi.fn(), session: vi.fn(), resend: vi.fn(), navigate: vi.fn() }));
vi.mock('../lib/supabase', () => ({ supabase: { auth: { verifyOtp: mocks.verify, getSession: mocks.session } } }));
vi.mock('../contexts/AuthContextMultiRole', () => ({ useAuth: () => ({ user: null, profile: null, resendVerificationEmail: mocks.resend }) }));
vi.mock('../services/transactionalEmailClient', () => ({ sendWelcomeEmail: vi.fn() }));
vi.mock('../services/signupVerificationClient', () => ({ confirmSignupEmail: vi.fn() }));
vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.navigate, Link: ({ children }: any) => <a>{children}</a> }));
import Page from './AuthConfirmPage';
import { sendWelcomeEmail } from '../services/transactionalEmailClient';
let view: ReactTestRenderer;
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks();
  vi.stubGlobal('localStorage', { getItem: () => null, removeItem: vi.fn() });
  vi.stubGlobal('window', { location: { search: '?flow=signup&token_hash=test-hash&type=email', hash: '' }, setTimeout, clearTimeout, setInterval, clearInterval });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ createdProfile: false, role: 'buyer' }))));
  mocks.session.mockResolvedValue({ data: { session: null } });
});
afterEach(async () => { if (view) await act(async () => view.unmount()); vi.useRealTimers(); vi.unstubAllGlobals(); });
it('does not consume an emailed token when a link is merely opened or previewed', async () => {
  await act(async () => { view = create(<Page />); });
  expect(JSON.stringify(view.toJSON())).toContain('Confirm my email');
  expect(mocks.verify).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
it('verifies on an explicit click and completes the account only after confirmation', async () => {
  mocks.verify.mockResolvedValue({ data: { user: { id: 'test', email: 'test@example.test', email_confirmed_at: '2026-11-17', user_metadata: { role: 'buyer' } } }, error: null });
  await act(async () => { view = create(<Page />); });
  await act(async () => view.root.findAllByType('button').find(x => x.children.includes('Confirm my email'))!.props.onClick());
  expect(mocks.verify).toHaveBeenCalledExactlyOnceWith({ token_hash: 'test-hash', type: 'email' });
  expect(JSON.stringify(view.toJSON())).toContain('Email confirmed');
  expect(fetch).toHaveBeenCalledTimes(1);
  await act(async () => view.update(<Page />));
  expect(mocks.verify).toHaveBeenCalledTimes(1);
});
it('offers resend after a rejected link and never bootstraps an unverified account', async () => {
  mocks.verify.mockResolvedValue({ data: { user: null }, error: { message: 'Email link is invalid or has expired' } });
  await act(async () => { view = create(<Page />); });
  await act(async () => view.root.findAllByType('button').find(x => x.children.includes('Confirm my email'))!.props.onClick());
  expect(JSON.stringify(view.toJSON())).toContain('Resend verification email');
  expect(fetch).not.toHaveBeenCalled();
  await act(async () => view.root.findByType('input').props.onChange({ target: { value: 'test@example.test' } }));
  await act(async () => view.root.findByType('form').props.onSubmit({ preventDefault() {} }));
  expect(mocks.resend).toHaveBeenCalledWith('test@example.test');
});
it('offers recovery for legacy links that arrive with an expired-token error', async () => {
  (window.location as any).search = '?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';
  await act(async () => { view = create(<Page />); });
  expect(JSON.stringify(view.toJSON())).toContain('Resend verification email');
  expect(mocks.verify).not.toHaveBeenCalled();
});

it.each([
  ['buyer', '/account/login?next=%2Fdashboard%3Fsection%3Dbuyer'],
  ['seller', '/auth/login?next=%2Fdashboard'],
])('takes a confirmed %s without a session to sign-in for the matching guide', async (role, signInPath) => {
  mocks.verify.mockResolvedValue({ data: { user: {
    id: 'test', email: 'test@example.test', email_confirmed_at: '2026-11-24', user_metadata: { role },
  } }, error: null });
  vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({
    createdProfile: true, usesSignupWelcomeGuide: true, role, welcomeEmail: { sent: true },
  })));
  await act(async () => { view = create(<Page />); });
  await act(async () => view.root.findAllByType('button').find(x => x.children.includes('Confirm my email'))!.props.onClick());
  expect(JSON.stringify(view.toJSON())).toContain('Sign in to see your welcome guide');
  expect(sendWelcomeEmail).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(1400); });
  expect(mocks.navigate).toHaveBeenCalledWith(signInPath, { replace: true });
});

it('sends a directory signup to the community page after confirmation', async () => {
  const user = { id: 'test', email: 'test@example.test', email_confirmed_at: '2026-12-03',
    user_metadata: { role: 'seller', community_business_signup: true } };
  mocks.verify.mockResolvedValue({ data: { user }, error: null });
  mocks.session.mockResolvedValue({ data: { session: { user } } });
  vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ createdProfile: true, role: 'seller' })));
  await act(async () => { view = create(<Page />); });
  await act(async () => view.root.findAllByType('button').find(x => x.children.includes('Confirm my email'))!.props.onClick());
  await act(async () => { await vi.advanceTimersByTimeAsync(1400); });
  expect(mocks.navigate).toHaveBeenCalledWith('/business/community', { replace: true });
});

it('returns a Share & Earn signup to the original verified public page after email confirmation', async () => {
  const user = { id: 'test', email: 'test@example.test', email_confirmed_at: '2026-12-05', user_metadata: { role: 'seller' } };
  const path = '/real-estate/example?city=Ottumwa';
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => key === 'beezio-signup-share-return:test' ? JSON.stringify({ path, until: Date.now() + 60000 }) : null,
    removeItem: vi.fn(),
  });
  mocks.verify.mockResolvedValue({ data: { user }, error: null });
  mocks.session.mockResolvedValue({ data: { session: { user } } });
  vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ createdProfile: true, role: 'seller' })));
  await act(async () => { view = create(<Page />); });
  await act(async () => view.root.findAllByType('button').find(x => x.children.includes('Confirm my email'))!.props.onClick());
  expect(JSON.stringify(view.toJSON())).toContain('Return to the page');
  await act(async () => { await vi.advanceTimersByTimeAsync(1400); });
  expect(mocks.navigate).toHaveBeenCalledWith(path, { replace: true });
  expect(localStorage.removeItem).toHaveBeenCalledWith('beezio-signup-share-return:test');
});

const pendingEmail = 'test@example.test';
const pendingId = 'pending-001';
function pendingSignup() {
  (window.location as any).search = '?flow=signup&email=' + encodeURIComponent(pendingEmail) + '&email_sent=1';
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => key === 'beezio-pending-signup-bootstrap' ? JSON.stringify({
      email: pendingEmail, userId: pendingId, role: 'seller', communityBusiness: true
    }) : null,
    removeItem: vi.fn(),
  });
}
const result = (obj: object, status = 200) => new Response(JSON.stringify(obj), { status });
it('does not bootstrap until email verification is confirmed and allows sign-in while waiting', async () => {
  pendingSignup();
  const requests = vi.fn().mockImplementation(() => Promise.resolve(result({ confirmed: false })));
  vi.stubGlobal('fetch', requests);
  await act(async () => { view = create(<Page />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
  expect(requests).toHaveBeenCalledTimes(1);
  expect(requests.mock.calls[0][0]).toBe('/api/signup/check-verification');
  expect(JSON.stringify(view.toJSON())).toContain('Go to sign in');
  expect(JSON.stringify(view.toJSON())).toContain('Check confirmation');
  expect(JSON.stringify(view.toJSON())).not.toContain('Email confirmed');
});

it('finishes verified signup even when the original browser now has the matching session', async () => {
  pendingSignup();
  mocks.session.mockReset().mockResolvedValueOnce({data:{session:null}})
    .mockResolvedValue({data:{session:{user:{id:pendingId,email:pendingEmail,email_confirmed_at:'2026-12-16T22:00:00Z'}}}});
  const requests = vi.fn().mockImplementation((path: string) =>
    Promise.resolve(path.endsWith('check-verification') ? result({confirmed:true}) : result({role:'seller'})));
  vi.stubGlobal('fetch', requests);
  await act(async () => { view = create(<Page />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
  expect(requests.mock.calls.map(call=>call[0])).toEqual(['/api/signup/check-verification','/api/signup/bootstrap']);
  expect(JSON.parse(requests.mock.calls[1][1].body).communityBusiness).toBe(true);
  expect(JSON.stringify(view.toJSON())).toContain('Email confirmed');
  await act(async () => view.root.findAllByType('button').find(v=>v.children.includes('Set up your business page'))!.props.onClick());
  expect(mocks.navigate).toHaveBeenCalledWith('/business/community', {replace:true});
});

it('does not bootstrap another signed-in account or hide a verified setup error', async () => {
  pendingSignup();
  mocks.session.mockReset().mockResolvedValue({data:{session:{user:{id:'someone-else',email:'other@example.test',email_confirmed_at:'2026-12-16T22:00:00Z'}}}});
  const requests = vi.fn().mockImplementation((path: string) =>
    Promise.resolve(path.endsWith('check-verification') ? result({confirmed:true}) : result({error:'Unavailable'},503)));
  vi.stubGlobal('fetch', requests);
  await act(async () => { view = create(<Page />); });
  expect(requests).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
  const html = JSON.stringify(view.toJSON());
  expect(html).toContain('Account setup interrupted');
  expect(html).toContain('Retry account setup');
  expect(html).toContain('Go to sign in');
  expect(JSON.parse(requests.mock.calls[1][1].body).userId).toBe(pendingId);
  expect(mocks.navigate).not.toHaveBeenCalled();
});

it('offers explicit recovery for an unmatched pending signup without quietly polling forever', async () => {
  pendingSignup();
  const requests = vi.fn().mockImplementation(() => Promise.resolve(result({},404)));
  vi.stubGlobal('fetch', requests);
  await act(async () => { view = create(<Page />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(25_000); });
  expect(requests).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(view.toJSON())).toContain('couldn’t match this pending request');
  expect(JSON.stringify(view.toJSON())).toContain('Go to sign in');
});

it('continues a pending signup from protected browser state without an email query parameter', async () => {
  pendingSignup();
  (window.location as any).search='?flow=signup&email_sent=1';
  await act(async () => { view=create(<Page/>); });
  expect(JSON.stringify(view.toJSON())).toContain(pendingEmail);
  expect(JSON.stringify(view.toJSON())).toContain('Go to sign in');
  expect(mocks.verify).not.toHaveBeenCalled();
});

it('returns a confirmed new business owner to the sourced claim, without submitting a claim', async () => {
  const target = '/directory/fl/daytona-beach?view=directory&listing=4c27a798-9829-47a7-afbc-652995616467&request=claim#sourced-listings';
  const user = { id: 'test', email: 'test@example.test', email_confirmed_at: '2026-12-20',
    user_metadata: { role: 'seller', community_business_signup: true, directory_claim_return: target } };
  mocks.verify.mockResolvedValue({ data: { user }, error: null });
  mocks.session.mockResolvedValue({ data: { session: { user } } });
  vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ createdProfile: true, role: 'seller' })));
  await act(async () => { view = create(<Page />); });
  await act(async () => view.root.findAllByType('button').find(x => x.children.includes('Confirm my email'))!.props.onClick());
  await act(async () => { await vi.advanceTimersByTimeAsync(1400); });
  expect(mocks.navigate).toHaveBeenCalledWith(target, { replace: true });
});

it.each([
  ['/account?tab=ambassador', true, '/account?tab=ambassador'],
  ['/account?tab=ambassador', false, '/account/login?next=%2Faccount%3Ftab%3Dambassador'],
  ['/home?community=1&city=Pella&state=IA', true, '/home?community=1&city=Pella&state=IA'],
])('restores the community partner return from verified buyer metadata on another device', async (community_partner_return, signedIn, destination) => {
  const user = { id: 'test', email: 'test@example.test', email_confirmed_at: '2026-12-27', user_metadata: { role: 'buyer', community_partner_return } };
  mocks.verify.mockResolvedValue({ data: { user }, error: null });
  mocks.session.mockResolvedValue({ data: { session: signedIn ? { user } : null } });
  vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ createdProfile: false, role: 'buyer' })));
  await act(async () => { view = create(<Page />); });
  await act(async () => view.root.findAllByType('button').find(x => x.children.includes('Confirm my email'))!.props.onClick());
  await act(async () => { await vi.advanceTimersByTimeAsync(1400); });
  expect(mocks.navigate).toHaveBeenCalledWith(destination, { replace: true });
});
