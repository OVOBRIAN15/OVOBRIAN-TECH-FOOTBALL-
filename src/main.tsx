import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AppAuthProvider } from './context/AppAuthContext.tsx';
import { AppPublicConfigProvider } from './context/AppPublicConfigContext.tsx';
import { BetSlipProvider } from './context/BetSlipContext.tsx';
import { LanguageProvider } from './context/LanguageContext.tsx';
import { ThemeProvider } from './context/ThemeContext.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <ThemeProvider>
      <LanguageProvider>
        <AppAuthProvider>
          <AppPublicConfigProvider>
            <BetSlipProvider>
              <App />
            </BetSlipProvider>
          </AppPublicConfigProvider>
        </AppAuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  </ErrorBoundary>,
);
