import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';

export function LoadingState({ label = 'Loading live football data...' }: { label?: string }) {
  return (
    <div className="space-y-3" role="status" aria-live="polite">
      <div className="flex items-center justify-center gap-2.5 py-2 text-[#DDAA18] text-xs font-bold tracking-wide uppercase">
        <RefreshCw className="w-4 h-4 animate-spin" />
        <span>{label}</span>
      </div>
      {[0, 1, 2].map((idx) => (
        <div
          key={idx}
          className="bg-[#292929] border border-[#DDAA18]/30 rounded-2xl p-4 animate-pulse space-y-3"
        >
          <div className="flex items-center justify-between">
            <div className="h-3 w-28 bg-white/10 rounded" />
            <div className="h-3 w-16 bg-[#DDAA18]/25 rounded" />
          </div>
          <div className="grid grid-cols-3 gap-3 items-center">
            <div className="h-5 bg-white/10 rounded" />
            <div className="h-7 w-14 mx-auto bg-[#DDAA18]/20 rounded-lg" />
            <div className="h-5 bg-white/10 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
}: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-[#292929] border-[1.5px] border-[#DDAA18]/60 rounded-2xl p-6 text-center space-y-3">
      <div className="w-12 h-12 mx-auto rounded-2xl bg-[#DDAA18] flex items-center justify-center">
        <Inbox className="w-6 h-6 text-[#080808]" />
      </div>
      <h3 className="text-[#DDAA18] font-bold text-base">{title}</h3>
      <p className="text-white/75 text-sm max-w-md mx-auto leading-relaxed">{message}</p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="inline-flex items-center justify-center min-h-[44px] px-5 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase tracking-wider cursor-pointer hover:brightness-110 transition"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-6 text-center space-y-3"
    >
      <div className="w-12 h-12 mx-auto rounded-2xl bg-[#DDAA18] flex items-center justify-center">
        <AlertTriangle className="w-6 h-6 text-[#080808]" />
      </div>
      <h3 className="text-[#DDAA18] font-bold text-base">Unable to Load Football Data</h3>
      <p className="text-white/80 text-sm max-w-md mx-auto leading-relaxed">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase tracking-wider cursor-pointer hover:brightness-110 transition"
      >
        <RefreshCw className="w-4 h-4" />
        <span>Try Again</span>
      </button>
    </div>
  );
}
