import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
vi.mock('../utils/freeHostingSignup',()=>({paymentsAvailable:false}));
import { MarketplaceReferralRules } from './MarketplaceFeeRules';
describe('public referral rules while payment is paused',()=>{
 it('states the no-referrer rule and no optional ad rates or guarantees',()=>{
   const html=renderToStaticMarkup(<MarketplaceReferralRules/>);
   expect(html).toContain('No referrer means no referral commission');
   expect(html).toContain('No reward for signing up');
   expect(html).toContain('No downlines, territories or upfront fee');
   expect(html).toContain('no advertising commission rate has been approved');
   expect(html).toContain('Marketplace payments are paused');
   expect(html).not.toContain('per eligible item');
 });
});
