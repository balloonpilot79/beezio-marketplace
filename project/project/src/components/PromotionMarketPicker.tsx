import { useEffect, useMemo, useState } from 'react';
import { loadPromotionMarkets, MAX_PROMOTION_RADIUS, MAX_PROMOTION_TOWNS, promotionMarketsInRadius, type PromotionMarket } from '../utils/promotionMarkets';

export default function PromotionMarketPicker({value,onChange}:{
  value: PromotionMarket[]; onChange:(selected:PromotionMarket[])=>void;
}) {
  const [all,setAll]=useState<PromotionMarket[]>([]);
  const [error,setError]=useState('');
  const [retry,setRetry]=useState(0);
  const [query,setQuery]=useState('');
  const [center,setCenter]=useState('');
  const [miles,setMiles]=useState(25);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    loadPromotionMarkets(controller.signal).then(setAll).catch(() => {
      if (!controller.signal.aborted) setError('Could not load published towns.');
    });
    return () => controller.abort();
  },[retry]);
  const matching=useMemo(()=>all.filter(town=>[town.city, `${town.city}, ${town.state}`, town.zip].some(field=>field.toLowerCase().includes(query.trim().toLowerCase()))),[all,query]);
  const nearby=promotionMarketsInRadius(all,center,miles);
  const available=nearby.filter(x=>!value.some(town=>town.key===x.town.key));
  const addTown=(town:PromotionMarket)=>{
    if (value.some(x=>x.key===town.key)) onChange(value.filter(x=>x.key!==town.key));
    else if(value.length<MAX_PROMOTION_TOWNS) onChange([...value,town]);
  };
  return <fieldset className="space-y-3 rounded-lg border border-slate-300 p-3" aria-describedby="markets-explanation">
    <legend className="px-1 font-semibold">Where to show this promotion</legend>
    <p id="markets-explanation" className="text-sm">Select up to {MAX_PROMOTION_TOWNS} published Beezio towns. They don’t have to include your business town.</p>
    {error ? <p role="status">{error} <button type="button" className="underline" onClick={()=>setRetry(i=>i+1)}>Retry</button></p> :
      !all.length ? <p role="status">Loading published towns…</p> : <>
        <label className="block">Search by town, state, or ZIP
          <input className="mt-1 w-full rounded border p-2" value={query} onChange={e=>setQuery(e.target.value)} />
        </label>
        {!matching.length && <p>No published towns match.</p>}
        <ul className="max-h-52 space-y-1 overflow-y-auto rounded border p-2" aria-label="Matching towns">
          {matching.slice(0,50).map(town=>{
            const selected=value.some(x=>x.key===town.key);
            return <li key={town.key}><label className="flex min-h-8 items-center gap-2">
              <input type="checkbox" checked={selected} disabled={!selected&&value.length===MAX_PROMOTION_TOWNS} onChange={()=>addTown(town)}/>
              {town.city}, {town.state}
            </label></li>;
          })}
        </ul>
        {matching.length>50 && <p className="text-sm">Search to narrow the list.</p>}
        <details className="rounded border p-2">
          <summary className="cursor-pointer font-medium">Select by radius</summary>
          <div className="mt-2 space-y-2">
            <label className="block">Center town<select className="mt-1 w-full rounded border p-2" value={center} onChange={e=>setCenter(e.target.value)}>
              <option value="">Choose a center town</option>
              {all.filter(town=>town.coordinates).map(town=><option value={town.key} key={town.key}>{town.city}, {town.state}</option>)}
            </select></label>
            <label className="block">Radius in miles
              <input className="ml-2 w-24 rounded border p-2" type="number" min="1" max={MAX_PROMOTION_RADIUS} value={miles} onChange={e=>setMiles(Number(e.target.value))}/>
            </label>
            <p className="text-sm">Distances use an approximate town ZIP center, not a driving route.</p>
            {center && nearby.length>0 && <><p>{nearby.length} published town{nearby.length===1?'':'s'} within {miles} miles.</p>
              <ul className="max-h-40 list-inside list-disc overflow-y-auto text-sm" aria-label="Towns in radius">
              {nearby.slice(0,50).map(({town,distance})=><li key={town.key}>{town.city}, {town.state} ({Math.round(distance)} mi)</li>)}
              </ul>
              <button className="rounded border p-2 disabled:opacity-50" type="button"
                disabled={!available.length||value.length>=MAX_PROMOTION_TOWNS}
                onClick={()=>onChange([...value,...available.slice(0,MAX_PROMOTION_TOWNS-value.length).map(x=>x.town)])}>Add closest available towns</button>
            </>}
          </div>
        </details>
      </>}
    <p className="font-medium" aria-live="polite">{value.length ? `${value.length} selected: ${value.map(x=>`${x.city}, ${x.state}`).join('; ')}` : 'No towns selected'}</p>
    {!!value.length && <button type="button" className="underline" onClick={()=>onChange([])}>Clear towns</button>}
  </fieldset>;
}
