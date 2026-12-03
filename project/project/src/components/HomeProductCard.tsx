import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

export default function HomeProductCard({ href, state, id, image, title, seller, price, available }: {
  href: string; state?: unknown; id: string; image: ReactNode; title: string; seller: string;
  price: string; available: boolean;
}) {
  return <Link to={href} state={state} data-discovery-product={id} className="hm-product-card">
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
  </Link>;
}
