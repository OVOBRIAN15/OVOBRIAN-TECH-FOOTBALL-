import { useState } from 'react';
import { Shield } from 'lucide-react';

interface TeamLogoProps {
  src?: string;
  alt: string;
  sizeClass?: string;
}

export function TeamLogo({ src, alt, sizeClass = 'w-9 h-9' }: TeamLogoProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${sizeClass} rounded-xl bg-[#080808] border border-[#DDAA18]/50 flex items-center justify-center shrink-0`}
        aria-hidden="true"
      >
        <Shield className="w-4 h-4 text-[#DDAA18]" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} object-contain shrink-0`}
    />
  );
}
