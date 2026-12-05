import { isDirectoryMarket } from '../../../shared/directoryPilot';
import { SEARCH_ORIGIN } from '../../../shared/searchMetadata';

export async function loadStaticTownUrls() {
  const configured = process.env.DIRECTORY_SUPABASE_URL || process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  if (!configured) return [];
  try {
    const origin = new URL(configured);
    if (origin.protocol !== 'https:' || origin.username || origin.password) return [];
    const url = new URL('/storage/v1/object/public/directory-public/v1/sitemap/manifest.json', origin);
    const response = await fetch(url, {
      redirect: 'error', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(2000),
    });
    if (!response.ok || Number(response.headers.get('content-length')) > 100_000) return [];
    const { schema_version, towns } = await response.json();
    if (schema_version !== 1 || !Array.isArray(towns) || towns.length > 10_000) return [];
    return [...new Set(towns.filter((slug): slug is string => typeof slug === 'string' && isDirectoryMarket(slug)))]
      .map(slug => SEARCH_ORIGIN + '/towns/' + slug);
  } catch {
    return [];
  }
}
