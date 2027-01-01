import {clearLegacySignupPassword} from './utils/signupDraft';
import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { captureInitialStorePreview } from './lib/initialStorePreview';
import AppErrorBoundary from './components/AppErrorBoundary';
import { finishBootRecovery } from './lib/bootRecoveryUrl';

clearLegacySignupPassword();

// Beezio rebuild boot marker. Changing this forces a fresh production bundle.
const BEEZIO_REBUILD_BOOT_VERSION = '2026-09-10-1';
if (typeof window !== 'undefined') {
  (window as any).__beezioRebuildBootVersion = BEEZIO_REBUILD_BOOT_VERSION;
}

// Service workers are intentionally disabled for the rebuild unless explicitly enabled.
if (typeof window !== 'undefined' && 'serviceWorker' in navigator && import.meta.env.VITE_ENABLE_SW !== 'true') {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    registrations.forEach(registration => {
      const workers = [registration.active, registration.waiting, registration.installing];
      if (!workers.some(worker => worker?.scriptURL.endsWith('/beezio-push.js'))) {
        void registration.unregister().catch(() => {});
      }
    });
  }).catch(() => {});
}

const root = document.getElementById('root');
if (!root) throw new Error('Beezio root element was not found');

function startApp() {
  captureInitialStorePreview();
  (window as any).__beezioBooted = true;
  finishBootRecovery(window);
  createRoot(root!).render(
    <StrictMode>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </StrictMode>
  );
}

// Let the inline HTML paint immediately. Replace it when the app styles are ready.
const startupStyles = document.querySelector<HTMLLinkElement>('[data-beezio-startup-styles]');
if (startupStyles?.media === 'print' && startupStyles.dataset.failed !== 'true') {
  const ready = () => {
    startupStyles.removeEventListener('load', ready);
    startupStyles.removeEventListener('error', ready);
    startApp();
  };
  startupStyles.addEventListener('load', ready);
  startupStyles.addEventListener('error', ready);
} else {
  startApp();
}
