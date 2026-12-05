import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { directoryMarkets, isDirectoryMarket } from '../../shared/directoryPilot';
import PublicLayout from '../components/layout/PublicLayout';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { withDirectoryLocation } from '../utils/directoryLocation';
import { normalizeUsState } from '../utils/locationMatching';
import { withRecruitCode } from '../utils/referralSharing';

export function validTownReferral(value: unknown): string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : '';
}

export function townPromoterShareUrl(townSlug: string, accountCode: unknown): string {
  const query = new URLSearchParams();
  if (isDirectoryMarket(townSlug) && normalizeUsState(townSlug.slice(-2))) query.set('town', townSlug);
  const ref = validTownReferral(accountCode);
  if (ref) query.set('ref', ref);
  return 'https://beezio.co/promote' + (query.size ? '?' + query : '') + '#share';
}

export function getLocalPromoterLinks(params: URLSearchParams) {
  const town = params.get('town') || '';
  const state = isDirectoryMarket(town) ? normalizeUsState(town.slice(-2)) : '';
  const townSlug = state ? town : '';
  const pilot = townSlug ? directoryMarkets[townSlug as keyof typeof directoryMarkets] : undefined;
  const city = state ? pilot?.city || town.slice(0, -3).split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ') : '';
  const location = state ? { city, state, zip: '' } : null;
  const recruit = ['recruit', 'influencer', 'ic'].map(name => validTownReferral(params.get(name))).find(Boolean) || '';
  // The town invitation’s ref is a recruitment code, not an affiliate product code.
  const townReferral = validTownReferral(params.get('ref'));
  const signupReferral = recruit || townReferral;
  const nextParams = new URLSearchParams();
  if (townSlug) nextParams.set('town', townSlug);
  if (recruit) nextParams.set('recruit', recruit);
  else if (townReferral) nextParams.set('ref', townReferral);
  const next = '/promote' + (nextParams.size ? '?' + nextParams : '');
  const login = '/auth/login?' + new URLSearchParams({ audience: 'business', next });
  return {
    townSlug,
    location,
    login,
    editor: withDirectoryLocation('/business/events?type=community', location),
    signup: withDirectoryLocation(withRecruitCode('/signup?intent=community', signupReferral), location),
    referralSignup: '/signup?' + new URLSearchParams({ role: 'influencer', ...(signupReferral ? { recruit: signupReferral } : {}) }),
  };
}

export default function LocalPromoterPage() {
  const [params] = useSearchParams();
  const { user, profile, hasRole, loading } = useAuth();
  const { hash } = useLocation();
  const [shareStatus, setShareStatus] = useState('');
  useEffect(() => {
    if (hash === '#share' || hash === '#local-referrals') {
      document.getElementById(hash.slice(1))?.scrollIntoView?.();
    }
  }, [hash]);
  const { townSlug, location, login, editor, signup, referralSignup } = getLocalPromoterLinks(params);
  const canPublish = Boolean(user && (hasRole('seller') || hasRole('admin')));
  const townName = location?.city ? location.city + ', ' + location.state : '';
  const managesReferrals = Boolean(user && ['seller', 'affiliate', 'influencer'].some(role => hasRole(role)));
  const shareCode = managesReferrals && !loading && !profile?.__is_fallback ? validTownReferral(profile?.referral_code) : '';
  const shareUrl = townPromoterShareUrl(townSlug, shareCode);

  async function copyShareLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareStatus('Link copied.');
    } catch {
      setShareStatus('Select and copy the invitation link.');
    }
  }

  async function shareInvite() {
    if (!navigator.share) {
      await copyShareLink();
      return;
    }
    try {
      await navigator.share({ title: townName ? `Become a ${location?.city} Promoter` : 'Become a Beezio Local Promoter', url: shareUrl });
    } catch (error) {
      if (!(error instanceof Error) || error.name !== 'AbortError') await copyShareLink();
    }
  }
  return <PublicLayout contentClassName="max-w-4xl">
    <header className="mb-7 space-y-3">
      <p className="text-sm font-semibold text-slate-600">Beezio Local Promoters</p>
      <h1 className="text-3xl font-bold sm:text-5xl">{townName ? 'Hosting a local event in ' + townName + '?' : 'Hosting a local event?'}</h1>
      <p>Post your event on Beezio for free so people nearby can find and share it.</p>
      {townSlug && <a className="bz-text-link" href={'/towns/' + townSlug}>Back to {location?.city}</a>}
    </header>
    <div className="grid gap-4 sm:grid-cols-2">
      <section className="bz-panel space-y-3 p-5" aria-labelledby="submit-event">
        <h2 id="submit-event" className="text-xl font-bold">Submit a community event</h2>
        <p>You’ll need a free Beezio business account. Add the event’s time, venue, and official ticket or information link if you have one.</p>
        {loading ? <p role="status">Checking your sign-in…</p> : canPublish
          ? <Link className="bz-button bz-button-gold" to={editor}>Submit an event</Link>
          : <div className="flex flex-wrap gap-3">
            <Link className="bz-button bz-button-gold" to={signup}>Create a free business account</Link>
            {!user && <Link className="bz-button bz-button-outline" to={login}>Sign in to post</Link>}
          </div>}
      </section>
      <section id="local-referrals" className="bz-panel scroll-mt-20 space-y-3 p-5" aria-labelledby="local-referrals-title">
        <h2 id="local-referrals-title" className="text-xl font-bold">Earn through local referrals</h2>
        <p>Invite local sellers and promoters to Beezio. Eligible marketplace sales can earn referral commissions. Beezio doesn’t pay for submitting an event or clicking an outside ticket link. Earnings aren’t guaranteed.</p>
        <div className="flex flex-wrap gap-3">
          <Link className="bz-text-link" to="/referrals">How Beezio referrals work</Link>
          {!loading && (canPublish
            ? <Link className="bz-text-link" to="/business/invites">Open your referral tools</Link>
            : !user && <Link className="bz-text-link" to={referralSignup}>Join the referral program</Link>)}
        </div>
      </section>
    </div>
    <section id="share" className="bz-panel mt-5 scroll-mt-20 space-y-3 p-5" aria-labelledby="town-share-title">
      <h2 id="town-share-title" className="text-xl font-bold">Share this promoter invitation</h2>
      <p>{shareCode
        ? 'Your personal invite code is included. You may earn compensation from eligible referrals.'
        : 'Anyone can share this public link. Sign in with an eligible business account to use your personal invite code.'}</p>
      <div className="grid items-start gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
        <QRCodeSVG value={shareUrl} size={160} marginSize={4} title="Scan to open the Beezio promoter invitation" />
        <div className="min-w-0 space-y-2">
          <label htmlFor="town-share-link" className="block font-semibold">Promoter invitation link</label>
          <input id="town-share-link" className="w-full rounded-lg border p-2" value={shareUrl} readOnly onFocus={event => event.currentTarget.select()} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="bz-button bz-button-outline" onClick={() => void copyShareLink()}>Copy link</button>
            <button type="button" className="bz-button bz-button-gold" onClick={() => void shareInvite()}>Share invite</button>
          </div>
          <p role="status">{shareStatus}</p>
          {managesReferrals && !shareCode && <Link className="bz-text-link" to="/business/invites">Manage referral tools</Link>}
        </div>
      </div>
    </section>
  </PublicLayout>;
}
