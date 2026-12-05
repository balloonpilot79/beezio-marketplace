import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import ShareAndEarn from '../src/components/ShareAndEarn';
import PoweredByBeezioBadge from '../src/components/PoweredByBeezioBadge';
import { clearSignupShareReturn, pendingSignupShareReturn, poweredByBeezioUrl, publicSharePath, rememberSignupShareReturn, shareAndEarnSignupUrl, shareAndEarnUrl } from '../src/utils/shareAndEarnLinks';

const { auth, copy } = vi.hoisted(() => ({ auth: vi.fn(), copy: vi.fn() }));
vi.mock('../src/contexts/AuthContextMultiRole', () => ({ useAuth: auth }));
vi.mock('../src/utils/clipboard', () => ({ copyTextToClipboard: copy }));

it('constructs official typed links using the sharer, without inheriting inbound attribution', () => {
  const page = '/product/item?ref=other&affiliate=other&ambassador=other&uid=previous&code=old&zip=52501#details';
  const signup = new URL(shareAndEarnSignupUrl(page));
  expect(signup.searchParams.get('next')).toBe('/product/item?zip=52501#details');
  expect(signup.searchParams.get('intent')).toBe('earn');
  const link = new URL(shareAndEarnUrl(page, 'logged-in')!);
  expect(link.origin).toBe('https://beezio.co');
  expect(link.pathname).toBe('/product/item');
  expect(Object.fromEntries(link.searchParams)).toEqual({ zip: '52501', ref: 'logged-in', ambassador: 'logged-in' });
  expect(new URL(shareAndEarnUrl(page, 'logged-in', true)!).searchParams.get('uid')).toBe('logged-in');
  expect(shareAndEarnUrl('//external.example/redirect', 'logged-in')).toBeNull();
  expect(publicSharePath('/directory/../admin/users')).toBeNull();
  expect(publicSharePath('/checkout?order=private')).toBeNull();
  expect(shareAndEarnUrl('/town/ottumwa', 'attacker&ref=evil')).toBeNull();
  expect(new URL(poweredByBeezioUrl()).searchParams.has('ref')).toBe(false);
});

it('preserves only a safe, unexpired public signup return for the correct account', () => {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    setItem: (k: string, v: string) => storage.set(k, v),
    getItem: (k: string) => storage.get(k) ?? null,
    removeItem: (k: string) => storage.delete(k),
  });
  try {
    const path = '/town/ottumwa/ia?ref=old&zip=52501';
    rememberSignupShareReturn('account-1', path);
    expect(pendingSignupShareReturn('account-1')).toBe('/town/ottumwa/ia?zip=52501');
    expect(pendingSignupShareReturn('account-2')).toBeNull();
    rememberSignupShareReturn('account-2', 'https://external.example');
    expect(pendingSignupShareReturn('account-2')).toBeNull();
    clearSignupShareReturn('account-1');
    expect(pendingSignupShareReturn('account-1')).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('gives signed-out sign-up with return and copies the signed-in profile link without promising outside commission', async () => {
  auth.mockReturnValue({ user: null, profile: null, loading: false, hasRole: () => false });
  const pagePath = '/real-estate/listing?city=Ottumwa';
  let page: ReactTestRenderer;
  act(() => { page = create(<ShareAndEarn targetPath={pagePath} title="Ottumwa listing" />); });
  const [signUp, signIn] = page!.root.findAllByType('a');
  expect(new URL(signUp.props.href).searchParams.get('next')).toBe(pagePath);
  expect(new URL(signIn.props.href).searchParams.get('next')).toBe(pagePath);
  expect(page!.root.findAllByType('button')).toHaveLength(0);

  auth.mockReturnValue({ user: { id: 'auth-1' }, profile: { id: 'profile-1', user_id: 'auth-1' }, loading: false, hasRole: () => true });
  copy.mockResolvedValueOnce(true);
  act(() => page!.update(<ShareAndEarn targetPath={pagePath} title="Ottumwa listing" />));
  await act(async () => page!.root.findByType('button').props.onClick());
  const copied = new URL(copy.mock.calls[0][0]);
  expect(copied.searchParams.get('ref')).toBe('profile-1');
  expect(copied.searchParams.get('ambassador')).toBe('profile-1');
  expect(copied.searchParams.has('uid')).toBe(false);
  expect(page!.root.findByProps({ role: 'status' }).children.join('')).toContain('Leads and external sales don’t earn a commission.');
  act(() => page!.unmount());
});

it('uses the actual published owner on the Powered by Beezio badge, not the viewing account', () => {
  auth.mockReturnValue({ user: { id: 'visitor' }, profile: { id: 'visitor-profile' }, loading: false, hasRole: () => true });
  let badge: ReactTestRenderer;
  act(() => { badge = create(<PoweredByBeezioBadge ownerId="00000000-0000-4000-8000-000000000001" />); });
  const href = new URL(badge!.root.findByType('a').props.href);
  expect(href.pathname).toBe('/sell');
  expect(href.searchParams.get('ref')).toBe('00000000-0000-4000-8000-000000000001');
  expect(href.searchParams.get('ambassador')).toBe('00000000-0000-4000-8000-000000000001');
  act(() => badge!.unmount());
});
