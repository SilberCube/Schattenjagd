import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import '@fontsource/im-fell-english/latin-400.css';
import '@fontsource/im-fell-english/latin-400-italic.css';
import '@fontsource/special-elite/latin-400.css';
import './styles.css';
import { applyUiVariant, loadUiVariant } from './ui/uiVariant';

// Gestaltungsvariante gleich setzen, damit nichts umspringt
applyUiVariant(loadUiVariant());

// Offline-Fähigkeit: nur im fertigen Build (im Entwicklungsserver würde der Cache stören).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Ohne HTTPS (z. B. per WLAN-IP) gibt es keinen Service Worker – das Spiel läuft trotzdem.
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
