import { introductoryPhase, introductoryListingQuote } from '../utils/introductoryPromotion';

export default function IntroductoryPromotionPreview({privateReview = false, now = Date.now()}: {privateReview?:boolean; now?:number}) {
  const phase = introductoryPhase(now);
  if (phase === 'ended' && !privateReview) return null;
  return <section className="bz-panel space-y-2 border border-amber-300 p-5" aria-label="Introductory business promotion">
    <p className="text-xs font-bold uppercase tracking-wider text-amber-800">{privateReview ? 'Private policy preview' : 'Planned introductory business promotion'}</p>
    <h2 className="text-xl font-bold">January 1–March 31, 2027 (Central time)</h2>
    <p><strong>Verified businesses:</strong> Up to 25 concurrent active classified listing slots free, plus one 24-hour Daily Deal and one 7-day Featured Business placement per calendar month, at no charge while the program runs.</p>
    <p className="text-sm">Space is subject to availability and rotation. Each placement is opt-in, unused allowances expire each month, and the campaign ends March 31. Additional advertising remains optional at regular rates; 26+ listings use the regular $29.99 monthly unlimited tier. Five reusable active listing slots are always free.</p>
    <p className="text-sm">After the program ends, there is no automatic paid conversion, renewal or charge. Regular rate card remains below; continuation requires a new choice and approval.</p>
    <p className="rounded-lg bg-amber-50 p-3 text-sm font-semibold">Preview only: {phase==='upcoming'?'planned':phase==='ended'?'introductory dates ended':'within intended dates'}, not available to claim or purchase here. Existing memberships and checkout are unchanged.</p>
    {privateReview && <p className="text-sm">Example: 25 verified active listings = ${introductoryListingQuote(25,true,now).amountCents/100}/month under the proposed date policy. No live entitlement or billing is enabled.</p>}
  </section>
}