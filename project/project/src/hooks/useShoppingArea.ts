import { useState } from 'react';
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

export function useShoppingArea(params: URLSearchParams, profile?: Parameters<typeof readDirectoryLocation>[1]) {
  const explicit = params.has('state') || params.has('city') || params.has('zip');
  const [preferred] = useState(readSavedArea);
  return explicit ? readDirectoryLocation(params, profile) : preferred || readDirectoryLocation(params, profile);
}
