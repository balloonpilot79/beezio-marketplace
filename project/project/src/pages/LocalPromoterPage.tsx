import { Link, useSearchParams } from 'react-router-dom';
import { directoryMarkets, isDirectoryMarket } from '../../shared/directoryPilot';
import PublicLayout from '../components/layout/PublicLayout';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { withDirectoryLocation } from '../utils/directoryLocation';
import { normalizeUsState } from '../utils/locationMatching';
import { withRecruitCode } from '../utils/referralSharing';

export function getLocalPromoterLinks(params: URLSearchParams) {
  const town = params.get('town') || '';
  const state = isDirectoryMarket(town) ? normalizeUsState(town.slice(-2)) : '';
  const townSlug = state ? town : '';
  const pilot = townSlug ? directoryMarkets[townSlug as keyof typeof directoryMarkets] : undefined;
  const city = state ? pilot?.city || town.slice(0, -3).split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ') : '';
  const location = state ? { city, state, zip: '' } : null;
  const recruit = (params.get('recruit') || params.get('influencer') || params.get('ic') || '').trim().slice(0, 120);
  const nextParams = new URLSearchParams();
  if (townSlug) nextParams.set('town', townSlug);
  if (recruit) nextParams.set('recruit', recruit);
  const next = '/promote' + (nextParams.size ? '?' + nextParams : '');
  const login = '/auth/login?' + new URLSearchParams({ audience: 'business', next });
  return {
    townSlug,
    location,
    login,
    editor: withDirectoryLocation('/business/events?type=community', location),
    signup: withDirectoryLocation(withRecruitCode('/signup?intent=community', recruit), location),
    referralSignup: '/signup?' + new URLSearchParams({ role: 'influencer', ...(recruit ? { recruit } : {}) }),
  };
}

export default function LocalPromoterPage() {
  const [params] = useSearchParams();
  const { user, hasRole, loading } = useAuth();
  const { townSlug, location, login, editor, signup, referralSignup } = getLocalPromoterLinks(params);
  const canPublish = Boolean(user && (hasRole('seller') || hasRole('admin')));
  const townName = location?.city ? location.city + ', ' + location.state : '';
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
      <section className="bz-panel space-y-3 p-5" aria-labelledby="local-referrals">
        <h2 id="local-referrals" className="text-xl font-bold">Earn through local referrals</h2>
        <p>Invite local sellers and promoters to Beezio. Eligible marketplace sales can earn referral commissions. Beezio doesn’t pay for submitting an event or clicking an outside ticket link. Earnings aren’t guaranteed.</p>
        <div className="flex flex-wrap gap-3">
          <Link className="bz-text-link" to="/referrals">How Beezio referrals work</Link>
          {!loading && (canPublish
            ? <Link className="bz-text-link" to="/business/invites">Open your referral tools</Link>
            : !user && <Link className="bz-text-link" to={referralSignup}>Join the referral program</Link>)}
        </div>
      </section>
    </div>
  </PublicLayout>;
}
