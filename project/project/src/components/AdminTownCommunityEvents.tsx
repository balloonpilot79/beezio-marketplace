import { useEffect, useState } from 'react';
import type { DirectoryLocation } from '../utils/directoryLocation';
import { publicWebUrl } from '../../shared/publicWebUrl';
import { supabase } from '../lib/supabase';

type ReviewStatus = 'pending' | 'approved' | 'revoked';
type ReviewFilter = ReviewStatus | 'all';
type ReviewEvent = {
  id: string;
  title: string;
  description: string | null;
  venue: string | null;
  city: string;
  state: string;
  starts_at: string;
  ends_at: string;
  image_url: string | null;
  event_url: string | null;
  review_status: ReviewStatus;
  review_token: string;
};

const statusText = { pending: 'Not approved yet', approved: 'Approved for the town guide', revoked: 'Removed from the town guide' } satisfies Record<ReviewStatus, string>;

function formatTime(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) ? new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
  }).format(date) + ' UTC' : 'Not available';
}

export function CommunityEventReviewCard({ item, busy, review }: {
  item: ReviewEvent;
  busy: boolean;
  review: (item: ReviewEvent, approved: boolean) => void;
}) {
  const officialLink = publicWebUrl(item.event_url || '');
  const image = publicWebUrl(item.image_url || '');
  const approved = item.review_status === 'approved';
  return <article className="space-y-2 rounded-xl border p-4">
    <h3 className="text-lg font-semibold">{item.title}</h3>
    <p>{[item.venue, item.city, item.state].filter(Boolean).join(' · ')}</p>
    <p><time dateTime={item.starts_at}>{formatTime(item.starts_at)}</time> to <time dateTime={item.ends_at}>{formatTime(item.ends_at)}</time></p>
    {item.description && <p className="whitespace-pre-wrap break-words">{item.description}</p>}
    <div className="flex flex-wrap gap-3">
      {officialLink && <a href={officialLink} target="_blank" rel="noopener noreferrer" className="bz-text-link">Official event information</a>}
      {image && <a href={image} target="_blank" rel="noopener noreferrer" className="bz-text-link">View event photo</a>}
    </div>
    <p className="text-sm font-semibold">{statusText[item.review_status]}</p>
    <button type="button" className={approved ? 'bz-button bz-button-outline' : 'bz-button bz-button-gold'} disabled={busy}
      onClick={() => review(item, !approved)}>{approved ? 'Revoke town guide approval' : 'Approve for town guide'}</button>
  </article>;
}

export default function AdminTownCommunityEvents({ town }: { town: DirectoryLocation }) {
  const { city, state } = town;
  const [filter, setFilter] = useState<ReviewFilter>('pending');
  const [items, setItems] = useState<ReviewEvent[]>();
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const request = new AbortController();
    setItems(undefined);
    void supabase.rpc('directory_list_community_event_reviews', {
      approval_filter: filter, max_rows: 100, town_city: city, town_state: state,
    }).abortSignal(request.signal).then(({ data, error: failure }) => {
      if (request.signal.aborted) return;
      if (failure) {
        setError('Could not load published community events for this town.');
        return;
      }
      setItems((data || []) as ReviewEvent[]);
    });
    return () => request.abort();
  }, [city, state, filter, refresh]);

  async function review(item: ReviewEvent, approved: boolean) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { error: failure } = await supabase.rpc('directory_set_community_event_approval', {
        event_id: item.id, approved, review_token: item.review_token,
      });
      if (failure) {
        if (failure.code === '40001') {
          setError('The event changed or is no longer eligible. Check the refreshed list before trying again.');
          setRefresh(value => value + 1);
          return;
        }
        throw failure;
      }
      setNotice(approved
        ? 'Approved. The event can appear in the next refresh of this town guide.'
        : 'Approval revoked. The next refresh removes the event from the town guide.');
      setRefresh(value => value + 1);
    } catch {
      setError('Could not save that decision. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="bz-panel space-y-4 p-4 sm:p-6" aria-labelledby="community-event-review-title">
    <h2 id="community-event-review-title" className="text-xl font-bold">Review community events for {city}, {state}</h2>
    <p>Approve an upcoming, already published community event for inclusion in the static town guide. This does not change its status on the existing Events page.</p>
    <div className="flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2 font-semibold">Show events
        <select className="min-h-11 rounded-lg border px-2" value={filter} disabled={busy} onChange={event => {
          setError('');
          setNotice('');
          setFilter(event.currentTarget.value as ReviewFilter);
        }}>
          <option value="pending">Awaiting approval</option>
          <option value="approved">Approved</option>
          <option value="revoked">Approval revoked</option>
          <option value="all">All eligible events</option>
        </select>
      </label>
      <button type="button" className="bz-text-link" disabled={busy} onClick={() => {
        setError('');
        setRefresh(value => value + 1);
      }}>Refresh list</button>
    </div>
    {error && <p role="alert" className="text-red-800">{error}</p>}
    {notice && <p role="status" className="text-emerald-800">{notice}</p>}
    {!items && !error && <p role="status">Loading community events…</p>}
    {items?.length === 0 && <p>No upcoming, published community events match this filter.</p>}
    {items?.map(item => <CommunityEventReviewCard key={item.id} item={item} busy={busy} review={(row, next) => void review(row, next)} />)}
  </section>;
}
