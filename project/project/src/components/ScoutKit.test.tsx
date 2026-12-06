import { afterEach, describe, expect, it, vi } from 'vitest';
import TestRenderer, { act } from 'react-test-renderer';
import { MemoryRouter } from 'react-router-dom';
import ScoutKit, { scoutShareLinks } from './ScoutKit';

const { auth, copy, area } = vi.hoisted(() => ({
  auth: vi.fn(),
  copy: vi.fn(),
  area: vi.fn(),
}));
vi.mock('../contexts/AuthContextMultiRole', () => ({ useAuth: auth }));
vi.mock('../utils/clipboard', () => ({ copyTextToClipboard: copy }));
vi.mock('../hooks/useShoppingArea', () => ({ useShoppingArea: area }));

function setup() {
  const view = TestRenderer.create(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ScoutKit /></MemoryRouter>);
  return { view, button: (label: string) => view.root.findAllByType('button').find(node => node.children.includes(label))! };
}

afterEach(() => vi.resetAllMocks());

describe('Scout Kit', () => {
  it('generates a tracked city URL with the Florida state and no ZIP or product-affiliate token', () => {
    const { cityLink, post, referralLink } = scoutShareLinks('scout-ab', ' Daytona ', 'Florida');
    const url = new URL(cityLink!);
    expect(url.origin + url.pathname).toBe('https://beezio.co/home');
    expect(Object.fromEntries(url.searchParams)).toEqual({ city: 'Daytona Beach', state: 'FL', ref: 'scout-ab', ambassador: 'scout-ab' });
    expect(post).toContain('Daytona Beach, FL neighbors');
    expect(post).toContain('I may earn a referral reward');
    expect(post).toContain(cityLink);
    expect(new URL(referralLink!).searchParams.get('ref')).toBe('scout-ab');
  });

  it('keeps the general link and sample available without a city', () => {
    const links = scoutShareLinks('scout-ab', '', 'FL');
    expect(links.cityLink).toBeNull();
    expect(links.post).toContain(links.referralLink);
    expect(scoutShareLinks('scout-ab', 'Orlando&state=IA', 'FL').cityLink).toBeNull();
  });

  it('does not render for signed-out visitors', () => {
    auth.mockReturnValue({ user: null, loading: false });
    expect(setup().view.toJSON()).toBeNull();
  });

  it('lets a shopper copy both links and a personalized post and download both cards', async () => {
    auth.mockReturnValue({ user: { id: 'shopper' }, profile: { user_id: 'shopper', id: 'scout-shopper' }, loading: false });
    area.mockReturnValue({ city: 'Fort Lauderdale', state: 'FL', zip: '33301' });
    copy.mockResolvedValue(true);
    const { view, button } = setup();
    await act(() => button(' Copy City Link').props.onClick());
    await act(() => button(' Copy Referral Link').props.onClick());
    expect(copy.mock.calls[0][0]).toContain('city=Fort+Lauderdale&state=FL');
    expect(copy.mock.calls[0][0]).not.toContain('33301');
    expect(copy.mock.calls[1][0]).toBe('https://beezio.co/?ref=scout-shopper&ambassador=scout-shopper');
    act(() => view.root.findAllByType('input')[0].props.onChange({ currentTarget: { value: 'Tampa' } }));
    await act(() => button(' Copy Sample Post').props.onClick());
    expect(copy.mock.lastCall?.[0]).toContain('city=Tampa&state=FL');
    expect(view.root.findAllByType('a').map(node => node.props.download)).toEqual(['beezio-business-owners.png', 'beezio-3-ways-to-earn.png']);
  });

  it('uses the signed-in account ID if only a provisional profile is present and offers manual copy', async () => {
    auth.mockReturnValue({ user: { id: 'fresh-user' }, profile: { id: 'placeholder', __is_fallback: true }, loading: false });
    copy.mockResolvedValue(false);
    const { view, button } = setup();
    await act(() => button(' Copy Referral Link').props.onClick());
    expect(view.root.findByType('textarea').props.value).toBe('https://beezio.co/?ref=fresh-user&ambassador=fresh-user');
  });
});
