import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';

type Store = { id: string; store_name: string; subdomain: string | null };
type Item = { id: string; kind: 'menu' | 'event' | 'promotion'; title: string; status: string };
type Business = { name: string; published_menu_count: number; items: Item[] };
const control = 'rounded border border-slate-300 px-3 py-2';
const button = 'rounded bg-slate-900 px-3 py-2 text-white disabled:opacity-50';

export default function AdminStorefrontCleanup() {
  const [search, setSearch] = useState('');
  const [stores, setStores] = useState<Store[]>();
  const [selected, setSelected] = useState<Store>();
  const [business, setBusiness] = useState<Business>();
  const [confirming, setConfirming] = useState<Item>();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function searchStores(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { data, error } = await supabase.rpc('admin_storefront_cleanup', { p_search: search.trim() });
      if (error) throw error;
      setStores((data as { stores: Store[] }).stores);
    } catch (failure) {
      setError((failure as Error).message || 'Search could not be completed.');
    } finally {
      setBusy(false);
    }
  }

  async function loadStore(store: Store) {
    setSelected(store);
    setConfirming(undefined);
    setReason('');
    setBusiness(undefined);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { data, error } = await supabase.rpc('admin_storefront_cleanup', { p_store: store.id });
      if (error) throw error;
      setBusiness(data as Business);
    } catch (failure) {
      setError((failure as Error).message || 'Could not load this storefront.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(event: FormEvent) {
    event.preventDefault();
    if (!selected || !confirming || busy) return;
    setBusy(true);
    setError('');
    try {
      const { error } = await supabase.rpc('admin_storefront_cleanup', {
        p_store: selected.id, p_kind: confirming.kind, p_item: confirming.id, p_reason: reason.trim(),
      });
      if (error) throw error;
      setBusiness(current => current && { ...current, items: current.items.filter(item => item.id !== confirming.id || item.kind !== confirming.kind) });
      setConfirming(undefined);
      setReason('');
      setNotice('Record deleted. The action was logged.');
    } catch (failure) {
      setError((failure as Error).message || 'Could not delete this record.');
    } finally {
      setBusy(false);
    }
  }

  return <main className="mx-auto max-w-4xl space-y-4 px-4 py-8">
    <h1 className="text-2xl font-bold">Storefront cleanup</h1>
    <p>Find a storefront by business name to review drafts and canceled records eligible for deletion.</p>
    <form onSubmit={searchStores} className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1">Business name
        <input className={control} required minLength={2} maxLength={100} value={search} onChange={event => setSearch(event.target.value)} />
      </label>
      <button className={button} disabled={busy}>Find storefront</button>
    </form>
    {stores?.length === 0 && <p>No matching storefronts.</p>}
    {stores && <ul className="space-y-2">{stores.map(store => <li key={store.id}>
      <button type="button" disabled={busy} className="underline" onClick={() => void loadStore(store)}>
        {store.store_name || store.subdomain || 'Storefront'} {store.subdomain && `(/${store.subdomain})`}
      </button>
    </li>)}</ul>}
    {busy && <p role="status">Working…</p>}
    {error && <p role="alert" className="text-red-800">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {business && <section className="space-y-3 rounded-lg border bg-white p-4">
      <h2 className="text-lg font-semibold">{business.name || selected?.subdomain}</h2>
      <p>{business.published_menu_count} published menu items</p>
      <button type="button" disabled={busy} className="underline" onClick={() => selected && void loadStore(selected)}>Refresh records</button>
      {business.items.length === 0 && <p>No records eligible for deletion.</p>}
      <ul className="divide-y">{business.items.map(item => <li className="space-y-2 py-3" key={item.kind + item.id}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p><strong>{item.title}</strong> · {item.kind === 'menu' ? 'menu item' : item.kind} · {item.status === 'cancelled' ? 'canceled' : item.status}</p>
          <button type="button" disabled={busy} className="text-red-800 underline" onClick={() => { setConfirming(item); setReason(''); }}>Delete</button>
        </div>
        {confirming?.id === item.id && confirming.kind === item.kind && <form onSubmit={remove} className="space-y-2 rounded border border-red-200 bg-red-50 p-3">
          <p>Permanently delete “{item.title}”?</p>
          <label className="grid gap-1">Reason for deletion
            <input className={control} required minLength={5} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} />
          </label>
          <div className="flex items-center gap-3">
            <button disabled={busy || reason.trim().length < 5} className="rounded bg-red-800 px-3 py-2 text-white disabled:opacity-50">Confirm delete</button>
            <button type="button" disabled={busy} className="underline" onClick={() => setConfirming(undefined)}>Keep</button>
          </div>
        </form>}
      </li>)}</ul>
    </section>}
  </main>;
}
