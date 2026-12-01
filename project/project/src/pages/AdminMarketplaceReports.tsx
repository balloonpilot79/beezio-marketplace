import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';

type Report = {
  id: string;
  content_type: string;
  content_id: string;
  product_id: string | null;
  reason: string;
  description: string | null;
  status: 'pending' | 'under_review';
  priority: string;
  created_at: string;
};
type Decision = 'under_review' | 'resolved' | 'dismissed';

export default function AdminMarketplaceReports() {
  const [reports, setReports] = useState<Report[]>();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setError('');
    const { data, error } = await supabase.rpc('marketplace_report_queue');
    if (error) setError(error.message);
    else setReports(data as Report[]);
  }

  useEffect(() => { void load(); }, []);

  async function update(report: Report, status: Decision) {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const { data, error } = await supabase.rpc('review_marketplace_report', {
        p_report_id: report.id, p_status: status, p_notes: notes[report.id] || '',
      });
      if (error) throw error;
      setNotice(data ? 'Report updated.' : 'This report was already closed.');
      await load();
    } catch (failure) {
      setError((failure as Error).message || 'Unable to update this report.');
    } finally {
      setBusy(false);
    }
  }

  return <main className="mx-auto max-w-4xl space-y-4 px-4 py-8">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">Marketplace reports</h1>
      <button type="button" className="underline" disabled={busy} onClick={() => void load()}>Refresh queue</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="text-red-800">{error}</p>}
    {!reports && !error && <p role="status">Loading reports…</p>}
    {reports?.length === 0 && <p>No open reports.</p>}
    {reports?.map(report => <article key={report.id} className="space-y-2 rounded-lg border bg-white p-4">
      <h2 className="font-semibold capitalize">{report.content_type} · {report.reason.replaceAll('_', ' ')}</h2>
      <p className="text-sm capitalize">{report.priority} priority · {report.status.replaceAll('_', ' ')} · {new Date(report.created_at).toLocaleString()}</p>
      {report.description && <p className="whitespace-pre-wrap break-words">{report.description}</p>}
      <p className="break-all text-sm">Reported {report.content_type} ID {report.content_id}</p>
      {report.product_id && <Link className="underline" to={'/product/' + report.product_id}>View product</Link>}
      <label className="block text-sm">Resolution note
        <textarea rows={2} maxLength={2000} className="block w-full rounded border p-2"
          value={notes[report.id] || ''} onChange={event => setNotes(current => ({ ...current, [report.id]: event.target.value }))} />
      </label>
      <div className="flex flex-wrap gap-3">
        {report.status === 'pending' && <button type="button" className="underline" disabled={busy}
          onClick={() => void update(report, 'under_review')}>Mark under review</button>}
        <button type="button" className="rounded bg-slate-900 px-3 py-2 text-white disabled:opacity-50"
          disabled={busy || !notes[report.id]?.trim()} onClick={() => void update(report, 'resolved')}>Resolve</button>
        <button type="button" className="underline disabled:opacity-50" disabled={busy || !notes[report.id]?.trim()}
          onClick={() => void update(report, 'dismissed')}>Dismiss</button>
      </div>
    </article>)}
  </main>;
}
