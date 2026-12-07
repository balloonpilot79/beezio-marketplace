import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useEffect } from 'react';
import PublicLayout from '../components/layout/PublicLayout';
import { SpecialCard, useTownSpecialDetail } from '../components/TownSpecials';
import { readDirectoryLocation, withDirectoryLocation } from '../utils/directoryLocation';

export default function CuratedOfferPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const location = readDirectoryLocation(params);
  const area = location?.city ? location : null;
  const { deal, upcoming, status } = useTownSpecialDetail(area, id);
  const back = area ? withDirectoryLocation('/home', area) : '/deals';
  const title = deal?.title;
  useEffect(() => {
    if (!title) return;
    const previous = document.title;
    document.title = title + ' | Beezio';
    return () => { document.title = previous; };
  }, [title]);

  return <PublicLayout contentClassName="max-w-2xl space-y-4">
    <Link to={back} className="bz-text-link">{area ? `Browse ${area.city} on Beezio` : 'Browse deals'}</Link>
    <h1 className="text-3xl font-bold">{area ? `Local offer in ${area.city}, ${area.state}` : 'Local offer'}</h1>
    {deal && area ? <SpecialCard deal={deal} upcoming={upcoming} city={area.city} state={area.state} />
      : area && status === 'loading' ? <p role="status">Loading offer…</p>
      : area && status === 'failed' ? <p role="alert">Couldn’t load this offer. Try refreshing the page.</p>
      : <p>This offer has ended or is no longer available.</p>}
  </PublicLayout>;
}
