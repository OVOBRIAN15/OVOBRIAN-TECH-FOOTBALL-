import { CloudUpload, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { useAppAuth } from '../context/AppAuthContext';

export function GuestMigrationModal() {
  const {
    user,
    migrationPromptOpen,
    migrationSummary,
    migrating,
    migrateGuestData,
    dismissMigrationPrompt,
  } = useAppAuth();
  const [error, setError] = useState<string | null>(null);

  if (!user || !migrationPromptOpen || !migrationSummary.hasAnyData) {
    return null;
  }

  const handleMigrate = async (overwriteCloudPrefs: boolean) => {
    setError(null);
    try {
      await migrateGuestData(overwriteCloudPrefs);
    } catch (err: any) {
      setError(err?.message || 'Unable to migrate local data right now.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="migration-modal-title"
    >
      <div className="max-w-md w-full bg-[#292929] border-[1.5px] border-[#DDAA18] rounded-2xl p-5 space-y-4 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#DDAA18] flex items-center justify-center shrink-0">
            <CloudUpload className="w-6 h-6 text-[#080808]" />
          </div>
          <div>
            <h2
              id="migration-modal-title"
              className="text-[#DDAA18] font-extrabold text-base"
            >
              Migrate Local Guest Data?
            </h2>
            <p className="text-white/70 text-xs">
              We found local data saved on this device before sign-in.
            </p>
          </div>
        </div>

        <div className="bg-[#080808] border border-[#DDAA18]/40 rounded-xl p-3.5 space-y-1.5 text-xs text-white/85">
          {migrationSummary.hasCustomPrefs ? (
            <p>• Saved league & club preferences</p>
          ) : null}
          {migrationSummary.conversationsCount > 0 ? (
            <p>• {migrationSummary.conversationsCount} assistant conversation(s)</p>
          ) : null}
          {migrationSummary.feedbackCount > 0 ? (
            <p>• {migrationSummary.feedbackCount} submitted comment / feedback record(s)</p>
          ) : null}
          <p className="text-[#DDAA18] pt-1 font-semibold">
            Existing cloud account data will never be silently overwritten.
          </p>
        </div>

        {error ? (
          <div className="bg-red-950/60 border border-red-500/60 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="space-y-2">
          <button
            type="button"
            disabled={migrating}
            onClick={() => handleMigrate(false)}
            className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-xs uppercase tracking-wider hover:brightness-110 transition cursor-pointer disabled:opacity-60"
          >
            {migrating ? 'Migrating...' : 'Merge Into Account (Keep Cloud Prefs)'}
          </button>

          <button
            type="button"
            disabled={migrating}
            onClick={() => handleMigrate(true)}
            className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#080808] border border-[#DDAA18]/70 text-[#DDAA18] font-bold text-xs uppercase tracking-wider hover:bg-[#1a1a1a] transition cursor-pointer disabled:opacity-60"
          >
            Migrate & Replace Preferences
          </button>

          <button
            type="button"
            disabled={migrating}
            onClick={dismissMigrationPrompt}
            className="w-full min-h-[40px] px-4 py-1.5 rounded-xl text-white/70 hover:text-white text-xs font-semibold cursor-pointer"
          >
            Keep Separate (Do Not Migrate Now)
          </button>
        </div>
      </div>
    </div>
  );
}
