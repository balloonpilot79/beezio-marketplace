import { useEffect, useState } from 'react';
import { loadDirectoryCoordinates, type ZipCoordinates } from '../utils/directoryLocation';

export function useDirectoryCoordinates(enabled: boolean) {
  const [coordinates, setCoordinates] = useState<ZipCoordinates | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    loadDirectoryCoordinates().then(data => {
      if (active) setCoordinates(data);
    }).catch(() => {
      // Local city and state matching can still work without ZIP coordinates.
    });
    return () => { active = false; };
  }, [enabled]);
  return enabled ? coordinates : null;
}
