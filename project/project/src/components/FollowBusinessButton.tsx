import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { businessFollowsApi, notificationsChanged, trackFollowActivity } from '../lib/businessFollows';
import type { FollowTarget } from '../../shared/following';
import ActivityShareButton from './ActivityShareButton';

type Props = ({ slug: string; name: string } | { listing: string; name: string; source?: 'product' | 'event' | 'promotion' } | { city: string; state: string }) & { compact?: boolean };

export default function FollowBusinessButton(props: Props) {
  const { user } = useAuth();
  const location = useLocation();
  const store = 'slug' in props ? props.slug : '';
  const listing = 'listing' in props ? props.listing : '';
  const source = 'source' in props ? props.source : undefined;
  const city = 'city' in props ? props.city : '';
  const state = 'state' in props ? props.state : '';
  const community = Boolean(city && state);
  const target: FollowTarget = store ? { store } : listing ? { listing, ...(source ? { source } : {}) } : { city, state };
  const targetKey = store || listing || city + ',' + state;
  const [result, setResult] = useState<{ key: string; user: string; following: boolean }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const userId = user?.id;
  const following = result?.key === targetKey && result.user === userId ? result.following : undefined;

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    setError('');
    const activeTarget = store ? { store } : listing ? { listing, ...(source ? { source } : {}) } : { city, state };
    businessFollowsApi(activeTarget, undefined, controller.signal).then(response => {
      if (!controller.signal.aborted) setResult({ key: targetKey, user: userId, following: response.following });
    }).catch(error => {
      if (!controller.signal.aborted) setError(error.message);
    });
    return () => controller.abort();
  }, [targetKey, store, listing, city, state, source, userId]);

  const label = community ? 'Follow ' + city : props.compact ? 'Follow' : 'Follow This Business';
  const name = 'name' in props ? props.name : city;
  const sharePath = store ? '/store/' + store : listing && source === 'product' ? location.pathname : '';
  return <section className="text-slate-900" aria-label={community ? label : 'Stay Connected!'}>
    {!community && !props.compact && <>
      <h2 className="font-bold">Stay Connected!</h2>
      <p className="mb-3 mt-1 text-sm text-slate-700">Follow this business to stay up to date on its latest deals, specials, new listings and upcoming events.</p>
    </>}
    <div className="flex flex-wrap items-center gap-3">
      {!userId ? <Link className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-3 text-sm font-semibold" to={'/auth/login?next=' + encodeURIComponent(location.pathname + location.search)}>{label}</Link>
        : <button className="min-h-11 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-white disabled:opacity-60"
          disabled={busy} type="button" aria-pressed={following === true}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              const response = await businessFollowsApi(target, !following);
              setResult({ key: targetKey, user: userId, following: response.following });
              window.dispatchEvent(new Event(notificationsChanged));
            } catch (error) {
              setError(error instanceof Error ? error.message : 'Could not update your follow.');
            } finally {
              setBusy(false);
            }
          }}>{busy ? 'Saving…' : following ? 'Following' : label}</button>}
      {following && <Link className="text-sm font-semibold underline" to="/following?tab=preferences">Manage follow</Link>}
      {sharePath && <ActivityShareButton path={sharePath} title={name} onShare={store ? () => trackFollowActivity('share', { store }) : undefined} />}
    </div>
    {error && <p className="mt-2 text-sm text-red-700" role="alert">{error}</p>}
  </section>;
}
