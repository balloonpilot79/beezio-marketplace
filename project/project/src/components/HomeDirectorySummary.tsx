import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  directoryCategories, directoryMarkets, directoryPilotPath, directorySnapshotRoot, isDirectoryManifest,
  type DirectoryManifest, type DirectoryMarket,
} from '../../shared/directoryPilot';

export default function HomeDirectorySummary({ market }: { market: DirectoryMarket }) {
  const [manifest, setManifest] = useState<DirectoryManifest>();
  useEffect(() => {
    const root = import.meta.env.VITE_SUPABASE_URL;
    if (!root) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);

    void fetch(directorySnapshotRoot(root, market) + 'manifest.json', { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (!controller.signal.aborted && isDirectoryManifest(data, market)) setManifest(data);
      })
      .catch(() => {})
      .finally(() => window.clearTimeout(timeout));

    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [market]);

  if (!manifest || manifest.market.slug !== market) return null;
  const city = directoryMarkets[market].city;
  return (
    <section className="hm-shop" aria-labelledby="published-directory-heading">
      <div className="hm-section-heading">
        <h2 id="published-directory-heading">{city} Business Directory</h2>
        <a className="hm-all-link" href={directoryPilotPath(market)}>
          View all {manifest.listing_count.toLocaleString('en-US')} businesses <ArrowRight size={17} aria-hidden="true" />
        </a>
      </div>
      <nav className="hm-local-categories" aria-label={`${city} directory categories`}>
        {(Object.keys(directoryCategories) as Array<keyof typeof directoryCategories>).map(category => {
          const count = manifest.categories[category]?.count;
          return typeof count === 'number' && count > 0 && (
            <a key={category} href={directoryPilotPath(market, category)}>
              {directoryCategories[category]} ({count.toLocaleString('en-US')})
            </a>
          );
        })}
      </nav>
    </section>
  );
}
