import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { emptyServiceAddress, PositionButton, ServiceAddressInputs } from '../components/ServiceBookingFields';
import { formatServiceSlot, parseServiceAddress, type ServiceAddress, type ServicePosition, type ServiceSlot } from '../../shared/serviceBookings';
import { serviceBookingApi } from '../lib/serviceBookingApi';

type Photo = { url: string; recordedAt: string; location: 'match' | 'mismatch' | 'unverified' };
type JobResponse = { buyer: boolean; seller: boolean; staff: boolean; slots: ServiceSlot[]; booking: {
  status: string; product_id: string; service_slots: ServiceSlot; proposedTime: ServiceSlot | null;
  service_address: ServiceAddress; offer_snapshot: { title: string; terms: string };
  before_photo: Photo | null; after_photo: Photo | null; issue: string | null;
  change_proposal: { slotId?: string; address?: ServiceAddress; returnVisit?: boolean; requestedBy?: 'buyer' | 'provider' } | null;
} };
const button = 'min-h-11 rounded-lg bg-slate-900 px-4 font-semibold text-white disabled:opacity-50';
const field = 'min-h-11 rounded-lg border border-slate-300 p-2';
const addressText = (a: ServiceAddress) => [a.line1, a.line2, a.city, a.state, a.zip].filter(Boolean).join(', ');
const statuses: Record<string, string> = {
  scheduled: 'Scheduled', awaiting_customer: 'Awaiting customer confirmation', review: 'In review', completed: 'Completed',
};

function readPhoto(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('Could not read the photo.'));
    reader.readAsDataURL(file);
  });
}

async function compressPhoto(file: File) {
  const img = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not prepare the photo.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.84).split(',')[1] || '';
  } finally { img.close(); }
}

