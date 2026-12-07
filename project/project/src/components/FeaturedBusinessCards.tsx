import type { ReactNode } from 'react';
import ActivityShareButton from './ActivityShareButton';
import { Link } from 'react-router-dom';
import { ArrowRight, Store } from 'lucide-react';

export default function FeaturedBusinessCards({ entries, compactSingle = false }: { compactSingle?: boolean; entries: {
  id: string; path: string; name: string; image?: ReactNode; caption?: string;
}[] }) {
  if (!entries.length) return null;
  return <section className="hm-stores-section" aria-labelledby="featured-business-heading">
    <div className="hm-section-heading">
      <h2 id="featured-business-heading">{entries.length === 1 ? 'Featured business' : 'Featured businesses'}</h2>
    </div>
    <div className={compactSingle && entries.length === 1 ? "hm-store-grid hm-single-feature" : "hm-store-grid"}>
      {entries.map(entry => <article key={entry.id} className="hm-store-card hm-featured-share-card relative">
        <Link to={entry.path} className="hm-featured-business-link">
          {entry.image || <div className="hm-store-image-placeholder"><Store size={36} aria-hidden="true" /></div>}
          <div>
            <h3>{entry.name}</h3>
            {entry.caption && <p>{entry.caption}</p>}
            <span className="mt-2 inline-flex items-center gap-1 text-sm font-semibold">Visit business <ArrowRight size={15} /></span>
          </div>
        </Link>
        <aside className="px-3 pb-3"><ActivityShareButton path={entry.path} title={entry.name} compact={compactSingle && entries.length === 1} /></aside>
      </article>)}
    </div>
  </section>;
}
