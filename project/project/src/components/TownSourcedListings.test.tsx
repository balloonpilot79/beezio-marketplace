import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import TownSourcedListings, { sourcedListingPhoto } from './TownSourcedListings';
import type { SourcedTownListing } from '../../shared/sourcedTownListings';
vi.mock('../contexts/AuthContextMultiRole',()=>({useAuth:()=>({user:null})}));
const row = (partial:Partial<SourcedTownListing>):SourcedTownListing=>({
 id:'a',category:'vehicles',title:'Real car with photo',price_cents:3000000,price_unit:'total',
 beds:null,baths:null,model_year:2025,make:'Kia',model:'Sportage',source_name:'Dealer',
 source_url:'https://example.org/car',checked_on:'2026-12-18',
 photo_url:'/daytona-market/test-car.webp',photo_credit:'Dealer',photo_rights_url:'https://example.org/permission',...partial
});
it('requires valid licensed non-placeholder photography',()=>{
 expect(sourcedListingPhoto(row({}))).toBe('/daytona-market/test-car.webp');
 for(const partial of [{photo_url:null},{photo_credit:null},{photo_rights_url:null},{photo_url:'/placeholder.png'},{photo_url:'https://example.org/no-image.jpg'}])
  expect(sourcedListingPhoto(row(partial))).toBeUndefined();
});
it('excludes text ads from homepage but keeps all source and claim links in the full directory',()=>{
 const rows=[row({}),row({id:'b',title:'Unphotographed car',photo_url:null}),row({id:'c',title:'Missing permission',photo_rights_url:null})];
 const home=renderToStaticMarkup(<StaticRouter location="/directory/fl/daytona-beach?ref=XYZ"><TownSourcedListings rows={rows} photosOnly directoryPath="/directory/fl/daytona-beach"/></StaticRouter>);
 expect(home).toContain('Real car with photo');
 expect(home).not.toContain('Unphotographed car');
 expect(home).not.toContain('Missing permission');
 expect(home).toContain('view=directory&amp;ref=XYZ#sourced-listings');
 const directory=renderToStaticMarkup(<StaticRouter location="/directory/fl/daytona-beach?view=directory"><TownSourcedListings rows={rows}/></StaticRouter>);
 expect(directory).toContain('Unphotographed car');expect(directory).toContain('Missing permission');
 expect(directory).toContain('Claim this listing');expect(directory).toContain('Request removal');
});
it('uses one browse button if no approved photos exist rather than showing empty ad cards',()=>{
 const home=renderToStaticMarkup(<StaticRouter location="/directory/fl/daytona-beach"><TownSourcedListings rows={[row({photo_url:null})]} photosOnly directoryPath="/directory/fl/daytona-beach"/></StaticRouter>);
 expect(home).not.toContain('<article');expect(home).toContain('Browse all local property and vehicle listings');
});
