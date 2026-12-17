import TownDirectStays from './TownDirectStays';
import TownPublishLinks from './TownPublishLinks';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import TownTodaySpotlight, { type TownTodayListings } from './TownTodaySpotlight';
import { TownFeaturedShowcase } from './TownFeaturedShowcase';
import TownLocalBusinesses from './TownLocalBusinesses';
import { usePublicStores } from '../hooks/usePublicStores';
import { townHomepageBusinesses } from '../utils/townHomepageMedia';
import TownHomeShelf from './TownHomeShelf';
import { findShoppingAreas } from '../utils/homeShoppingArea';
import { mountDaytona } from './daytonaMarket.js';
import { useBusinessActivity } from '../hooks/useBusinessActivity';
import { isUpcomingBusinessEvent } from '../utils/upcomingBusinessEvents';
import { publicActivityPhoto } from '../utils/localActivity';
import { activityPath, isActivityId } from '../../shared/publicBusinessActivity';
import type { SpotlightCard } from '../utils/townPowerhouseSpotlight';

import { pilotTowns, type PilotTown } from '../utils/pilotTowns';

export default function DaytonaMarket({ town, deals, setMarketplaceTarget, setClassifiedTarget, spotlight, localDirectoryPreview }: { town: PilotTown; deals: SpotlightCard[]; spotlight?: TownTodayListings; localDirectoryPreview?: ReactNode; setMarketplaceTarget?: (target: Element | null) => void; setClassifiedTarget?: (target: Element | null) => void }) {
  const [name, state] = pilotTowns[town];
  const { stores } = usePublicStores();
  const { rows: publishedEvents } = useBusinessActivity('events', state, undefined, true, name);
  const ref = useRef<HTMLDivElement>(null);
  const area = useMemo(() => ({ city: name, state, zip: '' }), [name, state]);
  const [todayTarget, setTodayTarget] = useState<Element | null>(null);
  const [browseTarget, setBrowseTarget] = useState<Element | null>(null);
  const [publishTarget, setPublishTarget] = useState<Element | null>(null);
  const [staysTarget, setStaysTarget] = useState<Element | null>(null);
  const [featuredTarget, setFeaturedTarget] = useState<Element | null>(null);
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const root = host.shadowRoot || mountDaytona(host, { town, assetBase: '/daytona-market/', platformDeals: deals, findTowns: findShoppingAreas });
    setBrowseTarget(root.querySelector('[data-town-home-shelf]'));
    setTodayTarget(root.querySelector('[data-town-today-spotlight]'));
    setPublishTarget(root.querySelector('[data-town-publish-links]'));
    setStaysTarget(root.querySelector('[data-daytona-stays]'));
    setFeaturedTarget(root.querySelector('[data-town-featured-mount]'));
    setMarketplaceTarget?.(root.querySelector('[data-town-marketplace-picks]'));
    setClassifiedTarget?.(root.querySelector('[data-town-classified-picks]'));
  }, [town, deals, setMarketplaceTarget, setClassifiedTarget]);
  useEffect(() => {
    const root = ref.current?.shadowRoot;
    if (!root) return;
    const zone = state === 'FL' ? 'America/New_York' : 'America/Chicago';
    const date = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: zone });
    const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone });
    const rows = publishedEvents.filter(row => row.city?.trim().toLowerCase() === name.toLowerCase()
      && row.state === state && isActivityId(row.id) && isUpcomingBusinessEvent(row)).map(row => ({
      id: row.id,
      title: row.title,
      place: row.venue || name,
      desc: row.description || '',
      when: date.format(new Date(row.starts_at)) + ' · ' + clock.format(new Date(row.starts_at)) + '–' + clock.format(new Date(row.ends_at)) + (state === 'FL' ? ' ET' : ' CT'),
      starts: row.starts_at,
      until: row.ends_at,
      url: 'https://beezio.co' + activityPath('events', row.id),
      photo: publicActivityPhoto(row.image_url),
      native: true,
    }));
    root.dispatchEvent(new CustomEvent('beezio:published-town-events', { detail: rows }));
  }, [town, state, name, publishedEvents]);
  useEffect(() => {
    const entries = townHomepageBusinesses(stores, area).flatMap(store => store.storePath?.startsWith('/store/') ? [{
      name: store.name, context: name, desc: store.description || '',
      kind: 'Business', terms: store.directory?.category || '',
      url: new URL(store.storePath, 'https://beezio.co').href,
      action: 'Visit storefront',
    }] : []);
    ref.current?.shadowRoot?.dispatchEvent(new CustomEvent('beezio:local-stores', { detail: entries }));
  }, [name, stores, area]);
  return <div data-daytona-market data-town={town} ref={ref}>
    {publishTarget && createPortal(<TownPublishLinks area={area} />, publishTarget)}
    {browseTarget && createPortal(<TownHomeShelf area={area} independentDealsPath={town === 'daytona-beach' ? '/directory/fl/daytona-beach/deals' : undefined} directoryPath={'/directory/' + state.toLowerCase() + '/' + town + '?view=directory#businesses'} />, browseTarget)}
    {todayTarget && spotlight && createPortal(<TownTodaySpotlight location={area} rows={spotlight} />, todayTarget)}
    {staysTarget && createPortal(<TownDirectStays location={area} />, staysTarget)}
    {featuredTarget && createPortal(<><TownFeaturedShowcase location={area} stores={stores} /><TownLocalBusinesses location={area} stores={stores} exclude={town === 'ottumwa' ? ['christiansicecream'] : []} limit={Infinity} photosOnly={town === 'daytona-beach'} />{town !== 'daytona-beach' && localDirectoryPreview}</>, featuredTarget)}
    <h1>{name}, {state}</h1>
    <a href={'/directory/' + state.toLowerCase() + '/' + town + '?view=directory'}>Browse the local business directory</a>
  </div>;
}
