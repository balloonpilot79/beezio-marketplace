import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { localClassifiedCategories, safeClassifiedLink, type ManagedLocalClassifiedPost } from '../lib/localClassifieds';

const postFields = 'id, category, title, description, contact_url, created_at, expires_at, city, state, status';
const button = 'rounded border px-3 py-2 font-semibold';
type Report = { post_id: string; reporter_id: string; reason: string; local_classified_posts: ManagedLocalClassifiedPost | null };

export default function AdminLocalClassifieds() {
  const [open, setOpen] = useState(false);
  const [posts, setPosts] = useState<ManagedLocalClassifiedPost[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true);
    void Promise.all([
      supabase.from('local_classified_posts').select(postFields).eq('status', 'review')
        .order('created_at', { ascending: true }).limit(50).abortSignal(controller.signal),
      supabase.from('local_classified_reports').select('post_id,reporter_id,reason,local_classified_posts(' + postFields + ')')
        .eq('resolved', false).order('created_at', { ascending: true }).limit(50).abortSignal(controller.signal),
    ]).then(([pending, flagged]) => {
      if (controller.signal.aborted) return;
      const error = pending.error || flagged.error;
      setLoading(false);
      if (error) {
        setNotice({ text: 'Couldn’t load local classifieds moderation. Try again.', error: true });
        return;
      }
      setPosts((pending.data ?? []) as unknown as ManagedLocalClassifiedPost[]);
      setReports((flagged.data ?? []) as unknown as Report[]);
    });
    return () => controller.abort();
  }, [open, refresh]);

  async function moderate(postId: string, decision: 'approved' | 'rejected') {
    if (busy) return;
    setBusy(true);
    const { error } = await supabase.rpc('local_classified_moderate', { post_id: postId, decision });
    setNotice({ text: error ? 'Couldn’t change this post. Reload and try again.' : decision === 'approved' ? 'Post approved for 30 days.' : 'Post removed from public view.', error: Boolean(error) });
    setBusy(false);
    if (!error) setRefresh(value => value + 1);
  }

  async function resolve(flag: Report) {
    if (busy) return;
    setBusy(true);
    const { error } = await supabase.from('local_classified_reports').update({ resolved: true })
      .eq('post_id', flag.post_id).eq('reporter_id', flag.reporter_id);
    setNotice({ text: error ? 'Couldn’t resolve this report.' : 'Report resolved.', error: Boolean(error) });
    setBusy(false);
    if (!error) setRefresh(value => value + 1);
  }

  function review(post: ManagedLocalClassifiedPost) {
    const link = safeClassifiedLink(post.contact_url);
    return <div className="space-y-2">
      <h4 className="font-bold">{post.title}</h4>
      <p className="text-sm">{localClassifiedCategories[post.category]} · {post.city}, {post.state}</p>
      <p className="whitespace-pre-line break-words">{post.description}</p>
      {link && <p className="break-all">Submitted public link: {link}</p>}
    </div>;
  }

  return <details className="space-y-3 rounded-xl border bg-white p-4" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer text-lg font-bold">Local Classifieds moderation</summary>
    {open && <>
      <p className="text-sm">Review for spam, misleading links, private information, and discriminatory job or housing language before approving. Only the content shown here is made public.</p>
      {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
      {loading && <p role="status">Loading moderation queue…</p>}
      <button className={button} type="button" disabled={busy || loading} onClick={() => setRefresh(value => value + 1)}>Refresh queues</button>
      <h3 className="font-bold">Awaiting review</h3>
      {!loading && !posts.length && <p>No pending posts.</p>}
      {posts.map(post => <article className="space-y-3 border-t pt-3" key={post.id}>
        {review(post)}
        <button className={button + ' bg-amber-300'} type="button" disabled={busy || loading} onClick={() => void moderate(post.id, 'approved')}>Approve</button>
        {' '}<button className={button} type="button" disabled={busy || loading} onClick={() => void moderate(post.id, 'rejected')}>Reject</button>
      </article>)}
      <h3 className="font-bold">Reports</h3>
      {!loading && !reports.length && <p>No unresolved reports.</p>}
      {reports.map(flag => <article className="space-y-3 border-t pt-3" key={flag.post_id + flag.reporter_id}>
        {flag.local_classified_posts && review(flag.local_classified_posts)}
        <p className="break-words">Reported for: {flag.reason}</p>
        <button className={button} type="button" disabled={busy || loading} onClick={() => void resolve(flag)}>Resolve report</button>
        {flag.local_classified_posts?.status === 'approved' && <>
          {' '}<button className={button} type="button" disabled={busy || loading} onClick={() => void moderate(flag.post_id, 'rejected')}>Remove post</button>
        </>}
      </article>)}
    </>}
  </details>;
}
