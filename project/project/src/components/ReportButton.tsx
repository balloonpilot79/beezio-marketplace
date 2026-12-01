import { useState, type FormEvent } from 'react';
import { Flag } from 'lucide-react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContextMultiRole';

const reasons = [
  ['scam_fraud', 'Scam or fraud'],
  ['counterfeit', 'Counterfeit product'],
  ['misleading_information', 'Misleading information'],
  ['inappropriate_content', 'Inappropriate content'],
  ['spam', 'Spam'],
  ['copyright_violation', 'Copyright violation'],
  ['harassment', 'Harassment'],
  ['violence_hate', 'Violence or hate speech'],
  ['adult_content', 'Adult content'],
  ['other', 'Other'],
];

export default function ReportButton({ contentType, contentId }: { contentType: 'product' | 'review'; contentId: string }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const { error } = await supabase.rpc('submit_marketplace_report', {
        p_type: contentType, p_target: contentId,
        p_reason: String(form.get('reason') || ''), p_description: String(form.get('description') || ''),
      });
      if (error) throw error;
      setSubmitted(true);
      setOpen(false);
    } catch (failure) {
      setError((failure as Error).message || 'Unable to send this report. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (submitted) return <p role="status" className="text-sm text-emerald-800">Report received.</p>;
  return <div className="text-sm">
    <button type="button" aria-expanded={open} className="inline-flex items-center gap-1 underline"
      onClick={() => setOpen(!open)}><Flag size={14} aria-hidden="true" /> Report {contentType === 'product' ? 'listing' : 'review'}</button>
    {open && (user ? <form onSubmit={submit} className="mt-2 space-y-2 rounded-lg border p-3">
      <label className="block">Reason
        <select name="reason" required className="block w-full rounded border p-2">
          <option value="">Choose a reason</option>
          {reasons.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="block">Details (optional)
        <textarea name="description" maxLength={2000} rows={3} className="block w-full rounded border p-2" />
      </label>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      <button type="submit" disabled={busy} className="rounded bg-slate-900 px-3 py-2 text-white disabled:opacity-50">
        {busy ? 'Sending…' : 'Send report'}
      </button>
    </form> : <p className="mt-2"><Link className="underline" to="/auth/login">Sign in</Link> to send a report to Beezio.</p>)}
  </div>;
}
