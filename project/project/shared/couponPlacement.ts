// Keep everyday savings separate from destination and lodging offers.
export function couponPlacement(kind?: string): 'daily' | 'attractions' | 'lodging' {
  const value = (kind || '').trim().toLowerCase();
  if (/lodging|hotel|motel|resort|places to stay/.test(value)) return 'lodging';
  if (/attraction|tourism|things to do|things-to-do|entertainment/.test(value)) return 'attractions';
  return 'daily';
}
