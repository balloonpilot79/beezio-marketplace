import { directoryDistanceMiles, loadDirectoryCoordinates, readDirectoryLocation } from './directoryLocation';

export function loadApproximateShoppingArea(signal: AbortSignal) {
  return fetch('/.netlify/functions/shopping-area', { signal }).then(async response => {
    if (!response.ok) return null;
    const area = await response.json();
    return area ? readDirectoryLocation(new URLSearchParams(area)) : null;
  });
}

export async function resolveShoppingArea(value: string) {
  const input = value.trim();
  if (/^\d{5}(?:-\d{4})?$/.test(input)) {
    const zip = input.slice(0, 5);
    const response = await fetch('https://api.zippopotam.us/us/' + zip, { signal: AbortSignal.timeout(6000) });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error('ZIP lookup unavailable');
    const place = (await response.json()).places?.[0];
    if (!place?.['place name'] || !place?.['state abbreviation']) return null;
    return readDirectoryLocation(new URLSearchParams({
      city: place['place name'], state: place['state abbreviation'], zip,
    }));
  }
  const [city, state, extra] = input.split(',').map(part => part.trim());
  return city && state && extra === undefined
    ? readDirectoryLocation(new URLSearchParams({ city, state }))
    : null;
}

export async function getDeviceShoppingArea() {
  if (!navigator.geolocation) return null;
  const { coords } = await new Promise<GeolocationPosition>((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(resolve, reject, { maximumAge: 60000, timeout: 8000 }));
  const coordinates = await loadDirectoryCoordinates();
  let nearestZip = '';
  let nearestDistance = 50;
  for (const [zip, point] of coordinates) {
    const distance = directoryDistanceMiles([coords.latitude, coords.longitude], point);
    if (distance < nearestDistance) {
      nearestZip = zip;
      nearestDistance = distance;
    }
  }
  return nearestZip ? resolveShoppingArea(nearestZip) : null;
}
