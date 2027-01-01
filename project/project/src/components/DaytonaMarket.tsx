import { isReadOnlyReleasePreview } from '../utils/releasePreviewHost';
import { useCart } from '../contexts/CartContext';
import {trackTownActionClick} from '../lib/visitorConversionAnalytics';
import TownDirectStays from './TownDirectStays';
import TownSourcedListings, { sourcedListingPhoto, useSourcedTownCards } from './TownSourcedListings';
import TownVisitorGuide from './TownVisitorGuide';
import { useTownHomepageMedia } from '../hooks/useTownHomepageMedia';
import { townCardPhoto } from '../utils/townCardPhoto';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import { normalizeSourcedTitle } from '../../shared/sourcedTownListings';
import TownPublishLinks from './TownPublishLinks';
import TownSavingsFallback from './TownSavingsFallback';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { createPortal } from 'react-dom';
import TownTodaySpotlight, { type TownTodayListings } from './TownTodaySpotlight';
import { TownFeaturedShowcase } from './TownFeaturedShowcase';
import TownEditorialSpotlight, { useTownEditorialSpotlight } from './TownEditorialSpotlight';
import TownLocalBusinesses from './TownLocalBusinesses';
import { usePublicStores } from '../hooks/usePublicStores';
import { townHomepageBusinesses } from '../utils/townHomepageMedia';
import TownHomeShelf from './TownHomeShelf';
import TownGiveawayBanner from './TownGiveawayBanner';
import { useLocalBusinessShare } from './LocalBusinessShare';
import { findShoppingAreas } from '../utils/homeShoppingArea';
import ActivityShareButton from './ActivityShareButton';
import { mountDaytona, type EditorialBusinessMount } from './daytonaMarket.js';
import { useBusinessActivity } from '../hooks/useBusinessActivity';
import { isUpcomingBusinessEvent } from '../utils/upcomingBusinessEvents';
import { publicActivityPhoto } from '../utils/localActivity';
import { activityPath, isActivityId } from '../../shared/publicBusinessActivity';
import type { SpotlightCard } from '../utils/townPowerhouseSpotlight';
import type { MapBusiness } from '../utils/openStreetMapDirectory';
import { canonicalCampaignEdition } from '../../shared/campaignObservation';


