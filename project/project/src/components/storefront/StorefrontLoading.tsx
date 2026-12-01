import { Link } from 'react-router-dom';

export default function StorefrontLoading({ name, description }: { name?: string; description?: string }) {
  return <main className="min-h-screen bg-slate-50 p-5 sm:p-10">
    <section className="mx-auto max-w-4xl space-y-3 rounded-xl border bg-white p-5 sm:p-8">
      <Link className="text-sm underline" to="/stores">Browse businesses</Link>
      {name && <h1 className="text-2xl font-bold text-slate-900">{name}</h1>}
      {description && <p className="text-slate-700">{description}</p>}
      <p role="status" className="text-sm text-slate-600">{name ? 'Loading listings…' : 'Loading storefront…'}</p>
    </section>
  </main>;
}
