import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AppAuthProvider } from './context/AppAuthContext.tsx';
import { AppPublicConfigProvider } from './context/AppPublicConfigContext.tsx';
import { BetSlipProvider } from './context/BetSlipContext.tsx';
import { GoalAlertProvider } from './context/GoalAlertContext.tsx';
import { LanguageProvider } from './context/LanguageContext.tsx';
import { ThemeProvider } from './context/ThemeContext.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    registerSW({ immediate: true });
  } else {
    // Clean up any stale dev service worker/caches so mobile WebViews never crash or stall on old modules.
    void navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        for (const reg of registrations) {
          void reg.unregister();
        }
      })
      .catch(() => {});
    if ('caches' in window) {
      void window.caches
        .keys()
        .then((keys) => {
          for (const key of keys) {
            if (key.includes('workbox') || key.includes('ovobrian-pages')) {
              void window.caches.delete(key);
            }
          }
        })
        .catch(() => {});
    }
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <ThemeProvider>
      <LanguageProvider>
        <AppAuthProvider>
          <GoalAlertProvider>
            <AppPublicConfigProvider>
              <BetSlipProvider>
                <App />
              </BetSlipProvider>
            </AppPublicConfigProvider>
          </GoalAlertProvider>
        </AppAuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  </ErrorBoundary>,
);
