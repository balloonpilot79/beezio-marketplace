import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { emptyServiceAddress, PositionButton, ServiceAddressInputs } from '../components/ServiceBookingFields';
import { formatServiceSlot, parseServiceAddress, type ServiceAddress, type ServicePosition, type ServiceSlot } from '../../shared/serviceBookings';
import { serviceBookingApi } from '../lib/serviceBookingApi';

type Photo = { url: string; recordedAt: string; location?: 'match' | 'mismatch' | 'unverified' };
type JobResponse = { buyer: boolean; seller: boolean; staff: boolean; slots: ServiceSlot[]; booking: {
  status: string; product_id: string; service_slots: ServiceSlot; proposedTime: ServiceSlot | null;
  service_address: ServiceAddress; offer_snapshot: { title: string; terms: string };
  before_photo: Photo | null; issue: string | null;
  completion_photos: Photo[]; completion_draft: Photo[]; scope_photos: Photo[];
  address_verification: 'gps' | 'pending' | 'staff' | null;
  change_proposal: { slotId?: string; address?: ServiceAddress; returnVisit?: boolean; requestedBy?: 'buyer' | 'provider' } | null;
} };
const button = 'min-h-11 rounded-lg bg-slate-900 px-4 font-semibold text-white disabled:opacity-50';
const field = 'min-h-11 rounded-lg border border-slate-300 p-2';
const addressText = (a: ServiceAddress) => [a.line1, a.line2, a.city, a.state, a.zip].filter(Boolean).join(', ');
const statuses: Record<string, string> = {
  scheduled: 'Scheduled', awaiting_customer: 'Awaiting customer confirmation', review: 'In review', completed: 'Completed',
};

function PhotoGallery({ label, photos }: { label: string; photos: Photo[] }) {
  return <div className="space-y-2">
    <h3 className="font-semibold">{label}</h3>
    {photos.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {photos.map((photo, index) => <figure key={photo.url} className="space-y-1">
        <a href={photo.url} target="_blank" rel="noreferrer" aria-label={label + ' photo ' + (index + 1) + ', full size'}>
          <img className="aspect-square w-full rounded-lg object-cover" src={photo.url}
            alt={label + ' photo ' + (index + 1)} referrerPolicy="no-referrer" />
        </a>
        <figcaption className="text-sm">{new Date(photo.recordedAt).toLocaleString()}</figcaption>
      </figure>)}
    </div> : <p className="text-sm text-slate-600">No photos yet.</p>}
  </div>;
}

