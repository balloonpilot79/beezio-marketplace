import { useEffect, useState } from 'react';
import { readDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import { loadApproximateShoppingArea } from '../utils/homeShoppingArea';
import { useShoppingArea } from './useShoppingArea';

// An estimate is a browsing hint, never a saved choice. URL, session, saved
// preference, and signed-in profile retain their established precedence.
export function useResolvedShoppingArea(
  params: URLSearchParams,
  profile?: Parameters<typeof readDirectoryLocation>[1],
  enabled = true,
) {
  const selected = useShoppingArea(params, profile);
  const [estimate, setEstimate] = useState<DirectoryLocation | null>(null);
  const needsEstimate = enabled && !selected;
  const [estimateSettled,setEstimateSettled]=useState(false);
  useEffect(() => {
    if (!needsEstimate) return;
    const controller = new AbortController();
    setEstimateSettled(false);
    const timer = setTimeout(() => { controller.abort(); setEstimateSettled(true); }, 3500);
    void loadApproximateShoppingArea(controller.signal)
      .then(result => { if (!controller.signal.aborted) setEstimate(result); })
      .catch(() => { /* Local choices are always available without a geo signal. */ })
      .finally(() => { clearTimeout(timer); if(!controller.signal.aborted)setEstimateSettled(true); });
    return () => { clearTimeout(timer); controller.abort(); };
  }, [needsEstimate]);
  return { area: selected || (enabled ? estimate : null), approximate: enabled && !selected && Boolean(estimate), estimatePending:needsEstimate&&!estimateSettled };
}
