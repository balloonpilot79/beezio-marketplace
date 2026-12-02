import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { followingRequest, notificationsChanged } from '../lib/businessFollows';

export default function FollowingBell({ userId }: { userId: string }) {
  const [badge, setBadge] = useState({ userId: '', unread: 0 });
  const unread = badge.userId === userId ? badge.unread : 0;
  useEffect(() => {
    let request: AbortController | undefined;
    const refresh = () => {
      if (document.visibilityState === 'hidden') return;
      request?.abort();
      const controller = new AbortController();
      request = controller;
      void followingRequest<{ unread: number }>('badge', {}, undefined, controller.signal)
        .then(data => { if (!controller.signal.aborted) setBadge({ userId, unread: data.unread }); })
        .catch(() => undefined);
    };
    refresh();
    const timer = window.setInterval(refresh, 180000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener(notificationsChanged, refresh);
    return () => {
      request?.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener(notificationsChanged, refresh);
    };
  }, [userId]);
  return <Link to="/following?tab=inbox" aria-label={unread ? 'Notifications, ' + unread + ' unread' : 'Notifications'}
    className="relative inline-flex min-h-11 min-w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-50">
    <Bell className="h-5 w-5" aria-hidden="true" />
    {unread > 0 && <span aria-hidden="true" className="absolute -right-0.5 top-0.5 min-w-4 rounded-full bg-[#ffcb05] px-0.5 text-center text-[10px] font-bold text-[#101820]">{unread > 99 ? '99+' : unread}</span>}
  </Link>;
}
