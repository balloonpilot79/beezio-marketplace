import { Link } from 'react-router-dom';

export type DashboardTask = { label: string; to: string; active?: boolean; select?: () => void };

export default function DashboardTaskNav({ label, primary, more = [], moreLabel = 'More tools' }: {
  label: string; primary: DashboardTask[]; more?: DashboardTask[]; moreLabel?: string;
}) {
  const render = ({ label: title, to, active, select }: DashboardTask) =>
    <Link key={to} to={to} aria-current={active ? 'page' : undefined}
      onClick={select ? event => {
        if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault(); select();
      } : undefined}
      className={'inline-flex min-h-11 min-w-0 items-center justify-center rounded-lg border px-3 py-2 text-center text-sm font-semibold leading-tight ' +
        (active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-800 hover:border-amber-500')}>{title}</Link>;
  return <nav aria-label={label} className="min-w-0 space-y-2">
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">{primary.map(render)}</div>
    {more.length > 0 && <details className="rounded-lg" key={primary.find(item => item.active)?.to || more.find(item => item.active)?.to}
      open={more.some(item => item.active) || undefined}>
      <summary className="flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-lg px-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">
        <span aria-hidden="true">＋</span>{moreLabel}
      </summary>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">{more.map(render)}</div>
    </details>}
  </nav>;
}
