import {describe,expect,it} from 'vitest';
import {nationalDealSitemapUrls} from './nationalDealSeoPaths';
import {nationalSearchData, selectedNationalDeal} from '../hosting-cloudflare/public-search';
const near=Date.parse('2026-12-31T16:00:00Z');
describe('discoverable active national deal detail pages',()=>{
 it('links each advertised index URL from crawlable actual national catalog content, with exact self canonical',()=>{
  const urls=nationalDealSitemapUrls(near);
  expect(urls.length).toBeGreaterThan(25);
  expect(new Set(urls).size).toBe(urls.length);
  const html=nationalSearchData(near).content;
  for(const url of urls){
   const parsed=new URL(url),id=parsed.searchParams.get('coupon')!;
   expect(html).toContain('href="'+parsed.pathname+parsed.search+'"');
   expect(selectedNationalDeal(id,near)?.canonical).toBe(url);
   expect(selectedNationalDeal(id,near)?.noindex).toBe(false);
  }
  expect(urls).toContain('https://beezio.co/national-deals?coupon=mcd-fries');
  expect(urls).not.toContain('https://beezio.co/national-deals?coupon=mcd-medium-fries');
  expect(urls).not.toContain('https://beezio.co/national-deals?coupon=fuel-prices');
 });
 it('automatically drops expired offers and does not add old finder/category links',()=>{
   const path='https://beezio.co/national-deals?coupon=subway-reported-fl699';
   expect(nationalDealSitemapUrls(near)).toContain(path);
   expect(nationalDealSitemapUrls(Date.parse('2027-01-01T06:00:00Z'))).not.toContain(path);
 });
});
