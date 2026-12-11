import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('routes the buyer invite resolver before the SPA fallback on a static Netlify deploy', () => {
  const rules=readFileSync(new URL('../public/_redirects', import.meta.url),'utf8')
    .split(/\r?\n/).map(line=>line.trim().split(/\s+/));
  const api=rules.findIndex(rule=>rule[0]==='/api/public/recruit/resolve');
  const fallback=rules.findIndex(rule=>rule[0]==='/*');
  expect(api).toBeGreaterThanOrEqual(0);
  expect(fallback).toBeGreaterThan(api);
  expect(rules[api]).toEqual(['/api/public/recruit/resolve','/.netlify/functions/public-recruit-resolve','200']);
});
