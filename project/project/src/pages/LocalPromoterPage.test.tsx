import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LocalPromoterPage, { getLocalPromoterLinks } from './LocalPromoterPage';
import { ManageEventsPage } from '../components/BusinessEvents';

const auth = vi.hoisted(() => ({ user: null as null | { id: string }, roles: [] as string[], loading: false }));
vi.mock('../contexts/AuthContextMultiRole', () => ({
  useAuth: () => ({ ...auth, hasRole: (role: string) => auth.roles.includes(role) }),
}));
vi.mock('../components/ImageUploader', () => ({ default: () => null }));
vi.mock('../hooks/useOwnedBusinessList', () => ({
  useOwnedBusinessList: () => ({ rows: [], loading: false, error: null }),
}));

function render(path = '/promote?town=ottumwa-ia') {
  return renderToStaticMarkup(<StaticRouter location={path}><LocalPromoterPage /></StaticRouter>);
}

describe('Local Promoter town CTA', () => {
  beforeEach(() => {
    auth.user = null;
    auth.roles = [];
    auth.loading = false;
  });

  it('explains separate referral eligibility and points anonymous visitors to free event signup or sign-in', () => {
    const html = render();
    expect(html).toContain('Hosting a local event in Ottumwa, IA?');
    expect(html).toContain('href="/signup?intent=community&amp;city=Ottumwa&amp;state=IA"');
    expect(html).toContain('href="/auth/login?audience=business&amp;next=%2Fpromote%3Ftown%3Dottumwa-ia"');
    expect(html).toContain('href="/towns/ottumwa-ia"');
    expect(html).toContain('href="/referrals"');
    expect(html).toContain('Eligible marketplace sales can earn referral commissions.');
    expect(html).not.toContain('href="/business/events');
  });

  it('sends authorized publishers directly into the town’s community event form', () => {
    auth.user = { id: 'seller' };
    auth.roles = ['seller'];
    const html = render('/promote?town=daytona-beach-fl');
    expect(html).toContain('href="/business/events?type=community&amp;city=Daytona+Beach&amp;state=FL"');
    expect(html).toContain('href="/business/invites"');
    expect(html).not.toContain('Create a free business account');
    const editor = getLocalPromoterLinks(new URLSearchParams('town=daytona-beach-fl')).editor;
    const formHtml = renderToStaticMarkup(<StaticRouter location={editor}><ManageEventsPage /></StaticRouter>);
    expect(formHtml).toContain('name="city" required="" value="Daytona Beach"');
    expect(formHtml).toContain('name="state" required="" pattern="[A-Za-z]{2}" value="FL"');
    expect(formHtml).toContain('<option value="community" selected="">Community event</option>');
  });

  it('keeps invite and town context through supported signup and sign-in links', () => {
    const links = getLocalPromoterLinks(new URLSearchParams('town=fort-lauderdale-fl&ic=partner_1'));
    const signup = new URL(links.signup, 'https://beezio.co');
    expect(signup.searchParams.get('recruit')).toBe('partner_1');
    expect(signup.searchParams.get('state')).toBe('FL');
    expect(new URL(links.login, 'https://beezio.co').searchParams.get('next'))
      .toBe('/promote?town=fort-lauderdale-fl&recruit=partner_1');
    expect(links.referralSignup).toBe('/signup?role=influencer&recruit=partner_1');
  });

  it('rejects invented state codes and unsafe slugs but leaves generic onboarding available', () => {
    for (const town of ['//external-host.com', 'fake-zz', 'bad-%2Fslug-ia']) {
      const links = getLocalPromoterLinks(new URLSearchParams({ town }));
      expect(links.location).toBeNull();
      expect(links.townSlug).toBe('');
      expect(links.signup).toBe('/signup?intent=community');
    }
  });
});
