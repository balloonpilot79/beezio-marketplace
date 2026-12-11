export function isUpcomingBusinessEvent(event: { starts_at: string; ends_at?: string | null }, now = Date.now()) {
  const start = Date.parse(event.starts_at);
  const end = Date.parse(event.ends_at || '');
  // Don't list a past start as "Upcoming", even if a stale record has a far-future end.
  return start >= now && end > start;
}
