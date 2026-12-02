import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import PublicLayout from '../components/layout/PublicLayout';
import { useAuth } from '../contexts/AuthContextMultiRole';
import {
  businessFollowsApi, canReceivePush, enableFollowingPush, followingRequest, isAppleMobile, isInstalled,
  notificationsChanged, readFollowingNotice, removeFollowingPushDevice,
} from '../lib/businessFollows';
import {
  businessCategories, communityCategories, communityLocation, followingCategories, followingStates,
  type FollowActivity, type FollowingCategory, type FollowNotice, type FollowPreference, type FollowRow,
} from '../../shared/following';

type Overview = { businesses: FollowRow[]; communities: FollowRow[]; preference: FollowPreference; pushPublicKey: string | null };
const categories = Object.keys(followingCategories) as FollowingCategory[];
const filterLabels: Partial<Record<FollowingCategory, string>> = {
  products: 'Products', services: 'Services', events: 'Events', deals: 'Deals', specials: 'Specials',
  property: 'Real estate', vehicles: 'Vehicles', promotions: 'Promotions', announcements: 'Announcements', businesses: 'Businesses',
};
const input = 'min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-slate-900';
const btn = 'min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60';
const primary = 'min-h-11 rounded-lg bg-slate-900 px-4 font-semibold text-white disabled:opacity-60';
const panel = 'rounded-xl border border-slate-200 bg-white p-4 sm:p-5';
const shownDate = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function CategoryChoices({ keys, disabled, onChange, busy }: {
  keys: FollowingCategory[]; disabled: FollowingCategory[]; onChange: (value: FollowingCategory[]) => void; busy: boolean;
}) {
  return <div className="grid gap-3 sm:grid-cols-2">
    {keys.map(key => <label key={key} className="flex items-center gap-2">
      <input type="checkbox" checked={!disabled.includes(key)} disabled={busy}
        onChange={() => onChange(disabled.includes(key) ? disabled.filter(item => item !== key) : [...disabled, key])} />
      {followingCategories[key]}
    </label>)}
  </div>;
}

function summaryActivity(activity: FollowActivity[], cadence: string, before: string, zone: string) {
  if (!['daily', 'weekly'].includes(cadence) || !/^\d{4}-\d\d-\d\d$/.test(before)) return activity;
  let format: Intl.DateTimeFormat;
  try { format = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }); }
  catch { return activity; }
  const end = Date.parse(before + 'T08:00:00Z');
  if (!Number.isFinite(end)) return activity;
  const start = end - (cadence === 'daily' ? 1 : 7) * 86400000;
  return activity.filter(update => {
    const parts = Object.fromEntries(format.formatToParts(new Date(update.published_at)).map(part => [part.type, part.value]));
    const local = Date.parse(parts.year + '-' + parts.month + '-' + parts.day + 'T' + parts.hour + ':00:00Z');
    return local >= start && local < end;
  });
}

