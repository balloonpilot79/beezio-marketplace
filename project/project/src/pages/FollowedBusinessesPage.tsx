import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import PublicLayout from '../components/layout/PublicLayout';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { businessFollowsApi } from '../lib/businessFollows';

type FollowFeed = {
  businesses: { slug: string; name: string }[];
  updates: { id: string; title: string; business: string; created_at: string }[];
};

export default function FollowedBusinessesPage() {
  const { user, loading } = useAuth();
  const [feed, setFeed] = useState<FollowFeed>();
  const [error, setError] = useState('');
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    businessFollowsApi<FollowFeed>(undefined, undefined, controller.signal).then(result => {
      if (!controller.signal.aborted) setFeed(result);
    }).catch(error => {
      if (!controller.signal.aborted) setError(error.message);
    });
    return () => controller.abort();
  }, [userId]);

  if (!userId && !loading) return <Navigate to="/auth/login?next=%2Ffollowing" replace />;
  return (
    <PublicLayout>
      <h1 className="text-3xl font-bold">Followed businesses</h1>
      <Link className="bz-text-link mt-3" to="/stores">Find businesses to follow</Link>
      {error ? <p role="alert" className="mt-6">{error}</p> :
        !feed ? <p role="status" className="mt-6">Loading business updates…</p> :
        !feed.businesses.length ? <p className="mt-6">Follow a business from its storefront to see updates here.</p> : (
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            <section className="bz-panel p-5">
              <h2 className="text-xl font-semibold">New listings this week</h2>
              {feed.updates.length ? <ul className="mt-3 divide-y">
                {feed.updates.map(update => <li key={update.id} className="py-3">
                  <Link className="bz-text-link" to={'/product/' + update.id}>{update.title}</Link>
                  <p className="text-sm text-slate-600">{update.business}</p>
                </li>)}
              </ul> : <p className="mt-3">You’re caught up.</p>}
            </section>
            <section className="bz-panel p-5">
              <h2 className="text-xl font-semibold">Businesses you follow</h2>
              <ul className="mt-3 space-y-3">
                {feed.businesses.map(business => <li key={business.slug}>
                  <Link className="bz-text-link" to={'/store/' + business.slug}>{business.name || business.slug}</Link>
                </li>)}
              </ul>
            </section>
          </div>
        )}
    </PublicLayout>
  );
}
