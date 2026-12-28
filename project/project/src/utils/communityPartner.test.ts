import { describe, expect, it } from 'vitest';
import { buildCommunityPartnerInvite, communityPartnerArea, communityPartnerBuyerSignup, communityPartnerCaption, communityPartnerContinuationPath, communityPartnerRedirect, COMMUNITY_PARTNER_ACCOUNT_PATH } from './communityPartner';

describe('community partner shares use existing referral paths', () => {
  it('carries one account identity and town through both shopper and business flow', () => {
    const area = communityPartnerArea('Daytona Beach', 'Florida');
    const invite = new URL(buildCommunityPartnerInvite('BZO123', area));
    expect(invite.origin).toBe('https://beezio.co');
    expect(invite.pathname).toBe('/i/BZO123');
    const join = new URL(communityPartnerRedirect('BZO123', invite.searchParams), invite.origin);
    expect(join.pathname).toBe('/join');
    expect(join.searchParams.get('recruit')).toBe('BZO123');
    expect(join.searchParams.get('ambassador')).toBe('BZO123');
    expect(join.searchParams.get('community')).toBe('1');
    expect(join.searchParams.get('state')).toBe('FL');
    expect(join.searchParams.get('city')).toBe('Daytona Beach');
    const shopper = new URL(communityPartnerBuyerSignup(area, join.searchParams.get('recruit'), join.searchParams.get('ambassador')), invite.origin);
    expect(shopper.pathname).toBe('/account/signup');
    expect(shopper.searchParams.get('recruit')).toBe('BZO123');
    expect(shopper.searchParams.get('ambassador')).toBe('BZO123');
    expect(shopper.searchParams.get('next')).toBe('/home?community=1&city=Daytona+Beach&state=FL');
  });
  it('does not change legacy account or printed seller invites', () => {
    expect(communityPartnerRedirect('BZO123', new URLSearchParams('intent=sell'))).toBe('/signup?intent=sell&recruit=BZO123&ambassador=BZO123');
    expect(communityPartnerRedirect('BZO123', new URLSearchParams())).toBe('/join?recruit=BZO123&ambassador=BZO123');
  });
  it('refuses invalid account codes or invalid locations and includes material connection disclosure', () => {
    expect(buildCommunityPartnerInvite('../admin', null)).toBe('');
    expect(buildCommunityPartnerInvite('', null)).toBe('');
    expect(communityPartnerArea('Daytona Beach', 'ZZ')).toBeNull();
    expect(communityPartnerCaption(null)).toContain('I may earn compensation');
  });
  it('whitelists only partner continuation paths for cross-device email return', () => {
    expect(communityPartnerContinuationPath(COMMUNITY_PARTNER_ACCOUNT_PATH)).toBe(COMMUNITY_PARTNER_ACCOUNT_PATH);
    expect(communityPartnerContinuationPath('/home?community=1&city=Pella&state=IA&recruit=ignored&other=ignored')).toBe('/home?community=1&city=Pella&state=IA');
    for (const path of ['https://example.com', '//evil.example', '/admin', '/account?tab=orders', '/home?city=Pella&state=IA', '/home?community=1&city=Pella&state=ZZ', '/home?community=1&city=Pella&state=IA#foo']) {
      expect(communityPartnerContinuationPath(path)).toBeNull();
    }
  });
});
