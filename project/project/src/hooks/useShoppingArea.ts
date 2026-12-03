import { readDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';

const SHOPPING_AREA_KEY = 'beezio:shopping-area:v1';

function readSavedArea(storage: "localStorage" | "sessionStorage"): DirectoryLocation | null {
  try {
    const raw = window[storage].getItem(SHOPPING_AREA_KEY);
    return raw ? readDirectoryLocation(new URLSearchParams(JSON.parse(raw))) : null;
  } catch {
    return null;
  }
}

export function saveShoppingArea(area: DirectoryLocation) {
  try { localStorage.setItem(SHOPPING_AREA_KEY, JSON.stringify(area)); } catch { /* Storage may be disabled. */ }
}

export function browseShoppingArea(area: DirectoryLocation) {
  try { sessionStorage.setItem(SHOPPING_AREA_KEY, JSON.stringify(area)); } catch { /* Storage may be disabled. */ }
}

export function useShoppingArea(params: URLSearchParams, profile?: Parameters<typeof readDirectoryLocation>[1]) {
  const explicit = params.has('state') || params.has('city') || params.has('zip');
  return explicit ? readDirectoryLocation(params, profile) : readSavedArea("sessionStorage") || readSavedArea("localStorage") || readDirectoryLocation(params, profile);
}
