import { MAX_LISTING_PHOTOS } from '../../shared/classifiedListings';

async function samplePhoto(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    throw new Error('Choose JPEG, PNG, WebP or GIF photos under 5 MB.');
  }
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 640 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The browser couldn’t read this image.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', .68);
  } finally {
    image.close();
  }
}

export default function SampleListingPhotos({ photos, setPhotos, busy, setBusy, announce }: {
  photos: string[]; setPhotos: React.Dispatch<React.SetStateAction<string[]>>;
  busy: boolean; setBusy: (busy: boolean) => void; announce: (message: string) => void;
}) {
  return <fieldset className="space-y-2">
    <legend className="text-sm font-bold">Listing photos</legend>
    <p className="text-sm text-slate-600">{photos.length} of {MAX_LISTING_PHOTOS} photos. The first photo is the cover image.</p>
    <div className="flex flex-wrap gap-2">
      {photos.map((photo, index) => <div className="space-y-1" key={index}>
        <img src={photo} alt={'Sample listing photo ' + (index + 1)} className="h-16 w-24 rounded object-cover" />
        <button type="button" className="text-xs underline" disabled={busy}
          onClick={() => setPhotos(value => value.filter((_, position) => position !== index))}>Remove photo {index + 1}</button>
      </div>)}
    </div>
    {photos.length < MAX_LISTING_PHOTOS && <label>Upload sample photos
      <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple disabled={busy}
        onChange={async event => {
          const input = event.currentTarget;
          const files = Array.from(input.files || []).slice(0, MAX_LISTING_PHOTOS - photos.length);
          if (!files.length) return;
          setBusy(true);
          try {
            const additions = await Promise.all(files.map(samplePhoto));
            setPhotos(value => [...value, ...additions].slice(0, MAX_LISTING_PHOTOS));
          } catch (error) {
            announce(error instanceof Error ? error.message : 'Couldn’t load those photos.');
          } finally {
            input.value = '';
            setBusy(false);
          }
        }} />
    </label>}
  </fieldset>;
}
