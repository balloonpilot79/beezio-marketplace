import { describe, it, expect } from 'vitest';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import registry from './townHeroPhotos.json';

describe('reviewed static town hero inventory', () => {
  it('contains only unique town-state entries with distinct local, licensed photos and bounded thumb assets', () => {
    const urls=new Set<string>();
    for(const [town,image] of Object.entries(registry)){
      expect(town).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{2}$/);
      expect(image.url).toMatch(/^\/daytona-market\/[a-z0-9-]+\.webp$/);
      expect(urls.has(image.url)).toBe(false);urls.add(image.url);
      expect(image.alt.trim()).not.toBe('');
      expect(image.caption.trim()).not.toBe('');
      expect(image.credit.trim()).not.toBe('');
      expect(image.source).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
      expect(image.license).toMatch(/^https:\/\/creativecommons\.org\/(licenses\/(by|by-sa)\/|publicdomain\/(zero|mark)\/)/);
      const asset=resolve(process.cwd(),'public'+image.url);
      expect(statSync(asset).size).toBeLessThanOrEqual(300_000);
      const bytes=readFileSync(asset);
      expect(bytes.subarray(0,4).toString()).toBe('RIFF');
      expect(bytes.subarray(8,12).toString()).toBe('WEBP');
    }
  });
});
