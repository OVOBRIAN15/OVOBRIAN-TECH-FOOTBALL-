import { X } from 'lucide-react';
import { useGoalAlerts } from '../context/GoalAlertContext';
import type { PageRoute } from '../types/football';

interface GoalAlertToastProps {
  onNavigate: (route: PageRoute) => void;
}

export function GoalAlertToast({ onNavigate }: GoalAlertToastProps) {
  const { activeGoalToast, dismissGoalToast } = useGoalAlerts();
  if (!activeGoalToast) return null;

  const isVarCancelled = activeGoalToast.isVarUpdate;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`fixed top-16 sm:top-20 left-1/2 -translate-x-1/2 z-[65] w-[calc(100%-1.5rem)] max-w-sm rounded-2xl border-2 p-4 shadow-2xl bg-[#0c0c0c] ${
        isVarCancelled ? 'border-amber-400' : 'border-[#42B874]'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-2 flex-1">
          <p
            className={`text-sm font-extrabold tracking-wide ${
              isVarCancelled ? 'text-amber-300' : 'text-[#42B874]'
            }`}
          >
            {activeGoalToast.title}
          </p>

          <p className="text-base font-extrabold text-white tracking-wide leading-tight tabular-nums">
            {activeGoalToast.homeShort.toUpperCase()} {activeGoalToast.homeScore}–
            {activeGoalToast.awayScore} {activeGoalToast.awayShort.toUpperCase()}
          </p>

          <div className="text-xs text-white/85 leading-relaxed space-y-0.5 pt-0.5">
            {isVarCancelled ? (
              <p>Previous goal overturned by VAR</p>
            ) : (
              <p>
                Scorer: <strong className="text-white">{activeGoalToast.scorer}</strong>
              </p>
            )}
            <p>
              Match minute: <strong className="text-[#DDAA18]">{activeGoalToast.minute}</strong>
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              dismissGoalToast();
              onNavigate('live-tracker');
            }}
            className="text-[11px] font-extrabold uppercase text-[#DDAA18] hover:underline cursor-pointer pt-0.5"
          >
            Open Live Tracker →
          </button>
        </div>

        <button
          type="button"
          onClick={dismissGoalToast}
          aria-label="Dismiss goal notification"
          className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-white/60 hover:text-white cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
