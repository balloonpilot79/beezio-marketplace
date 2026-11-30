import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { businessFollowsApi } from '../lib/businessFollows';

export default function FollowBusinessButton({ slug }: { slug: string }) {
  const { user } = useAuth();
  const [following, setFollowing] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    businessFollowsApi<{ following: boolean }>(slug, undefined, controller.signal).then(result => {
      if (!controller.signal.aborted) setFollowing(result.following);
    }).catch(error => {
      if (!controller.signal.aborted) setError(error.message);
    });
    return () => controller.abort();
  }, [slug, userId]);

  if (!userId) return <Link className="underline" to={'/auth/login?next=' + encodeURIComponent('/store/' + slug)}>Sign in to follow</Link>;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button className="min-h-11 rounded-lg border border-current px-3 font-semibold disabled:opacity-60"
        disabled={following === undefined || busy} type="button" aria-pressed={following}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            const result = await businessFollowsApi<{ following: boolean }>(slug, !following);
            setFollowing(result.following);
          } catch (error) {
            setError(error instanceof Error ? error.message : 'Could not update your follow.');
          } finally {
            setBusy(false);
          }
        }}>{busy ? 'Saving…' : following ? 'Unfollow business' : 'Follow business'}</button>
      {following && <Link className="underline" to="/following">Business updates</Link>}
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
