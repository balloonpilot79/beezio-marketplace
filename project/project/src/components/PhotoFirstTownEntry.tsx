import { useState, type ReactNode } from 'react';
import { townCardPhoto } from '../utils/townCardPhoto';

export default function PhotoFirstTownEntry({ photos, fallback, children }: {
  photos: Array<string | null | undefined>;
  fallback: ReactNode;
  children: (photo: string, onError: () => void) => ReactNode;
}) {
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  const photo = townCardPhoto(...photos.filter(value => !broken.has(value?.trim() || '')));
  return photo ? children(photo, () => setBroken(previous => new Set(previous).add(photo))) : fallback;
}
