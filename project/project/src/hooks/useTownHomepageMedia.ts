import { useEffect, useState } from 'react';
import { type DirectoryLocation } from '../utils/directoryLocation';
import { readTownHomepageMedia, townCityKey, type TownHomepageMedia } from '../utils/townHomepageMedia';

export function useTownHomepageMedia(location: DirectoryLocation | null) {
  const city = townCityKey(location?.city || '');
  const state = location?.state || '';
  const key = city + ',' + state;
  const [result, setResult] = useState<{ key: string; media: TownHomepageMedia | null }>();
  useEffect(() => {
    if (!city || !state) return;
    const controller = new AbortController();
    readTownHomepageMedia({ city, state, zip: '' }, controller.signal)
      .then(media => { if (!controller.signal.aborted) setResult({ key, media }); })
      .catch(() => { /* The homepage can use its default image. */ });
    return () => controller.abort();
  }, [city, state, key]);
  return result?.key === key ? result.media : null;
}
