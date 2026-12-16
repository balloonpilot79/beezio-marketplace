import { expect, it } from 'vitest';
import { groupTownFeedMarkup } from './daytonaMarket.js';

it('keeps full photo cards together so short links do not create empty grid cells', () => {
  const output = groupTownFeedMarkup([
    '<article class="feed-post">Angell &amp; Phelps</article>',
    '<div class="orlando-directory-links">Mobile car detailing</div>',
    '<article class="feed-post">Copperline Coffee</article>',
    '<div class="orlando-directory-links">Custom wedding cake</div>',
  ]);
  const [photos, compact] = output.split('data-town-compact-grid');
  expect(photos).toContain('Angell &amp; Phelps');
  expect(photos).toContain('Copperline Coffee');
  expect(photos).not.toContain('Mobile car detailing');
  expect(compact).toContain('Mobile car detailing');
  expect(compact).toContain('Custom wedding cake');
});
it('collapses empty groups without hiding the visible listings', () => {
  expect(groupTownFeedMarkup(['<div>Short listing</div>'])).toContain('data-town-photo-grid hidden');
  expect(groupTownFeedMarkup(['<article class="feed-post">Only photo</article>'])).toContain('data-town-compact-grid hidden');
});
