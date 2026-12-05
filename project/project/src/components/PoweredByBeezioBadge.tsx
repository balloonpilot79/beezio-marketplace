import type { ReactNode } from 'react';
import { poweredByBeezioUrl } from '../utils/shareAndEarnLinks';

export default function PoweredByBeezioBadge({ ownerId, className = '', children = 'Powered by Beezio • List your business free or earn 50% referring local shops →' }: {
  ownerId?: string;
  className?: string;
  children?: ReactNode;
}) {
  return <a href={poweredByBeezioUrl(ownerId)}
    className={`inline-block text-xs font-semibold text-slate-600 underline-offset-4 hover:text-slate-900 hover:underline ${className}`}>
    {children}
  </a>;
}
