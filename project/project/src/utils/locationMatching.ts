import { normalizeUsState } from '../../shared/usStates';

export { normalizeUsState };

export const extractUsStateFromLocation = (value: unknown): string => {
  const raw = String(value || '').trim();
  if (!raw) return '';

  const segments = raw
    .split(',')
    .map((segment) => segment.trim())
    .filter(Boolean);

  for (let index = segments.length - 1; index >= 0; index -= 1) {
    const normalized = normalizeUsState(segments[index]);
    if (normalized) return normalized;
  }

  const words = raw.split(/\s+/).filter(Boolean);
  for (let index = words.length - 1; index >= 0; index -= 1) {
    const normalized = normalizeUsState(words[index]);
    if (normalized) return normalized;
  }

  return '';
};

export const normalizeUsStateList = (values: unknown): string[] => {
  if (!Array.isArray(values)) return [];
  return Array.from(
    new Set(
      values
        .map((value) => normalizeUsState(value))
        .filter(Boolean)
    )
  );
};

export const matchesStatesServed = (viewerState: unknown, statesServed: unknown): boolean => {
  const targetState = normalizeUsState(viewerState);
  const normalizedStates = normalizeUsStateList(statesServed);
  if (!targetState || normalizedStates.length === 0) return false;
  return normalizedStates.includes(targetState);
};