function PhotoInput({ label, camera, disabled, onFile }: {
  label: string; camera?: boolean; disabled: boolean; onFile: (file: File) => void;
}) {
  return <label className="block font-semibold">{label}
    <input type="file" className="mt-1 block text-sm" accept="image/*"
      capture={camera ? 'environment' : undefined} disabled={disabled} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) onFile(file);
      }} />
  </label>;
}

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
  const [addressConfirmed, setAddressConfirmed] = useState(false);
  const [locationAttempt, setLocationAttempt] = useState(0);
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
      const result = await serviceBookingApi<JobResponse>({ order: orderId });
      setData(result);
      setNotice(body.action === 'submit_proof' && result.booking.status === 'review'
        ? 'Photos submitted. Staff must verify the service address before the customer can confirm.' : message);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save this change.');
      return false;
    } finally { setBusy(false); }
  }

  async function upload(file: File, action: 'before' | 'completion_photo' | 'scope_photo') {
    setBusy(true);
    setError('');
    try {
      let image: string;
      try { image = await compressPhoto(file); }
      catch (failure) {
        if (file.size > 3145728) throw failure;
        image = await readPhoto(file);
      }
      const saved = await perform({ action, image, position }, 'Photo saved.');
      if (saved && action !== 'scope_photo') {
        setPosition(undefined);
        setLocationAttempt(current => current + 1);
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to upload the photo.');
    } finally { setBusy(false); }
  }

  if (loading) return <main className="mx-auto max-w-3xl p-6">Loading service booking…</main>;
  if (!user) return <main className="mx-auto max-w-3xl p-6"><Link className="underline"
    to={'/auth/login?next=' + encodeURIComponent('/orders/service/' + orderId)}>Sign in to view this service booking</Link></main>;

  const booking = data?.booking;
  const canAddPhotos = booking?.status === 'scheduled' && !booking.change_proposal;
  const needsAddressReview = booking?.address_verification === 'pending' ||
    booking?.issue === 'Photo location requires staff review';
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
          {booking.status === 'review' && <p className="text-sm">Payout is on hold while Beezio reviews this job.</p>}
        </div>

        <section className="space-y-3 rounded-xl border p-4">
          <h2 className="font-semibold">Service photos</h2>
          <PhotoGallery label="Areas to work on" photos={booking.scope_photos} />
          {data.buyer && canAddPhotos && !booking.before_photo && booking.scope_photos.length < 8 && <>
            <p className="text-sm">Add a photo of each area you want worked on, such as the front yard, driveway, or sidewalk. You can add up to eight.</p>
            <PhotoInput label="Add a work area photo" disabled={busy} onFile={file => void upload(file, 'scope_photo')} />
          </>}
          <PhotoGallery label="Before work" photos={booking.before_photo ? [booking.before_photo] : []} />
          <PhotoGallery label="Finished work" photos={booking.completion_photos.length ? booking.completion_photos : booking.completion_draft} />
          {(booking.before_photo || booking.scope_photos.length > 0 || booking.completion_draft.length > 0) &&
            <button type="button" disabled={busy} className="text-sm underline"
              onClick={() => void serviceBookingApi<JobResponse>({ order: orderId })
                .then(setData, failure => setError(failure.message))}>Refresh photos</button>}
          {data.seller && canAddPhotos && <div className="space-y-3">
            {!booking.before_photo || booking.completion_draft.length < 8 ? <>
              <p className="text-sm">{booking.before_photo
                ? 'Take at least two photos from different angles or show different finished areas.'
                : 'Take a photo before you start the job.'} Add your location while you are at the service address. If GPS is unavailable, staff will verify the address before the customer can confirm.</p>
              <PositionButton key={locationAttempt} onPosition={setPosition} />
              <PhotoInput label={booking.before_photo ? 'Take a completion photo' : 'Take the before photo'}
                camera disabled={busy} onFile={file => void upload(file, booking.before_photo ? 'completion_photo' : 'before')} />
            </> : null}
            {booking.before_photo && <>
              <p className="text-sm">{booking.completion_draft.length} of 8 completion photos added. At least 2 are required.</p>
              <label className="flex gap-2">
                <input type="checkbox" checked={addressConfirmed} disabled={busy} onChange={event => setAddressConfirmed(event.target.checked)} />
                I completed the work at {addressText(booking.service_address)}.
              </label>
              <button className={button} disabled={busy || !addressConfirmed || booking.completion_draft.length < 2}
                onClick={() => void perform({ action: 'submit_proof', addressConfirmed }, 'Completion photos sent for customer confirmation.')}>Confirm job complete and send photos</button>
            </>}
          </div>}
          {data.buyer && booking.status === 'awaiting_customer' && <div className="space-y-2 border-t pt-3">
            <h3 className="font-semibold">Was the job completed?</h3>
            <p className="text-sm">Review the photos and confirm you’re satisfied, or ask Beezio to review the job.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} disabled={busy}
                onClick={() => void perform({ action: 'confirm' }, 'You confirmed that the job was completed to your satisfaction.')}>I’m satisfied</button>
              <button type="button" className="min-h-11 rounded-lg border border-slate-300 px-4 font-semibold disabled:opacity-50" disabled={busy}
                onClick={() => void perform({ action: 'report', issue: 'Job was never completed' }, 'Job sent for review. Payout is on hold.')}>Job was never completed</button>
            </div>
          </div>}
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
          {data.staff && booking.status === 'review' && <>
            {needsAddressReview && <p>Verify the service address with the customer and provider before resuming this booking.</p>}
            <button className={button} disabled={busy}
              onClick={() => void perform({ action: 'staff_resume', addressVerified: needsAddressReview }, 'Booking returned to its next confirmation step.')}>
              {needsAddressReview ? 'Confirm address verified and resume' : 'Resume booking'}
            </button>
          </>}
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
