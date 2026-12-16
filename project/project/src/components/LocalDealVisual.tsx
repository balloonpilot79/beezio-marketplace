import { Gift, Tag, Utensils } from 'lucide-react';
import type { ReactNode } from 'react';
import { reviewedDealPhoto } from '../utils/reviewedDealPhoto';
import PhotoFirstTownEntry from './PhotoFirstTownEntry';
import ActivityShareButton from './ActivityShareButton';
import './localDealVisual.css';

export function LocalDealIllustration({ label, kind }: { label: string; kind?: string }) {
  const gifts = /gift/i.test(kind ?? '');
  const food = /food|restaurant/i.test(kind ?? '');
  const Icon = gifts ? Gift : food ? Utensils : Tag;
  return <div className={`bz-deal-art ${gifts ? 'bz-deal-art-gift' : food ? 'bz-deal-art-food' : ''}`} aria-hidden="true">
    <Icon size={35} /><b>{label || 'Local offer'}</b><small>Beezio offer graphic</small>
  </div>;
}

export function DealCardVisual({ photo, label, kind, href, title }: {
  photo: ReturnType<typeof reviewedDealPhoto>; label: string; kind?: string; href: string; title: string;
}) {
  const link = (child: ReactNode) => <a className="bz-deal-image-link" href={href} target="_blank" rel="noreferrer" aria-label={title}>{child}</a>;
  return <PhotoFirstTownEntry photos={[photo?.url]} fallback={link(<LocalDealIllustration label={label} kind={kind} />)}>
    {(source, onError) => <figure className="bz-deal-photo">
      {link(<img src={source} alt={photo?.alt || ''} width={640} height={360} loading="lazy" decoding="async" onError={onError} />)}
      {photo?.source && <figcaption><a href={photo.source} rel="noreferrer">Photo: {photo.credit}</a>
        {photo.license && <> · <a href={photo.license} rel="noreferrer">{photo.licenseLabel || 'License'}</a></>}</figcaption>}
    </figure>}
  </PhotoFirstTownEntry>;
}

export type ReviewedTownDeal = {id: string; merchant: string; offer: string; sub: string; terms: string; url: string; art?: string; kind?: string; image?: string};

export function ReviewedLocalDealCard({ offer, sharePath }: { offer: ReviewedTownDeal; sharePath: string }) {
  const title = `${offer.merchant}: ${offer.offer}`;
  return <article className="bz-panel bz-deal-card">
    <DealCardVisual photo={reviewedDealPhoto(offer)} label={offer.art || 'Local offer'} kind={offer.kind} href={offer.url} title={title} />
    <div className="p-4">
      <p className="text-sm font-semibold text-slate-700">{offer.merchant}</p>
      <h3 className="text-lg font-bold">{offer.offer}</h3>
      <p className="mt-1 text-sm font-medium">{offer.sub}</p>
      <p className="my-2 text-sm text-slate-600">{offer.terms}</p>
      <div className="flex flex-wrap items-center gap-3">
        <a className="bz-text-link inline-flex min-h-11 items-center" href={offer.url} target="_blank" rel="noreferrer">See business offer</a>
        <ActivityShareButton compact path={sharePath} title={title} />
      </div>
    </div>
  </article>;
}
