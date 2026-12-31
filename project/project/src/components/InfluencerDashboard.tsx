import React, { useEffect, useState } from 'react';
import { Copy, Link as LinkIcon, Megaphone } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { supabase } from '../lib/supabase';
import { copyTextToClipboard } from '../utils/clipboard';
import InfluencerRecruitPromoStudio from './InfluencerRecruitPromoStudio';
import { getInfluencerPublicCode } from '../utils/promoLinks';
import PayoutHistoryCard from './PayoutHistoryCard';
import ReferralShareActions from './ReferralShareActions';
import ScoutKit from './ScoutKit';
import ReferralReadOnlyStatus from './ReferralReadOnlyStatus';
import { freeHostingSignup, paymentsAvailable } from '../utils/freeHostingSignup';
const readOnlyReferralView = freeHostingSignup && !paymentsAvailable;
const inviteMessage = 'Discover independent stores, local specials and products on Beezio. Join through my free account invite. I may earn compensation from eligible transactions under program terms.' + (!paymentsAvailable ? ' Marketplace checkout is currently paused.' : '');

type RecruitedAccount = {
  id: string;
  recruited_profile_id: string;
  recruited_role: 'seller' | 'affiliate' | 'buyer';
  created_at: string;
};

const InfluencerDashboard: React.FC<{ buyerView?: boolean; showScoutKit?: boolean }> = ({ buyerView = false, showScoutKit = true }) => {
  const { profile, user, refreshProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [recruitedAccounts, setRecruitedAccounts] = useState<RecruitedAccount[] | null>(null);
  const [reload, setReload] = useState(0);
  const profileId = profile?.__is_fallback || profile?.user_id !== user?.id ? '' : String(profile?.id || '');

  useEffect(() => {
    let alive = true;

    const load = async () => {
      setLoading(true);
      setError(null);

      setRecruitedAccounts(null);
      if (!profileId || readOnlyReferralView) {
        setLoading(false);
        return;
      }

      try {
        const { data, error } = await supabase
          .from('influencer_referrals')
          .select('id,recruited_profile_id,recruited_role,created_at')
          .eq('influencer_profile_id', profileId)
          .order('created_at', { ascending: false })
          .abortSignal(AbortSignal.timeout(12000));

        if (error) throw error;
        if (alive) setRecruitedAccounts(data as RecruitedAccount[]);
      } catch (error) {
        console.warn('Could not load ambassador assignments', error);
        if (alive) setError('Could not load your referral counts right now.');
      } finally {
        if (alive) setLoading(false);
      }
    };

    void load();
    return () => {
      alive = false;
    };
  }, [profileId, reload]);

  const codeForLink = profileId
    ? getInfluencerPublicCode({ referralCode: profile.referral_code, profileId })
    : '';
  const signupLink = codeForLink ? `https://beezio.co/i/${encodeURIComponent(codeForLink)}` : '';

  const handleCopy = async () => {
    if (!signupLink) return;
    const copiedOk = await copyTextToClipboard(signupLink);
    if (copiedOk) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }
  };

  const downloadInviteQr = () => {
    const svg = document.getElementById('beezio-influencer-signup-qr');
    if (!svg || !codeForLink) return;
    const markup = new XMLSerializer().serializeToString(svg);
    const blobUrl = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = 'beezio-influencer-signup-qr.svg';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(blobUrl);
  };

  if (!signupLink) {
    return (
      <div className="max-w-7xl mx-auto space-y-4 px-4 py-10">
        {showScoutKit && <ScoutKit />}
        <p>Your referral profile is temporarily unavailable.</p>
        <button type="button" onClick={() => void refreshProfile()} className="bz-button bz-button-gold mt-4">
          Retry loading profile
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {showScoutKit && <div className="mb-4"><ScoutKit /></div>}
      <div id="invite-link" className="rounded-xl border border-gray-200 bg-white p-6">
        <div className="flex items-center gap-2 mb-3">
          <LinkIcon className="w-5 h-5 text-gray-600" />
          <h3 className="text-lg font-bold text-gray-900">Your Beezio invite link</h3>
        </div>
        <p className="text-sm text-gray-600 mb-4">
          Share this link or its QR code. People choose a Shopper Account or a Business Account, and your referral follows their choice.
        </p>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            aria-label="Your Beezio invite link"
            readOnly
            value={signupLink}
            className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 bg-gray-50"
          />
          <button
            onClick={handleCopy}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-black"
          >
            <Copy className="w-4 h-4" />
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        {!paymentsAvailable && <p role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-slate-800">You can still invite shoppers and businesses. No new online marketplace rewards are earned while checkout is paused.</p>}
        <div className="mt-4 text-xs text-gray-500">
          Your code: <span className="font-semibold">{codeForLink}</span>
        </div>
        <ReferralShareActions
          referralUrl={signupLink}
          message={inviteMessage}
          className="mt-4"
        />
        <p className="mt-2 text-xs text-gray-500">
          Text invite opens your SMS app. Messenger copies the complete tracked invite before opening Messenger.
        </p>
      </div>

      <div className="mt-4 grid gap-4 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:grid-cols-[180px_1fr] sm:p-6">
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl bg-white p-4">
          <QRCodeSVG id="beezio-influencer-signup-qr" value={signupLink} size={144} includeMargin aria-label="Referral signup QR code" />
          <span className="text-center text-xs font-bold text-slate-700">Scan to join through you</span>
          <button type="button" onClick={downloadInviteQr}
            className="mt-1 min-h-10 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-900">Download QR for flyers</button>
        </div>
        <div className="space-y-3">
          <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Megaphone className="h-5 w-5 text-amber-700" /> Ready-to-share invitation</h3>
          <p className="text-sm leading-6 text-slate-700">
            {inviteMessage}
          </p>
          <p className="break-all rounded-lg bg-white px-3 py-2 text-xs font-medium text-slate-800">{signupLink}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void copyTextToClipboard(inviteMessage + ' ' + signupLink)}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white"><Copy className="h-4 w-4" /> Copy invitation</button>
            <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(signupLink)}`} target="_blank" rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center rounded-lg border border-amber-300 bg-white px-4 text-sm font-semibold text-slate-800">Share on Facebook</a>
            <a href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(signupLink)}&text=${encodeURIComponent(inviteMessage)}`} target="_blank" rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center rounded-lg border border-amber-300 bg-white px-4 text-sm font-semibold text-slate-800">Share on X</a>
          </div>
          <p className="text-xs text-slate-600">Qualifying new shopper and business accounts are linked to your referral. Rewards are earned on eligible purchases or sales.</p>
        </div>
      </div>
      {!buyerView && paymentsAvailable && <div id="influencer-promo" className="mt-6 scroll-mt-32">
        <InfluencerRecruitPromoStudio
          code={codeForLink}
          influencerName={String((profile as any)?.full_name || (profile as any)?.email || '')}
        />
      </div>}

      {loading && <p role="status" className="mt-6 text-sm text-gray-700">Loading referral counts…</p>}
      {error && (
        <div role="status" className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
          {error}{' '}
          <button type="button" onClick={() => setReload(value => value + 1)} className="underline">Retry</button>
        </div>
      )}
      {recruitedAccounts && <>
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-purple-200 bg-purple-50 p-5">
            <div className="text-sm font-semibold text-purple-900">Recruited business accounts</div>
            <div className="mt-2 text-3xl font-bold text-gray-900">
              {new Set(recruitedAccounts.filter((row) => row.recruited_role !== 'buyer').map((row) => row.recruited_profile_id)).size}
            </div>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
            <div className="text-sm font-semibold text-amber-900">Seller assignments</div>
            <div className="mt-2 text-3xl font-bold text-gray-900">
              {recruitedAccounts.filter((row) => row.recruited_role === 'seller').length}
            </div>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5">
            <div className="text-sm font-semibold text-emerald-900">Affiliate assignments</div>
            <div className="mt-2 text-3xl font-bold text-gray-900">
              {recruitedAccounts.filter((row) => row.recruited_role === 'affiliate').length}
            </div>
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-5">
            <div className="text-sm font-semibold text-blue-900">Shopper accounts</div>
            <div className="mt-2 text-3xl font-bold text-gray-900">{recruitedAccounts.filter((row) => row.recruited_role === 'buyer').length}</div>
          </div>
        </div>

        <div className="mt-6 overflow-hidden rounded-xl border border-gray-200 bg-white">
          <div className="border-b border-gray-200 px-5 py-4">
            <h3 className="font-semibold text-gray-900">Referral assignments</h3>
            <p className="mt-1 text-sm text-gray-600">Each business can have a seller assignment and an affiliate assignment under the referral partner who recruited it.</p>
          </div>
          {recruitedAccounts.length ? (
            <div className="divide-y divide-gray-100">
              {recruitedAccounts.slice(0, 20).map((row) => (
                <div key={row.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
                  <div>
                    <div className="font-medium capitalize text-gray-900">{row.recruited_role === 'buyer' ? 'Shopper' : row.recruited_role} activity</div>
                    <div className="text-xs text-gray-500">{row.recruited_role === 'buyer' ? 'Shopper' : 'Business'} …{row.recruited_profile_id.slice(-8)}</div>
                  </div>
                  <div className="text-right text-xs text-gray-500">
                    Attached {new Date(row.created_at).toLocaleDateString()}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-5 py-8 text-center text-sm text-gray-500">No referred accounts yet. Share your invite link to begin.</div>
          )}
        </div>

      </>}

      <div className="mt-6 rounded-xl border border-blue-200 bg-blue-50 p-6">
        <h3 className="text-lg font-semibold text-gray-900">How referral earnings work</h3>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-lg border border-white/80 bg-white p-4 text-sm text-gray-700">
            When a referred shopper buys or a referred business generates a qualifying sale, Beezio records any eligible reward.
          </div>
          <div className="rounded-lg border border-white/80 bg-white p-4 text-sm text-gray-700">
            Your rewards can come from qualifying sales or purchases by the people you refer.
          </div>
          <div className="rounded-lg border border-white/80 bg-white p-4 text-sm text-gray-700">
            Your referral status shows recorded holds, ready amounts and paid activity. Transactions under review are not counted as verified earnings.
          </div>
        </div>
      </div>

      {readOnlyReferralView && <ReferralReadOnlyStatus />}
      {!buyerView && !readOnlyReferralView && <div className="mt-6">
        <PayoutHistoryCard
          role="INFLUENCER"
          title="Referral Earnings History"
          description="See each recorded referral sale, hold status, and paid payout history."
        />
      </div>}
    </div>
  );
};

export default InfluencerDashboard;
