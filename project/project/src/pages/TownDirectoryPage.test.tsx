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
  const html = render('/directory/ia/fairfield?ref=LOCAL123');
  expect(html).toContain('Fairfield, IA');
  expect(html).not.toContain('Featured Town Offers');
  expect(html).toContain('data-daytona-market');
  expect(html).toContain('data-town="fairfield"');
  expect(html).toContain('data-state="IA"');
  expect(html).not.toContain('town-specials-title');
  expect(html).toContain('Browse the local business directory');
  expect(html).not.toContain('Shop the nationwide marketplace');
  expect(html).toContain('href="/directory/ia/fairfield?view=directory&amp;ref=LOCAL123"');
  expect(html).not.toContain('$50');

});

it('keeps the full browse and claim route available when requested', () => {
  for (const url of ['/directory/ia/ottumwa?ref=LOCAL123&view=directory','/directory/ia/ottumwa?ref=LOCAL123#businesses','/directory/ia/ottumwa?ref=LOCAL123#sourced-listings','/directory/ia/ottumwa?ref=LOCAL123&listing=example&request=claim']) {
    const html = render(url);
    expect(html).toContain('Browse the local business directory');
    expect(html).toContain('Find a business to claim');
    expect(html).toContain('intent=community&amp;city=Ottumwa&amp;state=IA&amp;ref=LOCAL123');
  }
});

it('fails closed for malformed town paths', () => {
  expect(render('/directory/bad/ottumwa')).toContain('Town not found');
});


it('uses the same home renderer for every town, with exact state identity', () => {
  expect(render('/directory/fl/daytona-beach')).toContain('data-daytona-market');
  expect(render('/directory/fl/daytona-beach?view=directory')).not.toContain('data-daytona-market');
  expect(render('/directory/fl/daytona-beach#businesses')).not.toContain('data-daytona-market');
  expect(render('/directory/fl/orlando')).toContain('data-town="orlando"');
  expect(render('/directory/fl/tampa')).toContain('data-town="tampa"');
  expect(render('/directory/fl/tampa?view=directory')).not.toContain('data-daytona-market');
  expect(render('/directory/fl/orlando?event=polar-express')).toContain('data-town="orlando"');
  expect(render('/directory/fl/fort-lauderdale')).toContain('data-daytona-market');
  for (const [state, city] of [['ia','ottumwa'],['ia','pella'],['ia','des-moines'],['ia','oskaloosa'],['ia','knoxville'],['mn','minneapolis']]) {
    expect(render('/directory/' + state + '/' + city)).toContain('data-town="' + city + '"');
  }
  expect(render('/directory/ia/minneapolis')).toContain('data-state="IA"');
  expect(render('/directory/tn/knoxville')).toContain('data-state="TN"');
  expect(render('/directory/tn/pigeon-forge')).toContain('data-town="pigeon-forge"');
  expect(render('/directory/fl/homestead')).toContain('data-town="homestead"');
});
