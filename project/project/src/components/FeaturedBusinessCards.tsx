import type { ReactNode } from 'react';
import ActivityShareButton from './ActivityShareButton';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

export default function FeaturedBusinessCards({ entries, compactSingle = false }: { compactSingle?: boolean; entries: {
  id: string; path: string; name: string; image?: ReactNode; logo?: ReactNode; caption?: string;
}[] }) {
  if (!entries.length) return null;
  return <section className="hm-stores-section" aria-labelledby="featured-business-heading">
    <div className="hm-section-heading">
      <h2 id="featured-business-heading">{entries.length === 1 ? 'Featured business' : 'Featured businesses'}</h2>
    </div>
    <div className={compactSingle && entries.length === 1 ? "hm-store-grid hm-single-feature" : "hm-store-grid"}>
      {entries.map(entry => !entry.image ? <div className="border-b border-slate-200 py-2" key={entry.id}>
        <Link className="bz-text-link" to={entry.path}>{entry.name} ↗</Link>
        <ActivityShareButton path={entry.path} title={entry.name} compact />
      </div> : <article key={entry.id} className="hm-store-card hm-featured-share-card relative">
        <Link to={entry.path} className="hm-featured-business-link">
          {entry.image}
          <div>
            <div className="hm-featured-merchant-name">{entry.logo}<h3>{entry.name}</h3></div>
            {entry.caption && <p>{entry.caption}</p>}
            <span className="mt-2 inline-flex items-center gap-1 text-sm font-semibold">Visit business <ArrowRight size={15} /></span>
          </div>
        </Link>
        <aside className="px-3 pb-3"><ActivityShareButton path={entry.path} title={entry.name} compact={compactSingle && entries.length === 1} /></aside>
      </article>)}
    </div>
  </section>;
}
