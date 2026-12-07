import ActivityShareButton from './ActivityShareButton';
import type { getLocalRecreation } from '../utils/localRecreation';
import { Link } from 'react-router-dom';

export default function RecreationPlaces({ places }: { places: ReturnType<typeof getLocalRecreation> }) {
  return <ul className="grid gap-2 sm:grid-cols-3">
    {places.map(place => (
      <li key={place.path} className="bz-panel flex flex-col items-start gap-1 p-3">
        <p className="text-sm text-slate-700">{place.activity}</p>
        <h3 className="font-bold">{place.name}</h3>
        {(place.address || place.town) && <p className="text-sm text-slate-600">{[place.address, place.town].filter(Boolean).join(" · ")}</p>}
        {place.hours && <p className="whitespace-pre-line text-sm text-slate-700">{place.hours}</p>}
        {place.external
          ? <a className="bz-text-link mt-auto pt-2 text-sm" href={place.path} aria-label={`Check hours and details for ${place.name}`}>Check hours &amp; details</a>
          : <Link className="bz-text-link mt-auto pt-2 text-sm" to={place.path} aria-label={`Visit ${place.name} on Beezio`}>Visit business</Link>}
        {place.website && <a className="bz-text-link text-sm" href={place.website}>Official website or booking</a>}
        {place.external
          ? /^https:\/\//i.test(place.path) && <ActivityShareButton externalUrl={place.path} title={place.name} />
          : <ActivityShareButton path={place.path} title={place.name} />}
      </li>
    ))}
  </ul>;
}
