import { getServiceAreaState } from '../../shared/serviceBookings';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { formatServiceSlot, type ServiceSlot } from '../../shared/serviceBookings';
import { useProductRemoval } from '../hooks/useProductRemoval';
import { serviceBookingApi } from '../lib/serviceBookingApi';

type Offer = { service_details: { terms: string; state?: string; zipCodes: string[] } | null; restaurant_special: boolean; description: string; pickup_state: string; pickup_zip: string; id: string; seller_id: string; title: string; status?: string; is_active: boolean };
type Job = { order_id: string; status: string; offer_snapshot: { title: string }; service_slots: ServiceSlot };
type Slot = ServiceSlot & { active: boolean; seller_id: string };
type Dashboard = { offers: Offer[]; bookings: Job[]; slots: Slot[] };
const input = 'min-h-11 rounded-lg border border-slate-300 px-3';
const button = 'inline-flex min-h-11 items-center rounded-lg bg-slate-900 px-4 font-semibold text-white disabled:opacity-50';

export default function ManageServicesPage() {
  const staff = useLocation().pathname.startsWith('/admin/');
  const mode = staff ? 'staff' : 'manage';
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [verified, setVerified] = useState<Record<string, boolean>>({});
  const [seller, setSeller] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [weeks, setWeeks] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { requestRemoval, removalDialog, removingProductId } = useProductRemoval();
  useEffect(() => {
    let active = true;
    void serviceBookingApi<Dashboard>({ mode }).then(data => {
      if (active) setDashboard(data);
    }, failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [mode]);
  const offers = dashboard?.offers || [];
  const defaults = [...new Map(offers.map(offer => [offer.seller_id, offer])).values()];
  const productId = offers.some(offer => offer.id === seller) ? seller : defaults[0]?.id;
  const sellerId = offers.find(offer => offer.id === productId)?.seller_id;
  async function act(body: Record<string, unknown>, message: string) {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await serviceBookingApi({ mode }, body);
      setDashboard(await serviceBookingApi<Dashboard>({ mode }));
      setNotice(message);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save this change.');
    } finally { setBusy(false); }
  }

  function add(event: FormEvent) {
    event.preventDefault();
    if (!start || !end || !productId) return;
    const repeat = (value: string, week: number) => {
      const time = new Date(value);
      time.setDate(time.getDate() + week * 7);
      return time.toISOString();
    };
    const slots = Array.from({ length: weeks }, (_, week) => ({ startsAt: repeat(start, week), endsAt: repeat(end, week) }));
    void act({ action: 'add_slot', productId, slots }, weeks === 1 ? 'Appointment added.' :
      'Weekly times saved. Existing times were kept.');
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{staff ? 'Review paid local offers' : 'Manage services'}</h1>
        {!staff && <Link className={button} to="/business/products/add?offer=service">Add a service tier</Link>}
      </div>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {notice && <p role="status" className="text-emerald-800">{notice}</p>}
      {!dashboard && !error && <p role="status">Loading services…</p>}
      {dashboard && <>
        <section className="space-y-3 rounded-xl border p-4">
          <h2 className="text-lg font-semibold">{staff ? 'Services and restaurant specials' : 'Service tiers'}</h2>
          {offers.length === 0 && <p>{staff ? 'No service offers to review.' : 'Add a service tier to start offering appointments.'}</p>}
          <ul className="divide-y">
            {offers.map(offer => <li key={offer.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div><p className="font-semibold">{offer.title}</p><p className="text-sm">{offer.is_active ? 'Published' : offer.status === 'draft' ? 'Awaiting review' : 'Unpublished'}</p></div>
              {staff ? (
                <div className="space-y-2">
                  <details><summary>Service terms and coverage</summary>
                    {offer.restaurant_special ? <>
                      <p className="whitespace-pre-wrap">{offer.description}</p>
                      <p>Redemption area {offer.pickup_state} {offer.pickup_zip}</p>
                    </> : <><p>{offer.service_details?.terms}</p>{offer.service_details && <p>{getServiceAreaState(offer.service_details)} · {offer.service_details.zipCodes.join(', ')}</p>}</>}
                  </details>
                  {offer.is_active ? <button type="button" className={button} disabled={busy}
                    onClick={() => void act({ action: 'suspend', productId: offer.id }, 'Service suspended.')}>Suspend listing</button> :
                    <div className="space-y-2">
                      <label className="flex gap-2"><input type="checkbox" checked={Boolean(verified[offer.id])}
                        onChange={event => setVerified(current => ({ ...current, [offer.id]: event.target.checked }))} />
                        I verified the business representative, business phone, and offer location.
                      </label>
                      <button type="button" className={button} disabled={busy || !verified[offer.id]}
                        onClick={() => void act({ action: 'approve', productId: offer.id, businessVerified: true }, 'Service approved and published.')}>Approve and publish</button>
                    </div>}
                </div>
              ) : <div className="flex items-center gap-3">
                <Link className="underline" to={'/business/products/edit/' + offer.id}>Edit tier</Link>
                <button type="button" className="text-red-700 underline" disabled={busy || Boolean(removingProductId)}
                  onClick={() => requestRemoval({
                    productId: offer.id, sellerId: offer.seller_id, title: offer.title, item: 'service tier',
                    onRemoved: () => {
                      setDashboard(current => current && ({ ...current, offers: current.offers.filter(item => item.id !== offer.id) }));
                      setNotice('Service tier removed.');
                    },
                  })}>Remove tier</button>
              </div>}
            </li>)}
          </ul>
        </section>
        {!staff && productId && <section className="space-y-3 rounded-xl border p-4">
          <h2 className="text-lg font-semibold">Appointment calendar</h2>
          <p className="text-sm">Times are in your device’s time zone. Appointments are shared across your service tiers.</p>
          {defaults.length > 1 && <label className="block">Provider calendar <select className={input} value={productId}
            onChange={event => setSeller(event.target.value)}>{defaults.map(offer => <option key={offer.id} value={offer.id}>{offer.title}</option>)}</select></label>}
          <form onSubmit={add} className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1">Starts<input required className={input} type="datetime-local" value={start} onChange={event => setStart(event.target.value)} /></label>
            <label className="grid gap-1">Ends<input required className={input} type="datetime-local" value={end} onChange={event => setEnd(event.target.value)} /></label>
            <label className="grid gap-1">Repeat weekly
              <select className={input} value={weeks} onChange={event => setWeeks(Number(event.target.value))}>
                <option value={1}>One time</option><option value={4}>4 weeks</option>
                <option value={8}>8 weeks</option><option value={12}>12 weeks</option>
              </select>
            </label>
            <button className={button} disabled={busy}>Add time</button>
          </form>
          <ul className="divide-y">
            {dashboard.slots.filter(slot => slot.seller_id === sellerId && slot.active).map(slot => <li key={slot.id}
              className="flex flex-wrap justify-between gap-2 py-2">
              <span>{formatServiceSlot(slot)}</span>
              <button type="button" className="underline" disabled={busy}
                onClick={() => void act({ action: 'close_slot', productId, slotId: slot.id }, 'Time closed to new bookings.')}>Close to new bookings</button>
            </li>)}
          </ul>
        </section>}
        <section className="space-y-3 rounded-xl border p-4">
          <h2 className="text-lg font-semibold">{staff ? 'Bookings requiring review' : 'Service bookings'}</h2>
          {dashboard.bookings.length === 0 && <p>No bookings to show.</p>}
          <ul className="divide-y">{dashboard.bookings.map(job => <li key={job.order_id} className="py-3">
            <Link className="font-semibold underline" to={'/orders/service/' + job.order_id}>{job.offer_snapshot.title}</Link>
            {job.service_slots && <p>{formatServiceSlot(job.service_slots)}</p>}
            <p className="text-sm capitalize">{job.status.replace(/_/g, ' ')}</p>
          </li>)}</ul>
        </section>
      </>}
      {removalDialog}
    </main>
  );
}
