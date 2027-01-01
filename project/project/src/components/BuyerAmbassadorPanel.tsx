import InfluencerDashboard from './InfluencerDashboard';
import CommunityPartnerShareKit from './CommunityPartnerShareKit';
import AccountPayoutDashboard from './AccountPayoutDashboard';
import { freeHostingSignup, paymentsAvailable } from '../utils/freeHostingSignup';

export default function BuyerAmbassadorPanel() {
  return (
    <section aria-label="Buyer referral rewards" className="min-w-0 space-y-6">
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 sm:p-6">
        <p className="text-xs font-bold uppercase tracking-widest text-amber-800">Beezio Referral Program</p>
        <h2 className="mt-2 text-2xl font-bold text-slate-950">One account. One personal invite.</h2>
        <p className="mt-3 text-sm leading-6 text-slate-800">Use your current account to invite shoppers and business owners. You do not need a separate store, a paid membership, a team or a new referral account.</p>
        <ul className="mt-4 space-y-2 text-sm leading-6 text-slate-800">
          <li><strong>Refer shoppers:</strong> eligible completed purchases can qualify under referral terms.</li>
          <li><strong>Refer businesses:</strong> eligible completed sales can qualify under referral terms.</li>
          <li><strong>No payment for recruitment:</strong> fees, holds, refunds and eligibility follow the applicable terms.</li>
        </ul>
        <p className="mt-4 text-sm text-slate-700">Shopping and referrals stay in this account. No store or business setup is required. Rewards depend on qualifying transactions, not signups or your own purchases.</p>
      </div>
      {!paymentsAvailable && <p className="rounded-xl bg-amber-50 p-4 text-sm text-slate-800">Payments are currently paused. Existing invite links and attribution remain available; no new advertising reward or income guarantee is offered.</p>}
      <CommunityPartnerShareKit />
      <InfluencerDashboard buyerView />
      {!(freeHostingSignup && !paymentsAvailable) && <AccountPayoutDashboard ambassadorOnly />}
    </section>
  );
}
