import { useState } from 'react';
import {countBusinessShare} from './BusinessEngagement';
import { Copy, Share2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { copyTextToClipboard } from '../utils/clipboard';
import { businessShareStorage, isBeezioBusinessShareUrl, nextBusinessSharePackage } from '../utils/giveawayShareCaption';
import { supportedLocalShareUrl } from '../../shared/localShareCard';
import { publicShareIdentity, publicSharePath, shareAndEarnSignupUrl, shareAndEarnUrl } from '../utils/shareAndEarnLinks';

type Props = {
  targetPath: string;
  title?: string;
  className?: string;
  productAffiliateEligible?: boolean;
  onShare?: () => void;
};

export default function ShareAndEarn({ targetPath, title = 'this page', className = '', productAffiliateEligible = false, onShare }: Props) {
  const { user, profile, loading, hasRole } = useAuth();
  const profileMatches = !profile?.user_id || profile.user_id === user?.id;
  const identity = !loading && user && ((profileMatches && publicShareIdentity(profile?.id)) || publicShareIdentity(user.id));
  const affiliate = Boolean(user && productAffiliateEligible && (hasRole('affiliate') || hasRole('seller') || hasRole('admin')));
  const link = identity ? shareAndEarnUrl(targetPath, identity, affiliate) : null;
  if (!publicSharePath(targetPath)) return null;
  return <div className={className}>
    {link ? <ShareLink key={link} link={link} title={title} affiliate={affiliate} onShare={onShare} />
      : !loading && <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <a className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 font-semibold text-slate-900" href={shareAndEarnSignupUrl(targetPath)}>
          <Share2 size={16} aria-hidden="true" /> Share &amp; Earn
        </a>
        <a className="font-semibold underline" href={shareAndEarnSignupUrl(targetPath, true)}>Sign in</a>
      </div>}
  </div>;
}

function ShareLink({ link, title, affiliate, onShare }: { link: string; title: string; affiliate: boolean; onShare?: () => void }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const [payload, setPayload] = useState(link);
  const business = isBeezioBusinessShareUrl(link) || supportedLocalShareUrl(link);
  async function copy() {
    const packet = business ? nextBusinessSharePackage(title,link,businessShareStorage()) : null;
    const text = packet ? packet.url + '\n' + packet.caption : link;
    setPayload(text);
    const success = await copyTextToClipboard(text);
    setStatus(success ? 'copied' : 'manual');
    if (success) { void countBusinessShare(link); onShare?.(); }
  }
  return <div className="space-y-2">
    <button type="button" aria-label={`Share & Earn: copy link to ${title}`}
      className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 text-sm font-semibold text-slate-900"
      onClick={() => void copy()}>
      <Copy size={16} aria-hidden="true" /> Share &amp; Earn
    </button>
    {status === 'manual' && <label className="block text-sm">Copy your Beezio share text
      <textarea rows={4} className="mt-1 block w-full max-w-lg rounded border bg-white p-2 text-slate-900" value={payload} readOnly onFocus={event => event.currentTarget.select()} />
    </label>}
    {status !== 'idle' && <p className="text-xs text-slate-600" role="status">
      {status === 'copied' && (business ? 'Caption and link copied. ' : 'Link copied. ')}{affiliate
        ? 'Only qualifying Beezio transactions can earn a commission. Sharing alone doesn’t qualify.'
        : 'Your link can credit an eligible referral. Leads and external sales don’t earn a commission.'}
    </p>}
  </div>;
}
