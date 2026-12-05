import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { supabase } from '../lib/supabase';
import { localClassifiedCategories, localClassifiedStatus, safeClassifiedLink, type LocalClassifiedCategory, type LocalClassifiedPost, type ManagedLocalClassifiedPost } from '../lib/localClassifieds';

const categories = Object.entries(localClassifiedCategories) as [LocalClassifiedCategory, string][];
const field = 'mt-1 block w-full rounded-lg border border-slate-300 p-2';
const button = 'rounded-lg border px-3 py-2 font-semibold';
const PAGE_SIZE = 24;
const publicFields = 'id, category, title, description, contact_url, created_at, expires_at';

export default function LocalClassifiedsPanel({ city, stateCode }: { city: string; stateCode: string }) {
  return <TownClassifieds key={stateCode + ':' + city} city={city} stateCode={stateCode} />;
}

function TownClassifieds({ city, stateCode }: { city: string; stateCode: string }) {
  const { user, loading: authLoading } = useAuth();
  const location = useLocation();
  const login = '/auth/login?next=' + encodeURIComponent(location.pathname + location.search + location.hash);
  const [filter, setFilter] = useState<LocalClassifiedCategory | ''>('');
  const [page, setPage] = useState(0);
  const [posts, setPosts] = useState<LocalClassifiedPost[]>([]);
  const [own, setOwn] = useState<ManagedLocalClassifiedPost[]>([]);
  const [showOwn, setShowOwn] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [reporting, setReporting] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [ownError, setOwnError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const canLoad = Boolean(city.trim()) && /^[A-Z]{2}$/.test(stateCode);
  const userId = user?.id;

  useEffect(() => {
    if (!canLoad) return;
    const controller = new AbortController();
    setLoadError(false);
    setLoading(true);
    void supabase.rpc('local_classified_feed', {
      town_city: city, town_state: stateCode, post_category: filter || null, page_offset: page * PAGE_SIZE,
    }).abortSignal(controller.signal).then(({ data, error }) => {
      if (controller.signal.aborted) return;
      setPosts(error ? [] : data ?? []);
      setLoadError(Boolean(error));
      setLoading(false);
    });
    return () => controller.abort();
  }, [city, stateCode, filter, page, refresh, canLoad]);

  useEffect(() => {
    setOwn([]);
    setOwnError(false);
    if (!canLoad || !showOwn || !userId) return;
    const controller = new AbortController();
    void supabase.from('local_classified_posts').select(publicFields + ',status,city,state')
      .eq('author_id', userId).eq('state', stateCode).eq('city_key', city.trim().toLowerCase())
      .order('created_at', { ascending: false }).limit(100)
      .abortSignal(controller.signal).then(({ data, error }) => {
        if (controller.signal.aborted) return;
        setOwnError(Boolean(error));
        if (!error) setOwn((data ?? []) as unknown as ManagedLocalClassifiedPost[]);
      });
    return () => controller.abort();
  }, [city, stateCode, userId, showOwn, refresh, canLoad]);

  function clearAndRefresh() {
    setRefresh(value => value + 1);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || busy) return;
    const form = new FormData(event.currentTarget);
    const read = (key: string) => String(form.get(key) ?? '').trim();
    const rawLink = read('contact_url');
    const link = safeClassifiedLink(rawLink);
    if (rawLink && !link) {
      setFeedback({ text: 'Enter a valid public HTTPS link, or leave it blank.', error: true });
      return;
    }
    setBusy(true);
    setFeedback(undefined);
    const { error } = await supabase.rpc('local_classified_submit', {
      town_city: city, town_state: stateCode, post_category: read('category'),
      post_title: read('title'), post_description: read('description'), public_contact_url: link,
    });
    setBusy(false);
    if (error) {
      setFeedback({ text: error.code === '42501' || error.code === 'P0001' ? error.message : 'Couldn’t submit this post. Check the fields and try again.', error: true });
      return;
    }
    setFeedback({ text: 'Submitted. Your post will appear after review.' });
    setShowForm(false);
    setShowOwn(true);
    clearAndRefresh();
  }

  async function report(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    if (!user || busy) return;
    const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim();
    setBusy(true);
    const { error } = await supabase.rpc('local_classified_report', { post_id: id, report_reason: reason });
    setBusy(false);
    if (!error) setReporting(undefined);
    setFeedback({ text: error ? 'Couldn’t report this post. Verify your email or try again later.' : 'Report sent for review.', error: Boolean(error) });
  }

  async function close(id: string) {
    if (!user || busy) return;
    setBusy(true);
    const { error } = await supabase.rpc('local_classified_close', { post_id: id });
    setBusy(false);
    setFeedback({ text: error ? 'Couldn’t close this post. Try again.' : 'Post closed.', error: Boolean(error) });
    if (!error) clearAndRefresh();
  }

  if (!canLoad) return <section><h2>Local Classifieds</h2><p>Choose a town to see its classifieds.</p></section>;

  return <section className="space-y-5" aria-label="Local Classifieds">
    <header>
      <h2 className="text-2xl font-bold">Local Classifieds</h2>
      <p className="text-slate-600">Help wanted, rentals and housing wanted in {city}, {stateCode}.</p>
    </header>
    {feedback && <p className="rounded-lg bg-slate-100 p-3" role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
    {!authLoading && (user ? <div className="flex flex-wrap gap-2">
      <button type="button" className={button + ' bg-amber-300'} aria-expanded={showForm} onClick={() => setShowForm(!showForm)}>{showForm ? 'Cancel new post' : 'Post a classified'}</button>
      <button type="button" className={button} aria-expanded={showOwn} onClick={() => setShowOwn(!showOwn)}>My posts</button>
    </div> : <Link to={login} className={button + ' inline-block'}>Sign in to post or report</Link>)}
    {user && showForm && <form onSubmit={submit} className="max-w-2xl space-y-3 rounded-xl border p-4">
      <fieldset disabled={busy} className="space-y-3">
        <legend className="font-bold">New post for {city}, {stateCode}</legend>
        <p className="text-sm">Posts are reviewed and expire 30 days after approval. Don’t include private contact details, or use discriminatory language in jobs or housing ads.</p>
        <label className="block">Category<select className={field} name="category" defaultValue={filter || 'help_wanted'}>
          {categories.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label className="block">Title<input className={field} name="title" required minLength={5} maxLength={120} /></label>
        <label className="block">Description<textarea className={field} name="description" required rows={4} minLength={10} maxLength={2500} /></label>
        <label className="block">Public contact or application link (optional)<input className={field} name="contact_url" type="url" placeholder="https://…" maxLength={500} /></label>
        <button className={button} type="submit">Submit for review</button>
      </fieldset>
    </form>}
    {user && showOwn && <div className="space-y-2 rounded-xl border p-4">
      <h3 className="font-bold">My posts in {city}</h3>
      {ownError ? <p role="alert">Couldn’t load your posts.</p>
        : own.length === 0 ? <p>No posts yet in this town.</p>
        : own.map(post => <div className="flex flex-wrap items-center justify-between gap-2 border-t py-2" key={post.id}>
          <p>{post.title} · {localClassifiedStatus(post)}</p>
          {post.status !== 'closed' && <button type="button" className={button} disabled={busy} onClick={() => void close(post.id)}>Close post<span className="sr-only">: {post.title}</span></button>}
        </div>)}
    </div>}
    <label className="block max-w-sm">Show category<select value={filter} className={field}
      onChange={event => { setFilter(event.target.value as LocalClassifiedCategory | ''); setPage(0); }}>
      <option value="">All classifieds</option>
      {categories.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>
    {loading ? <p role="status">Loading classifieds…</p>
      : loadError ? <div role="alert">Couldn’t load classifieds. <button type="button" className="underline" onClick={clearAndRefresh}>Try again</button></div>
      : posts.length === 0 ? <p>No {filter ? localClassifiedCategories[filter].toLowerCase() + ' posts' : 'classifieds'} yet in {city}.</p>
      : <div className="grid gap-3 sm:grid-cols-2">{posts.slice(0, PAGE_SIZE).map(post => {
        const link = safeClassifiedLink(post.contact_url);
        return <article key={post.id} className="min-w-0 space-y-2 rounded-xl border bg-white p-4">
          <p className="text-xs font-semibold uppercase text-slate-600">{localClassifiedCategories[post.category]}</p>
          <h3 className="break-words text-lg font-bold">{post.title}</h3>
          <p className="whitespace-pre-line break-words">{post.description}</p>
          {link && <a href={link} rel="noopener noreferrer ugc nofollow" target="_blank" className="block break-all underline">Contact or apply on {new URL(link).hostname}</a>}
          {user && (reporting === post.id ? <form className="space-y-2" onSubmit={event => void report(event, post.id)}>
            <label className="block">Why are you reporting this post?<input className={field} name="reason" required minLength={5} maxLength={500} /></label>
            <button className={button} disabled={busy} type="submit">Send report</button>
            {' '}<button type="button" onClick={() => setReporting(undefined)}>Cancel</button>
          </form> : <button type="button" className="text-sm underline" onClick={() => setReporting(post.id)}>Report post<span className="sr-only">: {post.title}</span></button>)}
        </article>;
      })}</div>}
    {!loading && !loadError && (page > 0 || posts.length > PAGE_SIZE) && <nav aria-label="Classifieds pages" className="flex gap-2">
      <button className={button} disabled={page === 0} type="button" onClick={() => setPage(page - 1)}>Previous</button>
      <button className={button} disabled={posts.length <= PAGE_SIZE} type="button" onClick={() => setPage(page + 1)}>Next</button>
    </nav>}
  </section>;
}
