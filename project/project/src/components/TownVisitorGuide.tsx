import { visitorMarket, visitorOffersReviewBy } from '../../shared/townVisitorOffers.ts';
import { BedDouble, CalendarDays, MapPin, Ticket } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { DirectoryLocation } from '../utils/directoryLocation';
import PhotoFirstTownEntry from './PhotoFirstTownEntry';
import './townVisitorGuide.css';

const football = "https://utsports.com/news/2026/12/6/football-playoff-neyland-6-vols-to-host-11-iowa-in-orange-out-cfp-first-round-dec-19";
const ballDrop = 'https://www.gatlinburg.com/event/gatlinburg-new-year%E2%80%99s-eve-celebration-and-ball-drop/19/';

export { visitorMarket };

export default function TownVisitorGuide({ location, pathFor, now }: {
  location: DirectoryLocation;
  pathFor: (route: string) => string;
  now: number;
}) {
  const market = visitorMarket(location);
  if (!market) return null;
  const featureLive = now < visitorOffersReviewBy;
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
