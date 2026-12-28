import { MARKETPLACE_V4_REFERRAL_COPY } from '../../shared/marketplaceOrderV4';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { getInfluencerPublicCode } from '../utils/promoLinks';
import { copyTextToClipboard } from '../utils/clipboard';
import { buildCommunityPartnerInvite, communityPartnerArea, communityPartnerCaption, communityPartnerTownPath } from '../utils/communityPartner';
import { buildReferralInviteMessage } from '../utils/referralSharing';

export default function CommunityPartnerShareKit() {
  const { user, profile } = useAuth();
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [showTown, setShowTown] = useState(false);
  const profileId = profile?.__is_fallback || profile?.user_id !== user?.id ? '' : String(profile?.id || '');
  const code = profileId ? getInfluencerPublicCode({ referralCode: profile?.referral_code, profileId }) : '';
  const area = communityPartnerArea(city, state);
  const hasTownInput = Boolean(city.trim() || state.trim());
  const url = (!hasTownInput || area) ? buildCommunityPartnerInvite(code, area) : '';
  const caption = communityPartnerCaption(area);
  const copy = async (value: string) => {
    const ok = await copyTextToClipboard(value);
    setCopyStatus(ok ? 'Copied!' : 'Copy did not work. Select and copy the text below.');
  };
  return <section className="rounded-2xl border border-amber-300 bg-white p-5 sm:p-6" aria-labelledby="community-tools-heading">
    <p className="text-xs font-bold uppercase tracking-widest text-amber-800">Beezio Main Street</p>
    <h2 id="community-tools-heading" className="mt-1 text-2xl font-bold text-slate-950">Community partner sharing kit</h2>
    <p className="mt-2 text-sm leading-6 text-slate-700">Run a local group or community page? Use your existing referral account. Share voluntarily, keep control of your own group, and disclose that eligible referrals may earn compensation. No store required.</p>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <label className="text-sm font-semibold text-slate-800">Town (optional)
        <input value={city} maxLength={80} onChange={e => {setCity(e.target.value); setCopyStatus(''); setShowTown(false);}} placeholder="Daytona Beach" className="mt-1 block w-full rounded-lg border border-slate-300 p-3" />
      </label>
      <label className="text-sm font-semibold text-slate-800">State (optional)
        <input value={state} maxLength={30} onChange={e => {setState(e.target.value); setCopyStatus(''); setShowTown(false);}} placeholder="FL" className="mt-1 block w-full rounded-lg border border-slate-300 p-3" />
      </label>
    </div>
    {hasTownInput && !area && <p className="mt-2 text-sm text-slate-600" role="status">Enter a town and valid U.S. state, or leave both blank for a nationwide invite.</p>}
    {!code && <p className="mt-3 text-sm text-slate-600" role="status">Your verified referral profile must finish loading before a link can be created.</p>}
    {url && <>
      <label className="mt-4 block text-sm font-bold text-slate-800">Your tracked invitation
        <input readOnly value={url} className="mt-1 block w-full rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm" />
      </label>
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" onClick={() => void copy(url)} className="bz-button bz-button-gold">Copy invite link</button>
        <button type="button" onClick={() => void copy(buildReferralInviteMessage(caption, url))} className="bz-button bz-button-outline">Copy post with disclosure</button>
        <button type="button" onClick={() => setShowTown(v => !v)} className="bz-button bz-button-outline">{showTown ? 'Hide QR' : 'Show QR'}</button>
      </div>
      <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-slate-800">{caption}</p>
      <p aria-live="polite" className="mt-2 text-sm text-slate-600">{copyStatus}</p>
      {showTown && <div className="mt-3 inline-block rounded-xl border border-slate-200 bg-white p-4 text-center">
        <QRCodeSVG value={url} size={180} includeMargin aria-label="Community partner invite QR code" />
        <p className="text-xs font-semibold text-slate-800">Scan to join through your invite</p>
      </div>}
    </>}
    {area && <p className="mt-4 text-sm"><Link to={communityPartnerTownPath(area)} className="bz-text-link">Preview local shops and offers in {area.city}, {area.state}</Link>. Use the existing individual town, product, or deal share cards; include your tracked invite and disclosure in the caption. Do not share expired or unverified offers.</p>}
    {import.meta.env.VITE_MARKETPLACE_ORDER_PRICING_V4 === 'true' && <p className="mt-4 text-sm leading-6 text-slate-700">{MARKETPLACE_V4_REFERRAL_COPY}</p>}
    <p className="mt-4 text-xs leading-5 text-slate-600">Only qualifying transactions can earn rewards under existing program terms. No payment for joining, clicks, or signups; no guaranteed earnings. No new advertising referral terms are included. Share only where permitted.</p>
  </section>;
}
