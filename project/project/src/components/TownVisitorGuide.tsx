import { BedDouble, CalendarDays, MapPin, Ticket } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { DirectoryLocation } from '../utils/directoryLocation';
import PhotoFirstTownEntry from './PhotoFirstTownEntry';
import './townVisitorGuide.css';

const by = 'https://creativecommons.org/licenses/';
const commons = 'https://commons.wikimedia.org/wiki/File:';
const markets = {
  'pigeon forge': {
    photo: 'wonderworks', alt: 'WonderWorks in Pigeon Forge', credit: 'Artaxerxes',
    source: commons + 'WonderWorks_100_Music_Road_downtown_Pigeon_Forge_TN_December_2023_04.jpg', license: by + 'by-sa/4.0/',
    offer: 'WonderWorks: $2 off tickets online', terms: 'Buy online directly from WonderWorks.',
    redeem: 'https://www.wonderworksonline.com/pigeon-forge/discounts/',
    stay: 'https://www.mypigeonforge.com/lodging/hotels/',
    hotel: 'Arbors at Island Landing', hotelUrl: 'https://arborshotel.com/front-page/',
  },
  'gatlinburg': {
    photo: 'gatlinburg', alt: 'Gatlinburg Space Needle', credit: 'Sarah Stierch',
    source: commons + 'Gatlinburg_Space_Needle_and_moon_-_October_2023_-_Sarah_Stierch.jpg', license: by + 'by/4.0/',
    offer: 'Gatlinburg River Inn: 15% off advance bookings', terms: 'Book 14 days ahead directly with the hotel; availability varies.',
    redeem: 'https://www.gatlinburgriverinn.com/',
    stay: 'https://www.gatlinburg.com/places-to-stay/hotels-and-motels/',
    hotel: 'Gatlinburg River Inn', hotelUrl: 'https://www.gatlinburgriverinn.com/',
  },
  'sevierville': {
    photo: 'sevierville', alt: 'Sevier County Courthouse in downtown Sevierville', credit: 'Roc0ast3r',
    source: commons + 'Sevier_County_Courthouse_with_flag_of_the_United_States_-_2.jpg', license: 'https://creativecommons.org/publicdomain/zero/1.0/',
    offer: 'SkyLand Ranch: $59.99 three-attraction pass', terms: 'Includes rides at three locations and one repeat activity. This is a ticket package, not a coupon code.',
    redeem: 'https://www.skylandranch.com/save/',
    stay: 'https://visitsevierville.com/Lodging-Hotels.aspx',
    hotel: 'Historic Central Hotel', hotelUrl: 'https://thehistoriccentralhotel.com/',
  },
  'knoxville': {
    photo: 'sunsphere', alt: 'The Sunsphere in Knoxville', credit: 'J.Glover',
    source: commons + 'Sunsphere.jpg', license: by + 'by-sa/2.5/',
    offer: 'Sunsphere: $1 off for veterans and first responders', terms: 'Discount applies to eligible adult tickets purchased in person.',
    redeem: 'https://shop.visitknoxville.com/products/sunsphere-tickets',
    stay: 'https://www.visitknoxville.com/places-to-stay/hotels/',
    hotel: 'Hilton Knoxville', hotelUrl: 'https://www.hilton.com/en/hotels/knxkhhf-hilton-knoxville/',
  },
} as const;

const confirmedThrough = Date.parse('2027-01-16T05:00:00Z');
const football = "https://utsports.com/news/2026/12/6/football-playoff-neyland-6-vols-to-host-11-iowa-in-orange-out-cfp-first-round-dec-19";
const ballDrop = 'https://www.gatlinburg.com/event/gatlinburg-new-year%E2%80%99s-eve-celebration-and-ball-drop/19/';

export function visitorMarket(location: Pick<DirectoryLocation, 'city' | 'state'>) {
  const key = location.city.trim().toLowerCase();
  if (location.state.toUpperCase() !== 'TN' || !Object.prototype.hasOwnProperty.call(markets, key)) return undefined;
  return markets[key as keyof typeof markets];
}

export default function TownVisitorGuide({ location, pathFor, now }: {
  location: DirectoryLocation;
  pathFor: (route: string) => string;
  now: number;
}) {
  const market = visitorMarket(location);
  if (!market) return null;
  const featureLive = now < confirmedThrough;
  const showBallDrop = market.photo === 'gatlinburg' && now < Date.parse('2027-01-01T05:00:00Z');
  const showFootball = market.photo === 'sunsphere' && now < Date.parse('2026-12-19T17:00:00Z');
  return <section className="unified-town-section bz-visitor-guide" aria-label={`Visit ${location.city}`}>
    <div className="hm-section-heading"><h2>Visiting {location.city}?</h2></div>
    <PhotoFirstTownEntry photos={[`/tourism/${market.photo}.webp`]} fallback={null}>{(photo, onError) =>
      <figure className="bz-visitor-spotlight">
        <img src={photo} alt={market.alt} onError={onError} width={720} height={480} loading="lazy" decoding="async" />
        <figcaption>
          {featureLive ? <><p className="bz-visitor-kicker"><Ticket size={17} aria-hidden="true" /> Visitor offer</p>
            <h3>{market.offer}</h3><p>{market.terms}</p>
            <a className="unified-town-primary" href={market.redeem} target="_blank" rel="noreferrer">See official offer</a></> :
            <h3>{market.alt}</h3>}
          <small>Photo: <a href={market.source}>{market.credit}</a> · <a href={market.license}>License</a></small>
        </figcaption>
      </figure>
    }</PhotoFirstTownEntry>
    <nav className="bz-visitor-links" aria-label="Visitor categories">
      <a href={market.stay} target="_blank" rel="noreferrer"><BedDouble size={19} aria-hidden="true" /> Places to Stay <small>Hotels &amp; motels</small></a>
      <Link to={pathFor('/things-to-do')}><MapPin size={19} aria-hidden="true" /> Things to Do <small>Explore local attractions</small></Link>
      {showBallDrop ?
        <a href={ballDrop} target="_blank" rel="noreferrer"><CalendarDays size={19} aria-hidden="true" /> Free New Year’s Eve celebration <small>Dec. 31, 10 p.m. ET · Space Needle</small></a> :
        showFootball ? <a href={football} target="_blank" rel="noreferrer"><CalendarDays size={19} aria-hidden="true" /> Tennessee vs. Iowa <small>Dec. 19, noon ET · Neyland Stadium</small></a> :
        <Link to={pathFor('/events')}><CalendarDays size={19} aria-hidden="true" /> Upcoming Events</Link>}
    </nav>
    <p className="bz-visitor-direct"><strong>Local stay:</strong>{' '}
      <a href={market.hotelUrl} target="_blank" rel="noreferrer">{market.hotel} · Visit hotel website</a>
    </p>
  </section>;
}
