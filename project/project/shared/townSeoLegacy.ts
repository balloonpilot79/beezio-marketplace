import { renderedTownRows, validTownSeoPreview } from './townSeo.ts';
import { isDirectoryCategory } from './directoryPilot.ts';

// Public Supabase may report a missing object as 404 or as a JSON 400
// containing a 404. Other errors are not evidence that a town is empty.
export async function readTownObject(url: string, signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<unknown> {
  try {
    const response = await fetcher(url, { signal });
    if (response.ok) return await response.json();
    if (response.status === 404) return null;
    if (response.status === 400 && String((await response.json())?.statusCode) === '404') return null;
  } catch { /* Keep the previous page if a Storage read fails. */ }
}

export async function loadLegacyTownPreview(slug: string, read: (path: string) => Promise<unknown>) {
  const raw = await read(slug + '/manifest.json');
  if (raw === null) return null;
  const manifest = raw as {
    schema_version?: number;
    market?: { slug?: string; name?: string; state?: string; point?: { lat?: number; lon?: number } };
    version?: string;
    categories?: Record<string, { pages?: string[] }>;
  } | undefined;
  const market = manifest?.market;
  if (manifest?.schema_version !== 1 || market?.slug !== slug ||
    typeof manifest.version !== 'string' || !/^[a-f0-9]{24}$/.test(manifest.version) ||
    !manifest.categories || typeof manifest.categories !== 'object' || Array.isArray(manifest.categories)) return;
  const draft = {
    schema: 1, slug, state: market.state, name: market.name, point: [market.point?.lat, market.point?.lon],
    rows: [] as [string, string, string][],
  };
  if (!validTownSeoPreview(slug, draft)) return;
  const categories = Object.entries(manifest.categories).filter(([category]) => isDirectoryCategory(category));
  if (!categories.length && Object.keys(manifest.categories).length) return;
  const pages: { url: string; category: string }[] = [];
  for (const [category, info] of categories) {
    if (!Array.isArray(info?.pages) || !info.pages.length) return;
    for (let i = 0; i < info.pages.length; i++) {
      const url = info.pages[i];
      if (url !== `${manifest.version}/${category}/${i + 1}.json`) return;
      // First page for each category before deeper pages.
      const index = i * categories.length + categories.findIndex(([name]) => name === category);
      pages[index] = { url, category };
    }
  }
  const selected = pages.filter(Boolean).slice(0, 8);
  const results = await Promise.all(selected.map(async item => ({ ...item, value: await read(`${slug}/${item.url}`) })));
  const seen = new Set<string>();
  const seenNames = new Map<string, Set<string>>();
  const simplify = (value: string) => value.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  for (const item of results) {
    if (!Array.isArray(item.value)) continue;
    for (const row of item.value) {
      if (draft.rows.length >= 24) break;
      if (!/^(?:node|way|relation)-\d+$/.test(row?.id) || seen.has(row.id) ||
        typeof row.name !== 'string' || !row.name.trim() || row.name.length > 200 ||
        row.address?.city !== market.name || row.address?.region !== market.state) continue;
      const street = typeof row.address.line1 === 'string' ? row.address.line1.slice(0, 180) : '';
      const nameKey = simplify(row.name);
      const addressKey = simplify(street);
      const known = seenNames.get(nameKey);
      if (known && (!addressKey || known.has('') || known.has(addressKey))) continue;
      seen.add(row.id);
      (known || seenNames.set(nameKey, new Set()).get(nameKey)!).add(addressKey);
      draft.rows.push([row.name, item.category, street]);
    }
  }
  if (renderedTownRows(draft.rows).length >= 15) return draft;
  // A partial sample does not prove a town is under the threshold.
  if (selected.length === pages.filter(Boolean).length && results.every(row => Array.isArray(row.value))) return draft;
}
