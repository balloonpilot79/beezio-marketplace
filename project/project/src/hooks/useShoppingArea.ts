import { useEffect, useState } from 'react';
import { readDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';

export function useShoppingArea(params: URLSearchParams, profile?: Parameters<typeof readDirectoryLocation>[1], waiting = false) {
  const saved = readDirectoryLocation(params, profile);
  const [estimated, setEstimated] = useState<DirectoryLocation | null>(null);
  const estimateArea = !waiting && !saved && !params.has('state') && !params.has('city') && !params.has('zip');
  useEffect(() => {
    if (!estimateArea) return;
    const controller = new AbortController();
    fetch('/api/public/shopper-area', { signal: controller.signal }).then(async response => {
      if (!response.ok) return;
      const { area } = await response.json();
      if (area && !controller.signal.aborted) setEstimated(readDirectoryLocation(new URLSearchParams(area)));
    }).catch(() => { /* National browse remains available. */ });
    return () => controller.abort();
  }, [estimateArea]);
  return saved || (estimateArea ? estimated : null);
}