export default function DaytonaMarket({ town, location, deals, setMarketplaceTarget, setClassifiedTarget, spotlight, directoryHighlights, claimedStorePaths, savingsBrands, giveawayEmbed = false }: { town: string; location: DirectoryLocation; deals: SpotlightCard[]; spotlight?: TownTodayListings; directoryHighlights?: readonly MapBusiness[]; claimedStorePaths?: ReadonlyMap<string,string|null>; savingsBrands?: string[]; giveawayEmbed?: boolean; setMarketplaceTarget?: (target: Element | null) => void; setClassifiedTarget?: (target: Element | null) => void }) {
  const { city: name, state, zip } = location;
  const { search, pathname } = useLocation();
  const observedEdition = canonicalCampaignEdition(pathname);
  const campaignMarkers = import.meta.env.VITE_BEEZIO_CAMPAIGN_COLLECTOR_ENABLED === 'true' &&
    !giveawayEmbed && observedEdition?.state === state && observedEdition?.townKey === town;
  const directoryParams = new URLSearchParams({view:'directory'});
  const incoming = new URLSearchParams(search);
  for(const key of ['ref','ambassador','recruit','influencer','ic']) {
    const value=incoming.get(key);
    if(value && /^[A-Za-z0-9_-]{1,64}$/.test(value)) directoryParams.append(key,value);
  }
  const directoryPath='/directory/'+state.toLowerCase()+'/'+town;
  const browsePath=directoryPath+'?'+directoryParams;
  const { stores, loading: storesLoading, error: storesError } = usePublicStores();
  const { rows: publishedDeals } = useBusinessActivity('daily_deal', state, undefined, true, name);
  const { rows: publishedEvents } = useBusinessActivity('events', state, undefined, true, name);
  const ref = useRef<HTMLDivElement>(null);
  const eventShare = useLocalBusinessShare();
  const eventShareOpen = useRef(eventShare.open);
  eventShareOpen.current = eventShare.open;
  const area = useMemo(() => ({ city: name, state, zip }), [name, state, zip]);
  const [editorialClock,setEditorialClock]=useState(Date.now);
  const { spotlight: editorialSpotlight, onPhotoError: hideEditorialPhoto }=useTownEditorialSpotlight(area,stores,editorialClock,storesLoading||storesError);
  const media = useTownHomepageMedia(area);
  const [editorialBusinessMounts,setEditorialBusinessMounts]=useState<EditorialBusinessMount[]>([]);
  const [giveawayTarget, setGiveawayTarget] = useState<Element | null>(null);
  const [visitorTarget, setVisitorTarget] = useState<Element | null>(null);
  const [todayTarget, setTodayTarget] = useState<Element | null>(null);
  const [browseTarget, setBrowseTarget] = useState<Element | null>(null);
  const [publishTarget, setPublishTarget] = useState<Element | null>(null);
  const [savingsTarget, setSavingsTarget] = useState<Element | null>(null);
  const sourcedCards = useSourcedTownCards(area);
  const [sourcedTarget, setSourcedTarget] = useState<Element | null>(null);
  const [staysTarget, setStaysTarget] = useState<Element | null>(null);
  const [storefrontTarget, setStorefrontTarget] = useState<Element | null>(null);
  const [restaurantTarget, setRestaurantTarget] = useState<Element | null>(null);
  const { items } = useCart();
  const [cartTarget, setCartTarget] = useState<Element | null>(null);
  const [featuredTarget, setFeaturedTarget] = useState<Element | null>(null);
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const root = host.shadowRoot || mountDaytona(host, { town, identity:area, assetBase: '/daytona-market/', platformDeals: deals, findTowns: findShoppingAreas, onEventShare: target => void eventShareOpen.current(target), onEditorialBusinessMounts:setEditorialBusinessMounts, campaignMarkers, reviewOrigin: isReadOnlyReleasePreview() ? window.location.origin : undefined });
    setGiveawayTarget(root.querySelector('[data-town-giveaway-banner]'));
    setVisitorTarget(root.querySelector('[data-town-visitor-guide]'));
    setBrowseTarget(root.querySelector('[data-town-home-shelf]'));
    setTodayTarget(root.querySelector('[data-town-today-spotlight]'));
    setPublishTarget(root.querySelector('[data-town-publish-links]'));
    setSavingsTarget(root.querySelector('[data-town-savings]'));
    setStaysTarget(root.querySelector('[data-daytona-stays]'));
    setSourcedTarget(root.querySelector('[data-town-sourced-listings]'));
    setStorefrontTarget(root.querySelector('[data-town-local-storefronts]'));
    setRestaurantTarget(root.querySelector('[data-town-local-restaurants]'));
    setCartTarget(root.querySelector('[data-town-cart-count]'));
    setFeaturedTarget(root.querySelector('[data-town-featured-mount]'));
    setMarketplaceTarget?.(root.querySelector('[data-town-marketplace-picks]'));
    setClassifiedTarget?.(root.querySelector('[data-town-classified-picks]'));
  }, [town, area, deals, setMarketplaceTarget, setClassifiedTarget, campaignMarkers]);
  useEffect(() => {
    const refresh=()=>{const now=Date.now(); setEditorialClock(now); ref.current?.shadowRoot?.dispatchEvent(new CustomEvent('beezio:coupon-clock',{detail:now}));};
    const timer=window.setInterval(refresh,30_000);
    return ()=>window.clearInterval(timer);
  },[town,state]);
  useEffect(() => {
    if (cartTarget) cartTarget.textContent = String(items.reduce((count,item)=>count+item.quantity,0));
  }, [cartTarget, items]);
  useEffect(() => {
    const root=ref.current?.shadowRoot;
    if(!root) return;
    root.addEventListener('click',trackTownActionClick);
    return ()=>root.removeEventListener('click',trackTownActionClick);
  }, [town]);
  useEffect(() => {
    const photo = townCardPhoto(media?.photo_url);
    if (photo) ref.current?.shadowRoot?.dispatchEvent(new CustomEvent('beezio:town-hero-photo', { detail: {url:photo,alt:media?.photo_alt||name,caption:media?.photo_alt||name} }));
  }, [media, name, town, area, deals]);
  useEffect(() => {
    const rows=publishedDeals.filter(row=>row.city?.trim().toLowerCase()===name.toLowerCase()&&row.state===state&&isActivityId(row.id)&&Date.parse(row.starts_at)<=Date.now()&&Date.parse(row.ends_at)>Date.now()&&townCardPhoto(publicActivityPhoto(row.image_url))).map(row=>({id:'beezio-'+row.id,merchant:stores.find(store=>store.businessOwnerId===row.owner_user_id)?.name||name+' local business',offer:row.title,kind:'On Beezio',theme:'gold',merchArt:'tag',sub:name+' · On Beezio',terms:row.description||'See the Beezio listing for terms and availability.',url:'https://beezio.co'+activityPath('deals',row.id),image:publicActivityPhoto(row.image_url),endsAt:row.ends_at,native:true,...(campaignMarkers&&row.placement==='daily_deal'?{measurementPromotionId:row.id}:{})}));
    ref.current?.shadowRoot?.dispatchEvent(new CustomEvent('beezio:published-town-deals',{detail:rows}));
  }, [name,state,publishedDeals,stores,campaignMarkers]);
  useEffect(() => {
    const root = ref.current?.shadowRoot;
    if (!root) return;
    const zone = state === 'FL' || state === 'TN' && ['Pigeon Forge','Gatlinburg','Sevierville','Knoxville'].includes(name) ? 'America/New_York' : 'America/Chicago';
    const date = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: zone });
    const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone });
    const rows = publishedEvents.filter(row => row.city?.trim().toLowerCase() === name.toLowerCase()
      && row.state === state && isActivityId(row.id) && isUpcomingBusinessEvent(row)).map(row => ({
      id: row.id,
      title: row.title,
      place: row.venue || name,
      desc: row.description || '',
      when: date.format(new Date(row.starts_at)) + ' · ' + clock.format(new Date(row.starts_at)) + '–' + clock.format(new Date(row.ends_at)) + (zone === 'America/New_York' ? ' ET' : ' CT'),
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
  return <div data-daytona-market data-town={town} data-state={state} ref={ref}>
    {editorialBusinessMounts.map(({element,id,path,title})=>createPortal(<ActivityShareButton path={path} title={title} compact />,element,id))}
    {eventShare.panel && createPortal(eventShare.panel,document.body)}
    {giveawayTarget && !giveawayEmbed && createPortal(<TownGiveawayBanner area={area}/>, giveawayTarget)}
    {visitorTarget && createPortal(<TownVisitorGuide location={area} pathFor={path=>withDirectoryLocation(path,area)} now={Date.now()} />, visitorTarget)}
    {publishTarget && createPortal(<TownPublishLinks area={area} />, publishTarget)}
    {savingsTarget && createPortal(<TownSavingsFallback area={area} target={savingsTarget} brands={savingsBrands} />, savingsTarget)}
    {browseTarget && createPortal(<TownHomeShelf mainStreetNav area={area} independentDealsPath={'/directory/' + state.toLowerCase() + '/' + town + '/deals'} directoryPath={browsePath+'#businesses'} />, browseTarget)}
    {todayTarget && spotlight && createPortal(<TownTodaySpotlight location={area} rows={spotlight} />, todayTarget)}
    {staysTarget && createPortal(<>
      <TownDirectStays location={area} embedded exclude={sourcedCards.filter(l => l.category === 'stays' && sourcedListingPhoto(l)).map(l => normalizeSourcedTitle(l.title))} />
      <TownSourcedListings rows={sourcedCards} stays photosOnly directoryPath={directoryPath} />
    </>, staysTarget)}
    {sourcedTarget && createPortal(<TownSourcedListings rows={sourcedCards} photosOnly directoryPath={directoryPath} />, sourcedTarget)}
    {featuredTarget && createPortal(<TownFeaturedShowcase location={area} stores={stores} showEmpty editorialOwnerId={editorialSpotlight?.store.businessOwnerId}
      editorialSlot={editorialSpotlight && <TownEditorialSpotlight spotlight={editorialSpotlight} location={area} onPhotoError={hideEditorialPhoto} />} />, featuredTarget)}
    {storefrontTarget && createPortal(<TownLocalBusinesses location={area} stores={stores} exclude={editorialSpotlight ? [editorialSpotlight.slug] : []} limit={4} photosOnly category="retail" directoryHighlights={directoryHighlights || []} claimedStorePaths={claimedStorePaths} directoryPath={directoryPath} />, storefrontTarget)}
    {restaurantTarget && createPortal(<TownLocalBusinesses location={area} stores={stores} exclude={editorialSpotlight ? [editorialSpotlight.slug] : []} category="restaurants" limit={4} photosOnly directoryHighlights={directoryHighlights || []} claimedStorePaths={claimedStorePaths} directoryPath={directoryPath} />, restaurantTarget)}
    <h1>{name}, {state}</h1>
    <a href={browsePath}>Browse the local business directory</a>
  </div>;
}
