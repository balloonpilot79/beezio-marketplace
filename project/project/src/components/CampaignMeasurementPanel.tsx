import { useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import {
  lastCompletedCampaignDates, parseCampaignReport, summarizeCampaignReport, type CampaignReport,
} from '../lib/campaignMeasurement';

type Promotion = { id: string; title: string; city: string; state: string };
type Result = { promotionId: string; status: 'loading' | 'unavailable' } |
  { promotionId: string; status: 'loaded'; report: CampaignReport };
const count = (n: number) => n.toLocaleString('en-US');

export default function CampaignMeasurementPanel({ promotions, ownerKey, promotionsLoading = false }: { promotions: Promotion[]; ownerKey: string; promotionsLoading?: boolean }) {
  const enabled = import.meta.env.VITE_BEEZIO_CAMPAIGN_REPORTING_ENABLED === 'true';
  // Unmount on account changes in the parent, and ignore old selection responses.
  const [selection, setSelection] = useState('');
  const [result, setResult] = useState<Result>();
  const request = useRef(0);
  const promotionId = promotions.some(p => p.id === selection) ? selection : promotions[0]?.id || '';
  const current = result?.promotionId === promotionId ? result : undefined;

  async function load() {
    if (!enabled || !promotionId || !ownerKey) return;
    const serial = ++request.current;
    const dates = lastCompletedCampaignDates();
    setResult({ promotionId, status: 'loading' });
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (serial !== request.current) return;
      if (sessionError || session?.user.id !== ownerKey) {
        setResult({ promotionId, status: 'unavailable' }); return;
      }
      const { data, error } = await supabase.rpc('my_business_campaign_report', {
        p_promotion_id: promotionId, p_since: dates.since, p_until: dates.until,
      });
      if (serial !== request.current) return;
      const report = error ? null : parseCampaignReport(data, promotionId, dates.since, dates.until);
      setResult(report ? { promotionId, status: 'loaded', report } : { promotionId, status: 'unavailable' });
    } catch {
      if (serial === request.current) setResult({ promotionId, status: 'unavailable' });
    }
  }
  const summary = current?.status === 'loaded' ? summarizeCampaignReport(current.report) : null;

  return <section className="space-y-3 rounded border p-4" aria-label="Campaign performance">
    <h2 className="text-lg font-bold">Campaign performance</h2>
    <p className="text-sm">Track measured promotion views and link clicks by the Beezio edition where they happened. Edition does not mean a visitor’s actual location.</p>
    {!enabled ? <p role="status">Campaign measurement is not available yet. Site-wide traffic is not a campaign result, and no impression or click totals have been recorded for this report.</p>
      : !promotionId ? <p>{promotionsLoading ? 'Loading saved campaigns…' : 'No saved campaigns to report on.'}</p>
      : <>
        <label className="block">Promotion
          <select aria-label="Promotion for performance" className="block w-full rounded border p-2" value={promotionId} onChange={e => {
            request.current++; setSelection(e.target.value); setResult(undefined);
          }}>
            {promotions.map(p => <option key={p.id} value={p.id}>{[p.title,p.city,p.state].filter(Boolean).join(' · ')}</option>)}
          </select>
        </label>
        <button className="rounded bg-yellow-400 px-4 py-2 font-semibold disabled:opacity-50" type="button"
          onClick={() => void load()} disabled={current?.status === 'loading'}>{current?.status === 'loading' ? 'Loading report…' : 'Load last 30 completed days'}</button>
        {current?.status === 'unavailable' && <p role="status">Campaign report is temporarily unavailable. No counts can be shown.</p>}
        {current?.status === 'loaded' && <>
          <p className="text-sm">UTC dates: {current.report.since} through {current.report.until}.</p>
          {!summary ? <p role="status">No campaign measurements have been collected for these dates. That does not mean zero views or clicks.</p> : <>
            <p role="status" className="text-sm">Measured on {current.report.measured_dates} date{current.report.measured_dates === 1 ? '' : 's'}. Unmeasured dates or editions are not included.</p>
            <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="rounded bg-slate-50 p-3"><dt>Observed impressions</dt><dd className="text-xl font-bold">{count(summary.impressions)}</dd></div>
              <div className="rounded bg-slate-50 p-3"><dt>Observed clicks</dt><dd className="text-xl font-bold">{count(summary.clicks)}</dd></div>
            </dl>
            <h3 className="font-semibold">By region</h3>
            <ul>{summary.regions.map(region => <li key={region.region}>{region.region === 'National' ? 'National edition' : region.region}: {count(region.impressions)} impressions · {count(region.clicks)} clicks</li>)}</ul>
            <h3 className="font-semibold">By edition state</h3>
            <ul>{current.report.editions.map(row => <li key={row.edition_state}>{row.edition_state === 'US' ? 'National edition' : row.edition_state}: {count(row.impressions)} impressions · {count(row.clicks)} clicks ({row.measured_dates} measured dates)</li>)}</ul>
            {current.report.towns.length > 0 && <>
              <h3 className="font-semibold">Top measured town editions</h3>
              <p className="text-sm">Showing {current.report.towns.length} of {current.report.measured_town_editions} measured town editions. State and region totals include all measured editions; do not add these breakdowns together.</p>
              <ul>{current.report.towns.map(town => <li key={town.edition_state + ':' + town.edition_town_key}>{town.edition_town_key.replace(/-/g, ' ')} · {town.edition_state}: {count(town.impressions)} impressions · {count(town.clicks)} clicks</li>)}</ul>
            </>}
            <p className="text-xs text-slate-600">Counts are observed interactions, not unique people, confirmed purchases, or guaranteed traffic. They are not used for billing or net revenue calculations.</p>
          </>}
        </>}
      </>}
  </section>;
}
