import type { DirectoryLocation } from '../utils/directoryLocation';
import PhotoFirstTownEntry from './PhotoFirstTownEntry';

const stays = [
  {
    city: 'Daytona Beach', state: 'FL', name: 'Hilton Daytona Beach Oceanfront Resort',
    site: 'https://www.hilton.com/en/hotels/dabdhhf-hilton-daytona-beach-oceanfront-resort/',
    photo: '/daytona-market/hilton.webp', alt: 'Hilton Daytona Beach Oceanfront Resort from the beach',
    credit: 'Keiteay', source: 'https://commons.wikimedia.org/wiki/File:Hilton_Daytona_Beach_Oceanfront_Resort.jpg',
    license: 'https://creativecommons.org/licenses/by/4.0/',
  },
  {
    city: 'Pigeon Forge', state: 'TN', name: 'The Inn at Christmas Place', site: 'https://innatchristmasplace.com/',
    photo: '/tourism/christmas-place.webp',
    alt: 'Exterior of the Inn at Christmas Place', credit: 'BettyJean7202959',
    source: 'https://commons.wikimedia.org/wiki/File:The_Inn_at_The_Christmas_Place_Pigeon_Forge_TN_Parking_Area_Contest_Entry.jpg',
    license: 'https://creativecommons.org/publicdomain/zero/1.0/',
  },
  {
    city: 'Gatlinburg', state: 'TN', name: 'Historic Gatlinburg Inn', site: 'https://gatlinburginn.com/',
    photo: '/tourism/gatlinburg-inn.webp',
    alt: 'Historic postcard of the Gatlinburg Inn', credit: 'Tichnor Brothers · Historic postcard',
    source: 'https://commons.wikimedia.org/wiki/File:The_new_Gatlinburg_Inn,_Gatlinburg,_Tenn.,_entrance_to_Great_Smoky_Mountains_National_Park_(69375).jpg',
    license: 'https://creativecommons.org/publicdomain/mark/1.0/',
  },
  {
    city: 'Knoxville', state: 'TN', name: 'The Oliver Hotel', site: 'https://theoliverhotel.com/knoxville/',
    photo: '/tourism/the-oliver.webp',
    alt: 'The Oliver Hotel in Knoxville’s Kern Building', credit: 'Warren LeMay',
    source: 'https://www.flickr.com/photos/warrenlemay/52465164998', license: 'https://creativecommons.org/licenses/by-sa/2.0/',
  },
] as const;

export function townDirectStays({ city, state }: Pick<DirectoryLocation, 'city' | 'state'>) {
  return stays.filter(stay => stay.city.toLowerCase() === city.toLowerCase().trim() && stay.state === state.toUpperCase().trim());
}

export default function TownDirectStays({ location, embedded = false, exclude = [] }: { location: DirectoryLocation; embedded?: boolean; exclude?: readonly string[] }) {
  const matches = townDirectStays(location).filter(stay => !exclude.includes(stay.name.toLowerCase().replace(/[^a-z0-9]/g,'')));
  if (!matches.length) return null;
  const cards = <div className="bz-stays-grid">{matches.map(stay => <PhotoFirstTownEntry key={stay.name} photos={[stay.photo]} fallback={null}>
      {(photo, onError) => <article className="bz-stay">
        <a href={stay.site} target="_blank" rel="noreferrer">
          <img src={photo} alt={stay.alt} width={800} height={510} decoding="async" loading="lazy" onError={onError} />
          <span className="bz-stay-body"><strong>{stay.name}</strong><small>{stay.city}, {stay.state}</small><span>Visit property website ↗</span></span>
        </a>
        <small className="bz-stay-credit">Photo: <a href={stay.source}>{stay.credit}</a> · resized · <a href={stay.license}>License</a></small>
      </article>}
    </PhotoFirstTownEntry>)}</div>;
  if (embedded) return cards;
  return <section className="unified-town-section bz-visitor-guide" aria-label={`Local stays in ${location.city}`}>
    <div className="hm-section-heading"><h2>Local Places to Stay</h2></div>
    {cards}
  </section>;
}
