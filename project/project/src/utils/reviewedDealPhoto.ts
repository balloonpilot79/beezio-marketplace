type Photo = { url: string; alt: string; source?: string; credit?: string; license?: string };

export function reviewedDealPhoto(deal: { id: string; image?: string; offer?: string }): Photo | null {
  if (deal.image && /^https:\/\//.test(deal.image)) return { url: deal.image, alt: deal.offer || '' };
  if (deal.id === 'mcd-medium-fries') return {
    url: '/daytona-market/mcd-medium-fries-reviewed.webp',
    alt: 'McDonald’s medium fries, representative photo',
    source: 'https://commons.wikimedia.org/wiki/File:McDonald%27s_Medium_Size_French_Fries.jpg',
    credit: '_BuBBy_ · resized',
    license: 'https://creativecommons.org/licenses/by/2.0/',
  };
  return null;
}
