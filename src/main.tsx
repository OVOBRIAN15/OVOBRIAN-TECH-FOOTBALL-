import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AppAuthProvider } from './context/AppAuthContext.tsx';
import { AppPublicConfigProvider } from './context/AppPublicConfigContext.tsx';
import { BetSlipProvider } from './context/BetSlipContext.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <AppAuthProvider>
      <AppPublicConfigProvider>
        <BetSlipProvider>
          <App />
        </BetSlipProvider>
      </AppPublicConfigProvider>
    </AppAuthProvider>
  </ErrorBoundary>,
);
