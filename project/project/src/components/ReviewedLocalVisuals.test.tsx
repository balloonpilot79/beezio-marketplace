import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ReviewedLocalDealCard } from './LocalDealVisual';
import { reviewedTownEventCards } from './BusinessEvents';
import { currentReviewedTown } from './daytonaMarket.js';

vi.mock('./ActivityShareButton', () => ({default: () => null}));
const checkedAt = Date.parse('2026-12-16T21:00:00Z');

describe('shared town deal and event visuals', () => {
  it('gives the four reported Daytona offers a real image and an offer link', () => {
    const offers = currentReviewedTown('Daytona Beach', 'FL', checkedAt)!.localDeals;
    for (const id of ['pier-dinner', 'crabby-holiday-voucher', 'mcks-burger', 'caribbean-jacks-apps']) {
      const offer = offers.find(offer => offer.id === id)!;
      expect(offer,id).toBeTruthy();
      const html=renderToStaticMarkup(<MemoryRouter><ReviewedLocalDealCard offer={offer} sharePath="/deals"/></MemoryRouter>);
      expect(html).toContain('/deal-art/verified-local/');
      expect(html).toContain(offer.url);
      expect(html).toContain('Photo:');
      if (id==='mcks-burger'||id==='caribbean-jacks-apps') expect(html).toContain('representative food photo');
    }
  });
  it('does not invent a product graphic when a real offer photo is missing', () => {
    const offer={id:'unknown',merchant:'Local shop',offer:'Friday discount',sub:'Friday only',terms:'In store',url:'https://example.org/offer',art:'10% off'};
    const html=renderToStaticMarkup(<MemoryRouter><ReviewedLocalDealCard offer={offer} sharePath="/deals"/></MemoryRouter>);
    expect(html).not.toContain('Beezio offer graphic');
    expect(html).not.toContain('<img');
    expect(html).toContain('https://example.org/offer');
  });
  it('brings home events onto the same-town Events page and filters expired or duplicate rows', () => {
    const town={city:'Daytona Beach',state:'FL',zip:''};
    const events=reviewedTownEventCards(town, [], checkedAt);
    const event=events.find(row=>row.id==='nyes-main-street');
    expect(event?.url).toContain('daytonabeach.com/event/');
    expect(reviewedTownEventCards(town, [{title:event!.title}], checkedAt).some(row=>row.id===event!.id)).toBe(false);
    expect(reviewedTownEventCards(town, [], Date.parse('2027-01-02T00:00:00Z')).some(row=>row.id===event!.id)).toBe(false);
    expect(reviewedTownEventCards({...town,state:'IA'},[],checkedAt)).toEqual([]);
  });
});
