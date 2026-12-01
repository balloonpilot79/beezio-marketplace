import { useState } from 'react';

export default function ConfirmBusinessDeletion({ name, busy, onDelete }: {
  name: string;
  busy: boolean;
  onDelete: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return <button type="button" disabled={busy} aria-label={`Delete ${name}`}
      className="text-red-700 underline" onClick={() => setConfirming(true)}>Delete</button>;
  }

  return (
    <div role="group" aria-label={`Confirm deletion of ${name}`}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-red-200 bg-red-50 p-2 text-sm">
      <span>Delete “{name}”?</span>
      <button type="button" disabled={busy} className="font-semibold text-red-800 underline"
        onClick={() => void onDelete()}>Confirm delete</button>
      <button type="button" disabled={busy} className="underline" onClick={() => setConfirming(false)}>Keep</button>
    </div>
  );
}
