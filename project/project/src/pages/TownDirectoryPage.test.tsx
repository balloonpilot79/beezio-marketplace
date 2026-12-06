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
  expect(html).toContain('Featured Town Offers');
  expect(html).toContain('href="/home?city=Ottumwa&amp;state=IA&amp;view=weekend#town-weekend-events"');
  expect(html).toContain('See weekend events in Ottumwa');
  expect(html.indexOf('Missing a local spot?')).toBeLessThan(html.indexOf('Browse the local business directory'));
  expect(html).toContain('No current spotlight listings');
  expect(html).toContain('Browse the local business directory');
  expect(html).toContain('Add a business free');
  expect(html).toContain('Find a business to claim');
  expect(html).toContain('intent=community&amp;city=Ottumwa&amp;state=IA&amp;ref=LOCAL123');
  expect(html).toContain('href="/directory/ia/ottumwa"');
  expect(html).not.toContain('$50');
});

it('routes the Daytona Beach public entry into its own guest weekend view', () => {
  const html = render('/directory/fl/daytona-beach');
  expect(html).toContain('href="/home?city=Daytona+Beach&amp;state=FL&amp;view=weekend#town-weekend-events"');
  expect(html).toContain('See weekend events in Daytona Beach');
});

it('fails closed for malformed town paths', () => {
  expect(render('/directory/bad/ottumwa')).toContain('Town not found');
});
