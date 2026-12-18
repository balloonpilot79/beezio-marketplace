import { Gift } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import type { DirectoryLocation } from '../utils/directoryLocation';
import './giveawayDiscovery.css';

export function giveawayMarket(area?: DirectoryLocation | null) {
  if (!area?.city || !/^[A-Z]{2}$/.test(area.state)) return '';
  const city = area.city.normalize('NFKD').replace(/\p{M}|['’]/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  return city ? city+'-'+area.state.toLowerCase() : '';
}
export function giveawayLink(area?: DirectoryLocation | null, search='', entry=false) {
  const params=new URLSearchParams(), incoming=new URLSearchParams(search);
  const market=giveawayMarket(area);
  if(market) params.set('market',market);
  for(const key of ['ref','ambassador','recruit','influencer','ic']) {
    const value=incoming.get(key);
    if(value && /^[A-Za-z0-9_-]{1,64}$/.test(value)) params.set(key,value);
  }
  return '/giveaways'+(params.size?'?'+params:'')+(entry?'#giveaway-entry':'');
}

export default function TownGiveawayBanner({area}: {area?:DirectoryLocation|null}) {
  const {search}=useLocation();
  return <section className="town-giveaway-banner" aria-label="Beezio local giveaways">
    <span className="town-giveaway-icon"><Gift size={23} aria-hidden="true"/></span>
    <div><strong>Discover Beezio Local Giveaways</strong><p>Share a local business for a chance to win a gift card. Free entry without sharing is always available.</p></div>
    <a className="town-giveaway-button" href={giveawayLink(area,search,true)}>Enter free · Giveaways</a>
  </section>;
}
