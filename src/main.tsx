import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// On static hosts without custom COOP/COEP headers (e.g. GitHub Pages), register the
// client-side COI service worker once so SharedArrayBuffer (MT-JIT) becomes available.
if (
  typeof window !== 'undefined' &&
  !window.crossOriginIsolated &&
  window.isSecureContext &&
  'serviceWorker' in navigator
) {
  const swUrl = `${import.meta.env.BASE_URL}coi-serviceworker.js`;
  navigator.serviceWorker
    .register(swUrl)
    .then((reg) => {
      if (reg.active && !navigator.serviceWorker.controller && !sessionStorage.getItem('wings2_coi_reloaded')) {
        sessionStorage.setItem('wings2_coi_reloaded', '1');
        window.location.reload();
      } else if (reg.installing) {
        reg.installing.addEventListener('statechange', () => {
          if (reg.active && !window.crossOriginIsolated && !sessionStorage.getItem('wings2_coi_reloaded')) {
            sessionStorage.setItem('wings2_coi_reloaded', '1');
            window.location.reload();
          }
        });
      }
    })
    .catch(() => {
      // Fallback: app automatically runs in ST-JIT mode without SharedArrayBuffer
    });
}

createRoot(document.getElementById('root')!).render(<App />);
