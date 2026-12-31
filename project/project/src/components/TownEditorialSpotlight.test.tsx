import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { PublicStore } from '../hooks/usePublicStores';
import TownEditorialSpotlight, { selectEditorialSpotlight } from './TownEditorialSpotlight';

vi.mock('./LocalBusinessShare', () => ({ default: ({ ariaLabel }: { ariaLabel: string }) => <button>{ariaLabel}</button> }));
const ottumwa = {city: 'Ottumwa',state:'IA',zip:'52501'};
const now = Date.parse('2026-12-31T15:00:00Z');
const photo = 'https://jzciypbdqkuwrepbfipx.supabase.co/storage/v1/object/public/product-images/98de4a11-f43d-4af9-9bf8-5b38f13c5e67/showcase-20261230/sundae.jpg';
const store: PublicStore = {
  slug: 'christiansicecream', storePath: '/store/christiansicecream',
  businessOwnerId: '98de4a11-f43d-4af9-9bf8-5b38f13c5e67', name: "Christian's Ice Cream", image: null, cover: photo,
  directory: { enabled:true, category:'Ice cream', city:'Ottumwa',state:'IA',phone:'16412262804',publicAddress:'1314 Albia Rd' }
};
describe('free editorial storefront spotlight', () => {
  it('is town-specific and cannot show on a state-only or out-of-town edition', () => {
    expect(selectEditorialSpotlight(ottumwa,[store],now)?.path).toBe('/store/christiansicecream');
    for (const town of [{...ottumwa,city:''},{...ottumwa,city:'Ankeny'},{...ottumwa,state:'FL'}])
      expect(selectEditorialSpotlight(town,[store],now)).toBeNull();
  });
  it('requires a matching currently public storefront, owner, town and authorized photo', () => {
    for (const invalid of [{ ...store, directoryOnly:true, storePath:undefined },{ ...store, businessOwnerId:'other' },{ ...store, storePath:'/store/other' },
      {...store, cover:'https://example.com/replacement.jpg'}, {...store,directory:{...store.directory!,enabled:false}}, {...store,directory:{...store.directory!,city:'Ankeny'}}])
      expect(selectEditorialSpotlight(ottumwa,[invalid],now)).toBeNull();
    expect(selectEditorialSpotlight(ottumwa,[],now)).toBeNull();
    expect(selectEditorialSpotlight(ottumwa,[{ ...store, directoryOnly:true }],now)).not.toBeNull();
    expect(selectEditorialSpotlight(ottumwa,[store],Date.parse('2027-01-14T06:00:00Z'))).toBeNull();
    expect(selectEditorialSpotlight(ottumwa,[{...store,cover:undefined,gallery:[photo]}],now)).not.toBeNull();
  });
  it('renders a photo, truthful editorial disclosure, scoped storefront and explicit share control', () => {
    const spotlight = selectEditorialSpotlight(ottumwa,[store],now)!;
    const html = renderToStaticMarkup(<MemoryRouter><TownEditorialSpotlight spotlight={spotlight} location={ottumwa} onPhotoError={()=>{}} /></MemoryRouter>);
    expect(html).toContain('Meet a local business');
    expect(html).toContain('Not a paid placement');
    expect(html).toContain(photo);
    expect(html).toContain('/store/christiansicecream?city=Ottumwa&amp;state=IA&amp;zip=52501');
    expect(html).toContain('Explore the storefront &amp; menu');
    expect(html).toContain('Check holiday hours');
    expect(html).toMatch(/Share Christian.{1,6}s Ice Cream/);
    expect(html).not.toMatch(/Growth membership|Dominance membership|Buy now|Add to cart/);
  });
});
