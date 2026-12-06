import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { normalizeUsState } from '../utils/locationMatching';

type Agent = { name: string; phone?: string; website?: string };
type Town = { city: string; state: string };
type PublicProfile = { address: string | null; trade: string | null; website: string | null; booking_url: string | null; photos: string[] | null; roster: Agent[] | null; extra_towns: Town[] | null };
const input = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2';
const label = 'block text-sm font-semibold';
const lines = (text: string) => text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);

export function businessProfileUrl(raw: string) {
  if (!raw) return '';
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || /\s/.test(raw) || url.username || url.password || raw.length > 500) throw new Error();
    return raw;
  } catch { throw new Error('Use full HTTPS links without spaces or passwords.'); }
}
export function businessProfileTowns(raw: string): Town[] {
  const towns = lines(raw).map(line => {
    const parts = line.split(',').map(part => part.trim());
    const [city, rawState] = parts;
    const state = normalizeUsState(rawState);
    if (parts.length !== 2 || !city || city.length > 80 || !state) throw new Error('Enter each additional town as City, State.');
    return { city, state };
  });
  if (towns.length > 4 || new Set(towns.map(({ city, state }) => city.toLowerCase() + ':' + state)).size !== towns.length)
    throw new Error('Enter up to four distinct additional towns.');
  return towns;
}

export default function BusinessPublicProfileEditor({ ownerId, activePaidPlan }: { ownerId: string; activePaidPlan?: string }) {
  const service = activePaidPlan === 'verified_pro' || activePaidPlan === 'category_sponsor';
  const brokerage = activePaidPlan === 're_brokerage';
  const enterprise = activePaidPlan === 'enterprise_retailer';
  const [profile, setProfile] = useState<PublicProfile | null>();
  const [reload, setReload] = useState(0);
  const [loadFailure, setLoadFailure] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let live = true;
    void (async () => {
      const { data, error } = await supabase.from('b2b_business_profiles')
        .select('address,trade,website,booking_url,photos,roster,extra_towns').eq('owner_user_id', ownerId).maybeSingle();
      if (live) {
        setLoadFailure(Boolean(error));
        if (!error) setProfile(data as PublicProfile | null);
      }
    })().catch(() => { if (live) setLoadFailure(true); });
    return () => { live = false; };
  }, [ownerId, reload]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || loadFailure || profile === undefined) return;
    const form = new FormData(event.currentTarget);
    const entry = (key: string) => String(form.get(key) || '').trim();
    setSaving(true); setSaved(false); setError('');
    try {
      const photos = service ? lines(entry('photos')).map(businessProfileUrl) : null;
      if (photos && photos.length > 12) throw new Error('Enter up to 12 gallery photos.');
      const roster = brokerage ? lines(entry('roster')).map(line => {
        const parts = line.split('|').map(part => part.trim());
        const [name, phone, website] = parts;
        if (parts.length > 3 || !name || name.length > 100 || (phone?.length || 0) > 30)
          throw new Error('Enter each agent as Name | Phone | Website. Only name is required.');
        return { name, ...(phone ? { phone } : {}), ...(website ? { website: businessProfileUrl(website) } : {}) };
      }) : null;
      if (roster && roster.length > 100) throw new Error('Enter up to 100 agents.');
      const towns = enterprise ? businessProfileTowns(entry('towns')) : null;
      const { error: rpcError } = await supabase.rpc('b2b_update_profile', {
        p_address: entry('address'), p_trade: entry('trade'),
        p_website: service ? businessProfileUrl(entry('website')) : null,
        p_booking_url: service ? businessProfileUrl(entry('booking')) : null,
        p_photos: photos, p_roster: roster, p_towns: towns,
      });
      if (rpcError) throw new Error(rpcError.message);
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save the business profile.');
    } finally { setSaving(false); }
  }

  return <section className="bz-panel space-y-3 p-4" aria-labelledby="public-business-profile">
    <h2 id="public-business-profile" className="text-xl font-bold">Your public business profile</h2>
    <p>Changes to these details are <strong>public</strong>. Leave the street address blank if you work from a private location.</p>
    {loadFailure ? <><p role="alert">Could not load your profile. Nothing was changed.</p><button type="button" className="bz-button bz-button-outline" onClick={() => { setLoadFailure(false); setReload(x => x + 1); }}>Retry</button></>
      : profile === undefined ? <p role="status">Loading business profile…</p> : <form className="space-y-3" onSubmit={save}>
        <label className={label}>Public business address<input name="address" className={input} maxLength={180} defaultValue={profile?.address || ''} /></label>
        <label className={label}>Trade or category<input name="trade" className={input} maxLength={80} defaultValue={profile?.trade || ''} /></label>
        {service && <>
          <label className={label}>Business website<input name="website" type="url" className={input} maxLength={500} defaultValue={profile?.website || ''} /></label>
          <label className={label}>Booking link<input name="booking" type="url" className={input} maxLength={500} defaultValue={profile?.booking_url || ''} /></label>
          <label className={label}>Gallery photo links (HTTPS, one per line)<textarea name="photos" className={input} rows={4} defaultValue={profile?.photos?.join('\n') || ''} /></label>
        </>}
        {brokerage && <label className={label}>Agent roster (one line per agent: Name | Phone | Website)
          <textarea name="roster" className={input} rows={4} defaultValue={profile?.roster?.map(({ name, phone, website }) => [name, phone || '', website || ''].join(' | ')).join('\n') || ''} /></label>}
        {enterprise && <label className={label}>Additional towns (up to 4, one per line: City, State)
          <textarea name="towns" className={input} rows={4} defaultValue={profile?.extra_towns?.map(({ city, state }) => city + ', ' + state).join('\n') || ''} /></label>}
        {error && <p role="alert" className="text-red-800">{error}</p>}
        {saved && <p role="status">Public business details saved.</p>}
        <div className="flex flex-wrap items-center gap-3"><button type="submit" className="bz-button bz-button-gold" disabled={saving}>{saving ? 'Saving…' : 'Save public profile'}</button>
          <Link className="bz-text-link" to={'/local-business/' + encodeURIComponent(ownerId)}>View public profile</Link></div>
      </form>}
  </section>;
}
