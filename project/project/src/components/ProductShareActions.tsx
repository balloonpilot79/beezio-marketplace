import { NATIONAL_GIVEAWAY_PUBLIC_ACTIVE } from '../../shared/nationalGiveaway';
import {trackVisitorAction} from '../lib/visitorConversionAnalytics';
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Share2, Copy, Facebook, Gift } from 'lucide-react';
import {giveawayEntryHref,giveawayShareHint,hasGiveawayHint} from '../utils/giveawayEntry';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { DISCLOSURE } from '../utils/promotionKit';
import { getBusinessAccountRoles } from '../utils/accountRoles';
import { supabase } from '../lib/supabase';
import { nextBusinessSharePackage, businessShareStorage } from '../utils/giveawayShareCaption';

interface Props {
  productId: string;
  productUrl: string;
  title: string;
  price: number;
  commission?: number;
  canPromote?: boolean;
  businessView?: boolean;
}

type Mode = 'sale' | 'earn' | 'invite';

export default function ProductShareActions({ productId, productUrl, title, price, commission = 0, canPromote = false, businessView = false }: Props) {
  const { user, profile, userRoles, currentRole } = useAuth();
  const [selectedMode, setMode] = useState<Mode>('sale');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const businessRoles = getBusinessAccountRoles(userRoles, profile?.primary_role, profile?.role, currentRole);
  const promoter = businessView && Boolean(user) && (businessRoles.includes('affiliate') || businessRoles.includes('seller'));
  const influencer = businessView && Boolean(user) && businessRoles.includes('influencer');
  const mode = (selectedMode === 'earn' && promoter && canPromote) || (selectedMode === 'invite' && influencer)
    ? selectedMode : 'sale';
  const productLink = new URL(productUrl, window.location.origin).toString();
  const giveawayTarget=giveawayShareHint(productLink);

  async function destination(channel: 'copy' | 'facebook'): Promise<string> {
    if (mode === 'invite') {
      if (!influencer || !profile?.referral_code) throw new Error('Activate your influencer role and referral code to share a credited invitation.');
      const invite = new URL('/signup', window.location.origin);
      invite.searchParams.set('recruit', String(profile.referral_code));
      return invite.toString();
    }
    if (!promoter || !canPromote) {
      if (mode === 'earn') throw new Error('Log in with an affiliate or seller role to generate your own earning link.');
      return productLink;
    }
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) throw new Error('Sign in to generate your tracked product link.');
    const response = await fetch('/api/affiliate/link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ target_type: 'product', target_id: productId, target_path: new URL(productLink).pathname, source: channel, title }),
    });
    const data = await response.json();
    if (!response.ok || !data.trackedUrl) throw new Error(data.error || 'Could not generate a tracked link.');
    return String(data.trackedUrl);
  }

  async function share(channel: 'copy' | 'facebook') {
    // Reserve the share window during the user gesture; awaiting a tracked link
    // first can cause mobile browsers to block the Facebook popup.
    const shareWindow = channel === 'facebook' ? window.open('about:blank', '_blank') : null;
    setBusy(true);
    setError('');
    setCopied(false);
    try {
      const destinationUrl = await destination(channel);
      const packet = mode === 'invite' ? null : nextBusinessSharePackage(title,destinationUrl,businessShareStorage());
      const url = packet?.url ?? destinationUrl;
      const caption = mode === 'sale'
        ? `${title} — $${price.toFixed(2)}. Shop here: ${url}`
        : mode === 'earn'
          ? `Love ${title}? Earn by sharing products with your free Beezio store. Product: ${url}`
          : `Want to earn online? Open a free Beezio store, promote products, or refer others: ${url}`;
      const brandedCaption = packet ? caption+'\n\n'+packet.caption : caption;
      const message = mode !== 'invite' && promoter && canPromote ? `${brandedCaption}\n\n${DISCLOSURE}` : brandedCaption;
      if (channel === 'facebook') {
        // Facebook builds its preview from the shared URL's Open Graph metadata.
        if(mode==='sale')trackVisitorAction('share_channel_click',{item_kind:'product',action_kind:'facebook'});
        const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
        if (shareWindow && !shareWindow.closed) {
          shareWindow.location.replace(facebookUrl);
        } else {
          // Popup-blocked browsers can still navigate the current tab.
          window.location.assign(facebookUrl);
        }
      } else {
        try {
          await navigator.clipboard.writeText(message);
          if(mode==='sale')trackVisitorAction('share_link_copied',{item_kind:'product',action_kind:'copy'});
          setCopied(true);
        } catch {
          window.prompt('Copy your share message:', message);
        }
      }
    } catch (e) {
      shareWindow?.close();
      setError(e instanceof Error ? e.message : 'Unable to share this product.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-gray-200 p-3 text-sm" onClick={e => e.stopPropagation()}>
      <div className="flex items-center gap-2 font-semibold text-gray-800"><Share2 size={16} /> Share this product</div>
      {businessView && (promoter || influencer) && <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Choose sharing purpose">
        <button type="button" onClick={() => setMode('sale')} aria-pressed={mode === 'sale'} className={`rounded-lg px-2 py-2 ${mode === 'sale' ? 'bg-indigo-100 text-indigo-900' : 'bg-gray-100'}`}>Share product</button>
        {promoter && canPromote && <button type="button" onClick={() => setMode('earn')} aria-pressed={mode === 'earn'} className={`rounded-lg px-2 py-2 ${mode === 'earn' ? 'bg-indigo-100 text-indigo-900' : 'bg-gray-100'}`}>Earn by sharing</button>}
        {influencer && <button type="button" onClick={() => setMode('invite')} aria-pressed={mode === 'invite'} className={`rounded-lg px-2 py-2 ${mode === 'invite' ? 'bg-indigo-100 text-indigo-900' : 'bg-gray-100'}`}>Invite to earn</button>}
      </div>}
      {mode === 'earn' && <p className="mt-2 text-gray-600">{canPromote && commission > 0 ? `Listed affiliate earning: $${commission.toFixed(2)} per qualifying sale.` : 'An eligible affiliate product and your own tracked link are required to earn.'}</p>}
      {mode === 'invite' && <p className="mt-2 text-gray-600">Influencer referral credit requires an active influencer account and its referral code.</p>}
      {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
      {promoter && canPromote && <Link to={`/business/promote?product=${encodeURIComponent(productId)}`} className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-lg bg-amber-400 px-3 py-3 font-bold text-slate-900"><Share2 size={16}/>Promote this product</Link>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => share('facebook')} className="flex items-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-white disabled:opacity-50"><Facebook size={16}/> Facebook</button>
        <button type="button" disabled={busy} onClick={() => share('copy')} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-gray-800 disabled:opacity-50"><Copy size={16}/>{copied ? 'Copied' : 'Copy post'}</button>
      </div>
      {NATIONAL_GIVEAWAY_PUBLIC_ACTIVE&&mode==='sale'&&hasGiveawayHint(giveawayTarget)&&<a className="town-giveaway-button mt-2" href={giveawayEntryHref(giveawayTarget)}><Gift size={16}/> Enter giveaway on Beezio (optional)</a>}
    </div>
  );
}
