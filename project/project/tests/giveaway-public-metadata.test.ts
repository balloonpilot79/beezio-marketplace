import {afterEach,expect,it,vi} from 'vitest';
import renderStore from '../netlify/edge-functions/store-search';
import {SEARCH_APP_ROUTES,DEFAULT_PUBLIC_SHARE_IMAGE} from '../shared/searchMetadata';
import {isValidStoreSlug} from '../src/utils/storeSlug';
import landingPages from '../shared/publicLandingPages.json';
afterEach(()=>vi.unstubAllGlobals());
it('reserves giveaway routes against storefront routing without a store lookup',async()=>{
 const fetcher=vi.fn(),next=vi.fn();vi.stubGlobal('fetch',fetcher);
 expect(SEARCH_APP_ROUTES.has('giveaways')).toBe(true);
 expect(isValidStoreSlug('giveaways')).toBe(false);
 for(const url of ['https://beezio.co/giveaways','https://beezio.co/giveaways/','https://beezio.co/giveaways?market=daytona-beach-fl','https://beezio.co/Giveaways']){
  expect(await renderStore(new Request(url),{next})).toBeUndefined();
 }
 expect(fetcher).not.toHaveBeenCalled();expect(next).not.toHaveBeenCalled();
});
it('uses truthful giveaway landing metadata with no opening promise',()=>{
 const p=landingPages['/giveaways'];expect(p.title).toBe('Discover Beezio Local Giveaways | Beezio');
 expect(p.description).toContain('No purchase, social share or follow is required');
 expect(p.description).not.toMatch(/entries (are )?open|enter now/i);
 expect(p.localShare).toBe(true);expect(DEFAULT_PUBLIC_SHARE_IMAGE).toBe('https://beezio.co/share/beezio-local-wordmark-v1.jpg');
});
