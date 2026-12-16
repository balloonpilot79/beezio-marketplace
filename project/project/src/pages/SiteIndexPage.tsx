import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import SiteIndex from '../components/SiteIndex';
import PublicLayout from '../components/layout/PublicLayout';

export default function SiteIndexPage() {
  useEffect(() => {
    const previous = document.title;
    document.title = 'Site Index | Beezio';
    return () => { document.title = previous; };
  }, []);
  return <PublicLayout>
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 id="site-index" className="text-3xl font-bold text-slate-950">Beezio Site Index</h1>
      <p className="mt-2 text-slate-700">Find published Beezio town pages by state.</p>
      <SiteIndex open resolveHref={path => path} />
      <Link className="mt-4 inline-block font-semibold underline" to="/stores">Browse the business directory</Link>
    </div>
  </PublicLayout>;
}
