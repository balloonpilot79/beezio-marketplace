import { describe,it,expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import registry from './reviewedMerchantLogoInventory.json';
import {chainDealVisual,nationalCouponArt,reviewedDealPhoto} from '../src/utils/reviewedDealPhoto';
describe('incomplete merchant logo proof inventory',()=>{
 it('holds approved source identity without activation or invented fallback',()=>{
  expect(registry.status).toBe('draft-incomplete-runtime-review');
  expect(Object.keys(registry.merchants).sort()).toEqual(['applebees','burger-king','chilis','dennys','dominos','ihop','loves','mcdonalds','papa-johns']);
  for(const item of Object.values(registry.merchants)){
   expect(item.record).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
   expect(item.source).toMatch(/^https:\/\/upload\.wikimedia\.org\//);
   expect(item.license).toContain('trademark rights separate');
   expect(item.usage).toContain('identification only');
   if('credit' in item){expect(item.credit).toContain('Applebees Restaurant LLC');expect(item.licenseUrl).toBe('https://creativecommons.org/licenses/by-sa/4.0/');expect(item.derivativeNotice).toContain('CC BY-SA 4.0');}
   const bytes=readFileSync(new URL('../public'+item.url,import.meta.url));
   expect(bytes.subarray(0,8).toString('hex')).toBe('89504e470d0a1a0a');
   expect(createHash('sha256').update(bytes).digest('hex')).toBe(item.assetSha256);
   expect(bytes.length).toBeLessThan(100_000);
  }
 });
});

describe('strict reviewed merchant mark selection',()=>{
 it('uses genuine logos only and retains an attributed sign crop without claiming local branch',()=>{
  expect(chainDealVisual("McDonald’s")?.url).toBe('/deal-art/approved-merchants/mcdonalds.png');
  expect(chainDealVisual("Papa John's")?.brandMark).toBe(true);
  expect(chainDealVisual('Taco Bell','taco-bell-box')).toBe(null);
  const sign=chainDealVisual('Texas Roadhouse');expect(sign?.brandSign).toBe(true);expect(sign?.alt).toContain('not the selected branch');expect(sign?.license).toBe('https://creativecommons.org/licenses/by-sa/4.0/');
  expect(createHash('sha256').update(readFileSync(new URL('../public'+sign!.url,import.meta.url))).digest('hex')).toBe(registry.signPhotos['texas-roadhouse'].assetSha256);
  expect(nationalCouponArt('mcd-medium-fries')?.url).toBe('/deal-art/approved-merchants/mcdonalds.png');
  expect(nationalCouponArt('tacobell-happier-hour')).toBeUndefined();
  expect(reviewedDealPhoto({id:'sonoma-safeway-save30-first-order',merchant:'Safeway'})).toBe(null);
  expect(reviewedDealPhoto({id:'orlando-gatorland-visit-orlando-2026',merchant:'Gatorland'})?.identity).toBe(true);
 });
});
