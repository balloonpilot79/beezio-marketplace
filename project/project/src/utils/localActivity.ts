import { directoryPriority, type DirectoryLocation, type ZipCoordinates } from './directoryLocation';

export function getLocalActivity<T extends DirectoryLocation & { chamber_home_town_only?: boolean }>(
  rows: T[],
  area: DirectoryLocation,
  coordinates: ZipCoordinates | null,
  limit: number,
  statewide = false,
) {
  const localOnly = rows.filter(row => !row.chamber_home_town_only || (row.state.trim().toUpperCase() === area.state.trim().toUpperCase() && row.city.trim().toLowerCase() === area.city.trim().toLowerCase()));
  const ranked = localOnly.map(row => ({ row, ...directoryPriority(row, area, coordinates) }))
    .filter(item => item.rank < 3);
  return ranked.sort((a, b) => statewide ? 0 : a.rank - b.rank || a.distance - b.distance)
    .slice(0, limit).map(item => item.row);
}

export function publicActivityPhoto(value?: string | null) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function activityDescription(description: string | null | undefined, event: boolean) {
  if (!description) return '';
  return event ? description : description.trimStart().replace(/^\p{Ll}/u, letter => letter.toUpperCase());
}
