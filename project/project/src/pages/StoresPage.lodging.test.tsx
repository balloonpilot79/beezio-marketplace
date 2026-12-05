import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TownCategoryNav } from '../components/TownMarketIntro';
import StoresPage from './StoresPage';
import { withDirectoryLocation } from '../utils/directoryLocation';

const area = { city: 'Ottumwa', state: 'IA' };
const directoryPath = withDirectoryLocation('/stores?scope=local&directoryCategory=lodging', area);
const state = vi.hoisted(() => ({ error: false }));
vi.mock('../hooks/usePublicStores', () => ({
  usePublicStores: () => ({ stores: [], loading: false, error: state.error }),
}));
vi.mock('../contexts/AuthContextMultiRole', () => ({ useAuth: () => ({}) }));
vi.mock('../hooks/useShoppingArea', () => ({ useShoppingArea: () => ({ city: 'Ottumwa', state: 'IA' }) }));
vi.mock('../hooks/useDirectoryCoordinates', () => ({ useDirectoryCoordinates: () => null }));
vi.mock('../components/layout/PublicLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock('../components/LocalBusinessUpdates', () => ({
  default: () => null, useLocalBusinessUpdates: () => ({ updates: [] }),
}));
vi.mock('../components/HomeLocalOffers', () => ({
  useLocalFulfillment: () => ({ services: [], loading: false }),
}));
vi.mock('../components/FollowBusinessButton', () => ({ default: () => null }));
vi.mock('../components/TownMapBusinesses', () => ({
  default: ({ category, market }: { category: string; market: string }) => (
    <section aria-label={`OpenStreetMap ${category} in ${market}`} />
  ),
}));

function renderDirectory() {
  return renderToStaticMarkup(<StaticRouter location={directoryPath}><StoresPage /></StaticRouter>);
}

afterEach(() => {
  state.error = false;
  vi.unstubAllEnvs();
});

describe('Lodging on town pages', () => {
  it('has its own town button and a visitor-facing directory title', () => {
    const townNav = renderToStaticMarkup(<StaticRouter location="/">
      <TownCategoryNav live pathFor={category => category === 'lodging' ? directoryPath : '/'} />
    </StaticRouter>);
    expect(townNav).toContain('scope=local&amp;directoryCategory=lodging&amp;city=Ottumwa&amp;state=IA');
    expect(townNav).toContain('Lodging</a>');
    expect(renderDirectory()).toContain('Lodging in Ottumwa</h1>');
  });

  it('shows a lodging-specific empty state when the town has no published snapshot', () => {
    vi.stubEnv('VITE_DIRECTORY_PILOT_MARKETS', 'daytona-beach-fl');
    const html = renderDirectory();
    expect(html).toContain('No lodging listings match in Ottumwa yet.');
    expect(html).not.toContain('New stores are coming');
  });

  it('still shows the published directory when claimed stores cannot load', () => {
    vi.stubEnv('VITE_DIRECTORY_PILOT_MARKETS', 'ottumwa-ia');
    state.error = true;
    expect(renderDirectory()).toContain('aria-label="OpenStreetMap lodging in ottumwa-ia"');
  });
});
