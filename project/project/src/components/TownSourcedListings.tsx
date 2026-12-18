import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { supabase } from '../lib/supabase';
import { townCardPhoto } from '../utils/townCardPhoto';
import { sourcedTownCategories, sourcedDetails, sourcedPrice, sourcedHttps, type SourcedCategory, type SourcedTownListing } from '../../shared/sourcedTownListings';

export function useSourcedTownCards({city,state}: {city:string;state:string}) {
  const [result,setResult] = useState<{scope:string; rows:SourcedTownListing[]}>();
  const scope = state + ':' + city;
  useEffect(() => {
    if (!city || !state) return;
    const controller = new AbortController();
    void supabase.rpc('public_sourced_town_listings',{town_name:city,state_code:state})
      .abortSignal(controller.signal).then(({data,error}) => {
        if (!controller.signal.aborted) setResult({scope,rows:!error && Array.isArray(data) ? data : []});
      });
    return () => controller.abort();
  },[scope,city,state]);
  return result?.scope === scope ? result.rows : [];
}

const cardStyles = `
.bz-sourced-town{margin:.75rem 0}.bz-sourced-town h3{font-size:1rem;margin:.5rem 0}
.bz-sourced-town-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));gap:.65rem}
.bz-sourced-town-card{border:1px solid #ddd4c5;border-radius:.7rem;padding:.85rem;min-width:0;background:#fffdf8;color:#262019}
.bz-sourced-town-card img{width:100%;max-height:12rem;object-fit:cover;border-radius:.4rem}.bz-sourced-town-card p{margin:.3rem 0}
.bz-sourced-town-card button,.bz-sourced-town-card a{color:#644600;text-decoration:underline}
.bz-sourced-town-card button{background:transparent;border:0;cursor:pointer;padding:0}.bz-sourced-town-card textarea{display:block;width:100%;box-sizing:border-box}
.bz-sourced-town-browse{display:inline-block;border:1px solid #d2b764;border-radius:.6rem;background:#fff2c5;color:#162b35;padding:.65rem 1rem;font-weight:700;text-decoration:none}
.bz-sourced-town-actions{display:flex;gap:.75rem;flex-wrap:wrap;margin:.45rem 0;font-size:.88rem}
`;

export function sourcedListingPhoto(item: SourcedTownListing): string | undefined {
  const safeImage = item.photo_url?.startsWith('/') && !item.photo_url.startsWith('//') ? item.photo_url : sourcedHttps(item.photo_url);
  return item.photo_credit?.trim() && sourcedHttps(item.photo_rights_url) ? townCardPhoto(safeImage) : undefined;
}

