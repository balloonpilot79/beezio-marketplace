import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LocalPromoterPage, { getLocalPromoterLinks } from './LocalPromoterPage';
import { ManageEventsPage } from '../components/BusinessEvents';
import { getAffiliateReferralToken } from '../utils/referralTracking';

const auth = vi.hoisted(() => ({ user: null as null | { id: string }, roles: [] as string[], loading: false, profile: null as null | { referral_code?: string; __is_fallback?: boolean } }));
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
    auth.profile = null;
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

  it('keeps town, signup attribution and QR sharing on the promoters landing URL', () => {
    const html = render('/promoters?town=ottumwa-ia&ref=Friend_1#local-referrals');
    expect(html).toContain('id="local-referrals"');
    expect(html).toContain('href="/signup?role=influencer&amp;recruit=Friend_1"');
    expect(html).toContain('href="/towns/ottumwa-ia"');
    expect(html).toContain('id="share"');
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

  it('shares an anonymous town invitation with a local QR, never copying an inbound code', () => {
    const html = render('/promote?town=ottumwa-ia&ref=Friend_1#share');
    expect(html).toContain('id="share"');
    expect(html).toContain('<svg');
    expect(html).toContain('Scan to open the Beezio promoter invitation');
    expect(html).toContain('value="https://beezio.co/promote?town=ottumwa-ia#share"');
    expect(html).toContain('href="/signup?intent=community&amp;recruit=Friend_1&amp;city=Ottumwa&amp;state=IA"');
  });

  it('puts only an authenticated business profile’s saved referral code in the QR and copy link', () => {
    auth.user = { id: 'affiliate' };
    auth.roles = ['affiliate'];
    auth.profile = { referral_code: 'Own_Code1', __is_fallback: false };
    const path = '/promote?town=daytona-beach-fl&ref=Other';
    expect(render(path)).toContain('value="https://beezio.co/promote?town=daytona-beach-fl&amp;ref=Own_Code1#share"');
    auth.profile.__is_fallback = true;
    expect(render(path)).toContain('value="https://beezio.co/promote?town=daytona-beach-fl#share"');
    auth.profile.__is_fallback = false;
    auth.roles = ['buyer'];
    expect(render(path)).toContain('value="https://beezio.co/promote?town=daytona-beach-fl#share"');
  });

  it('rejects invalid referral codes and keeps town recruitment separate from product affiliate tracking', () => {
    const params = new URLSearchParams('town=ottumwa-ia&ref=Friend_1');
    expect(getAffiliateReferralToken('/promote', params)).toBeNull();
    expect(getAffiliateReferralToken('/promoters', params)).toBeNull();
    expect(getAffiliateReferralToken('/towns/ottumwa-ia/', params)).toBeNull();
    expect(getAffiliateReferralToken('/product/ID', params)).toBe('Friend_1');
    expect(getAffiliateReferralToken('/promote', new URLSearchParams('ref=Friend_1&affiliate=Product_123'))).toBe('Product_123');
    const links = getLocalPromoterLinks(params);
    expect(new URL(links.login, 'https://beezio.co').searchParams.get('next')).toBe('/promote?town=ottumwa-ia&ref=Friend_1');
    params.set('ref', 'invalid,(ref)');
    expect(getLocalPromoterLinks(params).signup).not.toContain('recruit=');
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
