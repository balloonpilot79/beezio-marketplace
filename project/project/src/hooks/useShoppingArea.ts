import { useEffect, useState } from 'react';
import { readDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';

const SHOPPING_AREA_KEY = 'beezio:shopping-area:v1';

function readSavedArea(): DirectoryLocation | null {
  try {
    const raw = localStorage.getItem(SHOPPING_AREA_KEY);
    return raw ? readDirectoryLocation(new URLSearchParams(JSON.parse(raw))) : null;
  } catch {
    return null;
  }
}

export function saveShoppingArea(area: DirectoryLocation) {
  try { localStorage.setItem(SHOPPING_AREA_KEY, JSON.stringify(area)); } catch { /* Storage may be disabled. */ }
}

export function useShoppingArea(params: URLSearchParams, profile?: Parameters<typeof readDirectoryLocation>[1], waiting = false) {
  const explicit = params.has('state') || params.has('city') || params.has('zip');
  const [preferred] = useState(readSavedArea);
  const saved = explicit ? readDirectoryLocation(params, profile) : preferred || readDirectoryLocation(params, profile);
  const [estimated, setEstimated] = useState<DirectoryLocation | null>(null);
  const estimateArea = !waiting && !saved && !explicit;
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