function downloadServiceCalendar(orderId: string, title: string, appointment: ServiceSlot) {
  const toUtc = (value: string) => new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const safeTitle = title.replace(/[\r\n]+/g, ' ').replace(/[\\,;]/g, character => '\\' + character);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Beezio//Service bookings//EN',
    'BEGIN:VEVENT', 'UID:' + orderId + '@beezio.co', 'DTSTAMP:' + toUtc(new Date().toISOString()),
    'DTSTART:' + toUtc(appointment.starts_at), 'DTEND:' + toUtc(appointment.ends_at),
    'SUMMARY:' + safeTitle, 'URL:https://beezio.co/orders/service/' + orderId,
    'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:Beezio appointment tomorrow', 'END:VALARM',
    'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:Beezio appointment in one hour', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ];
  const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'beezio-appointment.ics';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ServiceJobPage() {
  const { orderId = '' } = useParams();
  const { user, loading } = useAuth();
  const [data, setData] = useState<JobResponse | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [position, setPosition] = useState<ServicePosition>();
  const [slotId, setSlotId] = useState('');
  const [address, setAddress] = useState(emptyServiceAddress);
  const [changeAddress, setChangeAddress] = useState(false);
  const [issue, setIssue] = useState('Incomplete work');
  const [notes, setNotes] = useState('');
  const slots = data?.slots;
  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    void serviceBookingApi<JobResponse>({ order: orderId }).then(result => {
      if (active) setData(result);
    }, failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [orderId, user?.id]);

  async function perform(body: Record<string, unknown>, message: string) {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await serviceBookingApi({ order: orderId }, body);
      setData(await serviceBookingApi<JobResponse>({ order: orderId }));
      setNotice(message);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save this change.');
    } finally { setBusy(false); }
  }

  async function upload(file: File, action: 'before' | 'after') {
    setBusy(true);
    setError('');
    try {
      let image: string;
      try { image = await compressPhoto(file); }
      catch (failure) {
        if (file.size > 3145728) throw failure;
        image = await readPhoto(file);
      }
      await perform({ action, image, position }, action === 'before' ? 'Before photo saved.' : 'After photo saved.');
      setPosition(undefined);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to upload the photo.');
    } finally { setBusy(false); }
  }

  if (loading) return <main className="mx-auto max-w-3xl p-6">Loading service booking…</main>;
  if (!user) return <main className="mx-auto max-w-3xl p-6"><Link className="underline"
    to={'/auth/login?next=' + encodeURIComponent('/orders/service/' + orderId)}>Sign in to view this service booking</Link></main>;

  const booking = data?.booking;
  const proposedAddress = changeAddress ? parseServiceAddress(address) : undefined;
  const mayAnswerChange = booking?.change_proposal?.requestedBy === 'buyer' ? data?.seller : data?.buyer;
  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-8">
      <h1 className="text-2xl font-bold">{booking?.offer_snapshot.title || 'Service booking'}</h1>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {notice && <p role="status" className="text-emerald-800">{notice}</p>}
      {!booking && !error && <p role="status">Loading booking…</p>}
      {booking && data && <>
        <div className="space-y-2 rounded-xl border p-4">
          <h2 className="font-semibold">{statuses[booking.status] || booking.status}</h2>
          {booking.service_slots && <p>{formatServiceSlot(booking.service_slots)}</p>}
          <p>{addressText(booking.service_address)}</p>
          {booking.service_address.access && <p>Access instructions {booking.service_address.access}</p>}
          {booking.status === 'scheduled' && booking.service_slots && <button type="button"
            className="text-sm font-semibold underline"
            onClick={() => downloadServiceCalendar(orderId, booking.offer_snapshot.title, booking.service_slots)}>
            Add to calendar with reminders
          </button>}
          {data.buyer && booking.status === 'completed' && <Link className="inline-block font-semibold underline"
            to={'/product/' + booking.product_id}>Book another visit</Link>}
          {booking.issue && <p className="font-medium text-amber-950">{booking.issue}</p>}
        </div>

        <section className="space-y-3 rounded-xl border p-4">
          <h2 className="font-semibold">Before and after photos</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {([['Before', booking.before_photo], ['After', booking.after_photo]] as const).map(([label, photo]) => (
              <figure key={label} className="space-y-1">
                <figcaption className="font-semibold">{label}</figcaption>
                {photo ? <>
                  <img className="max-h-80 w-full rounded-lg object-contain" src={photo.url} alt={label + ' the service'} referrerPolicy="no-referrer" />
                  <p className="text-sm">{new Date(photo.recordedAt).toLocaleString()}</p>
                </> : <p className="text-sm text-slate-600">Awaiting photo</p>}
              </figure>
            ))}
          </div>
          {(booking.before_photo || booking.after_photo) && <button type="button" disabled={busy}
            className="text-sm underline" onClick={() => void serviceBookingApi<JobResponse>({ order: orderId })
              .then(setData, failure => setError(failure.message))}>Refresh photos</button>}
          {data.seller && booking.status === 'scheduled' && !booking.change_proposal && <div className="space-y-2">
            <PositionButton onPosition={setPosition} />
            <label className="block font-semibold">{booking.before_photo ? 'Submit the after photo to mark your work complete' : 'Take the before photo'}
              <input type="file" className="mt-1 block text-sm" accept="image/*" capture="environment" disabled={busy}
                onChange={event => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void upload(file, booking.before_photo ? 'after' : 'before');
                }} />
            </label>
          </div>}
          {data.buyer && booking.status === 'awaiting_customer' && <button className={button} disabled={busy}
            onClick={() => void perform({ action: 'confirm' }, 'Work confirmed. Thank you.')}>I’m satisfied with the completed work</button>}
        </section>

        {booking.change_proposal && <section className="space-y-2 rounded-xl border p-4">
          <h2 className="font-semibold">{booking.change_proposal.returnVisit ? 'Proposed return visit' : 'Proposed booking change'}</h2>
          {booking.proposedTime && <p>{formatServiceSlot(booking.proposedTime)}</p>}
          {booking.change_proposal.address && <p>{addressText(booking.change_proposal.address)}</p>}
          {mayAnswerChange ? <div className="flex gap-3">
            <button className={button} disabled={busy} onClick={() => void perform({ action: 'accept_change' }, 'Booking change accepted.')}>Accept change</button>
            <button className="underline" disabled={busy} onClick={() => void perform({ action: 'decline_change' }, 'Booking change declined.')}>Decline</button>
          </div> : <p>{booking.change_proposal.requestedBy === 'buyer' ? 'Awaiting provider confirmation.' : 'Awaiting customer confirmation.'}</p>}
        </section>}

        {(((data.seller || data.buyer) && booking.status === 'scheduled' && !booking.before_photo && !booking.change_proposal) ||
          (data.staff && booking.status === 'review')) && <section className="space-y-3 rounded-xl border p-4">
          <h2 className="font-semibold">{booking.status === 'review' ? 'Review booking' : data.buyer ? 'Request a booking change' : 'Propose a booking change'}</h2>
          {data.staff && booking.status === 'review' && <button className={button} disabled={busy}
            onClick={() => void perform({ action: 'staff_resume' }, 'Booking returned to its next confirmation step.')}>Resume booking</button>}
          <label className="grid gap-1">New appointment time
            <select className={field} value={slotId} onChange={event => setSlotId(event.target.value)}>
              <option value="">Keep current time</option>
              {slots?.map(slot => <option key={slot.id} value={slot.id}>{formatServiceSlot(slot)}</option>)}
            </select>
          </label>
          {booking.status === 'scheduled' && <>
            <label className="flex gap-2"><input type="checkbox" checked={changeAddress} onChange={event => {
              setChangeAddress(event.target.checked);
              if (event.target.checked) setAddress(booking.service_address);
            }} />Propose a different service address</label>
            {changeAddress && <ServiceAddressInputs value={address} onChange={setAddress} />}
            <button className={button} disabled={busy || (!slotId && !proposedAddress) || (changeAddress && !proposedAddress)}
              onClick={() => void perform({ action: 'propose', slotId, address: proposedAddress }, data.buyer ? 'Change sent to the provider.' : 'Change sent for customer confirmation.')}>Send proposal</button>
          </>}
          {booking.status === 'review' && <Link className="block underline" to="/support/ops">Open support and refund tools</Link>}
          {booking.status === 'review' && <button className={button} disabled={busy || !slotId}
            onClick={() => void perform({ action: 'staff_revisit', slotId }, 'Return visit sent for customer confirmation.')}>Propose return visit</button>}
        </section>}

        {data.buyer && booking.status !== 'review' && <details className="space-y-3 rounded-xl border p-4">
          <summary className="cursor-pointer font-semibold">Report a service issue</summary>
          <label className="grid gap-1">Issue<select className={field} value={issue} onChange={event => setIssue(event.target.value)}>
            <option>Incomplete work</option><option>No-show</option><option>Wrong address</option><option>Other issue</option>
          </select></label>
          <textarea className={field + ' w-full'} maxLength={800} value={notes} onChange={event => setNotes(event.target.value)} placeholder="Describe what happened" aria-label="Describe what happened" />
          <button className={button} disabled={busy} onClick={() => void perform({ action: 'report', issue, notes }, 'Issue sent for staff review.')}>Send report</button>
        </details>}
        <details className="rounded-xl border p-4"><summary className="font-semibold">Service terms from your order</summary>
          <p className="mt-2 whitespace-pre-wrap">{booking.offer_snapshot.terms}</p>
        </details>
      </>}
    </main>
  );
}
