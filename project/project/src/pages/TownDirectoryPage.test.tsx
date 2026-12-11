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
