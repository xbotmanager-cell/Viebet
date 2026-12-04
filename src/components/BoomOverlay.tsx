import React, { useEffect, useRef, useState } from 'react';
import { Award, CheckCircle2, Coins, Gift, Share2, Sparkles, Trophy, X } from 'lucide-react';
import { useCelebration } from '../context/CelebrationContext';
import type { BetRecord } from '../types/viebet';

interface BoomOverlayProps {
  onOpenShareWin?: (bet: BetRecord) => void;
}

export const BoomOverlay: React.FC<BoomOverlayProps> = ({ onOpenShareWin }) => {
  const { activeCelebration, dismissCelebration } = useCelebration();
  const [displayAmount, setDisplayAmount] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const isGrandBoom =
    activeCelebration?.kind === 'bet_won' || activeCelebration?.kind === 'jackpot_won';

  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Smooth count-up animation for grand wins
  useEffect(() => {
    if (!activeCelebration?.amount || !isGrandBoom) {
      setDisplayAmount(activeCelebration?.amount ?? 0);
      return;
    }
    const target = activeCelebration.amount;
    if (reducedMotion) {
      setDisplayAmount(target);
      return;
    }
    const start = performance.now();
    const duration = 950;
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayAmount(Math.round(target * eased));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [activeCelebration?.id, activeCelebration?.amount, isGrandBoom, reducedMotion]);

  // Subtle GPU-friendly green & gold confetti burst for grand WIN events
  useEffect(() => {
    if (!isGrandBoom || !activeCelebration || reducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = (canvas.width = window.innerWidth);
    const height = (canvas.height = window.innerHeight);
    const colors = ['#9CE800', '#F5C542', '#FFFFFF', '#497B00', '#34D399'];

    const particles = Array.from({ length: 65 }, (_, i) => {
      const angle = (Math.PI * 2 * i) / 65 + (Math.random() - 0.5) * 0.3;
      const speed = 4 + Math.random() * 9;
      return {
        x: width / 2,
        y: height * 0.42,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 3.5,
        size: 4 + Math.random() * 5,
        color: colors[i % colors.length],
        rot: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 0.25,
        life: 1,
      };
    });

    let raf = 0;
    const frame = () => {
      ctx.clearRect(0, 0, width, height);
      let alive = 0;
      for (const p of particles) {
        if (p.life <= 0) continue;
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.24;
        p.vx *= 0.985;
        p.rot += p.vRot;
        p.life -= 0.014;
        if (p.life > 0) {
          alive++;
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.life);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
          ctx.restore();
        }
      }
      if (alive > 0) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [activeCelebration?.id, isGrandBoom, reducedMotion]);

  if (!activeCelebration) return null;

  if (isGrandBoom) {
    return (
      <div
        className="fixed inset-0 z-[155] flex h-[100dvh] w-full flex-col items-center justify-center bg-[#0D1012] p-6 text-center text-white"
        role="dialog"
        aria-modal="true"
        aria-label="Winning celebration"
      >
        {!reducedMotion && (
          <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 h-full w-full" />
        )}
        <div className="pointer-events-none absolute top-1/4 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-[#9CE800]/15 blur-3xl" />
        <button
          type="button"
          onClick={dismissCelebration}
          className="absolute right-5 top-5 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-zinc-300 hover:bg-white/20 hover:text-white cursor-pointer"
          aria-label="Close celebration"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="relative z-10 w-full max-w-md space-y-5">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl border border-[#F5C542]/60 bg-gradient-to-br from-[#9CE800] to-[#F5C542] text-black shadow-lg">
            <Trophy className="h-10 w-10" />
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-md bg-[#F5C542]/15 px-3 py-1 text-xs font-black uppercase tracking-[0.22em] text-[#F5C542]">
            <Sparkles className="h-3.5 w-3.5" />
            {activeCelebration.kind === 'jackpot_won' ? 'JACKPOT WIN' : 'BOOM · WIN CONFIRMED'}
          </div>

          <h2 className="text-3xl font-black tracking-tight text-white">
            {activeCelebration.title}
          </h2>
          {activeCelebration.subtitle && (
            <p className="text-sm text-zinc-300">{activeCelebration.subtitle}</p>
          )}

          {typeof activeCelebration.amount === 'number' && activeCelebration.amount > 0 && (
            <div className="rounded-xl border border-[#9CE800]/40 bg-[#171B1E] px-5 py-5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Payout Credited
              </div>
              <div className="mt-1 font-mono text-4xl font-black text-[#9CE800]">
                +TSh {displayAmount.toLocaleString()}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
            {activeCelebration.bet?.status === 'won' && onOpenShareWin && (
              <button
                type="button"
                onClick={() => {
                  const wonBet = activeCelebration.bet!;
                  dismissCelebration();
                  onOpenShareWin(wonBet);
                }}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#9CE800] to-[#F5C542] px-4 py-3.5 text-sm font-black text-black shadow hover:brightness-105 cursor-pointer"
              >
                <Share2 className="h-4 w-4" />
                Share Winning Ticket
              </button>
            )}
            <button
              type="button"
              onClick={dismissCelebration}
              className="flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3.5 text-sm font-bold text-white hover:bg-zinc-800 cursor-pointer"
            >
              Continue
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Compact animated toast for Bet Placed, Deposit Completed, Cash Out Completed, Bonus Received
  const iconMap: Record<string, React.ReactNode> = {
    bet_placed: <CheckCircle2 className="h-5 w-5 text-[#9CE800]" />,
    deposit_completed: <Coins className="h-5 w-5 text-[#9CE800]" />,
    cashout_completed: <Award className="h-5 w-5 text-[#F5C542]" />,
    bonus_received: <Gift className="h-5 w-5 text-[#F5C542]" />,
  };

  return (
    <div
      className="pointer-events-none fixed left-1/2 top-16 z-[115] w-[calc(100%-2rem)] max-w-md -translate-x-1/2"
      role="status"
      aria-live="polite"
    >
      <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-[#9CE800]/50 bg-[#0D1012]/95 px-4 py-3 text-white shadow-2xl backdrop-blur-md">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#252A2D]">
          {iconMap[activeCelebration.kind] ?? <Sparkles className="h-5 w-5 text-[#9CE800]" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-black text-white">{activeCelebration.title}</div>
          {activeCelebration.subtitle && (
            <div className="truncate text-xs text-zinc-400">{activeCelebration.subtitle}</div>
          )}
        </div>
        {typeof activeCelebration.amount === 'number' && activeCelebration.amount > 0 && (
          <div className="shrink-0 font-mono text-sm font-black text-[#9CE800]">
            TSh {activeCelebration.amount.toLocaleString()}
          </div>
        )}
        <button
          type="button"
          onClick={dismissCelebration}
          className="shrink-0 rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
          aria-label="Dismiss notification"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
