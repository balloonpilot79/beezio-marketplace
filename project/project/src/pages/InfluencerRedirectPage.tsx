import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { communityPartnerRedirect } from '../utils/communityPartner';

export default function InfluencerRedirectPage() {
  const { code } = useParams<{ code: string }>();
  const [params] = useSearchParams();
  return <Navigate to={communityPartnerRedirect(code, params)} replace />;
}
