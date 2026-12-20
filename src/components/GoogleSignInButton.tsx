interface GoogleSignInButtonProps {
  onClick: () => void;
  busy?: boolean;
  label?: string;
  compact?: boolean;
  subtext?: string;
}

export function GoogleMarkIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}

export function GoogleSignInButton({
  onClick,
  busy = false,
  label = 'Continue with Google',
  compact = false,
  subtext,
}: GoogleSignInButtonProps) {
  return (
    <div className="space-y-1.5">
      <button
        type="button"
        disabled={busy}
        onClick={onClick}
        className={`w-full ${
          compact ? 'min-h-[42px] px-3.5 py-2 text-xs' : 'min-h-[48px] px-4 py-2.5 text-sm'
        } rounded-full bg-white border border-[#DADCE0] text-[#1F1F1F] font-semibold shadow-sm flex items-center justify-center gap-3 hover:bg-[#F8F9FA] hover:shadow active:scale-[0.99] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4285F4] cursor-pointer disabled:opacity-65`}
      >
        <GoogleMarkIcon className={compact ? 'w-4 h-4 shrink-0' : 'w-5 h-5 shrink-0'} />
        <span className="tracking-[0.01em] font-semibold">
          {busy ? 'Connecting to Google...' : label}
        </span>
      </button>
      {subtext ? (
        <p className="text-[11px] text-white/60 text-center">{subtext}</p>
      ) : null}
    </div>
  );
}
