import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import AdminTownCommunityEvents, { CommunityEventReviewCard } from './AdminTownCommunityEvents';

const event = {
  id: '28caeeb0-57db-4163-8a4e-b0835fa83a19',
  title: 'Winter Concert',
  description: '<script>alert("untrusted event text")</script>',
  venue: 'Civic Center',
  city: 'Ottumwa',
  state: 'IA',
  starts_at: '2027-01-03T15:00:00Z',
  ends_at: '2027-01-03T17:00:00Z',
  image_url: 'javascript:alert(1)',
  event_url: 'https://example.com/event',
  review_token: 'provided-by-admin-rpc',
};

describe('town community event approval', () => {
  it('scopes moderation language to the selected town without promising to change the general event page', () => {
    const html = renderToStaticMarkup(<AdminTownCommunityEvents town={{ city: 'Ottumwa', state: 'IA', zip: '52501' }} />);
    expect(html).toContain('Review community events for Ottumwa, IA');
    expect(html).toContain('does not change its status on the existing Events page');
    expect(html).toContain('Awaiting approval');
  });

  it('exposes approval only within the existing town guide and escapes event-supplied content', () => {
    const html = renderToStaticMarkup(<CommunityEventReviewCard busy={false} review={vi.fn()} item={{ ...event, review_status: 'pending' }} />);
    expect(html).toContain('Approve for town guide');
    expect(html).toContain('href="https://example.com/event"');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain(event.review_token);
  });

  it('labels approval reversal and disables actions while a review is in flight', () => {
    const html = renderToStaticMarkup(<CommunityEventReviewCard busy review={vi.fn()} item={{ ...event, review_status: 'approved' }} />);
    expect(html).toContain('disabled=""');
    expect(html).toContain('Revoke town guide approval');
    expect(html).not.toContain('Approve for town guide');
  });
});
