import { normalizeUsState } from './locationMatching';
import { townDirectoryIdentity } from './townPowerhouseSpotlight';

export type IndexState = { code: string; label: string; count: number };
export type IndexTown = { name: string; path: string };

const record = (item: unknown): Record<string, unknown> | undefined =>
  item !== null && typeof item === 'object' && !Array.isArray(item) ? item as Record<string, unknown> : undefined;

function stateLabel(code: string) {
  // ISO region codes work only for countries; use US subdivision display labels.
  const names: Record<string, string> = {
    AL:'Alabama', AK:'Alaska', AZ:'Arizona', AR:'Arkansas', CA:'California', CO:'Colorado',
    CT:'Connecticut', DE:'Delaware', FL:'Florida', GA:'Georgia', HI:'Hawaii', ID:'Idaho',
    IL:'Illinois', IN:'Indiana', IA:'Iowa', KS:'Kansas', KY:'Kentucky', LA:'Louisiana', ME:'Maine',
    MD:'Maryland', MA:'Massachusetts', MI:'Michigan', MN:'Minnesota', MS:'Mississippi',
    MO:'Missouri', MT:'Montana', NE:'Nebraska', NV:'Nevada', NH:'New Hampshire',
    NJ:'New Jersey', NM:'New Mexico', NY:'New York', NC:'North Carolina', ND:'North Dakota',
    OH:'Ohio', OK:'Oklahoma', OR:'Oregon', PA:'Pennsylvania', RI:'Rhode Island', SC:'South Carolina',
    SD:'South Dakota', TN:'Tennessee', TX:'Texas', UT:'Utah', VT:'Vermont', VA:'Virginia',
    WA:'Washington', WV:'West Virginia', WI:'Wisconsin', WY:'Wyoming', DC:'District of Columbia',
  };
  return names[code] ?? code;
}

function statesFromCounts(counts: Record<string, unknown>): IndexState[] {
  return Object.entries(counts)
    .filter(([code, count]) => /^[A-Z]{2}$/.test(code) && normalizeUsState(code) === code && Number.isSafeInteger(count) && Number(count) > 0)
    .map(([code, count]) => ({ code, label: stateLabel(code), count: Number(count) }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function parseIndexStates(payload: unknown): IndexState[] {
  const data = record(payload);
  const counts = record(data?.states);
  if (data?.schema !== 1 || !counts) throw new Error('Invalid site index.');
  const states = statesFromCounts(counts);
  if (!states.length) throw new Error('No published states in site index.');
  return states;
}

function parseTowns(state: string, rows: unknown[]): IndexTown[] {
  const byPath = new Map<string, IndexTown>();
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 2 || typeof row[0] !== 'string' || typeof row[1] !== 'string') continue;
    const identity = townDirectoryIdentity(state, row[0]);
    const name = row[1].trim();
    if (!identity || !name || name.length > 120) continue;
    byPath.set(identity.path, { name, path: identity.path });
  }
  return Array.from(byPath.values()).sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
}

export function parseIndexTowns(payload: unknown, state: string): IndexTown[] {
  const data = record(payload);
  if (data?.schema !== 1 || data.state !== state || !Array.isArray(data.towns)) throw new Error('Invalid state directory.');
  const towns = parseTowns(state, data.towns);
  if (!towns.length) throw new Error('No published towns in state directory.');
  return towns;
}

export function parseIndexBootstrap(payload: unknown) {
  const data = record(payload);
  if (data?.schema !== 1 || !Array.isArray(data.towns)) throw new Error('Invalid bootstrap index.');
  const groups = new Map<string, unknown[]>();
  for (const row of data.towns) {
    if (!Array.isArray(row) || row.length !== 3 || typeof row[0] !== 'string' || !/^[A-Z]{2}$/.test(row[0]) || normalizeUsState(row[0]) !== row[0]) continue;
    const rows = groups.get(row[0]) ?? [];
    rows.push([row[1], row[2]]);
    groups.set(row[0], rows);
  }
  const towns = new Map(Array.from(groups, ([state, rows]) => [state, parseTowns(state, rows)]));
  const states = statesFromCounts(Object.fromEntries(Array.from(towns, ([state, cities]) => [state, cities.length])));
  if (!states.length) throw new Error('No published towns in bootstrap index.');
  return { states, towns };
}

export function siteIndexUrl(base: string, state?: string) {
  if (!base || (state !== undefined && (!/^[A-Z]{2}$/.test(state) || normalizeUsState(state) !== state))) throw new Error('Invalid site index location.');
  const folder = state ? 'site-index-state-' + state.toLowerCase() : 'site-index';
  return base.replace(/\/$/, '') + '/storage/v1/object/public/directory-public/v1/' + folder + '/manifest.json';
}

export async function fetchIndexJson(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('Site Index unavailable.');
  return response.json() as Promise<unknown>;
}

// These town home pages already have published local content. They stay
// discoverable until their imported directory snapshots are available.
const existingIowaPages = [
  ['des-moines', 'Des Moines'],
  ['knoxville', 'Knoxville'],
  ['oskaloosa', 'Oskaloosa'],
  ['pella', 'Pella'],
] as const;

export function includeExistingIowaTownPages(states: IndexState[], indexed: Map<string, IndexTown[]>) {
  const towns = new Map(indexed);
  const iowa = new Map<string, IndexTown>();
  for (const [slug, name] of existingIowaPages) {
    iowa.set('/directory/ia/' + slug, { name, path: '/home?' + new URLSearchParams({ city: name, state: 'IA' }) });
  }
  // An imported directory replaces the town-home link; never show both.
  for (const town of indexed.get('IA') ?? []) iowa.set(town.path, town);
  const iowaTowns = Array.from(iowa.values()).sort((a, b) => a.name.localeCompare(b.name));
  towns.set('IA', iowaTowns);
  const mergedStates = [...states.filter(state => state.code !== 'IA'),
    { code: 'IA', label: 'Iowa', count: iowaTowns.length }].sort((a, b) => a.label.localeCompare(b.label));
  return { states: mergedStates, towns };
}
