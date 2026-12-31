import {describe,it,expect} from 'vitest';
import {mergeCampaigns,campaignRegistry} from './corporateCampaigns';
import {currentTownSpecials} from '../src/utils/townSpecials';
import original from '../public/data/local-specials.json';
const now=Date.parse('2026-12-30T16:00:00Z');
const pub=(input:unknown,city:string,at=now)=>currentTownSpecials(input,{city,state:'FL'},at).filter(x=>x.merchant==='Publix');
describe('one corporate offer distributed to exact selected locations',()=>{
 it('publishes one shared campaign to exactly seven eligible towns, with distinct source addresses',()=>{
  const expanded=mergeCampaigns(original);
  expect(pub(expanded,'Daytona Beach')[0].sourceUrl).toContain('1664');
  expect(pub(expanded,'Kissimmee')[0].sourceUrl).toContain('707');
  expect(pub(expanded,'Tampa')).toHaveLength(0);
  expect(pub(expanded,'Miami Lakes')).toHaveLength(0);
  expect(campaignRegistry.campaigns[0].locations).toHaveLength(7);
 });
 it('turning a town off removes even the old legacy copy without affecting other towns',()=>{
  const matrix=structuredClone(campaignRegistry);
  matrix.campaigns[0].locations.find(l=>l.city==='Daytona Beach')!.enabled=false;
  const expanded=mergeCampaigns(original,matrix);
  expect(pub(expanded,'Daytona Beach')).toHaveLength(0);
  expect(pub(expanded,'Kissimmee')).toHaveLength(1);
 });
 it('one master switch disables every mapped location; expired offers disappear',()=>{
  const matrix=structuredClone(campaignRegistry);matrix.campaigns[0].enabled=false;
  expect(pub(mergeCampaigns(original,matrix),'Orlando')).toHaveLength(0);
  expect(pub(mergeCampaigns(original),'Pensacola',Date.parse('2027-01-01T06:00:00Z'))).toHaveLength(0);
 });
});
