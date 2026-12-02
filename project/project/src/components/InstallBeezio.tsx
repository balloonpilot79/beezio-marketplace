import { useEffect, useState } from 'react';

type InstallPrompt = Event & { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> };
type InstallWindow = Window & { beezioInstallPrompt?: InstallPrompt };

export default function InstallBeezio() {
  const browser = typeof window === 'undefined' ? undefined : window as InstallWindow;
  const [prompt, setPrompt] = useState(browser?.beezioInstallPrompt);
  const [showInstructions, setShowInstructions] = useState(false);
  const [installed, setInstalled] = useState(() =>
    Boolean(browser?.matchMedia?.('(display-mode: standalone)').matches ||
      (browser?.navigator as (Navigator & { standalone?: boolean }) | undefined)?.standalone),
  );
  const device = browser?.navigator;
  const appleMobile = device && (/iPhone|iPad|iPod/.test(device.userAgent) ||
    (device.platform === 'MacIntel' && device.maxTouchPoints > 1));

  useEffect(() => {
    const ready = (event: Event) => setPrompt(event as InstallPrompt);
    const complete = () => setInstalled(true);
    browser?.addEventListener('beforeinstallprompt', ready);
    browser?.addEventListener('appinstalled', complete);
    return () => {
      browser?.removeEventListener('beforeinstallprompt', ready);
      browser?.removeEventListener('appinstalled', complete);
    };
  }, [browser]);

  if (!browser || installed || (!prompt && !appleMobile && !showInstructions)) return null;
  return <div className="px-4 pb-3 text-center">
    <button type="button" className="min-h-11 px-3 text-sm font-semibold text-white underline"
      aria-expanded={showInstructions}
      onClick={async () => {
        if (!prompt) {
          setShowInstructions(value => !value);
          return;
        }
        browser.beezioInstallPrompt = undefined;
        setPrompt(undefined);
        try {
          if ((await prompt.prompt()).outcome === 'accepted') setInstalled(true);
        } catch {
          setShowInstructions(true);
        }
      }}>Install Beezio</button>
    {showInstructions && <p className="mt-2 text-sm text-white">
      {appleMobile
        ? 'In Safari, tap Share, then Add to Home Screen.'
        : 'Open your browser menu and choose Install Beezio or Add to Home Screen.'}
    </p>}
  </div>;
}
