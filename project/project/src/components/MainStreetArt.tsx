import { CalendarDays, CarFront, Coffee, Compass, Home, ShoppingBag, Store, Tag, Wrench } from 'lucide-react';
import './mainStreet.css';

const artwork = {
  dining: Coffee, shops: ShoppingBag, services: Wrench, automotive: CarFront,
  places: Compass, homes: Home, events: CalendarDays, deals: Tag, business: Store,
};

export function mainStreetKind(category = ''): keyof typeof artwork {
  const label = category.toLowerCase().replace(/[-_]/g, ' ');
  if (/\b(auto|automotive|cars?|vehicles?)\b/.test(label)) return 'automotive';
  if (/home|estate|property|housing/.test(label)) return 'homes';
  if (/event|wedding/.test(label)) return 'events';
  if (/deal|coupon/.test(label)) return 'deals';
  if (/coffee|food|eat|restaurant|dining|café|cafe/.test(label)) return 'dining';
  if (/tour|hotel|motel|lodg|attraction|things to do/.test(label)) return 'places';
  if (/service|repair|mechanic/.test(label)) return 'services';
  if (/shop|retail/.test(label)) return 'shops';
  return 'business';
}

/** Category artwork, not a photograph or the merchant’s logo. */
export default function MainStreetArt({ category }: { category?: string }) {
  const kind = mainStreetKind(category);
  const Icon = artwork[kind];
  return <span className="main-street-art" data-street-art={kind} aria-hidden="true"><span><Icon /></span></span>;
}
