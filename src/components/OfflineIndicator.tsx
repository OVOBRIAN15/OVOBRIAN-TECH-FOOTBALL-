import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[68px] md:bottom-4 left-3 right-3 sm:left-4 sm:right-auto max-w-sm z-50 flex items-center gap-2 rounded-xl bg-[#DDAA18] border border-[#080808] px-3 py-2 text-xs font-extrabold text-[#080808] shadow-xl"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Offline Mode · Opening cached matches & app data</span>
    </div>
  );
}
