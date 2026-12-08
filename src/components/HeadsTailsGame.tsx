import { useCallback, useEffect, useRef, useState } from 'react';
import { Coins, Repeat, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { casinoSfx, isCasinoSoundMuted, setCasinoSoundMuted } from '../lib/casinoAudio';
import type { CoinFlipBetRecord } from '../types/viebet';

export function HeadsTailsGame({
  onOpenWallet,
}: {
  onOpenWallet: (tab?: 'deposit' | 'withdraw') => void;
}) {
  const {
    firebaseUser,
    privateInfo,
    coinFlips,
    isBettingPausedByBalance,
    balancePauseReason,
    signInWithGoogle,
    playCoinFlip,
  } = useAuth();

  const [choice, setChoice] = useState<'heads' | 'tails'>('heads');
  const [stake, setStake] = useState('1000');
  const [autoBet, setAutoBet] = useState(false);
  const [muted, setMuted] = useState(() => isCasinoSoundMuted());

  const [flipping, setFlipping] = useState(false);
  const [coinAngle, setCoinAngle] = useState(0);
  const [coinLiftPx, setCoinLiftPx] = useState(0);
  const [impactTick, setImpactTick] = useState(0);
  const [lastResult, setLastResult] = useState<CoinFlipBetRecord | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const autoBetRef = useRef(autoBet);
  const busyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  useEffect(() => {
    autoBetRef.current = autoBet;
    if (!autoBet && timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [autoBet]);

  const availBalance =
    (privateInfo?.cashBalance ?? 0) +
    (privateInfo?.bonusBalance ?? 0) +
    (privateInfo?.giftBalance ?? 0);

  const cleanStake = Math.round(Number(stake) || 0);
  const potentialPayout = Math.round(cleanStake * 1.96);

  const animateTossArc = useCallback(
    (startAngle: number, targetAngle: number, durationMs: number) =>
      new Promise<void>((resolve) => {
        const startTime = performance.now();
        const step = (now: number) => {
          if (!mountedRef.current) {
            resolve();
            return;
          }
          const t = Math.min(1, (now - startTime) / durationMs);
          // Smooth cubic ease-out for spin rotation
          const easeOut = 1 - Math.pow(1 - t, 3);
          setCoinAngle(startAngle + (targetAngle - startAngle) * easeOut);
          // True parabolic vertical toss trajectory: rises 86px then lands with slight table bounce
          let lift = Math.sin(t * Math.PI) * 84;
          if (t > 0.88) {
            const b = (t - 0.88) / 0.12;
            lift += Math.sin(b * Math.PI) * 9;
          }
          setCoinLiftPx(lift);

          if (t < 1) {
            rafRef.current = requestAnimationFrame(step);
          } else {
            setCoinLiftPx(0);
            resolve();
          }
        };
        rafRef.current = requestAnimationFrame(step);
      }),
    [],
  );

  const triggerFlip = useCallback(async () => {
    if (busyRef.current) return;
    setErrMsg(null);

    if (!firebaseUser) {
      setAutoBet(false);
      await signInWithGoogle();
      return;
    }
    if (!privateInfo) return;
    if (cleanStake < 100 || cleanStake > 2_000_000) {
      setErrMsg('Stake must be between 100 and 2,000,000 TZS.');
      setAutoBet(false);
      return;
    }
    if (availBalance < cleanStake) {
      setErrMsg('Insufficient wallet balance.');
      setAutoBet(false);
      return;
    }

    busyRef.current = true;
    setFlipping(true);
    setLastResult(null);
    casinoSfx.flip();

    const startBase = Math.floor(coinAngle / 360) * 360;
    try {
      const record = await playCoinFlip({
        choice,
        stake: cleanStake,
      });

      const targetOffset = record.outcome === 'heads' ? 0 : 180;
      const targetAngle = startBase + 1440 + targetOffset;
      await animateTossArc(coinAngle, targetAngle, 880);

      if (!mountedRef.current) return;
      setImpactTick((n) => n + 1);
      setLastResult(record);
      if (record.won) casinoSfx.win();
      else casinoSfx.tick();

      setFlipping(false);
      busyRef.current = false;

      if (autoBetRef.current) {
        timerRef.current = setTimeout(() => {
          if (mountedRef.current && autoBetRef.current) {
            void triggerFlip();
          }
        }, 950);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setCoinLiftPx(0);
      setFlipping(false);
      busyRef.current = false;
      setAutoBet(false);
      setErrMsg(err instanceof Error ? err.message : 'Coin flip failed.');
    }
  }, [animateTossArc, availBalance, choice, cleanStake, coinAngle, firebaseUser, playCoinFlip, privateInfo, signInWithGoogle]);

  const recentStreak = coinFlips.slice(0, 14);
  const headsWins = coinFlips.filter((c) => c.outcome === 'heads').length;
  const tailsWins = coinFlips.filter((c) => c.outcome === 'tails').length;
  const shadowScale = Math.max(0.55, 1 - coinLiftPx / 180);

  return (
    <div className="space-y-4">
      {/* Recent Heads / Tails Streak Ribbon */}
      <div className="p-2.5 rounded-lg bg-[#252A2D] text-white flex items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-2 overflow-x-auto">
          <span className="text-xs font-extrabold text-[#9CE800] shrink-0 px-2">Flip Streak</span>
          {recentStreak.length > 0 ? (
            recentStreak.map((item) => (
              <span
                key={item.id}
                className={`w-7 h-7 rounded-full text-[11px] font-extrabold shrink-0 flex items-center justify-center border ${
                  item.outcome === 'heads'
                    ? 'bg-amber-400 text-[#1B2023] border-amber-200'
                    : 'bg-[#353B3F] text-[#9CE800] border-[#9CE800]/50'
                }`}
              >
                {item.outcome === 'heads' ? 'H' : 'T'}
              </span>
            ))
          ) : (
            <span className="text-xs text-slate-400">No flips recorded yet — pick Heads or Tails below.</span>
          )}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {coinFlips.length > 0 && (
            <div className="hidden sm:flex items-center gap-3 text-[11px] font-mono-num text-slate-300">
              <span>H: {headsWins}</span>
              <span>T: {tailsWins}</span>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              const next = !muted;
              setCasinoSoundMuted(next);
              setMuted(next);
            }}
            aria-label={muted ? 'Unmute game sound' : 'Mute game sound'}
            className="p-1.5 rounded bg-white/10 hover:bg-white/20 text-slate-200 cursor-pointer"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5 text-[#9CE800]" />}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Controls Panel */}
        <div className="lg:col-span-4 bg-white border border-[#E2E5DF] rounded-lg p-4 space-y-3.5 shadow-xs">
          <div className="flex items-center justify-between pb-2 border-b border-[#E2E5DF]">
            <div>
              <h2 className="font-display text-xl font-extrabold text-[#252A2D]">Heads &amp; Tails</h2>
              <p className="text-[11px] text-[#6F7679]">3D Physics Coin Toss · 1.96x Payout</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-[#E9F9C4] border border-[#9CE800] text-[#1B2023] text-xs font-extrabold font-mono-num">
              1.96x
            </span>
          </div>

          {privateInfo && (
            <div className="px-3 py-2 rounded bg-[#F4F5F0] border border-[#E2E5DF] flex items-center justify-between text-xs">
              <span className="font-bold text-[#6F7679]">Wallet Balance</span>
              <span className="font-mono-num font-extrabold text-[#252A2D]">
                {availBalance.toLocaleString()} TZS
              </span>
            </div>
          )}

          {/* Side Picker */}
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-[#252A2D]">Choose Coin Side</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={flipping}
                onClick={() => setChoice('heads')}
                className={`py-3 px-3 rounded-lg border text-left transition-all cursor-pointer ${
                  choice === 'heads'
                    ? 'bg-amber-400/20 border-amber-500 text-[#1B2023] ring-2 ring-amber-400/40'
                    : 'bg-[#F4F5F0] border-[#D4D8D2] text-[#6F7679] hover:border-[#252A2D]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold text-[#252A2D]">HEADS</span>
                  <span className="w-6 h-6 rounded-full bg-amber-400 text-[#1B2023] text-xs font-extrabold flex items-center justify-center">
                    H
                  </span>
                </div>
                <div className="text-[11px] font-mono-num text-[#6F7679] mt-0.5">Pays 1.96x</div>
              </button>

              <button
                type="button"
                disabled={flipping}
                onClick={() => setChoice('tails')}
                className={`py-3 px-3 rounded-lg border text-left transition-all cursor-pointer ${
                  choice === 'tails'
                    ? 'bg-[#E9F9C4] border-[#497B00] text-[#1B2023] ring-2 ring-[#9CE800]/50'
                    : 'bg-[#F4F5F0] border-[#D4D8D2] text-[#6F7679] hover:border-[#252A2D]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold text-[#252A2D]">TAILS</span>
                  <span className="w-6 h-6 rounded-full bg-[#252A2D] text-[#9CE800] text-xs font-extrabold flex items-center justify-center">
                    T
                  </span>
                </div>
                <div className="text-[11px] font-mono-num text-[#6F7679] mt-0.5">Pays 1.96x</div>
              </button>
            </div>
          </div>

          {/* Stake Controls */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#252A2D]">Stake (TZS)</span>
              <button
                type="button"
                onClick={() => onOpenWallet('deposit')}
                className="text-[#497B00] hover:underline font-bold cursor-pointer"
              >
                Deposit
              </button>
            </div>
            <div className="flex gap-1.5">
              <input
                type="number"
                min={100}
                max={2000000}
                value={stake}
                onChange={(e) => setStake(e.target.value)}
                className="flex-1 px-3 py-2 rounded bg-[#F4F5F0] border border-[#D4D8D2] text-sm font-bold text-[#252A2D] font-mono-num focus:outline-none focus:border-[#252A2D]"
              />
              <button
                type="button"
                onClick={() => setStake(String(Math.max(100, Math.round(cleanStake / 2))))}
                className="px-2.5 rounded bg-[#F4F5F0] border border-[#D4D8D2] hover:border-[#252A2D] text-xs font-bold text-[#252A2D] cursor-pointer"
              >
                ½
              </button>
              <button
                type="button"
                onClick={() => setStake(String(Math.min(2000000, Math.max(100, cleanStake * 2))))}
                className="px-2.5 rounded bg-[#F4F5F0] border border-[#D4D8D2] hover:border-[#252A2D] text-xs font-bold text-[#252A2D] cursor-pointer"
              >
                2x
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[500, 1000, 5000, 20000].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setStake(String(c))}
                  className="py-1.5 rounded bg-[#F4F5F0] border border-[#D4D8D2] hover:border-[#252A2D] text-xs font-mono-num font-bold text-[#252A2D] cursor-pointer"
                >
                  {c.toLocaleString()}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between p-3 rounded bg-[#F4F5F0] border border-[#E2E5DF] cursor-pointer">
            <div className="flex items-center gap-2">
              <Repeat className={`w-4 h-4 ${autoBet ? 'text-[#497B00]' : 'text-[#6F7679]'}`} />
              <div>
                <div className="text-xs font-bold text-[#252A2D]">Auto Bet Mode</div>
                <div className="text-[10px] text-[#6F7679]">Repeats flip until stopped</div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={autoBet}
              onChange={(e) => setAutoBet(e.target.checked)}
              className="w-4 h-4 rounded border-[#D4D8D2] accent-[#497B00]"
            />
          </label>

          {isBettingPausedByBalance && (
            <div className="rounded-lg border border-amber-400/60 bg-amber-500/15 p-3 space-y-2 text-xs">
              <div className="font-extrabold text-amber-900 dark:text-amber-300">
                Betting Paused — Balance Limit Reached
              </div>
              <p className="text-[11px] text-amber-950/90 dark:text-amber-100">
                {balancePauseReason}
              </p>
              <button
                type="button"
                onClick={() => onOpenWallet('withdraw')}
                className="w-full rounded bg-[#9CE800] py-2 text-[11px] font-black uppercase text-[#1B2023] cursor-pointer"
              >
                Withdraw to Resume Betting
              </button>
            </div>
          )}

          {errMsg && (
            <div className="px-3 py-2 rounded text-xs font-semibold bg-rose-50 border border-rose-200 text-rose-700">
              {errMsg}
            </div>
          )}

          <button
            type="button"
            disabled={(flipping && !autoBet) || isBettingPausedByBalance}
            onClick={() => {
              if (autoBet) {
                setAutoBet(false);
              } else {
                void triggerFlip();
              }
            }}
            className={`w-full py-3.5 rounded text-sm font-extrabold transition-colors cursor-pointer disabled:opacity-55 ${
              autoBet
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-[#9CE800] hover:bg-[#ADFA0D] disabled:opacity-60 text-[#1B2023]'
            }`}
          >
            {!firebaseUser
              ? 'Login to Play Heads & Tails'
              : isBettingPausedByBalance
                ? 'Betting Paused — Withdraw to Resume'
                : autoBet
                  ? 'STOP AUTO FLIP'
                  : flipping
                    ? 'Tossing Coin...'
                    : `FLIP FOR ${potentialPayout.toLocaleString()} TZS`}
          </button>
        </div>

        {/* Right Stage + Flip History */}
        <div className="lg:col-span-8 space-y-4">
          <div className="relative rounded-lg overflow-hidden border border-[#252A2D] bg-[#161B1D] h-[350px] sm:h-[390px] shadow-sm flex flex-col items-center justify-center p-6">
            <img
              src="/src/assets/images/heads_tails_cover_1796369391837.jpg"
              alt="VieBet Heads and Tails casino table"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-30"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0D1012] via-[#14191C]/70 to-[#0D1012]/50" />

            {/* Subtle felt table spotlight */}
            <div className="pointer-events-none absolute inset-x-10 bottom-12 h-24 rounded-full bg-[#9CE800]/10 blur-2xl" />

            {/* Top HUD */}
            <div className="relative z-10 w-full flex items-center justify-between text-xs mb-auto">
              <span className="px-2.5 py-1 rounded bg-black/50 border border-white/10 text-slate-200 font-semibold">
                Pick: <strong className="text-[#9CE800] uppercase">{choice}</strong>
              </span>
              <span className="px-2.5 py-1 rounded bg-black/50 border border-white/10 text-slate-200 font-mono-num">
                Win Return: <strong className="text-[#9CE800]">{potentialPayout.toLocaleString()} TZS</strong>
              </span>
            </div>

            {/* 3D Physics Arc Toss Stage */}
            <div className="relative z-10 my-auto flex flex-col items-center">
              {/* Landing shockwave ring */}
              <AnimatePresence>
                {impactTick > 0 && lastResult?.won && (
                  <motion.div
                    key={impactTick}
                    initial={{ scale: 0.4, opacity: 0.9 }}
                    animate={{ scale: 2.2, opacity: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.65, ease: 'easeOut' }}
                    className="pointer-events-none absolute top-1/2 -translate-y-1/2 h-36 w-36 rounded-full border-4 border-[#9CE800]"
                  />
                )}
              </AnimatePresence>

              <div
                style={{
                  perspective: '900px',
                  transform: `translateY(${-coinLiftPx}px) scale(${1 + coinLiftPx / 420})`,
                }}
                className="relative"
              >
                <div
                  style={{
                    transform: `rotateY(${coinAngle}deg) rotateX(${Math.sin((coinLiftPx / 84) * Math.PI) * 18}deg)`,
                    transformStyle: 'preserve-3d',
                  }}
                  className="relative w-36 h-36 sm:w-40 sm:h-40"
                >
                  {/* Front: HEADS */}
                  <div
                    style={{ backfaceVisibility: 'hidden' }}
                    className="absolute inset-0 rounded-full bg-gradient-to-br from-amber-200 via-amber-400 to-amber-600 border-4 border-amber-100 shadow-[0_0_40px_rgba(251,191,36,0.5)] flex flex-col items-center justify-center text-[#1B2023]"
                  >
                    <Coins className="w-8 h-8 mb-1 opacity-85" />
                    <span className="font-display text-2xl font-black tracking-wider">HEADS</span>
                    <span className="text-[10px] font-mono-num font-extrabold uppercase tracking-widest opacity-80">
                      1.96x
                    </span>
                  </div>

                  {/* Back: TAILS */}
                  <div
                    style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
                    className="absolute inset-0 rounded-full bg-gradient-to-br from-[#2B3337] via-[#1B2023] to-[#111517] border-4 border-[#9CE800] shadow-[0_0_40px_rgba(156,232,0,0.4)] flex flex-col items-center justify-center text-[#9CE800]"
                  >
                    <Sparkles className="w-8 h-8 mb-1" />
                    <span className="font-display text-2xl font-black tracking-wider">TAILS</span>
                    <span className="text-[10px] font-mono-num font-extrabold uppercase tracking-widest text-slate-300">
                      1.96x
                    </span>
                  </div>
                </div>
              </div>

              {/* Dynamic Ground Shadow */}
              <div
                style={{
                  transform: `scaleX(${shadowScale}) scaleY(${shadowScale * 0.7})`,
                  opacity: shadowScale * 0.65,
                }}
                className="mt-3 h-3 w-32 rounded-full bg-black blur-xs"
              />

              {/* Outcome Readout */}
              <div className="mt-4 h-10 flex items-center justify-center">
                {flipping ? (
                  <span className="text-xs font-extrabold uppercase tracking-widest text-[#9CE800]">
                    Tossing in Mid-Air...
                  </span>
                ) : lastResult ? (
                  <motion.div
                    initial={{ scale: 0.85, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    className={`px-4 py-1.5 rounded-md border text-xs font-extrabold font-mono-num ${
                      lastResult.won
                        ? 'bg-[#9CE800] border-[#ADFA0D] text-[#1B2023] shadow-lg shadow-[#9CE800]/30'
                        : 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                    }`}
                  >
                    {lastResult.won
                      ? `${lastResult.outcome.toUpperCase()} WON · +${lastResult.payout.toLocaleString()} TZS`
                      : `LANDED ${lastResult.outcome.toUpperCase()} · MISSED`}
                  </motion.div>
                ) : (
                  <span className="text-xs text-slate-300">Select Heads or Tails and tap Flip</span>
                )}
              </div>
            </div>
          </div>

          {/* Flip History */}
          <div className="p-4 rounded-lg bg-white border border-[#E2E5DF] space-y-2.5 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold text-[#252A2D] uppercase tracking-wide">
                Your Coin Flip History ({coinFlips.length})
              </h3>
            </div>
            {coinFlips.length > 0 ? (
              <div className="space-y-1.5 max-h-56 overflow-y-auto text-xs">
                {coinFlips.slice(0, 20).map((cf) => (
                  <div
                    key={cf.id}
                    className="w-full flex items-center justify-between py-2 px-3 rounded bg-[#F4F5F0] text-left"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`w-6 h-6 rounded-full text-[11px] font-extrabold flex items-center justify-center ${
                          cf.outcome === 'heads'
                            ? 'bg-amber-400 text-[#1B2023]'
                            : 'bg-[#252A2D] text-[#9CE800]'
                        }`}
                      >
                        {cf.outcome === 'heads' ? 'H' : 'T'}
                      </span>
                      <div>
                        <div className="font-bold text-[#252A2D]">
                          Picked <span className="uppercase">{cf.choice}</span> · Landed{' '}
                          <span className="uppercase">{cf.outcome}</span>
                        </div>
                        <div className="text-[10px] font-mono-num text-[#6F7679]">
                          Stake: {cf.stake.toLocaleString()} TZS
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono-num">
                      <div className={cf.won ? 'text-[#497B00] font-extrabold' : 'text-rose-600 font-bold'}>
                        {cf.won ? `+${cf.payout.toLocaleString()} TZS` : 'Lost'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#6F7679] py-4">No flips yet — choose Heads or Tails to start playing.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