function SourcedCard({item, photosOnly = false, onPhotoFailure, directoryPath}: {item:SourcedTownListing;photosOnly?:boolean;onPhotoFailure?:(id:string)=>void;directoryPath?:string}) {
  const {user} = useAuth();
  const where = useLocation();
  const params = new URLSearchParams(where.search);
  const requested = params.get('listing') === item.id ? params.get('request') : '';
  type Request = 'claim' | 'remove';
  const [action,setAction] = useState<Request|null>(requested === 'claim' || requested === 'remove' ? requested : null);
  const [status,setStatus] = useState('');
  const [busy,setBusy] = useState(false);
  const [imageFailed,setImageFailed] = useState(false);
  const source = sourcedHttps(item.source_url);
  const rights = sourcedHttps(item.photo_rights_url);
  const image = sourcedListingPhoto(item);
  const price = sourcedPrice(item), detail = sourcedDetails(item);
  if (!source || (photosOnly && (!image || imageFailed))) return null;
  const loginLink = (kind:Request) => {
    const next = new URLSearchParams(where.search);
    next.set('listing',item.id); next.set('request',kind);
    if (directoryPath) next.set('view','directory');
    return '/auth/login?' + new URLSearchParams({next:(directoryPath || where.pathname) + '?' + next.toString() + (directoryPath ? '#sourced-listings' : '')});
  };
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !action || busy) return;
    const reason = String(new FormData(event.currentTarget).get('reason') || '').trim();
    setBusy(true); setStatus('');
    const {error} = await supabase.rpc('request_sourced_town_listing',{listing:item.id,action,reason});
    setBusy(false);
    setStatus(error ? error.message : 'Request sent for review. The listing has not changed.');
    if (!error) setAction(null);
  }
  return <article className="bz-sourced-town-card" id={'local-listing-' + item.id}>
    {image && rights && item.photo_credit && !imageFailed && <figure>
      <img src={image} alt={item.title} loading="lazy" decoding="async" onError={() => {setImageFailed(true);onPhotoFailure?.(item.id);}} />
      <figcaption><small>Photo: <a href={rights}>{item.photo_credit}</a></small></figcaption>
    </figure>}
    <small>Local listing</small>
    <h4>{item.title}</h4>
    {price && <p><strong>{price}</strong></p>}
    {detail && <p>{detail}</p>}
    <p><a href={source} target="_blank" rel="noopener noreferrer">View source: {item.source_name}</a></p>
    <div className="bz-sourced-town-actions">
      {([['claim','Claim this listing'],['remove','Request removal']] as const).map(([kind,label]) =>
        user ? <button type="button" key={kind} onClick={() => { setAction(kind); setStatus(''); }}>{label}</button>
          : <Link key={kind} to={loginLink(kind)}>{label}</Link>)}
    </div>
    {user && action && <form onSubmit={submit}>
      <label>{action === 'claim' ? 'Explain how you’re authorized to manage this listing.' : 'Why should this listing be removed?'}
        <textarea name="reason" rows={3} minLength={5} maxLength={1200} required />
      </label>
      <small>Don’t include financial records or identity documents.</small>
      <div className="bz-sourced-town-actions">
        <button disabled={busy}>Send request</button><button type="button" onClick={() => setAction(null)}>Cancel</button>
      </div>
    </form>}
    {status && <p role="status">{status}</p>}
  </article>;
}

export default function TownSourcedListings({ rows, stays = false, photosOnly = false, directoryPath }: {rows:SourcedTownListing[];stays?:boolean;photosOnly?:boolean;directoryPath?:string}) {
  const categories: SourcedCategory[] = stays ? ['stays'] : ['homes','vehicles','rentals'];
  const [failed,setFailed] = useState<Set<string>>(() => new Set());
  const {search} = useLocation();
  const incoming = new URLSearchParams(search);
  const browse = new URLSearchParams({view:'directory'});
  for(const key of ['ref','ambassador','recruit','influencer','ic']) {
    const value=incoming.get(key);
    if(value && /^[A-Za-z0-9_-]{1,64}$/.test(value)) browse.set(key,value);
  }
  const all = rows.filter(item => categories.includes(item.category) && Boolean(sourcedHttps(item.source_url)));
  const eligible = photosOnly ? all.filter(item => sourcedListingPhoto(item) && !failed.has(item.id)) : all;
  if (!all.length) return null;
  return <div className="bz-sourced-town">
    <style>{cardStyles}</style>
    {categories.map(category => {
      const matching = eligible.filter(item => item.category === category);
      return matching.length > 0 && <section key={category} aria-label={sourcedTownCategories[category]}>
        <h3>{sourcedTownCategories[category]}</h3>
        <div className="bz-sourced-town-grid">{matching.map(item => <SourcedCard key={item.id} item={item}
          photosOnly={photosOnly} directoryPath={directoryPath} onPhotoFailure={id => setFailed(previous => new Set(previous).add(id))}/>)}</div>
      </section>;
    })}
    {photosOnly && directoryPath && eligible.length < all.length && <p>
      <Link className="bz-sourced-town-browse" to={directoryPath+'?'+browse+'#sourced-listings'}>Browse all {stays ? 'local stays' : 'local property and vehicle listings'} ↗</Link>
    </p>}
  </div>;
}

export function SourcedTownDirectory({city,state}: {city:string;state:string}) {
  const rows=useSourcedTownCards({city,state});
  if(!rows.length)return null;
  return <section id="sourced-listings" aria-label="Local property, vehicle and lodging listings">
    <h2 className="text-xl font-bold">Local property, vehicle and lodging listings</h2>
    <p>Browse the original listings, contact the source, or claim a listing you manage.</p>
    <TownSourcedListings rows={rows}/>
    <TownSourcedListings rows={rows} stays/>
  </section>;
}
