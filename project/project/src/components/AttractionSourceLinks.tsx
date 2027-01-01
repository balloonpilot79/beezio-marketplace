import { moreAttractionOffersLabel } from '../utils/attractionPhotoReview';

export type AttractionSourceLink = { id:string; title:string; merchant:string; sourceUrl:string; place?:string; detailsPath?:string; terms?:string };
/** Compact source links keep verified offers accessible without misrepresenting
 * the venue, copying an unlicensed photo, or making a text-only promo tile. */
export default function AttractionSourceLinks({rows}:{rows:AttractionSourceLink[]}) {
  if (!rows.length) return null;
  return <details className="bz-source-list mt-3" data-attraction-source-list>
    <summary>{moreAttractionOffersLabel} ({rows.length})</summary>
    <p className="text-sm text-slate-600">Current offers from their official sources. Venue photos are not yet approved.</p>
    <ul>{rows.map(row=><li key={row.id} data-attraction-source={row.id}>
      <a href={row.detailsPath || row.sourceUrl}>{row.title} · {row.merchant}</a>
      {row.place && <small>{row.place}</small>}
      {row.terms && <small>{row.terms}</small>}
      {row.detailsPath && <a className="bz-text-link" href={row.sourceUrl}>Official offer</a>}
    </li>)}</ul>
  </details>;
}
