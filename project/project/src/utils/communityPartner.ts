import { readDirectoryLocation, withDirectoryLocation, type DirectoryLocation } from './directoryLocation';
import { safePostAuthPath } from './storefrontScope';
import { getRecruitSignupPath, withAmbassadorCapture, withRecruitCode } from './referralSharing';

const CODE_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
export const COMMUNITY_PARTNER_ACCOUNT_PATH = '/account?tab=ambassador';
export const COMMUNITY_PARTNER_SIGNUP_PATH = '/account/signup?next=' + encodeURIComponent(COMMUNITY_PARTNER_ACCOUNT_PATH);
export const COMMUNITY_PARTNER_LOGIN_PATH = '/account/login?next=' + encodeURIComponent(COMMUNITY_PARTNER_ACCOUNT_PATH);

// The partner uses their existing account identity. Town is display/routing context,
// not an additional referral, commission contract or administrator role.
export function communityPartnerArea(city: string, state: string): DirectoryLocation | null {
  const area = readDirectoryLocation(new URLSearchParams({ city, state }));
  return area?.city ? area : null;
}

export function buildCommunityPartnerInvite(code: string, area: DirectoryLocation | null): string {
  const clean = code.trim();
  if (!CODE_PATTERN.test(clean)) return '';
  return 'https://beezio.co' + withDirectoryLocation('/i/' + encodeURIComponent(clean) + '?community=1', area);
}

export function communityPartnerRedirect(code: string | undefined, params: URLSearchParams): string {
  if (params.get('community') !== '1' || !CODE_PATTERN.test(code?.trim() || '')) {
    return getRecruitSignupPath(code, params.get('intent'));
  }
  const area = readDirectoryLocation(params);
  const base = getRecruitSignupPath(code, null);
  return withDirectoryLocation(base + '&community=1', area);
}

export function communityPartnerTownPath(area: DirectoryLocation | null, code?: string | null): string {
  const clean = code?.trim() || '';
  const path = CODE_PATTERN.test(clean) ? '/home?' + new URLSearchParams({ recruit: clean, ambassador: clean }) : '/home';
  return withDirectoryLocation(path, area);
}

export function communityPartnerBuyerSignup(area: DirectoryLocation | null, recruit: string | null, ambassador: string | null): string {
  const path = withAmbassadorCapture(withRecruitCode('/account/signup', recruit), ambassador);
  if (!area?.city) return path;
  const params = new URLSearchParams(path.split('?')[1] || '');
  params.set('next', withDirectoryLocation('/home?community=1', area));
  return '/account/signup?' + params;
}

export function communityPartnerCaption(area: DirectoryLocation | null): string {
  const place = area?.city ? ` in ${area.city}, ${area.state}` : ' in your town';
  return `Discover independent businesses, local specials and products${place} on Beezio. Business owners can create a free page or storefront. Use my invite to create your free account. I may earn compensation from qualifying referred purchases or sales.`;
}

// An email confirmation can open on a different device. Carry only these
// narrowly scoped, validated continuation hints; never an arbitrary URL.
export function communityPartnerContinuationPath(value: unknown): string | null {
  const safe = safePostAuthPath(value);
  if (!safe) return null;
  if (safe === COMMUNITY_PARTNER_ACCOUNT_PATH) return safe;
  const target = new URL(safe, 'https://beezio.co');
  if (target.origin !== 'https://beezio.co' || target.pathname !== '/home' || target.hash || target.searchParams.get('community') !== '1') return null;
  const area = readDirectoryLocation(target.searchParams);
  return area?.city ? withDirectoryLocation('/home?community=1', area) : null;
}
