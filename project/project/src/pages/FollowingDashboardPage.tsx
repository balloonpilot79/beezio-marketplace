import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import PublicLayout from '../components/layout/PublicLayout';
import { followingRequest } from '../lib/businessFollows';

type Announcement = { id: string; title: string; body?: string; page_slug?: string; status: 'review' | 'approved' | 'removed' };
type BusinessData = { stats: { followers: number; newFollowers: number; engagement: Record<string, number> }; announcements: Announcement[] };
type AdminData = { stats: {
  businessFollowers: number; communityFollowers: number; subscriptions: number; notificationClicks: number;
  returningVisitors: number; pushDeliveryFailures: number;
  communities: { key: string; city?: string; state?: string; followers: number; activities: number; notification_clicks: number }[];
}; announcements: Announcement[] };

const button = 'rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold disabled:opacity-50';
const input = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900';
const panel = 'rounded-xl border bg-white p-4 sm:p-6';

function Metrics({ entries }: { entries: [string, number][] }) {
  return <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
    {entries.map(([label, value]) => <div className={panel} key={label}><dt className="text-sm text-slate-600">{label}</dt>
      <dd className="mt-1 text-2xl font-bold">{value.toLocaleString()}</dd></div>)}
  </dl>;
}

export default function FollowingDashboardPage({ admin = false }: { admin?: boolean }) {
  const [business, setBusiness] = useState<BusinessData>();
  const [platform, setPlatform] = useState<AdminData>();
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    const request = admin
      ? followingRequest<AdminData>('admin', { search, offset: String(offset) }, undefined, signal).then(data => { if (!signal.aborted) setPlatform(data); })
      : followingRequest<BusinessData>('business-analytics', {}, undefined, signal).then(data => { if (!signal.aborted) setBusiness(data); });
    void request.catch(reason => { if (!signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [admin, search, offset, revision]);

  async function write(action: string, data: object) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await followingRequest(action, {}, data);
      setRevision(value => value + 1);
      setStatus(action === 'announcement' ? 'Announcement submitted for review.' : 'Announcement updated.');
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save your changes.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (await write('announcement', { store: String(data.get('store')).trim().toLowerCase(), title: data.get('title'), body: data.get('body') })) form.reset();
  }

  return <PublicLayout>
    <div className="space-y-5">
      <Link className="underline" to={admin ? '/admin/platform' : '/business'}>Back to dashboard</Link>
      <h1 className="text-3xl font-bold">{admin ? 'Following and notification performance' : 'Audience and announcements'}</h1>
      {error && <p role="alert" className="text-red-700">{error} <button className="underline" onClick={() => { setError(''); setRevision(value => value + 1); }}>Retry</button></p>}
      {status && <p role="status">{status}</p>}
      {!business && !platform && !error && <p role="status">Loading analytics…</p>}
      {business && !admin && <>
        <p className="text-sm text-slate-600">Total active followers and new follows and engagement from the last 30 days.</p>
        <Metrics entries={[
          ['Total followers', business.stats.followers], ['New followers', business.stats.newFollowers],
          ['Business page views', business.stats.engagement.page || 0], ['Listing views', business.stats.engagement.listing || 0],
          ['Shares', business.stats.engagement.share || 0], ['Customer inquiry actions', business.stats.engagement.inquiry || 0],
          ['Website clicks', business.stats.engagement.website || 0],
          ['Visits sent to another local business', business.stats.engagement.discovery || 0], ['Notification clicks', business.stats.engagement.notification || 0],
        ]} />
        <section className={panel + ' space-y-3'}>
          <h2 className="text-lg font-bold">Business announcements</h2>
          <p><Link className="underline" to="/business/community">Publish a free community update</Link></p>
          <form onSubmit={event => void submit(event)} className="max-w-xl space-y-3">
            <label className="block">Store page name <span className="text-sm text-slate-600">The part after /store/</span>
              <input className={input} name="store" placeholder="your-business" required maxLength={100} />
            </label>
            <label className="block">Title<input className={input} name="title" required maxLength={150} /></label>
            <label className="block">Announcement<textarea className={input} name="body" required maxLength={2000} rows={4} /></label>
            <button type="submit" className={button} disabled={busy}>Submit for review</button>
          </form>
          {business.announcements.map(row => <p key={row.id}><strong>{row.title}</strong> · {row.status === 'review' ? 'Awaiting review' : row.status === 'approved' ? 'Published' : 'Removed'}</p>)}
        </section>
      </>}
      {platform && admin && <>
        <Metrics entries={[
          ['Business follows', platform.stats.businessFollowers], ['Community follows', platform.stats.communityFollowers],
          ['Active push subscriptions', platform.stats.subscriptions], ['Notification clicks · 30 days', platform.stats.notificationClicks],
          ['Returning visitors · 30 days', platform.stats.returningVisitors], ['Push failures · 30 days', platform.stats.pushDeliveryFailures],
        ]} />
        <section className={panel + ' space-y-3'}>
          <h2 className="text-lg font-bold">Community performance</h2>
          <form className="flex flex-wrap gap-2" onSubmit={event => {
            event.preventDefault();
            setOffset(0);
            setSearch(String(new FormData(event.currentTarget).get('search') || '').trim());
          }}>
            <input className={input + ' max-w-sm'} name="search" type="search" aria-label="Search communities" placeholder="City or state" maxLength={84} />
            <button className={button}>Search</button>
          </form>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr><th scope="col" className="p-2">Community</th><th scope="col" className="p-2">Followers</th>
                <th scope="col" className="p-2">Updates · 30 days</th><th scope="col" className="p-2">Notification clicks · 30 days</th></tr></thead>
              <tbody>{platform.stats.communities.map(row => <tr key={row.key} className="border-t">
                <th scope="row" className="p-2 font-semibold capitalize">{row.city && row.state ? row.city + ', ' + row.state : row.key.split(':').reverse().join(', ')}</th>
                <td className="p-2">{row.followers}</td><td className="p-2">{row.activities}</td><td className="p-2">{row.notification_clicks}</td>
              </tr>)}</tbody>
            </table>
          </div>
          {platform.stats.communities.length === 0 && <p>No matching community activity yet.</p>}
          <div className="flex gap-2">
            <button className={button} disabled={!offset} onClick={() => setOffset(value => Math.max(0, value - 25))}>Previous</button>
            <button className={button} disabled={platform.stats.communities.length < 25} onClick={() => setOffset(value => value + 25)}>Next</button>
          </div>
        </section>
        <section className={panel + ' space-y-3'}>
          <h2 className="text-lg font-bold">Review announcements</h2>
          {platform.announcements.length === 0 && <p>No announcements to review.</p>}
          {platform.announcements.map(row => <article className="space-y-2 border-t py-3" key={row.id}>
            <h3 className="font-bold">{row.title}</h3>
            <p className="text-sm text-slate-600">{row.page_slug} · {row.status === 'review' ? 'Awaiting review' : 'Published'}</p>
            <p className="whitespace-pre-wrap break-words">{row.body}</p>
            <div className="flex gap-2">
              {row.status === 'review' && <button className={button} disabled={busy} onClick={() => void write('admin', { id: row.id, status: 'approved' })}>Approve and publish</button>}
              <button className={button} disabled={busy} onClick={() => void write('admin', { id: row.id, status: 'removed' })}>Remove</button>
            </div>
          </article>)}
        </section>
      </>}
    </div>
  </PublicLayout>;
}
