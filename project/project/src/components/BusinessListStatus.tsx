export default function BusinessListStatus({ loading, error, empty, reload }: {
  loading: boolean;
  error: string;
  empty?: string;
  reload: () => Promise<void>;
}) {
  if (loading) return <p role="status">Loading saved items…</p>;
  if (error) return <div role="alert" className="space-x-3">
    <span>Couldn’t load saved items. {error}</span>
    <button type="button" className="underline" onClick={() => void reload()}>Retry</button>
  </div>;
  return empty ? <p>{empty}</p> : null;
}
