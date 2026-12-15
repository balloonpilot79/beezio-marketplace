import { useState } from 'react';
import { Link } from 'react-router-dom';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import type { SpotlightCard, SpotlightKind } from '../utils/townPowerhouseSpotlight';
import { listingPrice } from '../../shared/classifiedListings';
import { trackTownListingClick } from '../lib/townDiscoveryAnalytics';
import { isProductPlaceholder } from '../utils/imageHelpers';

export type TownTodayListings = Partial<Record<SpotlightKind, SpotlightCard[]>>;
const options: { kind: SpotlightKind; badge: string; action: string }[] = [
  { kind: 'deals', badge: 'Local deal', action: 'See the offer' },
  { kind: 'properties', badge: 'Local home or land', action: 'View property & contact' },
  { kind: 'vehicles', badge: 'Local vehicle', action: 'View vehicle & contact' },
  { kind: 'products', badge: 'Local marketplace find', action: 'View product' },
];
const analyticsKinds = { properties: 'property', vehicles: 'vehicle', deals: 'deal', products: 'product' } as const;

export default function TownTodaySpotlight({ location, rows }: { location: DirectoryLocation; rows: TownTodayListings }) {
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const now = Date.now();
  const featured = options.flatMap(option => (rows[option.kind] || [])
    .filter(card => card.image && !isProductPlaceholder(card.image) && !failed.has(card.id) && (!card.ends || card.ends > now))
    .slice(0, 1).map(card => ({ ...option, card })));
  if (!featured.length) return null;
  const [lead, ...other] = featured;
  function cardLink({ card, kind, badge, action }: typeof lead, primary = false) {
    return <Link key={kind + card.id} to={withDirectoryLocation(card.href, location)}
      className={primary ? 'town-today-lead' : 'town-today-card'}
      onClick={() => trackTownListingClick({ viewer: location, origin: location, kind: analyticsKinds[kind], listingId: card.id })}>
      <img src={card.image} width="640" height="420" decoding="async" loading="lazy" alt=""
        onError={() => setFailed(previous => new Set(previous).add(card.id))} />
      <div><p className="town-today-badge">{badge}</p><h3>{card.title}</h3>
        {card.price != null && <p className="town-today-price">{listingPrice(card.price)}</p>}
        <span className="town-today-action">{action} →</span>
      </div>
    </Link>;
  }
  return <section className="town-today" aria-label={`Featured near you in ${location.city}`}>
    <h2 className="town-showcase-heading">Today in {location.city}</h2>
    {cardLink(lead, true)}
    {other.length > 0 && <div className="town-today-side">{other.slice(0, 2).map(item => cardLink(item))}</div>}
  </section>;
}
