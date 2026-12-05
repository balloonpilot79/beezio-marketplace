import { useEffect, useState, type FormEvent } from 'react';
import { categories, type ListingKind } from '../../shared/classifiedListings';
import { supabase } from '../lib/supabase';
import { buttonClass, cardClass, inputClass } from './classifiedForms';
import { inventoryImportMaxBytes, inventoryImportTemplate, parseInventoryUpload } from './classifiedInventoryFile';

type Receipt = { added: number; revised: number; unchanged: number };

export default function ClassifiedInventoryImport({ kind, onImported }: { kind: ListingKind; onImported: () => void }) {
  const [eligible, setEligible] = useState<boolean>();
  const [eligibilityError, setEligibilityError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [file, setFile] = useState<File>();
  const [rows, setRows] = useState<unknown[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<Receipt>();

  useEffect(() => {
    const controller = new AbortController();
    setEligibilityError(false);
    void supabase.rpc('classified_inventory_available', { listing_kind: kind })
      .abortSignal(controller.signal).then(({ data, error: failure }) => {
        if (controller.signal.aborted) return;
        setEligibilityError(Boolean(failure));
        setEligible(failure ? undefined : data === true);
      });
    return () => controller.abort();
  }, [kind, retry]);

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || busy || !eligible) return;
    setError('');
    setRows(undefined);
    setReceipt(undefined);
    try {
      if (file.size > inventoryImportMaxBytes) throw new Error('Use a JSON file up to 250 KB.');
      setRows(parseInventoryUpload(await file.text()));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Couldn’t read the selected file.');
    }
  }

  async function upload() {
    if (!rows || busy || !eligible) return;
    setBusy(true);
    setError('');
    const { data, error: failure } = await supabase.rpc('classified_import_inventory', {
      listing_kind: kind, inventory_rows: rows,
    });
    setBusy(false);
    if (failure) setError(failure.message);
    else {
      setReceipt(data as Receipt);
      setRows(undefined);
      onImported();
    }
  }

  const template = inventoryImportTemplate(kind);

  return <details className={cardClass}>
    <summary className="cursor-pointer text-lg font-bold">Bulk inventory import</summary>
    {eligibilityError ? <p role="alert">Couldn’t check bulk import access. <button type="button" className="underline" onClick={() => setRetry(value => value + 1)}>Try again</button></p>
      : eligible === undefined ? <p role="status">Checking access…</p>
      : !eligible ? <p>Bulk import requires an active Directory Powerhouse membership and verification for this listing type. You can still use the single-listing form.</p>
      : <>
        <p>Upload up to 25 real {kind === 'property' ? 'properties' : 'vehicles'} at a time. New and changed listings go through the usual review. Nothing is deleted or charged by the import.</p>
        <p className="text-sm">Use the same inventory ID to update an existing import; assigning a new ID creates a new listing. Every row must be valid for the file to import.</p>
        <details>
          <summary className="cursor-pointer font-semibold">JSON template and allowed categories</summary>
          <p className="text-sm">Replace all placeholders before importing. Price is in whole cents (123400 = $1,234.00). Use your actual city, state code, ZIP, public HTTPS photo links, and a business contact email or phone. Use text values in details; remove optional fields you don’t need.</p>
          <p className="break-words text-sm">Category codes: {Object.keys(categories[kind]).join(', ')}</p>
          <pre className="overflow-x-auto rounded bg-slate-100 p-3 text-sm">{template}</pre>
          <a className="underline" download={`beezio-${kind}-inventory-template.json`} href={`data:application/json;charset=utf-8,${encodeURIComponent(template)}`}>Download JSON template</a>
        </details>
        <form className="space-y-2" onSubmit={preview}>
          <label className="block">Inventory JSON file<input className={inputClass} type="file" accept=".json,application/json" required disabled={busy} onChange={event => {
            setFile(event.currentTarget.files?.[0]); setRows(undefined); setReceipt(undefined); setError('');
          }} /></label>
          <button className={buttonClass} type="submit" disabled={!file || busy}>Check file</button>
        </form>
        {rows && <div className="space-y-2 rounded border p-3">
          <p>File contains {rows.length} {rows.length === 1 ? 'record' : 'records'}. Confirm to validate on the server and send any new or changed listings for review.</p>
          <button className={buttonClass + ' bg-amber-400'} type="button" disabled={busy} onClick={() => void upload()}>{busy ? 'Importing…' : 'Import for review'}</button>
        </div>}
        {error && <p role="alert">{error}</p>}
        {receipt && <p role="status">Import finished: {receipt.added} new, {receipt.revised} updated, {receipt.unchanged} unchanged. New and updated listings are awaiting review.</p>}
      </>}
  </details>;
}
