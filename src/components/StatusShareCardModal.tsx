import { useEffect, useState } from 'react';
import { Check, Copy, Download, Share2, X } from 'lucide-react';
import {
  downloadCanvasPng,
  shareStatusCardNative,
  type StatusCardBundle,
} from '../utils/statusShareCards';

interface StatusShareCardModalProps {
  bundle: StatusCardBundle | null;
  onClose: () => void;
}

export function StatusShareCardModal({ bundle, onClose }: StatusShareCardModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!bundle) {
      setPreviewUrl('');
      setStatusMsg(null);
      setCopied(false);
      return;
    }
    try {
      setPreviewUrl(bundle.canvas.toDataURL('image/png'));
    } catch {
      setPreviewUrl('');
    }
  }, [bundle]);

  if (!bundle) return null;

  const handleShare = async () => {
    setSharing(true);
    setStatusMsg(null);
    try {
      const res = await shareStatusCardNative(bundle);
      if (res === 'shared') {
        setStatusMsg('Shared!');
      } else if (res === 'downloaded') {
        setStatusMsg('PNG downloaded & caption copied — ready to upload to WhatsApp Status or Telegram.');
      }
    } finally {
      setSharing(false);
    }
  };

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(bundle.caption);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setStatusMsg('Could not copy caption.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Share Status Card"
    >
      <div className="fixed inset-0 bg-black/80 backdrop-blur-xs" onClick={onClose} />

      <div className="relative z-10 w-full max-w-sm bg-[#121212] border-2 border-[#DDAA18] rounded-2xl p-4 shadow-2xl space-y-3 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#DDAA18] truncate">
              WhatsApp Status &amp; Telegram Card
            </p>
            <p className="text-[11px] text-white/65 truncate">{bundle.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share card preview"
            className="min-w-[34px] min-h-[34px] rounded-xl flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {previewUrl ? (
          <div className="mx-auto w-full max-w-[260px] rounded-2xl overflow-hidden border border-[#DDAA18]/40 bg-[#080808] shadow-xl">
            <img
              src={previewUrl}
              alt={bundle.title}
              className="w-full h-auto block"
            />
          </div>
        ) : null}

        {statusMsg ? (
          <p className="text-[11px] font-semibold text-[#42B874] bg-[#080808] border border-[#42B874]/45 rounded-xl px-3 py-2 text-center">
            {statusMsg}
          </p>
        ) : null}

        <div className="space-y-2">
          <button
            type="button"
            disabled={sharing}
            onClick={() => void handleShare()}
            className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#25D366] text-[#080808] font-extrabold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer hover:brightness-110 disabled:opacity-60"
          >
            <Share2 className="w-4 h-4" />
            <span>{sharing ? 'Preparing...' : 'Share to Status / Telegram'}</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => downloadCanvasPng(bundle.canvas, bundle.filename)}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-[#DDAA18] text-[#080808] font-extrabold text-[11px] uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-110"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Save PNG</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyCaption()}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-[#292929] border border-white/20 text-white font-extrabold text-[11px] uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer hover:border-[#DDAA18]"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#42B874]" />
                  <span className="text-[#42B874]">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Caption</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
