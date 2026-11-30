import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { formatServiceSlot, parseServiceAddress, type ServiceAddress, type ServicePosition, type ServiceSlot } from '../../shared/serviceBookings';

export const emptyServiceAddress: ServiceAddress = { line1: '', line2: '', city: '', state: '', zip: '', access: '' };
const inputClass = 'min-h-11 rounded-lg border border-slate-300 px-3 py-2';

export function useServiceSlots(productId: string) {
  const [slots, setSlots] = useState<ServiceSlot[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!productId) return;
    let active = true;
    void supabase.rpc('available_service_slots', { p_product_id: productId }).then(result => {
      if (!active) return;
      setSlots(result.data);
      setError(Boolean(result.error));
    });
    return () => { active = false; };
  }, [productId]);
  return { slots, error };
}

export function PositionButton({ onPosition }: { onPosition: (position: ServicePosition) => void }) {
  const [status, setStatus] = useState('');
  return (
    <div>
      <button type="button" className="text-sm font-semibold underline" onClick={() => {
        if (!navigator.geolocation) { setStatus('Location unavailable. You can continue.'); return; }
        setStatus('Checking location…');
        navigator.geolocation.getCurrentPosition(({ coords }) => {
          onPosition({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy });
          setStatus('Location added.');
        }, () => setStatus('Location unavailable. You can continue.'), { enableHighAccuracy: true, timeout: 8000 });
      }}>Add my current location</button>
      {status && <p role="status" className="text-sm text-slate-600">{status}</p>}
    </div>
  );
}

export function ServiceAddressInputs({ value, onChange }: { value: ServiceAddress; onChange: (value: ServiceAddress) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {([
        ['line1', 'Street address', 160], ['line2', 'Unit (optional)', 120],
        ['city', 'City', 100], ['state', 'State (two letters)', 2],
        ['zip', 'ZIP code', 5], ['access', 'Access instructions (optional)', 500],
      ] as const).map(([field, label, maxLength]) => (
        <label key={field} className="grid gap-1 text-sm">
          {label}
          <input className={inputClass} maxLength={maxLength}
            inputMode={field === 'zip' ? 'numeric' : 'text'} value={value[field]}
            onChange={event => onChange({ ...value, [field]: event.target.value,
              position: field === 'access' ? value.position : undefined })} />
        </label>
      ))}
      <p className="text-sm text-slate-600 sm:col-span-2">If you’re at the service address now, adding your location helps verify the provider’s photos.</p>
      <PositionButton onPosition={position => onChange({ ...value, position })} />
    </div>
  );
}

export default function ServiceBookingFields({ productId, onConfirm }: {
  productId: string; onConfirm: (booking: { slotId: string; address: ServiceAddress } | null) => void;
}) {
  const { slots, error } = useServiceSlots(productId);
  const [slotId, setSlotId] = useState('');
  const [address, setAddress] = useState(emptyServiceAddress);
  const [confirmed, setConfirmed] = useState(false);
  const parsed = parseServiceAddress(address);
  function unconfirm() { setConfirmed(false); onConfirm(null); }
  return (
    <fieldset className="mb-4 space-y-3 rounded-xl border border-slate-300 p-4">
      <legend className="px-1 font-semibold">Appointment and service address</legend>
      <label className="grid gap-1 text-sm">
        Available times in your device’s time zone
        <select className={inputClass} value={slotId} onChange={event => { setSlotId(event.target.value); unconfirm(); }}>
          <option value="">{slots?.length ? 'Choose a time' : 'No appointment selected'}</option>
          {slots?.map(slot => <option key={slot.id} value={slot.id}>{formatServiceSlot(slot)}</option>)}
        </select>
      </label>
      {error ? <p role="alert">Could not load appointments. Reload the page to retry.</p> :
        slots === null ? <p role="status">Loading available times…</p> :
          !slots.length && <p>No appointments are currently available.</p>}
      <ServiceAddressInputs value={address} onChange={value => { setAddress(value); unconfirm(); }} />
      <label className="flex gap-2 text-sm font-semibold">
        <input type="checkbox" checked={confirmed} disabled={!slotId || !parsed} onChange={event => {
          setConfirmed(event.target.checked);
          onConfirm(event.target.checked && parsed ? { slotId, address: parsed } : null);
        }} />
        I confirm this is where the provider should do the work.
      </label>
    </fieldset>
  );
}
