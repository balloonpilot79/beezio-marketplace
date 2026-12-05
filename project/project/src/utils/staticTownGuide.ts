import { isDirectoryMarket } from '../../shared/directoryPilot';

/** Check the town’s existing public Storage manifest, without any database read. */
export async function getStaticTownGuide(
  storageBase: string,
  townSlug: string,
  signal: AbortSignal,
  fetchManifest: typeof fetch = fetch,
): Promise<string | undefined> {
  if (!isDirectoryMarket(townSlug)) return;
  const url = storageBase.replace(/\/$/, '') +
    '/storage/v1/object/public/directory-public/v1/' + townSlug + '/manifest.json';
  try {
    const response = await fetchManifest(url, { signal });
    if (!response.ok || signal.aborted) return;
    const snapshot = await response.json() as {
      schema_version?: number;
      market?: { slug?: string };
      town_page?: { expired_html?: string };
    } | null;
    if (!signal.aborted && snapshot?.schema_version === 1 && snapshot.market?.slug === townSlug &&
        typeof snapshot.town_page?.expired_html === 'string' && snapshot.town_page.expired_html.trim()) {
      return '/towns/' + townSlug + '#events';
    }
  } catch {
    // The optional guide should never block or replace Beezio’s existing events.
  }
}
