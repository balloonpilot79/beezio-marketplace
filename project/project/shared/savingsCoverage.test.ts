import {describe,it,expect} from 'vitest';
import {townSavings,isSavingsBrand,savingsValueRank,savingsQuickFacts} from './savingsCatalog';
const now=Date.parse('2026-12-30T19:00:00Z');
describe('national offers match town business evidence',()=>{
 it('activates both McDonald’s offers, Casey’s and Taco Bell for any town with the chain keys',()=>{
   const brands=['mcdonalds','caseys','taco bell'];
   const list=townSavings('IA',0,now,'Ankeny',brands).map(x=>x.id);
   expect(list).toEqual(expect.arrayContaining(['mcd-fries','mcd-breakfast','caseys-pizza','tacobell-quesarito-welcome']));
   expect(townSavings('IA',0,now,'A different town',brands).map(x=>x.id)).toEqual(list);
   expect(townSavings('IA',0,now,'An unmatched town',[]).find(x=>x.id==='mcd-fries')?.placementScope).toBe('national-check');
   expect(townSavings('IA',0,now,'An unmatched town',[]).every(x=>x.kind==='finder'||x.placementScope==='national-check')).toBe(true);
   expect(townSavings('FL',0,now,'An unmatched town',[]).filter(x=>x.placementScope==='directory-match').map(x=>x.id)).not.toContain('target-weekly');
   expect(townSavings('IA',0,Date.parse('2027-04-01T05:00:00Z'),'Ankeny',brands).map(x=>x.id)).not.toContain('mcd-fries');
   expect(isSavingsBrand('pancheros')).toBe(true); expect(isSavingsBrand('fake')).toBe(false);
 });
});

it('shows explicitly labelled reported Subway codes only where Subway is present and removes them after reported deadline',()=>{
 const ids=(brands:string[],date=now)=>townSavings('IA',0,date,'Ankeny',brands).filter(x=>x.kind==='reported-code').map(x=>x.id);
 expect(ids(['subway'])).toEqual(['subway-reported-fl699','subway-reported-fl1299','subway-reported-meal999']);
 expect(ids([])).toEqual([]);
 expect(ids(['subway'],Date.parse('2027-01-01T05:00:00Z'))).toEqual([]);
});
it('filters the batch to matched merchants and respects today-only and future windows',()=>{
 const codes=townSavings('IA',0,now,'Ankeny',['little caesars']).filter(x=>x.kind==='reported-code');
 expect(codes.map(x=>x.codes)).toEqual([['5OFF30'],['DELIVERY20']]);
 const all=townSavings('IA',0,now,'Ankeny',['wendys','cracker barrel','wingstop']);
 expect(all.some(x=>x.title.includes('1¢ Jr.'))).toBe(true);
 expect(all.some(x=>x.title.includes('all-you-can-eat pancakes'))).toBe(false);
 expect(townSavings('IA',0,Date.parse('2026-12-31T13:00:00Z'),'Ankeny',['wendys','cracker barrel']).some(x=>x.title.includes('1¢ Jr.'))).toBe(false);
 expect(townSavings('IA',0,Date.parse('2026-12-31T13:00:00Z'),'Ankeny',['cracker barrel']).some(x=>x.title.includes('all-you-can-eat pancakes'))).toBe(true);
});

 it('ranks tangible food savings ahead of high-spend percentage deals and shows only stated restrictions',()=>{
 const base={kind:'offer' as const,category:'Food' as const};
 const dollars={...base,title:'$5 off your order',terms:'With a $15 purchase in the app.'};
 const highSpend={...base,title:'10% off',terms:'Order of $100 or more.'};
 expect(savingsValueRank(dollars)).toBeLessThan(savingsValueRank(highSpend));
 expect(savingsQuickFacts(dollars)).toEqual(['$15 minimum','App offer']);
 const priceOnly={...base,title:'Footlong for $6.99',terms:'Choose your participating store.'};
 expect(savingsQuickFacts(priceOnly)).toEqual([]);
 expect(savingsValueRank(dollars)).toBeLessThan(savingsValueRank(priceOnly));
 expect(savingsQuickFacts({...dollars,kind:'reported-code',expires:'2027-01-01T05:00:00Z'})).toContain('Reported end Dec 31');
 });
