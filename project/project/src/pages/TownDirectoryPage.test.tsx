import { renderToStaticMarkup } from 'react-dom/server';
import { Route, Routes, StaticRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import TownDirectoryPage from './TownDirectoryPage';

vi.mock('../components/ShareAndEarn', () => ({
  default: ({ targetPath }: { targetPath: string }) => <a href={targetPath}>Share &amp; Earn</a>,
}));

function render(url: string) {
  return renderToStaticMarkup(<StaticRouter location={url}><Routes>
    <Route path="/directory/:state/:city" element={<TownDirectoryPage />} />
  </Routes></StaticRouter>);
}

it('serves a town-specific entry point and does not fabricate a spotlight when absent', () => {
  const html = render('/directory/ia/ottumwa?ref=LOCAL123');
  expect(html).toContain('Ottumwa, IA');
  expect(html).not.toContain('Featured Town Offers');
  expect(html).toContain('aria-label="Search Beezio products"');
  expect(html).not.toContain('town-specials-title');
  expect(html).not.toContain('Browse the local business directory');
  expect(html).not.toContain('Shop the nationwide marketplace');
  expect(html).toContain('href="/directory/ia/ottumwa?ref=LOCAL123&amp;view=directory"');
  expect(html).toContain('href="/directory/ia/ottumwa"');
  expect(html).not.toContain('$50');

});

it('keeps the full browse and claim route available when requested', () => {
  for (const url of ['/directory/ia/ottumwa?ref=LOCAL123&view=directory','/directory/ia/ottumwa?ref=LOCAL123#businesses']) {
    const html = render(url);
    expect(html).toContain('Browse the local business directory');
    expect(html).toContain('Find a business to claim');
    expect(html).toContain('intent=community&amp;city=Ottumwa&amp;state=IA&amp;ref=LOCAL123');
  }
});

it('fails closed for malformed town paths', () => {
  expect(render('/directory/bad/ottumwa')).toContain('Town not found');
});

it('puts verified local choices first for Daytona only and preserves the referral on internal links', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-11T03:14:00Z'));
  try {
    const html = render('/directory/fl/daytona-beach?ref=LOCAL123');
    expect(html).toContain('Worth a look in Daytona');
    expect(html).toContain('Wonderland Artisan Market');
    expect(html).toContain('Starts at 6 p.m. ET');
    expect(html).toContain('Explore Daytona by category');
    expect(html.indexOf('Worth a look in Daytona')).toBeLessThan(html.indexOf('Shop nationwide'));
    expect(html).toContain('href="/deals?ref=LOCAL123&amp;city=Daytona+Beach&amp;state=FL"');
    expect(html).not.toContain('Nationwide products');
    expect(render('/directory/fl/orlando')).not.toContain('Worth a look in Daytona');
    expect(render('/directory/fl/daytona-beach?view=directory')).not.toContain('Worth a look in Daytona');
  } finally { vi.useRealTimers(); }
});

it('removes expired picks but leaves browsing open', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-13T23:00:00Z'));
  try {
    const html = render('/directory/fl/daytona-beach');
    expect(html).not.toContain('Wonderland Artisan Market');
    expect(html).not.toContain('Daytona Beach Christmas Parade');
    expect(html).toContain('Blue Flame');
    vi.setSystemTime(new Date('2027-01-02T00:00:00Z'));
    const after = render('/directory/fl/daytona-beach');
    expect(after).not.toContain('Worth a look in Daytona');
    expect(after).toContain('Explore Daytona by category');
  } finally { vi.useRealTimers(); }
});
