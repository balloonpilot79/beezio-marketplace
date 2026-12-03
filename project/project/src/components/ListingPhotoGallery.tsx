import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function ListingPhotoGallery({ photos, title }: { photos: string[]; title: string }) {
  const [index, setIndex] = useState(0);
  if (!photos.length) return null;
  const current = Math.min(index, photos.length - 1);
  const step = (direction: number) => setIndex((current + direction + photos.length) % photos.length);
  return <section aria-label="Listing photos" className="bz-panel overflow-hidden"
    onKeyDown={event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      step(event.key === 'ArrowLeft' ? -1 : 1);
    }}>
    <div className="relative bg-slate-100">
      <img key={photos[current]} src={photos[current]} alt={title + ' photo ' + (current + 1)} decoding="async"
        className="aspect-[4/3] max-h-[32rem] w-full object-contain" />
      {photos.length > 1 && <>
        <button type="button" aria-label="Previous photo" onClick={() => step(-1)}
          className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white p-3 text-slate-950 shadow">
          <ChevronLeft size={22} aria-hidden="true" />
        </button>
        <button type="button" aria-label="Next photo" onClick={() => step(1)}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white p-3 text-slate-950 shadow">
          <ChevronRight size={22} aria-hidden="true" />
        </button>
        <p className="absolute bottom-2 right-2 rounded-full bg-slate-950 px-3 py-1 text-sm text-white" aria-live="polite">
          {current + 1} of {photos.length}
        </p>
      </>}
    </div>
    {photos.length > 1 && <div className="flex gap-2 overflow-x-auto p-3" aria-label="Photo thumbnails">
      {photos.map((photo, position) => <button key={photo + position} type="button" aria-label={'Show photo ' + (position + 1)}
        aria-pressed={position === current}
        onClick={event => { setIndex(position); event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }}
        className="h-16 w-20 shrink-0 overflow-hidden rounded-lg border-2 border-slate-200 aria-pressed:border-amber-500">
        <img src={photo} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
      </button>)}
    </div>}
  </section>;
}
