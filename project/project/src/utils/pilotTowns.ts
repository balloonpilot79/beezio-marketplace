export const pilotTowns = {
  'daytona-beach': ['Daytona Beach', 'FL'], orlando: ['Orlando', 'FL'], tampa: ['Tampa', 'FL'],
  ottumwa: ['Ottumwa', 'IA'], pella: ['Pella', 'IA'], 'des-moines': ['Des Moines', 'IA'],
  oskaloosa: ['Oskaloosa', 'IA'], knoxville: ['Knoxville', 'IA'], minneapolis: ['Minneapolis', 'MN'],
} as const;
export type PilotTown = keyof typeof pilotTowns;
export const isPilotTown = (city?: string, state?: string): city is PilotTown =>
  city != null && Object.hasOwn(pilotTowns, city) && pilotTowns[city as PilotTown][1] === state;

export function resolvePilotTown(city?: string, state?: string): PilotTown | undefined {
  const slug = city?.trim().toLowerCase().replace(/\s+/g, '-');
  return isPilotTown(slug, state) ? slug : undefined;
}