export default function FollowedBusinessesPage() {
  const { user, loading: authLoading } = useAuth();
  const [params] = useSearchParams();
  const summary = params.get('summary') || '';
  const requestedTab = params.get('tab');
  const tab = requestedTab === 'inbox' || requestedTab === 'preferences' ? requestedTab : 'feed';
  const [overview, setOverview] = useState<Overview>();
  const [activity, setActivity] = useState<FollowActivity[]>();
  const [notices, setNotices] = useState<FollowNotice[]>();
  const [category, setCategory] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [revision, setRevision] = useState(0);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const signal = controller.signal;
    setError('');
    if (tab === 'preferences') {
      void followingRequest<Overview>('overview', {}, undefined, signal).then(data => { if (!signal.aborted) setOverview(data); })
        .catch(reason => { if (!signal.aborted) setError(reason.message); });
    } else if (tab === 'inbox') {
      void followingRequest<{ notices: FollowNotice[] }>('inbox', {}, undefined, signal).then(data => { if (!signal.aborted) setNotices(data.notices); })
        .catch(reason => { if (!signal.aborted) setError(reason.message); });
    } else {
      setActivity(undefined);
      void followingRequest<{ activity: FollowActivity[] }>('feed', { ...(category ? { category } : {}), ...(summary ? { summary: 'true' } : {}) }, undefined, signal)
        .then(data => { if (!signal.aborted) setActivity(data.activity); })
        .catch(reason => { if (!signal.aborted) setError(reason.message); });
    }
    return () => controller.abort();
  }, [userId, tab, category, revision, summary]);

  async function update(action: () => Promise<unknown>, message?: string) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await action();
      setRevision(value => value + 1);
      window.dispatchEvent(new Event(notificationsChanged));
      if (message) setStatus(message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save your changes.');
    } finally {
      setBusy(false);
    }
  }

  function savePreferences(patch: Partial<FollowPreference>) {
    return update(async () => {
      const data = await followingRequest<{ preference: FollowPreference }>('preferences', {}, patch);
      setOverview(current => current && { ...current, preference: data.preference });
    }, 'Preferences saved.');
  }

  function updateTarget(row: FollowRow, patch: object) {
    return update(async () => {
      await followingRequest('target-preferences', {}, { seller_id: row.seller_id, community_key: row.community_key, ...patch });
    });
  }

  function addCommunity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const place = communityLocation(data.get('city'), data.get('state'));
    if (!place) { setError('Enter a city and state.'); return; }
    void update(async () => {
      await businessFollowsApi({ city: place.city, state: place.state }, true);
      form.reset();
    }, 'Now following ' + place.city + ', ' + place.state + '.');
  }

  if (authLoading) return <PublicLayout><p role="status">Loading…</p></PublicLayout>;
  if (!user) return <PublicLayout contentClassName="max-w-3xl">
    <h1 className="text-3xl font-bold">My Beezio</h1>
    <Link className="mt-4 inline-block font-semibold underline" to={'/auth/login?next=' + encodeURIComponent('/following?' + params.toString())}>Sign in to see your feed and notifications</Link>
  </PublicLayout>;

  const preference = overview?.preference;
  const visibleActivity = activity && summaryActivity(activity, summary, params.get('before') || '', params.get('zone') || '');
  return <PublicLayout contentClassName="max-w-3xl">
    <h1 className="text-3xl font-bold">{tab === 'feed' ? 'My Feed' : tab === 'inbox' ? 'Notifications' : 'Notification preferences'}</h1>
    <nav aria-label="Following and notifications" className="my-4 flex flex-wrap gap-2">
      {([['feed','My Feed'],['inbox','Notifications'],['preferences','Preferences']] as const).map(([id, label]) =>
        <Link key={id} aria-current={id === tab ? 'page' : undefined} to={'/following?tab=' + id}
          className={'inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold ' + (id === tab ? 'bg-slate-900 text-white' : 'border bg-white text-slate-900')}>{label}</Link>)}
    </nav>
    {error && <p role="alert" className="mb-3 text-red-700">{error} <button className="underline" onClick={() => setRevision(value => value + 1)}>Refresh</button></p>}
    {status && <p role="status" className="mb-3 text-slate-700">{status}</p>}

    {tab === 'feed' && <section className="space-y-3">
      <label className="flex flex-wrap items-center gap-2 font-semibold">Show
        <select className={input} value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">All updates</option>
          {categories.map(key => <option key={key} value={key}>{filterLabels[key]}</option>)}
        </select>
      </label>
      {!visibleActivity && !error && <p role="status">Loading your feed…</p>}
      {visibleActivity?.length === 0 && <p>New posts from your follows will appear here. <Link className="underline" to="/following?tab=preferences">Follow a community</Link> or <Link className="underline" to="/stores">find a business</Link>.</p>}
      {visibleActivity?.map(item => <article key={item.id} className={panel}>
        <p className="mb-1 text-sm text-slate-600">{filterLabels[item.category]}{item.community_key && ' · ' + item.community_key.split(':').reverse().join(', ')}</p>
        <Link to={item.path} className="font-bold underline">{item.title}</Link>
        <p className="mt-1 text-sm text-slate-600"><time dateTime={item.published_at}>{shownDate(item.published_at)}</time></p>
      </article>)}
    </section>}

    {tab === 'inbox' && <section className="space-y-3">
      {notices?.some(item => item.unread) && <button type="button" className={btn} disabled={busy} onClick={() => void update(() =>
        followingRequest('read', {}, { all: true }), 'Notifications marked as read.')}>Mark all as read</button>}
      {!notices && !error && <p role="status">Loading notifications…</p>}
      {notices?.length === 0 && <p>You have no notifications. <Link className="underline" to="/following?tab=preferences">Manage preferences</Link></p>}
      {notices?.map(item => <article key={item.notice_key} className={panel + (item.unread ? ' border-l-4 border-l-amber-500' : '')}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Link className="font-bold underline" to={item.path} onClick={() => void readFollowingNotice(item.notice_key, true).catch(() => undefined)}>{item.title}</Link>
            <p className="mt-1 text-sm text-slate-600"><time dateTime={item.available_at}>{shownDate(item.available_at)}</time>{item.unread && ' · Unread'}</p>
          </div>
          {item.unread && <button className={btn} disabled={busy} onClick={() => void update(() => readFollowingNotice(item.notice_key))}>Mark as read</button>}
        </div>
      </article>)}
    </section>}

    {tab === 'preferences' && overview && preference && <div className="space-y-4">
      <section className={panel + ' space-y-4'}>
        <h2 className="text-lg font-bold">Delivery</h2>
        <label className="flex flex-wrap items-center gap-2">Frequency
          <select className={input} value={preference.cadence} disabled={busy}
            onChange={event => void savePreferences({ cadence: event.target.value as FollowPreference['cadence'] })}>
            <option value="instant">Instant updates</option><option value="daily">Daily summary</option><option value="weekly">Weekly summary</option>
          </select>
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={preference.internal_enabled} disabled={busy} onChange={event => void savePreferences({ internal_enabled: event.target.checked })} />
          Website notifications
        </label>
        <div>
          <p className="font-semibold">Browser push {preference.push_enabled && <span className="text-sm text-slate-600">· Enabled for your account</span>}</p>
          {overview.pushPublicKey && canReceivePush() && <button className={btn + ' mt-2'} disabled={busy}
            onClick={() => void update(() => enableFollowingPush(overview.pushPublicKey!), 'Browser push is enabled on this device.')}>Enable push on this device</button>}
          {preference.push_enabled && <button className={btn + ' mt-2 sm:ml-2'} disabled={busy}
            onClick={() => void update(async () => {
              await followingRequest('preferences', {}, { push_enabled: false });
              await removeFollowingPushDevice().catch(() => undefined);
            }, 'Browser push is off for your account.')}>Turn off browser push</button>}
          {!overview.pushPublicKey && <p className="mt-1 text-sm text-slate-600">Browser push is currently unavailable. Website notifications are available.</p>}
          {isAppleMobile() && !isInstalled() && <p className="mt-2 text-sm text-slate-700">On iPhone or iPad with iOS 16.4 or later, open Beezio in Safari, tap Share, then Add to Home Screen. Open Beezio from the new icon and enable push here.</p>}
          {overview.pushPublicKey && !canReceivePush() && !(isAppleMobile() && !isInstalled()) && <p className="mt-2 text-sm text-slate-700">Your current browser cannot receive web push.</p>}
        </div>
        <form className="space-y-2" key={[preference.quiet_start, preference.quiet_end, preference.time_zone].join('/')} onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const start = String(data.get('start') || '');
          const end = String(data.get('end') || '');
          void savePreferences({ quiet_start: start || null, quiet_end: end || null, time_zone: String(data.get('zone') || '') });
        }}>
          <h3 className="font-semibold">Quiet hours</h3>
          <div className="flex flex-wrap gap-2">
            <label>From <input className={input} type="time" name="start" defaultValue={preference.quiet_start?.slice(0, 5)} /></label>
            <label>Until <input className={input} type="time" name="end" defaultValue={preference.quiet_end?.slice(0, 5)} /></label>
          </div>
          <label className="flex flex-wrap items-center gap-2">Time zone
            <select name="zone" className={input} defaultValue={preference.time_zone}>
              {[...new Set([preference.time_zone, Intl.DateTimeFormat().resolvedOptions().timeZone,
                'America/New_York','America/Chicago','America/Denver','America/Phoenix','America/Los_Angeles','America/Anchorage','Pacific/Honolulu'])].map(zone =>
                <option key={zone} value={zone}>{zone.replaceAll('_',' ')}</option>)}
            </select>
          </label>
          <button type="submit" className={btn} disabled={busy}>Save quiet hours</button>
          {preference.quiet_start && <button type="button" disabled={busy} className={btn + ' ml-2'} onClick={() => void savePreferences({ quiet_start: null, quiet_end: null })}>Clear quiet hours</button>}
        </form>
      </section>
      <details className={panel}>
        <summary className="cursor-pointer font-bold">Categories for all follows</summary>
        <div className="mt-3"><CategoryChoices keys={categories} disabled={preference.disabled_categories} busy={busy}
          onChange={disabled_categories => void savePreferences({ disabled_categories })} /></div>
      </details>
      <section className={panel + ' space-y-3'}>
        <h2 className="flex items-center gap-2 text-lg font-bold"><MapPin size={18} aria-hidden="true" /> Follow communities</h2>
        <form className="flex flex-wrap items-end gap-2" onSubmit={addCommunity}>
          <label className="grid gap-1 font-semibold">City<input className={input + ' min-w-0'} name="city" required maxLength={80} placeholder="Orlando" /></label>
          <label className="grid gap-1 font-semibold">State<select name="state" aria-label="State" className={input} required defaultValue=""><option value="">State</option>
            {followingStates.map(state => <option key={state} value={state}>{state}</option>)}</select></label>
          <button type="submit" className={primary} disabled={busy}>Follow community</button>
        </form>
        {overview.communities.map(row => targetSettings(row, communityCategories))}
      </section>
      <section className={panel + ' space-y-3'}>
        <h2 className="text-lg font-bold">Followed businesses</h2>
        {overview.businesses.length === 0 && <p><Link to="/stores" className="underline">Find businesses to follow</Link></p>}
        {overview.businesses.map(row => targetSettings(row, businessCategories))}
      </section>
    </div>}
    {tab === 'preferences' && !overview && !error && <p role="status">Loading preferences…</p>}
  </PublicLayout>;

  function targetSettings(row: FollowRow, keys: FollowingCategory[]) {
    return <details className="rounded-lg border border-slate-200 p-3" key={row.seller_id || row.community_key}>
      <summary className="cursor-pointer font-semibold">{row.name}{row.muted && ' · Muted'}</summary>
      <div className="mt-3 space-y-3">
        {row.slug && <Link to={'/store/' + row.slug} className="underline">Visit business page</Link>}
        <CategoryChoices keys={keys} disabled={row.disabled_categories} busy={busy}
          onChange={disabled_categories => void updateTarget(row, { disabled_categories })} />
        <div className="flex flex-wrap gap-2">
          <button className={btn} disabled={busy} onClick={() => void updateTarget(row, { muted: !row.muted })}>{row.muted ? 'Unmute' : 'Mute'}</button>
          <button className={btn} disabled={busy} onClick={() => void updateTarget(row, { active: false })}>Unfollow</button>
        </div>
      </div>
    </details>;
  }
}
