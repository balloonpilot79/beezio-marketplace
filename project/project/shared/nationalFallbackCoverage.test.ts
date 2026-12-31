import {describe,it,expect} from 'vitest';
import {townSavings} from './savingsCatalog';
import {townDirectDealSearchData} from './townDirectDeals';
const now=Date.parse('2026-12-30T21:10:00Z');
describe('useful nationwide fallback without false local claims',()=>{
 it('provides real offers even with missing manifest, explicit local participation warning',()=>{
  const result=townSavings('IA',0,now,'A new unverified city',[]);
  const cards=result.filter(x=>x.placementScope==='national-check');
  expect(cards.length).toBeGreaterThan(0);
  expect(cards.every(x=>['offer','program','official-code'].includes(x.kind)&&x.terms.includes('not verified'))).toBe(true);
  expect(cards.some(x=>x.id==='mcd-fries'&&x.photoKey==='mcd-fries')).toBe(true);
  expect(townSavings('IA',4,now,'A new unverified city',[]).some(x=>x.placementScope==='national-check')).toBe(false);
  const raw=townDirectDealSearchData('IA','new-unverified-city',now)!;
  expect(raw.content).toContain('Free medium fries');
  expect(raw.content).toContain('Local branch not verified');
  expect(raw.noindex).toBe(true); // do not index thin replicated fallback-only pages.
 });
});
