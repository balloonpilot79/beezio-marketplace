import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { usePublicStores } from '../hooks/usePublicStores';
import { supabase } from '../lib/supabase';
import { type DirectoryLocation, withDirectoryLocation } from '../utils/directoryLocation';
import { resolveShoppingArea } from '../utils/homeShoppingArea';
import { readTownHomepageMedia, townCityKey, townHomepageBusinesses, type TownHomepageMedia } from '../utils/townHomepageMedia';

const input = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3';
const button = 'bz-button bz-button-gold disabled:opacity-50';
const bucket = 'town-homepage-media';
const imageTypes = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const emptyMedia: TownHomepageMedia = { photo_url: null, photo_alt: '', featured_business_owner_id: null };

function TownMediaEditor({ town }: { town: DirectoryLocation }) {
  const { stores, loading: storesLoading, error: storesError, retry } = usePublicStores();
  const [initial, setInitial] = useState<TownHomepageMedia>();
  const [exists, setExists] = useState(false);
  const [selectedBusiness, setSelectedBusiness] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    readTownHomepageMedia(town, controller.signal, true)
      .then(media => {
        if (controller.signal.aborted) return;
        setInitial(media || emptyMedia);
        setExists(Boolean(media));
        setSelectedBusiness(media?.featured_business_owner_id || '');
      })
      .catch(() => { if (!controller.signal.aborted) setError('Could not load homepage settings for this town.'); });
    return () => controller.abort();
  }, [town]);
  const businesses = townHomepageBusinesses(stores, town);
  const unavailableOwner = selectedBusiness && !businesses.some(store => store.businessOwnerId === selectedBusiness);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !initial) return;
    const values = new FormData(event.currentTarget);
    const owner = String(values.get('business') || '');
    const file = values.get('photo_file');
    let photoUrl = String(values.get('photo_url') || '').trim();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      if (file instanceof File && file.size > 0) {
        const extension = imageTypes[file.type as keyof typeof imageTypes];
        if (!extension || file.size > 5 * 1024 * 1024) throw new Error('Choose a JPG, PNG or WebP image up to 5 MB.');
        const path = `${town.state}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from(bucket).upload(path, file);
        if (uploadError) throw uploadError;
        photoUrl = supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
      } else if (photoUrl) {
        const parsed = new URL(photoUrl);
        if (parsed.protocol !== 'https:' || parsed.username || parsed.password || /\s/.test(photoUrl)) {
          throw new Error('Enter a public HTTPS image URL or upload a photo.');
        }
      }
      const payload = {
        photo_url: photoUrl || null,
        photo_alt: photoUrl ? String(values.get('photo_alt') || '').trim() : '',
        featured_business_owner_id: owner || null,
      };
      const table = supabase.from('town_homepage_media');
      const cityKey = townCityKey(town.city);
      const showing = Boolean(photoUrl || owner);
      const { error: saveError } = showing
        ? exists
          ? await table.update(payload).eq('state', town.state).eq('city_key', cityKey)
          : await table.insert({ ...payload, city: town.city, state: town.state })
        : await table.delete().eq('state', town.state).eq('city_key', cityKey);
      if (saveError) throw saveError;
      setInitial(payload);
      setExists(showing);
      setRevision(value => value + 1);
      setNotice(`Homepage updated for ${town.city}, ${town.state}.`);
    } catch (failure) {
      setError(failure && typeof failure === 'object' && 'message' in failure ? String(failure.message) : 'Could not save the town homepage.');
    } finally {
      setSaving(false);
    }
  }

  return <section className="bz-panel space-y-4 p-4 sm:p-6" aria-labelledby="edit-town-homepage">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="edit-town-homepage" className="text-xl font-bold">{town.city}, {town.state}</h2>
      <Link className="bz-text-link" to={withDirectoryLocation('/', town)}>View town homepage</Link>
    </div>
    {error && <p role="alert" className="text-red-800">{error}</p>}
    {notice && <p role="status" className="text-emerald-800">{notice}</p>}
    {!initial && !error && <p role="status">Loading town settings…</p>}
    {initial && <form key={revision} onSubmit={save}>
      <fieldset disabled={saving} className="grid gap-4">
        <label className="grid gap-1 font-semibold">Featured business
          <select name="business" className={input} value={selectedBusiness} onChange={event => setSelectedBusiness(event.target.value)}>
            <option value="">Show the town photo</option>
            {unavailableOwner && <option value={selectedBusiness}>Current business (unavailable)</option>}
            {businesses.map(store => <option key={store.businessOwnerId} value={store.businessOwnerId}>{store.name}</option>)}
          </select>
        </label>
        <p className="text-sm text-slate-600">A featured business takes the photo’s place. A new Top of Town choice must have an approved claim and active Growth or Dominance. Existing placements are preserved.</p>
        {storesLoading && <p role="status" className="text-sm">Loading published local businesses…</p>}
        {storesError && <p className="text-sm">The directory couldn’t load. <button type="button" className="underline" onClick={retry}>Try again</button></p>}
        <label className="grid gap-1 font-semibold">Upload a town photo
          <input name="photo_file" type="file" accept="image/jpeg,image/png,image/webp" className="max-w-full font-normal" />
        </label>
        <label className="grid gap-1 font-semibold">Or use a public photo URL
          <input name="photo_url" type="url" className={input} maxLength={2048} defaultValue={initial.photo_url || ''} placeholder="https://" />
        </label>
        <label className="grid gap-1 font-semibold">Photo description for screen readers
          <input name="photo_alt" className={input} maxLength={160} defaultValue={initial.photo_alt} />
        </label>
        <p className="text-sm text-slate-600">Leave the photo blank to use Beezio’s default image.</p>
        <button className={button + ' justify-self-start'}>{saving ? 'Saving…' : 'Save homepage'}</button>
      </fieldset>
    </form>}
  </section>;
}

export default function TownHomepageAdminPage() {
  const [town, setTown] = useState<DirectoryLocation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  async function selectTown(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get('town') || '');
    setLoading(true);
    setError('');
    try {
      const area = await resolveShoppingArea(value);
      if (!area?.city) throw new Error('Enter a city and state or a valid ZIP code.');
      setTown(area);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not find that town.');
    } finally {
      setLoading(false);
    }
  }

  return <main className="mx-auto max-w-3xl space-y-5 px-4 py-8">
    <Link className="bz-text-link" to="/admin/platform">Back to administration</Link>
    <h1 className="text-3xl font-bold">Town homepage images</h1>
    <form onSubmit={selectTown} className="flex flex-wrap items-end gap-3">
      <label className="grid flex-1 gap-1 font-semibold">City and state or ZIP code
        <input name="town" placeholder="Ottumwa, IA" maxLength={110} required className={input} />
      </label>
      <button className={button} disabled={loading}>{loading ? 'Finding town…' : 'Load town'}</button>
    </form>
    {error && <p role="alert" className="text-red-800">{error}</p>}
    {town && <TownMediaEditor key={town.state + ',' + townCityKey(town.city)} town={town} />}
  </main>;
}
