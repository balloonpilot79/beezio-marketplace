import { normalizeUsState } from '../src/utils/locationMatching.ts';

export const contentSlug = (value: string) => value.toLowerCase().normalize('NFKD')
  .replace(/\p{M}|['’]/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const validContentId = (id: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && id.length <= 120;

export function townContentPath(area: { city: string; state: string }, kind: 'deals' | 'events', id?: string) {
  const state = normalizeUsState(area.state);
  const city = contentSlug(area.city);
  return state && validContentId(city) && (id === undefined || validContentId(id))
    ? '/directory/' + state.toLowerCase() + '/' + city + '/' + kind + (id === undefined ? '' : '/' + id)
    : undefined;
}
