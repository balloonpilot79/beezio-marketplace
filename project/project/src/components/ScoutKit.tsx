import { useId, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Copy, Download, MapPin } from 'lucide-react';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { useShoppingArea } from '../hooks/useShoppingArea';
import { copyTextToClipboard } from '../utils/clipboard';
import { normalizeUsState } from '../utils/locationMatching';
import { publicShareIdentity, shareAndEarnUrl } from '../utils/shareAndEarnLinks';

const cards = [
  { title: 'Business Owners', file: 'beezio-business-owners.png', alt: 'Business owners: get discovered locally. Start with a free Beezio listing.' },
  { title: '3 Ways to Earn', file: 'beezio-3-ways-to-earn.png', alt: 'Three ways to earn with Beezio: sell your products, promote products as an affiliate, and refer people for qualifying rewards.' },
];

const buttonClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-amber-300 bg-white px-3 text-sm font-semibold text-slate-900 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-50';

export function scoutShareLinks(identity: string, cityInput: string, stateInput: string) {
  const state = normalizeUsState(stateInput);
  const cleaned = cityInput.trim().replace(/\s+/g, ' ');
  const city = state === 'FL' && /^daytona$/i.test(cleaned) ? 'Daytona Beach' : cleaned;
  const place = state && city.length <= 80 && /^[\p{L}\p{M}\d .’'-]+$/u.test(city) && /\p{L}/u.test(city) ? { city, state } : null;
  const referralLink = shareAndEarnUrl('/', identity);
  const cityLink = place ? shareAndEarnUrl('/home?' + new URLSearchParams(place), identity) : null;
  const link = cityLink || referralLink;
  const opening = place ? `${place.city}, ${place.state} neighbors: here’s a new way to shop local.` : 'Here’s a new way to shop local with Beezio.';
  const post = link ? [opening, 'Find local businesses on Beezio. If you own a business, you can start with a free listing, or open an online store to reach shoppers beyond your town.', 'I may earn a referral reward from qualifying activity. Take a look: ' + link].join('\n\n') : '';
  return { cityLink, referralLink, post };
}

export default function ScoutKit() {
  const { user, profile, loading } = useAuth();
  const [params] = useSearchParams();
  const profileMatches = !profile?.user_id || profile.user_id === user?.id;
  const area = useShoppingArea(params, profileMatches ? profile : null);
  const [cityOverride, setCity] = useState<string>();
  const [stateOverride, setState] = useState<string>();
  const [feedback, setFeedback] = useState<{ label: string; value: string; copied: boolean }>();
  const sectionId = useId();
  if (loading || !user) return null;

  const identity = (profileMatches && !profile?.__is_fallback && publicShareIdentity(profile?.id)) || publicShareIdentity(user.id);
  const city = cityOverride ?? area?.city ?? '';
  const state = stateOverride ?? (area?.state || 'FL');
  const { cityLink, referralLink, post } = scoutShareLinks(identity, city, state);

  async function copy(label: string, value: string | null) {
    if (!value) return;
    setFeedback({ label, value, copied: await copyTextToClipboard(value) });
  }

  return (
    <section aria-labelledby={sectionId} className="min-w-0 rounded-2xl border border-amber-300 bg-white p-4 shadow-sm sm:p-6">
      <p className="text-xs font-bold uppercase tracking-widest text-amber-800">Share &amp; Earn</p>
      <h2 id={sectionId} className="mt-1 text-2xl font-extrabold text-slate-950">Scout Kit</h2>
      <p className="mt-2 text-sm leading-6 text-slate-700">Share Beezio in your city. Pick a city to open its local page and keep your referral attached, or copy your general referral link.</p>

      <div className="mt-4 rounded-xl bg-amber-50 p-3 sm:p-4">
        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3 sm:max-w-md">
          <label className="min-w-0 text-sm font-semibold text-slate-900">
            <span className="mb-1 flex items-center gap-1"><MapPin size={15} aria-hidden="true" /> City</span>
            <input type="text" value={city} maxLength={80} placeholder="Daytona Beach" autoComplete="off"
              onChange={e => { setCity(e.currentTarget.value); setFeedback(undefined); }}
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900" />
          </label>
          <label className="text-sm font-semibold text-slate-900">
            <span className="mb-1 block">State</span>
            <input type="text" value={state} maxLength={24} placeholder="FL" autoComplete="off"
              onChange={e => { setState(e.currentTarget.value); setFeedback(undefined); }}
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900" />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={buttonClass} disabled={!cityLink} onClick={() => void copy('City link', cityLink)}>
            <Copy size={16} aria-hidden="true" /> Copy City Link
          </button>
          <button type="button" className={buttonClass} disabled={!referralLink} onClick={() => void copy('Referral link', referralLink)}>
            <Copy size={16} aria-hidden="true" /> Copy Referral Link
          </button>
        </div>
        {!cityLink && <p className="mt-2 text-xs text-slate-700">Enter a city and state to make a local link.</p>}
      </div>

      <h3 className="mt-5 font-bold text-slate-950">Share This</h3>
      <p className="mt-1 text-sm text-slate-700">Download a card and include your tracked link in the caption.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {cards.map(card => (
          <article key={card.file} className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 p-3">
            <img src={'/share/' + card.file} alt={card.alt} width={96} height={96} loading="lazy" className="h-20 w-20 shrink-0 rounded-lg object-cover sm:h-24 sm:w-24" />
            <div className="min-w-0">
              <h4 className="text-sm font-bold text-slate-950">{card.title}</h4>
              <a href={'/share/' + card.file} download={card.file} aria-label={`Download ${card.title} PNG`}
                className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-amber-900 underline">
                <Download size={15} aria-hidden="true" /> Download PNG
              </a>
            </div>
          </article>
        ))}
      </div>

      <div className="mt-4">
        <button type="button" className={buttonClass} disabled={!post} onClick={() => void copy('Sample post', post)}>
          <Copy size={16} aria-hidden="true" /> Copy Sample Post
        </button>
        <p className="mt-2 text-xs leading-5 text-slate-600">The post includes your city link when a city is set, plus a referral disclosure. Share only where promotions are allowed.</p>
      </div>
      <p role="status" className="mt-2 text-sm font-semibold text-slate-800">
        {feedback && (feedback.copied ? `${feedback.label} copied.` : 'Automatic copy is unavailable. Select the text below to copy it.')}
      </p>
      {feedback && !feedback.copied && <textarea readOnly aria-label={feedback.label} value={feedback.value}
        className="mt-2 w-full rounded-lg border border-slate-300 p-2 text-sm text-slate-900"
        rows={feedback.label === 'Sample post' ? 5 : 2} onFocus={event => event.currentTarget.select()} />}
    </section>
  );
}
