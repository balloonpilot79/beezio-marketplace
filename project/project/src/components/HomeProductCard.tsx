import ActivityShareButton from './ActivityShareButton';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

export default function HomeProductCard({ href, state, id, image, title, seller, price, available }: {
  href: string; state?: unknown; id: string; image: ReactNode; title: string; seller: string;
  price: string; available: boolean;
}) {
  if (!image) return <div className="border-b border-slate-200 py-2">
    <Link className="bz-text-link" to={href} state={state} data-discovery-product={id}>{title} ↗</Link>
    <p className="text-sm text-slate-600">{price} · {seller}{!available ? ' · Out of stock' : ''}</p>
    <ActivityShareButton path={href} title={title} compact />
  </div>;
  return <article className="hm-product-card">
    <Link className="block flex-1" to={href} state={state} data-discovery-product={id}>
    <div className="hm-product-image">
      {image}
      {!available && <span className="hm-stock-label">Out of stock</span>}
    </div>
    <div className="hm-product-info">
      <p className="hm-product-seller">{seller}</p>
      <h3>{title}</h3>
      <div className="hm-product-bottom">
        <strong>{price}</strong>
        <span aria-hidden="true"><ArrowRight size={17} /></span>
      </div>
      <p className="hm-product-detail">See product &amp; delivery details</p>
    </div>
    </Link>
    <div className="px-3 pb-3"><ActivityShareButton path={href} title={title} /></div>
  </article>;
}
