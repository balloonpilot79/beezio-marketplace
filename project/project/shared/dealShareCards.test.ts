import {describe,it,expect} from 'vitest';
import {dealCardAsset,dealShareSvg,DEAL_SHARE_INVITE,DEAL_SHARE_RETURN} from './dealShareCards';
import {selectedNationalDeal} from '../hosting-cloudflare/public-search';
describe('individual daily deal share cards',()=>{
 it('gives each deal its own static card and validates paths',()=>{
  expect(dealCardAsset('/directory/ia/ottumwa/deals/subway-menu')).toBe('/share/daily/ia/ottumwa/subway-menu.jpg');
  expect(dealCardAsset('/national-deals?coupon=subway-reported-fl699')).toBe('/share/daily/national/subway-reported-fl699.jpg');
  expect(dealCardAsset('https://other.example/national-deals?coupon=subway')).toBeNull();
  expect(dealCardAsset('/national-deals?coupon=../../secret')).toBeNull();
 });
 it('includes a single Beezio footer, free business invitation, and clear conditions',()=>{
  const svg=dealShareSvg({title:'Footlong from $6.99',merchant:'Subway',terms:'Reported online code; confirm your cart.',location:'Nationwide',hasPhoto:true});
  expect(svg).toContain('Subway'); expect(svg).toContain(DEAL_SHARE_INVITE); expect(svg).toContain(DEAL_SHARE_RETURN); expect(svg).toContain('Reported online code');
  expect(svg.match(/beezio\./gi)).toHaveLength(1);
 });
 it('returns one exact current national deal and rejects a stale or unknown id',()=>{
  const now=Date.parse('2026-12-30T23:00:00Z');
  expect(selectedNationalDeal('subway-reported-fl699',now)?.title).toContain('Footlong');
  expect(selectedNationalDeal('subway-reported-fl699',Date.parse('2027-02-01T00:00:00Z'))).toBeNull();
  expect(selectedNationalDeal('not-a-deal',now)).toBeNull();
 });
});
