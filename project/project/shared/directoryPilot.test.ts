import { describe, expect, it } from 'vitest';
import { directoryPilotPath, getPublishedDirectoryMarket, isDirectoryManifest } from './directoryPilot';

const published = 'ottumwa-ia, daytona-beach-fl, fort-lauderdale-fl';

describe('published town directory links', () => {
  it('selects the current published municipality including multi-word names', () => {
    expect(getPublishedDirectoryMarket({ city: 'Ottumwa', state: 'IA' }, published)).toBe('ottumwa-ia');
    expect(getPublishedDirectoryMarket({ city: ' Fort  Lauderdale ', state: 'FL' }, published)).toBe('fort-lauderdale-fl');
  });

  it('leaves unpublished and out-of-scope towns on their existing directories', () => {
    expect(getPublishedDirectoryMarket({ city: 'Oskaloosa', state: 'IA' }, published)).toBeUndefined();
    expect(getPublishedDirectoryMarket({ city: 'Ottumwa', state: 'FL' }, published)).toBeUndefined();
    expect(getPublishedDirectoryMarket({ city: 'Ottumwa', state: 'IA' }, undefined)).toBeUndefined();
  });

  it('opens the static page directly and carries the selected category', () => {
    expect(directoryPilotPath('ottumwa-ia')).toBe('/local-directory/index.html?market=ottumwa-ia');
    expect(directoryPilotPath('daytona-beach-fl', 'restaurants'))
      .toBe('/local-directory/index.html?market=daytona-beach-fl&category=restaurants');
  });

  it('displays counts only for a populated manifest matching the active market', () => {
    const manifest = {
      schema_version: 1, market: { slug: 'ottumwa-ia' }, version: 'a'.repeat(24),
      listing_count: 256, categories: { restaurants: { count: 57, pages: [] } },
    };
    expect(isDirectoryManifest(manifest, 'ottumwa-ia')).toBe(true);
    expect(isDirectoryManifest(manifest, 'daytona-beach-fl')).toBe(false);
    expect(isDirectoryManifest({ ...manifest, listing_count: 0 }, 'ottumwa-ia')).toBe(false);
  });
});
