import { useMemo, useState } from 'react';
import { Check, Copy, MessageCircle } from 'lucide-react';
import { useAppAuth } from '../context/AppAuthContext';
import type { FootballMatch } from '../types/football';
import {
  buildDailyTipsBroadcastText,
  buildWhatsAppUrl,
} from '../utils/whatsappMessaging';

interface WhatsAppBroadcastBarProps {
  title: string;
  matches: FootballMatch[];
  isVipRoom: boolean;
}

export function WhatsAppBroadcastBar({
  title,
  matches,
  isVipRoom,
}: WhatsAppBroadcastBarProps) {
  const { isAdmin } = useAppAuth();
  const [copied, setCopied] = useState(false);

  const broadcastText = useMemo(
    () => buildDailyTipsBroadcastText({ title, matches, isVipRoom, maxPicks: 8 }),
    [title, matches, isVipRoom],
  );

  // Admin broadcast control — prevents accidental clutter and protects VIP picks
  if (!isAdmin || matches.length === 0) return null;

  const waUrl = buildWhatsAppUrl(null, broadcastText);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(broadcastText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="bg-[#080808] border border-[#25D366]/65 rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-white w-full min-w-0 overflow-hidden">
      <div className="flex-1 min-w-[180px]">
        <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#25D366]">
          Admin · WhatsApp Broadcast
        </p>
        <p className="text-[11px] text-white/75 leading-snug">
          Share up to 8 picks from <span className="font-bold text-white">{title}</span> in one tap.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="flex-1 sm:flex-none justify-center min-h-[36px] px-3 py-1.5 rounded-xl bg-[#292929] border border-white/20 text-white text-[11px] font-extrabold uppercase inline-flex items-center gap-1.5 cursor-pointer hover:border-[#25D366] whitespace-nowrap"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#25D366] shrink-0" />
              <span className="text-[#25D366]">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>Copy Post</span>
            </>
          )}
        </button>

        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 sm:flex-none justify-center min-h-[36px] px-3 py-1.5 rounded-xl bg-[#25D366] text-[#080808] text-[11px] font-extrabold uppercase inline-flex items-center gap-1.5 hover:brightness-110 whitespace-nowrap"
        >
          <MessageCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Open WhatsApp</span>
        </a>
      </div>
    </div>
  );
}
