import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Link2, MessageCircle, Share2, Trophy, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { formatShareBetText, renderWinningTicketPngDataUrl } from '../lib/ticketShare';
import type { BetRecord } from '../types/viebet';

interface ShareTicketModalProps {
  bet: BetRecord | null;
  initialMode?: 'bet' | 'winning';
  onClose: () => void;
}

export const ShareTicketModal: React.FC<ShareTicketModalProps> = ({
  bet,
  initialMode = 'bet',
  onClose,
}) => {
  const { t } = useLanguage();
  const [mode, setMode] = useState<'bet' | 'winning'>(initialMode);
  const [bookingCode, setBookingCode] = useState<string>('');
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [pngUrl, setPngUrl] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const codeCacheRef = useRef<Record<string, string>>({});

  const isWon = bet?.status === 'won';

  useEffect(() => {
    setMode(initialMode === 'winning' && isWon ? 'winning' : 'bet');
    setShareNote(null);
    setCopiedType(null);
  }, [initialMode, isWon, bet?.id]);

  // Auto-generate a real loadable booking code for the shared bet's selections
  useEffect(() => {
    if (!bet) {
      setBookingCode('');
      return;
    }
    const cached = codeCacheRef.current[bet.id];
    if (cached) {
      setBookingCode(cached);
      return;
    }
    let cancelled = false;
    setBookingCode('');

    const createCode = async () => {
      try {
        const res = await fetch('/api/booking-codes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ selections: bet.selections.slice(0, 20) }),
        });
        const data = await res.json();
        if (!cancelled && res.ok && data.booking?.code) {
          codeCacheRef.current[bet.id] = data.booking.code;
          setBookingCode(data.booking.code);
          return;
        }
      } catch {
        // fallback below
      }
      if (!cancelled) {
        const fallback = `VB${bet.id.replace(/[^A-Z0-9]/gi, '').slice(-6).toUpperCase()}`;
        setBookingCode(fallback);
      }
    };

    void createCode();
    return () => {
      cancelled = true;
    };
  }, [bet]);

  useEffect(() => {
    if (!bet || !isWon) {
      setPngUrl(null);
      return;
    }
    try {
      setPngUrl(renderWinningTicketPngDataUrl(bet));
    } catch {
      setPngUrl(null);
    }
  }, [bet, isWon]);

  const shareUrl = useMemo(() => {
    if (!bet || typeof window === 'undefined') return 'https://viebet.app';
    const params = bookingCode
      ? new URLSearchParams({ code: bookingCode })
      : new URLSearchParams({ ticket: bet.id });
    return `${window.location.origin}/?${params.toString()}`;
  }, [bet, bookingCode]);

  const shareText = useMemo(() => {
    if (!bet) return '';
    const base = formatShareBetText(bet);
    return bookingCode ? `${base}\nBooking Code: ${bookingCode}\n${shareUrl}` : `${base}\n${shareUrl}`;
  }, [bet, bookingCode, shareUrl]);

  if (!bet) return null;

  const handleCopyBookingCode = async () => {
    if (!bookingCode) return;
    try {
      await navigator.clipboard.writeText(bookingCode);
      setCopiedType('code');
      setShareNote(t(`Booking code ${bookingCode} copied!`, `Namba ya kuhifadhi ${bookingCode} imenakiliwa!`));
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      setShareNote(t('Unable to copy automatically.', 'Haikuweza kunakili moja kwa moja.'));
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedType('link');
      setShareNote(t('Betslip link copied!', 'Kiungo cha betslip kimenakiliwa!'));
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      setShareNote(t('Unable to copy link.', 'Imeshindwa kunakili kiungo.'));
    }
  };

  const handleSaveImage = () => {
    if (!pngUrl) return;
    const link = document.createElement('a');
    link.href = pngUrl;
    link.download = `viebet-win-${bet.id}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShareNote(t('Winning ticket PNG saved.', 'Picha ya tiketi ya ushindi imehifadhiwa.'));
  };

  const handleShareImage = async () => {
    if (!pngUrl) return;
    try {
      const res = await fetch(pngUrl);
      const blob = await res.blob();
      const file = new File([blob], `viebet-win-${bet.id}.png`, { type: 'image/png' });
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: `vieBet WIN — ${bet.id}`,
          text: `Won TSh ${Math.round(bet.payout).toLocaleString()} on @viebet! Code: ${bookingCode || bet.id}`,
          files: [file],
        });
        return;
      }
    } catch {
      // fallback
    }
    await handleCopyBookingCode();
  };

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  const xHref = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
    `Check my @viebet betslip (${bet.selections.length} legs · Odds ${bet.totalOdds.toFixed(2)}) — Booking Code: ${bookingCode || bet.id} ${shareUrl}`,
  )}`;
  const facebookHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`;

  return (
    <div
      className="fixed inset-0 z-[135] flex h-[100dvh] w-full flex-col bg-white text-zinc-900 dark:bg-[#1B1F23] dark:text-white"
      role="dialog"
      aria-modal="true"
      aria-label="Share your betslip"
    >
      {/* Full-Screen Header */}
      <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-4 dark:border-white/10 sm:px-6 shrink-0">
        <div className="mx-auto flex w-full max-w-xl items-center justify-between">
          <h3 className="text-lg font-black tracking-tight">
            {mode === 'winning'
              ? t('Share winning ticket', 'Shiriki tiketi ya ushindi')
              : t('Share your betslip', 'Share betslip yako')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-200 text-zinc-700 hover:bg-zinc-300 dark:bg-white/10 dark:text-zinc-200 dark:hover:bg-white/20 cursor-pointer"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto w-full max-w-xl space-y-5">
          {isWon && (
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-100 p-1 dark:bg-[#14171A]">
              <button
                type="button"
                onClick={() => setMode('bet')}
                className={`rounded-lg py-2 text-xs font-black transition cursor-pointer ${
                  mode === 'bet'
                    ? 'bg-white text-zinc-900 shadow-xs dark:bg-[#32383D] dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                {t('Share Betslip', 'Share Betslip')}
              </button>
              <button
                type="button"
                onClick={() => setMode('winning')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-black transition cursor-pointer ${
                  mode === 'winning'
                    ? 'bg-gradient-to-r from-[#9CE800] to-[#F5C542] text-black shadow'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                <Trophy className="h-3.5 w-3.5" />
                <span>{t('Winning PNG', 'Picha ya Ushindi')}</span>
              </button>
            </div>
          )}

          {mode === 'winning' && isWon && pngUrl ? (
            <div className="space-y-4">
              <div className="overflow-hidden rounded-xl border border-[#F5C542]/40 bg-[#0D1012] shadow-lg">
                <img
                  src={pngUrl}
                  alt={`Winning Ticket ${bet.id}`}
                  className="mx-auto max-h-[58dvh] w-auto object-contain"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleSaveImage}
                  className="flex items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-zinc-100 px-4 py-3 text-xs font-black text-zinc-900 hover:bg-zinc-200 dark:border-white/20 dark:bg-[#14171A] dark:text-white dark:hover:bg-white/10 cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>{t('Save Image', 'Hifadhi Picha')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleShareImage}
                  className="flex items-center justify-center gap-2 rounded-xl bg-[#9CE800] px-4 py-3 text-xs font-black text-black hover:brightness-105 cursor-pointer"
                >
                  <Share2 className="h-4 w-4" />
                  <span>{t('Share', 'Shiriki')}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center py-6 text-center">
              <div className="flex items-center justify-center gap-3.5">
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Share on WhatsApp"
                  className="flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-300 bg-transparent text-zinc-900 transition hover:border-[#25D366] hover:text-[#25D366] dark:border-white/25 dark:text-white dark:hover:border-[#9CE800] dark:hover:text-[#9CE800]"
                >
                  <MessageCircle className="h-5 w-5" />
                </a>

                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  aria-label="Copy betslip link"
                  className="flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-300 bg-transparent text-zinc-900 transition hover:border-[#497B00] hover:text-[#497B00] dark:border-white/25 dark:text-white dark:hover:border-[#9CE800] dark:hover:text-[#9CE800] cursor-pointer"
                >
                  {copiedType === 'link' ? <Check className="h-5 w-5 text-[#9CE800]" /> : <Link2 className="h-5 w-5" />}
                </button>

                <a
                  href={xHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Share on X"
                  className="flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-300 bg-transparent text-zinc-900 transition hover:border-zinc-900 dark:border-white/25 dark:text-white dark:hover:border-white"
                >
                  <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden="true">
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                </a>

                <a
                  href={facebookHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Share on Facebook"
                  className="flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-300 bg-transparent text-zinc-900 transition hover:border-[#1877F2] hover:text-[#1877F2] dark:border-white/25 dark:text-white dark:hover:border-[#9CE800] dark:hover:text-[#9CE800]"
                >
                  <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden="true">
                    <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.9.3-1.5 1.6-1.5h1.6V4.9c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1V11H7.7v3h2.6v8h3.2z" />
                  </svg>
                </a>
              </div>

              <div className="mt-8 space-y-2">
                <div className="text-xs font-bold text-zinc-600 dark:text-zinc-300">
                  {t('Booking code:', 'Namba ya kuhifadhi:')}
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopyBookingCode()}
                  className="inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-base font-black tracking-wider text-zinc-900 hover:bg-zinc-100 dark:text-white dark:hover:bg-white/10 cursor-pointer"
                >
                  {copiedType === 'code' ? (
                    <Check className="h-4 w-4 text-[#497B00] dark:text-[#9CE800]" />
                  ) : (
                    <Copy className="h-4 w-4 text-zinc-500 dark:text-zinc-300" />
                  )}
                  <span className="font-mono underline underline-offset-4">
                    {bookingCode || '...'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {shareNote && (
            <p className="mt-2 text-center text-xs font-bold text-[#497B00] dark:text-[#9CE800]">
              {shareNote}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
