import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { readFollowingNotice, trackFollowActivity } from '../lib/businessFollows';

export default function FollowingActivityTracker() {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  useEffect(() => {
    trackFollowActivity('visit');
  }, []);
  useEffect(() => {
    if (loading || !user?.id) return;
    const query = new URLSearchParams(search);
    const notice = query.get('beezio_notice');
    if (!notice) return;
    query.delete('beezio_notice');
    void readFollowingNotice(notice, true, true).catch(() => undefined);
    navigate({ pathname, search: query.toString(), hash }, { replace: true });
  }, [pathname, search, hash, navigate, user?.id, loading]);
  return null;
}
