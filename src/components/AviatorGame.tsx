import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Info,
  Maximize2,
  Menu,
  MessageCircle,
  Minimize2,
  Minus,
  Plus,
  ShieldCheck,
  Star,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { casinoSfx, isCasinoSoundMuted, setCasinoSoundMuted } from '../lib/casinoAudio';

export interface CrashHistoryItem {
  roundId: number;
  crashPoint: number;
  seed?: string;
  seedHash?: string;
  crashedAt: number;
}

export interface CrashLiveBet {
  betId: string;
  userName: string;
  stake: number;
  slot?: 1 | 2;
  isBot?: boolean;
  autoCashout?: number;
  cashedOutAt?: number;
  payout?: number;
}

export interface CrashTopWin {
  betId: string;
  userName: string;
  stake: number;
  multiplier: number;
  payout: number;
  roundId: number;
  crashPoint: number;
}

export interface CrashServerState {
  roundId: number;
  phase: 'betting' | 'flying' | 'crashed';
  seedHash: string;
  countdownMs: number;
  elapsedMs: number;
  currentMultiplier: number;
  crashPoint?: number;
  revealedSeed?: string;
  bets: CrashLiveBet[];
  previousRound?: {
    roundId: number;
    crashPoint: number;
    seed: string;
    seedHash: string;
    bets: CrashLiveBet[];
  } | null;
  topWins?: CrashTopWin[];
  stats?: {
    totalBets: number;
    cashedOutCount: number;
    activeCount: number;
    totalWagered: number;
    totalWon: number;
  };
  history: CrashHistoryItem[];
}

type SlotId = 1 | 2;

interface ActiveSlotBet {
  betId: string;
  roundId: number;
  stake: number;
}

interface SlotPanelState {
  tab: 'bet' | 'auto';
  stake: string;
  autoBet: boolean;
  useAutoCashout: boolean;
  autoCashout: string;
  queued: boolean;
  activeBet: ActiveSlotBet | null;
  busy: boolean;
  msg: { ok: boolean; text: string } | null;
}

function initialSlotState(defaultStake: string, defaultAuto: string): SlotPanelState {
  return {
    tab: 'bet',
    stake: defaultStake,
    autoBet: false,
    useAutoCashout: false,
    autoCashout: defaultAuto,
    queued: false,
    activeBet: null,
    busy: false,
    msg: null,
  };
}

const AVATAR_PALETTES = [
  ['#0EA5E9', '#0369A1'],
  ['#E11D48', '#881337'],
  ['#8B5CF6', '#4C1D95'],
  ['#10B981', '#065F46'],
  ['#F59E0B', '#92400E'],
  ['#EC4899', '#831843'],
  ['#6366F1', '#312E81'],
];

function PlayerAvatar({ seed, size = 24 }: { seed: string; size?: number }) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const [c1, c2] = AVATAR_PALETTES[hash % AVATAR_PALETTES.length];
  const initial = seed.replace(/[^a-zA-Z0-9]/g, '').slice(0, 1).toUpperCase() || 'V';
  return (
    <span
      style={{
        width: size,
        height: size,
        background: `linear-gradient(135deg, ${c1}, ${c2})`,
      }}
      className="inline-flex items-center justify-center rounded-full text-[10px] font-black text-white border border-white/25 shrink-0 select-none"
    >
      {initial}
    </span>
  );
}

function multToneClass(val: number): string {
  if (val >= 10) return 'text-[#EC4899]';
  if (val >= 2) return 'text-[#A855F7]';
  return 'text-[#38BDF8]';
}

/** Authentic Crimson Aviator Monoplane Canvas Renderer */
function drawCrimsonAviatorPlane(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angleRad: number,
  propPhase: number,
  alpha = 1,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angleRad);
  ctx.globalAlpha = alpha;

  // Engine subtle exhaust glow
  const exhaust = ctx.createLinearGradient(-30, 0, -52, 0);
  exhaust.addColorStop(0, 'rgba(229, 9, 50, 0.55)');
  exhaust.addColorStop(1, 'rgba(229, 9, 50, 0)');
  ctx.fillStyle = exhaust;
  ctx.beginPath();
  ctx.moveTo(-26, -3);
  ctx.lineTo(-52 - Math.sin(propPhase) * 6, 0);
  ctx.lineTo(-26, 3);
  ctx.closePath();
  ctx.fill();

  // Rear vertical tail fin
  ctx.fillStyle = '#B80728';
  ctx.beginPath();
  ctx.moveTo(-24, -2);
  ctx.lineTo(-36, -17);
  ctx.lineTo(-22, -16);
  ctx.lineTo(-14, -2);
  ctx.closePath();
  ctx.fill();

  // Tail white X insignia
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-29, -12);
  ctx.lineTo(-22, -5);
  ctx.moveTo(-22, -12);
  ctx.lineTo(-29, -5);
  ctx.stroke();

  // Upper wing silhouette
  ctx.fillStyle = '#C9082C';
  ctx.beginPath();
  ctx.moveTo(-8, -5);
  ctx.quadraticCurveTo(2, -18, 12, -16);
  ctx.lineTo(14, -4);
  ctx.closePath();
  ctx.fill();

  // Main sleek crimson fuselage
  ctx.fillStyle = '#E50932';
  ctx.beginPath();
  ctx.moveTo(28, 0);
  ctx.quadraticCurveTo(20, -9, -18, -5);
  ctx.lineTo(-30, 1);
  ctx.quadraticCurveTo(-12, 9, 18, 7);
  ctx.closePath();
  ctx.fill();

  // Fuselage highlight stripe
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.moveTo(16, -2);
  ctx.lineTo(-18, -3);
  ctx.lineTo(-20, -1);
  ctx.lineTo(15, 0);
  ctx.closePath();
  ctx.fill();

  // Cockpit windshield cutout
  ctx.fillStyle = '#18181B';
  ctx.beginPath();
  ctx.moveTo(8, -5);
  ctx.quadraticCurveTo(2, -11, -5, -5);
  ctx.closePath();
  ctx.fill();

  // Lower main wing
  ctx.fillStyle = '#9E0622';
  ctx.beginPath();
  ctx.moveTo(8, 3);
  ctx.lineTo(-10, 15);
  ctx.lineTo(-18, 13);
  ctx.lineTo(-2, 3);
  ctx.closePath();
  ctx.fill();

  // Landing strut + wheel
  ctx.strokeStyle = '#D4D4D8';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(6, 6);
  ctx.lineTo(9, 13);
  ctx.stroke();
  ctx.fillStyle = '#18181B';
  ctx.beginPath();
  ctx.arc(9, 14, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Propeller spinner & blurred disc
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(28, 0, 3.2, 0, Math.PI * 2);
  ctx.fill();

  const bladeSpan = 16 * (0.3 + 0.7 * Math.abs(Math.cos(propPhase)));
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(29, -bladeSpan);
  ctx.lineTo(29, bladeSpan);
  ctx.stroke();

  ctx.restore();
}

export function AviatorGame({
  isFavorite,
  onToggleFavorite,
  onCloseGame,
  onOpenWallet,
}: {
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onCloseGame: () => void;
  onOpenWallet: (tab?: 'deposit' | 'withdraw') => void;
}) {
  const {
    firebaseUser,
    account,
    privateInfo,
    crashBets,
    isBettingPausedByBalance,
    balancePauseReason,
    signInWithGoogle,
    placeCrashBet,
    cashoutCrashBet,
    markCrashBetLost,
  } = useAuth();
  const { lang } = useLanguage();

  const [state, setState] = useState<CrashServerState | null>(null);
  const [feedTab, setFeedTab] = useState<'all' | 'previous' | 'top'>('all');
  const [showSlot2, setShowSlot2] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [fairModalRound, setFairModalRound] = useState<CrashHistoryItem | null>(null);
  const [verifySeedInput, setVerifySeedInput] = useState('');
  const [verifyResult, setVerifyResult] = useState<{
    computedHash: string;
    computedCrashPoint: number;
    hashMatches: boolean;
  } | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [muted, setMuted] = useState(() => isCasinoSoundMuted());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [userChats, setUserChats] = useState<
    { id: string; sender: string; text: string; mult?: number }[]
  >([
    { id: 'c1', sender: 'b***0', text: 'Caught 3.06x clean!', mult: 3.06 },
    { id: 'c2', sender: 'a***9', text: 'Next flight going high 🚀' },
  ]);

  const [slots, setSlots] = useState<{ 1: SlotPanelState; 2: SlotPanelState }>({
    1: initialSlotState('1000', '2.00'),
    2: initialSlotState('1000', '3.00'),
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<CrashServerState | null>(null);
  const lastPollAtRef = useRef<number>(performance.now());
  const flyAwayStartRef = useRef<{ roundId: number; startedAt: number; lastX: number; lastY: number } | null>(null);
  const settledBetsRef = useRef<Set<string>>(new Set());
  const autoPlacedRoundRef = useRef<{ 1: number; 2: number }>({ 1: 0, 2: 0 });
  const slotsRef = useRef(slots);
  slotsRef.current = slots;

  const updateSlot = useCallback((slotId: SlotId, patch: Partial<SlotPanelState>) => {
    setSlots((prev) => ({
      ...prev,
      [slotId]: { ...prev[slotId], ...patch },
    }));
  }, []);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/crash/state');
      if (!res.ok) return;
      const data = (await res.json()) as CrashServerState;
      stateRef.current = data;
      lastPollAtRef.current = performance.now();
      setState(data);
    } catch {
      // ignore transient network blip
    }
  }, []);

  useEffect(() => {
    void fetchState();
    const id = setInterval(() => void fetchState(), 110);
    return () => clearInterval(id);
  }, [fetchState]);

  const handlePlaceBet = useCallback(
    async (slotId: SlotId) => {
      const cur = slotsRef.current[slotId];
      updateSlot(slotId, { msg: null });

      if (!firebaseUser) {
        updateSlot(slotId, { autoBet: false, queued: false });
        await signInWithGoogle();
        return;
      }
      const srv = stateRef.current;
      if (!privateInfo || !srv) return;
      if (isBettingPausedByBalance) {
        updateSlot(slotId, {
          autoBet: false,
          queued: false,
          msg: {
            ok: false,
            text:
              balancePauseReason ||
              'Betting paused. Withdraw funds to reduce your balance to or below 100,000,000 TZS to resume (depositing will not unlock).',
          },
        });
        return;
      }

      const cleanStake = Math.round(Number(cur.stake) || 0);
      if (cleanStake < 100 || cleanStake > 2_000_000) {
        updateSlot(slotId, {
          autoBet: false,
          queued: false,
          msg: { ok: false, text: 'Stake must be 100 - 2,000,000 TZS.' },
        });
        return;
      }

      const avail =
        privateInfo.cashBalance + privateInfo.bonusBalance + privateInfo.giftBalance;
      if (avail < cleanStake) {
        updateSlot(slotId, {
          autoBet: false,
          queued: false,
          msg: { ok: false, text: 'Insufficient wallet balance.' },
        });
        return;
      }

      // If mid-flight or crashed, queue for next round cleanly so player can also Cancel before countdown!
      if (srv.phase !== 'betting') {
        updateSlot(slotId, { queued: !cur.queued });
        return;
      }

      const auto = cur.useAutoCashout ? Math.max(1.05, Number(cur.autoCashout) || 2.0) : undefined;
      updateSlot(slotId, { busy: true, queued: false });

      try {
        const betId = await placeCrashBet({
          roundId: srv.roundId,
          seedHash: srv.seedHash,
          stake: cleanStake,
          autoCashout: auto,
        });
        const maskedName = account?.displayName
          ? `${account.displayName.slice(0, 1).toLowerCase()}***${account.displayName.slice(-1).toLowerCase()}`
          : 'You';
        const res = await fetch('/api/crash/bet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            betId,
            userName: maskedName,
            stake: cleanStake,
            slot: slotId,
            autoCashout: auto,
          }),
        });
        if (!res.ok) {
          const d = await res.json();
          throw new Error(d.error || 'Round betting closed.');
        }
        updateSlot(slotId, {
          busy: false,
          queued: false,
          activeBet: {
            betId,
            roundId: srv.roundId,
            stake: cleanStake,
          },
          msg: null,
        });
      } catch (err) {
        updateSlot(slotId, {
          busy: false,
          autoBet: false,
          queued: false,
          msg: { ok: false, text: err instanceof Error ? err.message : 'Bet failed.' },
        });
      }
    },
    [account?.displayName, firebaseUser, placeCrashBet, privateInfo, signInWithGoogle, updateSlot],
  );

  const handleCashout = useCallback(
    async (slotId: SlotId) => {
      const cur = slotsRef.current[slotId];
      if (!cur.activeBet || !stateRef.current) return;
      updateSlot(slotId, { busy: true });
      try {
        const res = await fetch('/api/crash/cashout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ betId: cur.activeBet.betId }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Plane flew away.');
        settledBetsRef.current.add(cur.activeBet.betId);
        await cashoutCrashBet(cur.activeBet.betId, data.multiplier, data.payout);
        casinoSfx.win();
        updateSlot(slotId, {
          busy: false,
          activeBet: null,
          msg: {
            ok: true,
            text: `Cashed out @ ${Number(data.multiplier).toFixed(2)}x (+${Number(data.payout).toLocaleString()} TZS)`,
          },
        });
      } catch (err) {
        updateSlot(slotId, {
          busy: false,
          msg: { ok: false, text: err instanceof Error ? err.message : 'Cashout missed.' },
        });
      }
    },
    [cashoutCrashBet, updateSlot],
  );

  // Sync round settlement, auto-bet & queued bets
  useEffect(() => {
    if (!state) return;

    ([1, 2] as const).forEach((slotId) => {
      const cur = slotsRef.current[slotId];
      const ab = cur.activeBet;

      if (ab) {
        if (ab.roundId !== state.roundId) {
          if (!settledBetsRef.current.has(ab.betId)) {
            settledBetsRef.current.add(ab.betId);
            void markCrashBetLost(ab.betId, 1.0);
          }
          updateSlot(slotId, { activeBet: null });
        } else {
          const myServerBet = state.bets.find((b) => b.betId === ab.betId);
          if (myServerBet?.cashedOutAt && !settledBetsRef.current.has(ab.betId)) {
            settledBetsRef.current.add(ab.betId);
            const payout = myServerBet.payout ?? Math.round(ab.stake * myServerBet.cashedOutAt);
            void cashoutCrashBet(ab.betId, myServerBet.cashedOutAt, payout);
            casinoSfx.win();
            updateSlot(slotId, {
              activeBet: null,
              msg: {
                ok: true,
                text: `Auto cashout @ ${myServerBet.cashedOutAt.toFixed(2)}x (+${payout.toLocaleString()} TZS)`,
              },
            });
          } else if (state.phase === 'crashed' && !settledBetsRef.current.has(ab.betId)) {
            settledBetsRef.current.add(ab.betId);
            void markCrashBetLost(ab.betId, state.crashPoint ?? 1.0);
            updateSlot(slotId, {
              activeBet: null,
              msg: { ok: false, text: `Flew away @ ${(state.crashPoint ?? 1).toFixed(2)}x` },
            });
          }
        }
      }

      if (
        (cur.autoBet || cur.queued) &&
        !cur.activeBet &&
        !cur.busy &&
        firebaseUser &&
        privateInfo &&
        state.phase === 'betting' &&
        state.countdownMs > 350 &&
        autoPlacedRoundRef.current[slotId] !== state.roundId
      ) {
        autoPlacedRoundRef.current[slotId] = state.roundId;
        void handlePlaceBet(slotId);
      }
    });
  }, [state, firebaseUser, privateInfo, cashoutCrashBet, markCrashBetLost, handlePlaceBet, updateSlot]);

  // High-FPS Spribe Aviator Sunburst + Crimson Curve Canvas Loop
  useEffect(() => {
    let rafId = 0;
    const render = (nowPerf: number) => {
      const canvas = canvasRef.current;
      const srv = stateRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          // 1. Dark stage base + Iconic rotating sunburst radial wedges from bottom-left (0, h)
          ctx.fillStyle = '#0B0C0E';
          ctx.fillRect(0, 0, w, h);

          const rayCount = 26;
          const rayRot = (nowPerf * 0.000045) % (Math.PI * 2);
          const diag = Math.hypot(w, h) * 1.35;
          ctx.save();
          ctx.translate(0, h);
          for (let i = 0; i < rayCount; i++) {
            const a0 = rayRot + (i / rayCount) * Math.PI * 2;
            const a1 = a0 + Math.PI / rayCount;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, diag, a0, a1);
            ctx.closePath();
            ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0)';
            ctx.fill();
          }
          ctx.restore();

          // Soft ambient crimson bottom-left radial vignette
          const glow = ctx.createRadialGradient(w * 0.45, h * 0.55, 10, w * 0.45, h * 0.55, w * 0.65);
          glow.addColorStop(0, srv?.phase === 'flying' ? 'rgba(229, 9, 50, 0.14)' : 'rgba(229, 9, 50, 0.06)');
          glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = glow;
          ctx.fillRect(0, 0, w, h);

          const propPhase = nowPerf * 0.04;

          if (!srv || srv.phase === 'betting') {
            flyAwayStartRef.current = null;
            drawCrimsonAviatorPlane(ctx, 56, h - 34, -0.05, propPhase * 0.65, 1);
          } else {
            const dtSec = Math.max(0, (nowPerf - lastPollAtRef.current) / 1000);
            const smoothMult =
              srv.phase === 'flying'
                ? Math.max(1.0, srv.currentMultiplier * Math.exp(0.088 * Math.min(0.25, dtSec)))
                : srv.currentMultiplier;

            const progress = Math.min(1, Math.log(Math.max(1, smoothMult)) / Math.log(12));
            const bobY = srv.phase === 'flying' && progress > 0.55 ? Math.sin(nowPerf * 0.004) * 9 : 0;
            const bobX = srv.phase === 'flying' && progress > 0.55 ? Math.cos(nowPerf * 0.003) * 6 : 0;
            const curveX = 36 + progress * (w * 0.72) + bobX;
            const curveY = h - 22 - Math.pow(progress, 0.85) * (h * 0.68) + bobY;

            // Crimson gradient fill under curve
            const areaGrad = ctx.createLinearGradient(0, curveY, curveX, h);
            areaGrad.addColorStop(0, 'rgba(229, 9, 50, 0.46)');
            areaGrad.addColorStop(0.75, 'rgba(229, 9, 50, 0.22)');
            areaGrad.addColorStop(1, 'rgba(229, 9, 50, 0.08)');

            ctx.beginPath();
            ctx.moveTo(0, h);
            ctx.quadraticCurveTo(curveX * 0.52, h - 6, curveX, curveY);
            ctx.lineTo(curveX, h);
            ctx.closePath();
            ctx.fillStyle = areaGrad;
            ctx.fill();

            // Crisp red trajectory curve line
            ctx.beginPath();
            ctx.moveTo(0, h);
            ctx.quadraticCurveTo(curveX * 0.52, h - 6, curveX, curveY);
            ctx.strokeStyle = '#E50932';
            ctx.lineWidth = 4;
            ctx.stroke();

            if (srv.phase === 'flying') {
              flyAwayStartRef.current = null;
              const pitch = -0.18 - progress * 0.16 + Math.sin(nowPerf * 0.005) * 0.03;
              drawCrimsonAviatorPlane(ctx, curveX + 8, curveY - 10, pitch, propPhase, 1);
            } else {
              // Flew Away animation: plane shoots rapidly up & right off screen
              if (!flyAwayStartRef.current || flyAwayStartRef.current.roundId !== srv.roundId) {
                casinoSfx.boom();
                flyAwayStartRef.current = {
                  roundId: srv.roundId,
                  startedAt: nowPerf,
                  lastX: curveX + 8,
                  lastY: curveY - 10,
                };
              }
              const flySec = (nowPerf - flyAwayStartRef.current.startedAt) / 1000;
              if (flySec < 1.1) {
                const fx = flyAwayStartRef.current.lastX + flySec * 480;
                const fy = flyAwayStartRef.current.lastY - flySec * 240;
                drawCrimsonAviatorPlane(ctx, fx, fy, -0.38, propPhase, Math.max(0, 1 - flySec));
              }
            }
          }
        }
      }
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const balanceNum = privateInfo
    ? privateInfo.cashBalance + privateInfo.bonusBalance + privateInfo.giftBalance
    : 0;

  const toggleSound = () => {
    const next = !muted;
    setCasinoSoundMuted(next);
    setMuted(next);
  };

  const toggleFullscreen = () => {
    if (typeof document === 'undefined') return;
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      void document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const runVerifySeed = async (seedToCheck: string, expectedHash?: string) => {
    setVerifyResult(null);
    if (!seedToCheck.trim()) return;
    try {
      const res = await fetch('/api/crash/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seed: seedToCheck.trim(), seedHash: expectedHash }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        computedHash: string;
        computedCrashPoint: number;
        hashMatches: boolean;
      };
      setVerifyResult(data);
    } catch {
      // ignore error
    }
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const txt = chatInput.trim();
    if (!txt) return;
    const sender = account?.displayName
      ? `${account.displayName.slice(0, 1).toLowerCase()}***${account.displayName.slice(-1).toLowerCase()}`
      : 'you';
    setUserChats((prev) => [
      { id: String(Date.now()), sender, text: txt.slice(0, 120) },
      ...prev.slice(0, 24),
    ]);
    setChatInput('');
  };

  const adjustStake = (slotId: SlotId, delta: number) => {
    const cur = Math.round(Number(slots[slotId].stake) || 100);
    const next = Math.min(2_000_000, Math.max(100, cur + delta));
    updateSlot(slotId, { stake: String(next) });
  };

  const renderBetCard = (slotId: SlotId) => {
    const panel = slots[slotId];
    const hasActiveThisRound = Boolean(
      panel.activeBet && state && panel.activeBet.roundId === state.roundId,
    );
    const canCashout = Boolean(hasActiveThisRound && state?.phase === 'flying');
    const livePayout = Math.round((panel.activeBet?.stake ?? 0) * (state?.currentMultiplier ?? 1));
    const displayStake = Math.max(100, Math.round(Number(panel.stake) || 100));

    return (
      <div className="bg-[#1B1C20] border border-white/[0.08] rounded-2xl p-3 space-y-2.5 text-white">
        {/* Top Mode Pill + Collapse Toggle on Bet 2 */}
        <div className="relative flex items-center justify-center">
          <div className="inline-flex rounded-full bg-[#0D0E11] p-0.5 border border-white/[0.06]">
            <button
              type="button"
              onClick={() => updateSlot(slotId, { tab: 'bet' })}
              className={`px-4 py-1 rounded-full text-xs font-extrabold cursor-pointer transition ${
                panel.tab === 'bet' ? 'bg-[#2C2F36] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {lang === 'sw' ? 'Weka dau' : 'Bet'}
            </button>
            <button
              type="button"
              onClick={() => updateSlot(slotId, { tab: 'auto' })}
              className={`px-4 py-1 rounded-full text-xs font-extrabold cursor-pointer transition ${
                panel.tab === 'auto' ? 'bg-[#2C2F36] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {lang === 'sw' ? 'Otomatiki' : 'Auto'}
            </button>
          </div>

          {slotId === 2 && (
            <button
              type="button"
              onClick={() => setShowSlot2(false)}
              title="Hide second bet box"
              className="absolute right-0 w-7 h-7 rounded-lg bg-[#0D0E11] border border-white/15 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Main Stepper + Preset Stack (Left) & Big Green/Amber/Red CTA (Right) */}
        <div className="flex items-stretch gap-2.5">
          <div className="w-[46%] sm:w-[44%] space-y-1.5 flex flex-col justify-between">
            <div className="bg-[#0D0E11] border border-white/10 rounded-full h-10 px-1.5 flex items-center justify-between gap-1">
              <button
                type="button"
                disabled={hasActiveThisRound || panel.queued}
                onClick={() => adjustStake(slotId, -100)}
                aria-label="Decrease stake"
                className="w-7 h-7 rounded-full bg-[#24262C] hover:bg-[#32353D] disabled:opacity-40 flex items-center justify-center text-white cursor-pointer shrink-0"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <input
                type="number"
                min={100}
                max={2000000}
                disabled={hasActiveThisRound || panel.queued}
                value={panel.stake}
                onChange={(e) => updateSlot(slotId, { stake: e.target.value })}
                className="w-full bg-transparent text-center text-sm font-black text-white tabular-nums focus:outline-none disabled:opacity-60"
              />
              <button
                type="button"
                disabled={hasActiveThisRound || panel.queued}
                onClick={() => adjustStake(slotId, 100)}
                aria-label="Increase stake"
                className="w-7 h-7 rounded-full bg-[#24262C] hover:bg-[#32353D] disabled:opacity-40 flex items-center justify-center text-white cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {[100, 500, 1000, 5000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  disabled={hasActiveThisRound || panel.queued}
                  onClick={() => updateSlot(slotId, { stake: String(amt) })}
                  className="py-1 rounded-full bg-[#0D0E11] hover:bg-[#25272E] disabled:opacity-45 border border-white/[0.08] text-[11px] font-extrabold text-slate-200 tabular-nums cursor-pointer transition"
                >
                  {amt.toLocaleString()}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 flex">
            {canCashout ? (
              <button
                type="button"
                disabled={panel.busy}
                onClick={() => void handleCashout(slotId)}
                className="w-full min-h-[86px] rounded-2xl bg-[#D97706] hover:bg-[#F59E0B] border-2 border-[#FDE68A]/55 text-white flex flex-col items-center justify-center px-3 cursor-pointer transition active:scale-[0.98] shadow-lg shadow-amber-950/40"
              >
                <span className="text-sm font-black uppercase tracking-wide">
                  {lang === 'sw' ? 'Toa Pesa' : 'Cash Out'}
                </span>
                <span className="text-lg font-black tabular-nums">
                  {livePayout.toLocaleString()}.00 <span className="text-xs font-bold">TZS</span>
                </span>
              </button>
            ) : panel.queued ? (
              <button
                type="button"
                onClick={() => updateSlot(slotId, { queued: false })}
                className="w-full min-h-[86px] rounded-2xl bg-[#DC2626] hover:bg-[#EF4444] border-2 border-[#FCA5A5]/45 text-white flex flex-col items-center justify-center px-3 cursor-pointer transition active:scale-[0.98]"
              >
                <span className="text-base font-black">{lang === 'sw' ? 'Ghairi' : 'Cancel'}</span>
                <span className="text-[11px] font-semibold text-white/85">
                  Waiting for next round
                </span>
              </button>
            ) : hasActiveThisRound ? (
              <button
                type="button"
                disabled
                className="w-full min-h-[86px] rounded-2xl bg-[#B91C1C]/80 border-2 border-[#FCA5A5]/35 text-white flex flex-col items-center justify-center px-3 cursor-not-allowed"
              >
                <span className="text-sm font-black">Bet Active</span>
                <span className="text-xs font-bold tabular-nums text-white/90">
                  {panel.activeBet?.stake.toLocaleString()}.00 TZS
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={panel.busy}
                onClick={() => void handlePlaceBet(slotId)}
                className="w-full min-h-[86px] rounded-2xl bg-[#28A724] hover:bg-[#31B92C] border-2 border-[#68E35A]/65 text-white flex flex-col items-center justify-center px-3 cursor-pointer transition active:scale-[0.98] shadow-lg shadow-emerald-950/35"
              >
                <span className="text-base font-extrabold leading-tight">
                  {!firebaseUser
                    ? 'Login to Bet'
                    : lang === 'sw'
                      ? 'Weka dau'
                      : 'Bet'}
                </span>
                <span className="text-lg font-black tabular-nums leading-tight">
                  {displayStake.toLocaleString()}.00 <span className="text-xs font-bold">TZS</span>
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Auto Bet & Auto Cash Out Controls Inside Auto Tab */}
        {panel.tab === 'auto' && (
          <div className="pt-2 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={panel.autoBet}
                onChange={(e) => updateSlot(slotId, { autoBet: e.target.checked })}
                className="accent-[#28A724] w-4 h-4 rounded"
              />
              <span className="font-bold text-slate-200">Auto Bet</span>
            </label>

            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={panel.useAutoCashout}
                  onChange={(e) => updateSlot(slotId, { useAutoCashout: e.target.checked })}
                  className="accent-[#28A724] w-4 h-4 rounded"
                />
                <span className="font-bold text-slate-200">Auto Cash Out</span>
              </label>
              <div className="flex items-center bg-[#0D0E11] border border-white/15 rounded-full px-2.5 py-0.5 w-20">
                <input
                  type="number"
                  step="0.1"
                  min="1.05"
                  max="100"
                  disabled={!panel.useAutoCashout}
                  value={panel.autoCashout}
                  onChange={(e) => updateSlot(slotId, { autoCashout: e.target.value })}
                  className="w-full bg-transparent text-xs font-black text-white tabular-nums text-center focus:outline-none disabled:opacity-45"
                />
                <span className="text-[11px] font-bold text-slate-400">x</span>
              </div>
            </div>
          </div>
        )}

        {panel.msg && (
          <div
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border ${
              panel.msg.ok
                ? 'bg-[#163D14]/85 border-[#2C7A25] text-[#9CE800]'
                : 'bg-rose-950/60 border-rose-500/40 text-rose-300'
            }`}
          >
            {panel.msg.text}
          </div>
        )}
      </div>
    );
  };

  const totalBets = state?.stats?.totalBets ?? state?.bets.length ?? 0;
  const cashedOutCount = state?.stats?.cashedOutCount ?? 0;
  const cashedRatioPct = totalBets > 0 ? Math.min(100, Math.round((cashedOutCount / totalBets) * 100)) : 0;

  const previousBets = state?.previousRound?.bets ?? [];
  const topWins = useMemo(() => state?.topWins ?? [], [state?.topWins]);

  return (
    <div className="bg-[#0B0C0E] text-white min-h-[calc(100vh-140px)] pb-4">
      <div className="max-w-[1160px] mx-auto px-2.5 sm:px-4 pt-2.5 space-y-2.5">
        {/* Top Aviator App Header matching Screenshot */}
        <header className="bg-[#1B1C20] rounded-xl border border-white/[0.07] px-3.5 py-2 flex items-center justify-between gap-3">
          <span className="font-display italic font-black text-2xl tracking-tight text-[#E50932] select-none whitespace-nowrap">
            Aviator
          </span>

          <div className="flex items-center gap-3">
            <div className="text-right font-mono-num whitespace-nowrap">
              <span className="text-sm sm:text-base font-black text-[#22C55E] tabular-nums">
                {balanceNum.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>{' '}
              <span className="text-[11px] font-bold text-white/80">TZS</span>
            </div>

            <button
              type="button"
              onClick={() => {
                setMenuOpen((v) => !v);
                setChatOpen(false);
              }}
              aria-label="Game menu"
              className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer transition ${
                menuOpen ? 'bg-white/15 text-white' : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <Menu className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setChatOpen((v) => !v);
                setMenuOpen(false);
              }}
              aria-label="Live crowd chat"
              className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer transition ${
                chatOpen ? 'bg-white/15 text-white' : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <MessageCircle className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Slide-down Settings Menu */}
        {menuOpen && (
          <div className="bg-[#1B1C20] border border-white/10 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <button
              type="button"
              onClick={toggleSound}
              className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0E0F12] border border-white/10 hover:border-white/25 cursor-pointer"
            >
              <span className="font-bold">Sound Effects</span>
              {muted ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#22C55E]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setFairModalRound(state?.history[0] ?? null);
                setVerifySeedInput(state?.history[0]?.seed ?? '');
                setMenuOpen(false);
              }}
              className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0E0F12] border border-white/10 hover:border-white/25 cursor-pointer"
            >
              <span className="font-bold">Provably Fair Proof</span>
              <ShieldCheck className="w-4 h-4 text-[#22C55E]" />
            </button>
            <button
              type="button"
              onClick={() => {
                setInfoOpen(true);
                setMenuOpen(false);
              }}
              className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0E0F12] border border-white/10 hover:border-white/25 cursor-pointer"
            >
              <span className="font-bold">Game Rules &amp; Limits</span>
              <Info className="w-4 h-4 text-sky-400" />
            </button>
          </div>
        )}

        {/* Collapsible Live Crowd Chat Drawer */}
        {chatOpen && (
          <div className="bg-[#1B1C20] border border-white/10 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-extrabold text-slate-300">
              <span>Live Flight Chat</span>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="max-h-28 overflow-y-auto space-y-1 text-xs">
              {userChats.map((c) => (
                <div key={c.id} className="flex items-center gap-2">
                  <span className="font-bold text-slate-400">{c.sender}:</span>
                  <span className="text-slate-200">{c.text}</span>
                </div>
              ))}
            </div>
            <form onSubmit={handleSendChat} className="flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Say something to players..."
                className="flex-1 px-3 py-1.5 rounded-lg bg-[#0D0E11] border border-white/10 text-xs text-white focus:outline-none focus:border-[#E50932]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-[#28A724] text-xs font-black text-white cursor-pointer"
              >
                Send
              </button>
            </form>
          </div>
        )}

        {/* Recent Multiplier Strip matching Screenshot 1 */}
        <div className="flex items-center gap-2 bg-[#0D0E11] px-2 py-1.5 rounded-xl border border-white/[0.06]">
          <div className="flex-1 flex items-center gap-3 overflow-x-auto no-scrollbar px-1">
            {(state?.history ?? []).slice(0, 14).map((h) => (
              <button
                key={h.roundId}
                type="button"
                onClick={() => {
                  setFairModalRound(h);
                  setVerifySeedInput(h.seed ?? '');
                  setVerifyResult(null);
                }}
                className={`text-xs sm:text-sm font-black tabular-nums shrink-0 cursor-pointer hover:underline ${multToneClass(
                  h.crashPoint,
                )}`}
              >
                {h.crashPoint.toFixed(2)}x
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            aria-label="Expand round history"
            className="shrink-0 px-2.5 py-1 rounded-full bg-[#22242A] hover:bg-[#2D3038] border border-white/10 text-xs font-black text-slate-300 cursor-pointer"
          >
            •••
          </button>
        </div>

        {/* Expanded History Grid when `•••` is clicked */}
        {historyOpen && (
          <div className="bg-[#1B1C20] border border-white/10 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-extrabold text-slate-300">
              <span>Last 28 Round Results (Click any round to verify fairness)</span>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {(state?.history ?? []).map((h) => (
                <button
                  key={h.roundId}
                  type="button"
                  onClick={() => {
                    setFairModalRound(h);
                    setVerifySeedInput(h.seed ?? '');
                    setVerifyResult(null);
                  }}
                  className={`px-2.5 py-1 rounded-full bg-[#0D0E11] border border-white/10 text-xs font-black tabular-nums cursor-pointer ${multToneClass(
                    h.crashPoint,
                  )}`}
                >
                  {h.crashPoint.toFixed(2)}x
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Main Aviator Sunburst Flight Stage Canvas */}
        <div className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#0B0C0E] h-[250px] sm:h-[310px] shadow-md">
          <canvas
            ref={canvasRef}
            width={820}
            height={320}
            className="absolute inset-0 w-full h-full"
          />

          {/* Centered Multiplier / Countdown / Flew Away Overlay */}
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center pointer-events-none px-4">
            {!state || state.phase === 'betting' ? (
              <div className="flex flex-col items-center gap-2 text-center">
                <div className="w-9 h-9 rounded-full border-3 border-[#E50932] border-t-transparent animate-spin" />
                <div className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                  Waiting for next round
                </div>
                <div className="w-44 h-1.5 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-[#E50932] transition-all duration-100"
                    style={{
                      width: `${Math.min(100, Math.max(4, ((state?.countdownMs ?? 0) / 7000) * 100))}%`,
                    }}
                  />
                </div>
                <span className="text-[11px] font-bold text-slate-300 tabular-nums">
                  {((state?.countdownMs ?? 0) / 1000).toFixed(1)}s
                </span>
              </div>
            ) : state.phase === 'crashed' ? (
              <div className="text-center space-y-0.5">
                <div className="text-sm sm:text-base font-black uppercase tracking-wider text-white">
                  Flew Away!
                </div>
                <div className="text-5xl sm:text-6xl font-black text-[#E50932] tabular-nums tracking-tight drop-shadow-[0_2px_14px_rgba(0,0,0,0.85)]">
                  {(state.crashPoint ?? state.currentMultiplier).toFixed(2)}x
                </div>
              </div>
            ) : (
              <div className="text-5xl sm:text-6xl font-black text-white tabular-nums tracking-tight drop-shadow-[0_2px_14px_rgba(0,0,0,0.85)]">
                {state.currentMultiplier.toFixed(2)}x
              </div>
            )}
          </div>

          {/* Bottom-Right Overlapping Avatars + Live Round Counter (matches Screenshot 1) */}
          <div className="absolute bottom-2.5 right-2.5 z-10 inline-flex items-center gap-1.5 rounded-full bg-black/70 border border-white/10 px-2.5 py-1">
            <div className="flex items-center -space-x-1.5">
              <PlayerAvatar seed="aviator1" size={18} />
              <PlayerAvatar seed="aviator2" size={18} />
              <PlayerAvatar seed="aviator3" size={18} />
            </div>
            <span className="text-[11px] font-black text-white tabular-nums">
              {totalBets.toLocaleString()}
            </span>
          </div>
        </div>

        {isBettingPausedByBalance && (
          <div className="rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="min-w-0">
              <div className="font-black text-amber-300">
                Betting Paused — Balance Limit Reached
              </div>
              <div className="text-[11px] text-amber-100/90">{balancePauseReason}</div>
            </div>
            <button
              type="button"
              onClick={() => onOpenWallet('withdraw')}
              className="rounded-lg bg-[#9CE800] px-3 py-1.5 text-[11px] font-black text-[#1B2023] hover:brightness-105 cursor-pointer shrink-0"
            >
              Withdraw to Resume
            </button>
          </div>
        )}

        {/* Dual Bet Cards matching Screenshot 1 */}
        <div className={`grid grid-cols-1 ${showSlot2 ? 'lg:grid-cols-2' : ''} gap-2.5`}>
          {renderBetCard(1)}
          {showSlot2 ? (
            renderBetCard(2)
          ) : (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowSlot2(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1B1C20] border border-white/15 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#28A724]" />
                <span>Add Second Bet Panel</span>
              </button>
            </div>
          )}
        </div>

        {/* Live Crowd Feed / Previous / Top Table Card matching Screenshot 2 */}
        <div className="bg-[#1B1C20] rounded-2xl border border-white/[0.08] overflow-hidden">
          <div className="p-3 pb-2">
            <div className="grid grid-cols-3 rounded-full bg-[#0D0E11] p-1 border border-white/[0.05]">
              <button
                type="button"
                onClick={() => setFeedTab('all')}
                className={`py-1.5 rounded-full text-xs font-extrabold cursor-pointer transition ${
                  feedTab === 'all' ? 'bg-[#2C2F36] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {lang === 'sw' ? 'Dau Zote' : 'All Bets'}
              </button>
              <button
                type="button"
                onClick={() => setFeedTab('previous')}
                className={`py-1.5 rounded-full text-xs font-extrabold cursor-pointer transition ${
                  feedTab === 'previous' ? 'bg-[#2C2F36] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {lang === 'sw' ? 'Iliyotangulia' : 'Previous'}
              </button>
              <button
                type="button"
                onClick={() => setFeedTab('top')}
                className={`py-1.5 rounded-full text-xs font-extrabold cursor-pointer transition ${
                  feedTab === 'top' ? 'bg-[#2C2F36] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {lang === 'sw' ? 'Juu' : 'Top'}
              </button>
            </div>
          </div>

          {feedTab === 'all' && (
            <>
              {/* Live Summary Header matching Screenshot 2 */}
              <div className="px-3.5 pb-2.5 flex items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <div className="flex items-center -space-x-1.5">
                      <PlayerAvatar seed="p1" size={20} />
                      <PlayerAvatar seed="p2" size={20} />
                      <PlayerAvatar seed="p3" size={20} />
                    </div>
                    <span className="text-xs font-black text-white tabular-nums">
                      {cashedOutCount}/{totalBets} Bets
                    </span>
                  </div>
                  <div className="w-28 h-1 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#28A724] transition-all duration-150"
                      style={{ width: `${cashedRatioPct}%` }}
                    />
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-base sm:text-lg font-black text-white tabular-nums leading-tight">
                    {(state?.stats?.totalWon ?? 0).toLocaleString()}.00
                  </div>
                  <div className="text-[10px] font-semibold text-slate-400">
                    {lang === 'sw' ? 'Jumla ya ushindi TZS' : 'Total win TZS'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-12 px-3.5 py-1.5 text-[11px] font-semibold text-slate-400 border-t border-white/[0.05]">
                <span className="col-span-4">{lang === 'sw' ? 'Mchezaji' : 'Player'}</span>
                <span className="col-span-3 text-right">{lang === 'sw' ? 'Dau TZS' : 'Bet TZS'}</span>
                <span className="col-span-2 text-center">X</span>
                <span className="col-span-3 text-right">{lang === 'sw' ? 'Ushindi TZS' : 'Cash out TZS'}</span>
              </div>

              <div className="max-h-[380px] overflow-y-auto px-2.5 pb-2.5 space-y-1">
                {(state?.bets ?? []).map((b) => {
                  const won = Boolean(b.cashedOutAt && b.payout);
                  const isMine = !b.isBot;
                  return (
                    <div
                      key={b.betId}
                      className={`grid grid-cols-12 items-center px-2.5 py-1.5 rounded-xl text-xs border ${
                        won
                          ? 'bg-[#163D14]/85 border-[#2C7A25]/60'
                          : isMine
                            ? 'bg-amber-950/35 border-amber-500/35'
                            : 'bg-[#111215] border-white/[0.04]'
                      }`}
                    >
                      <div className="col-span-4 flex items-center gap-2 min-w-0">
                        <PlayerAvatar seed={b.userName} size={22} />
                        <span className="truncate font-bold text-slate-200">{b.userName}</span>
                        {isMine && (
                          <span className="text-[9px] font-black text-[#9CE800] shrink-0">YOU</span>
                        )}
                      </div>
                      <div className="col-span-3 text-right font-bold tabular-nums text-slate-200">
                        {b.stake.toLocaleString()}.00
                      </div>
                      <div className="col-span-2 text-center font-black tabular-nums">
                        {b.cashedOutAt ? (
                          <span className={multToneClass(b.cashedOutAt)}>
                            {b.cashedOutAt.toFixed(2)}x
                          </span>
                        ) : (
                          ''
                        )}
                      </div>
                      <div className="col-span-3 text-right font-black tabular-nums text-white">
                        {b.payout ? `${b.payout.toLocaleString()}.00` : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {feedTab === 'previous' && (
            <div className="px-3 pb-3 space-y-2.5">
              {state?.previousRound && (
                <div className="rounded-xl bg-[#0D0E11] border border-white/10 p-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold text-slate-400">
                      Previous Round #{state.previousRound.roundId} Result
                    </div>
                    <div className={`text-xl font-black tabular-nums ${multToneClass(state.previousRound.crashPoint)}`}>
                      {state.previousRound.crashPoint.toFixed(2)}x
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFairModalRound({
                        roundId: state.previousRound!.roundId,
                        crashPoint: state.previousRound!.crashPoint,
                        seed: state.previousRound!.seed,
                        seedHash: state.previousRound!.seedHash,
                        crashedAt: Date.now(),
                      });
                      setVerifySeedInput(state.previousRound!.seed);
                      setVerifyResult(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#252830] hover:bg-[#323640] text-xs font-extrabold text-[#22C55E] cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Verify Seed</span>
                  </button>
                </div>
              )}

              {crashBets.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[11px] font-extrabold text-slate-400 px-1">
                    Your Recent Aviator Bets
                  </div>
                  {crashBets.slice(0, 6).map((cb) => (
                    <div
                      key={cb.id}
                      className={`grid grid-cols-12 items-center px-2.5 py-1.5 rounded-xl text-xs border ${
                        cb.status === 'cashed_out'
                          ? 'bg-[#163D14]/85 border-[#2C7A25]/60'
                          : 'bg-[#111215] border-white/[0.04]'
                      }`}
                    >
                      <span className="col-span-4 font-bold text-slate-300">Round #{cb.roundId}</span>
                      <span className="col-span-3 text-right tabular-nums">{cb.stake.toLocaleString()}</span>
                      <span className="col-span-2 text-center font-black tabular-nums">
                        {cb.status === 'cashed_out' && cb.cashoutMultiplier ? (
                          <span className={multToneClass(cb.cashoutMultiplier)}>
                            {cb.cashoutMultiplier.toFixed(2)}x
                          </span>
                        ) : (
                          <span className="text-rose-400">
                            {(cb.crashPoint ?? 1).toFixed(2)}x
                          </span>
                        )}
                      </span>
                      <span className="col-span-3 text-right font-black tabular-nums text-white">
                        {cb.payout > 0 ? `+${cb.payout.toLocaleString()}` : '0'}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="max-h-[300px] overflow-y-auto space-y-1">
                {previousBets.map((b) => {
                  const won = Boolean(b.cashedOutAt && b.payout);
                  return (
                    <div
                      key={b.betId}
                      className={`grid grid-cols-12 items-center px-2.5 py-1.5 rounded-xl text-xs border ${
                        won
                          ? 'bg-[#163D14]/85 border-[#2C7A25]/60'
                          : 'bg-[#111215] border-white/[0.04]'
                      }`}
                    >
                      <div className="col-span-4 flex items-center gap-2 min-w-0">
                        <PlayerAvatar seed={b.userName} size={22} />
                        <span className="truncate font-bold text-slate-200">{b.userName}</span>
                      </div>
                      <div className="col-span-3 text-right font-bold tabular-nums text-slate-200">
                        {b.stake.toLocaleString()}.00
                      </div>
                      <div className="col-span-2 text-center font-black tabular-nums">
                        {b.cashedOutAt ? (
                          <span className={multToneClass(b.cashedOutAt)}>
                            {b.cashedOutAt.toFixed(2)}x
                          </span>
                        ) : (
                          ''
                        )}
                      </div>
                      <div className="col-span-3 text-right font-black tabular-nums text-white">
                        {b.payout ? `${b.payout.toLocaleString()}.00` : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {feedTab === 'top' && (
            <div className="px-2.5 pb-2.5 space-y-1 max-h-[400px] overflow-y-auto">
              {topWins.map((tw, idx) => (
                <div
                  key={`${tw.betId}_${idx}`}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#111215] border border-white/[0.06] text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-5 text-center font-black text-slate-400 tabular-nums">
                      #{idx + 1}
                    </span>
                    <PlayerAvatar seed={tw.userName} size={24} />
                    <div className="min-w-0">
                      <div className="font-black text-white truncate">{tw.userName}</div>
                      <div className="text-[10px] text-slate-400 tabular-nums">
                        Bet {tw.stake.toLocaleString()} TZS · Round #{tw.roundId}
                      </div>
                    </div>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <div className={`text-xs font-black ${multToneClass(tw.multiplier)}`}>
                      {tw.multiplier.toFixed(2)}x
                    </div>
                    <div className="text-xs font-black text-[#22C55E]">
                      +{tw.payout.toLocaleString()}.00 TZS
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Provably Fair Trust Footer matching Screenshot 2 */}
          <div className="px-3.5 py-2.5 bg-[#121316] border-t border-white/[0.06] flex items-center justify-between text-[11px] text-slate-400">
            <button
              type="button"
              onClick={() => {
                setFairModalRound(state?.history[0] ?? null);
                setVerifySeedInput(state?.history[0]?.seed ?? '');
                setVerifyResult(null);
              }}
              className="inline-flex items-center gap-1.5 hover:text-white cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-slate-300" />
              <span>Provably Fair Game</span>
            </button>
            <span className="font-bold tracking-wide text-slate-400">
              Powered by <strong className="text-white">VIEBET</strong>
            </span>
          </div>
        </div>

        {/* Info Banner */}
        {infoOpen && (
          <div className="bg-[#1B1C20] border border-white/15 rounded-xl p-3.5 text-xs text-slate-200 flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="font-black text-[#9CE800]">Aviator — How to Play</div>
              <p className="text-slate-300 leading-relaxed">
                Place one or two bets before takeoff (100 – 2,000,000 TZS). Watch the multiplier climb as the red plane ascends, and hit Cash Out (or set Auto Cash Out) before the plane flies away.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setInfoOpen(false)}
              className="p-1 rounded hover:bg-white/10 text-slate-400 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Persistent Bottom Utility Bar matching Screenshots 1 & 2 */}
        <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#171B1E] px-3 py-2 text-white shadow-sm">
          <button
            type="button"
            onClick={onCloseGame}
            aria-label="Close Aviator"
            className="w-9 h-9 rounded-full bg-[#24292E] hover:bg-[#31383F] flex items-center justify-center text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label="Toggle fullscreen"
              className="w-9 h-9 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onToggleFavorite}
              aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              className="w-9 h-9 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
            >
              <Star
                className={`w-4 h-4 ${isFavorite ? 'text-[#9CE800] fill-[#9CE800]' : 'text-slate-300'}`}
              />
            </button>

            <button
              type="button"
              onClick={() => setInfoOpen((v) => !v)}
              aria-label="Game rules"
              className="w-9 h-9 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
            >
              <Info className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onOpenWallet('deposit')}
            className="px-4 py-2 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] text-[#1B2023] text-xs font-black tracking-wide uppercase cursor-pointer"
          >
            {lang === 'sw' ? 'WEKA PESA' : 'DEPOSIT'}
          </button>
        </div>
      </div>

      {/* Provably Fair Verification Modal */}
      {fairModalRound && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setFairModalRound(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#1B1C20] border border-white/15 p-4 space-y-3 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-black text-sm">
                <ShieldCheck className="w-4 h-4 text-[#22C55E]" />
                <span>Provably Fair · Round #{fairModalRound.roundId}</span>
              </div>
              <button
                type="button"
                onClick={() => setFairModalRound(null)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#0D0E11] border border-white/10 p-3 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Result Multiplier</span>
                <span className={`font-black ${multToneClass(fairModalRound.crashPoint)}`}>
                  {fairModalRound.crashPoint.toFixed(2)}x
                </span>
              </div>
              {fairModalRound.seedHash && (
                <div>
                  <div className="text-slate-400 mb-0.5">SHA-256 Server Hash</div>
                  <div className="font-mono text-[10px] break-all text-slate-200 bg-black/40 p-1.5 rounded">
                    {fairModalRound.seedHash}
                  </div>
                </div>
              )}
              <div>
                <div className="text-slate-400 mb-0.5">Revealed Round Seed</div>
                <input
                  type="text"
                  value={verifySeedInput}
                  onChange={(e) => setVerifySeedInput(e.target.value)}
                  className="w-full font-mono text-[10px] text-white bg-black/40 border border-white/15 rounded p-1.5 focus:outline-none"
                />
              </div>
            </div>

            {verifyResult && (
              <div className="rounded-xl bg-[#163D14]/70 border border-[#2C7A25] p-3 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-black text-[#9CE800]">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Verified Result: {verifyResult.computedCrashPoint.toFixed(2)}x{' '}
                    {verifyResult.hashMatches ? '(SHA-256 Hash Matches)' : ''}
                  </span>
                </div>
                <div className="font-mono text-[10px] break-all text-slate-200">
                  {verifyResult.computedHash}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => void runVerifySeed(verifySeedInput, fairModalRound.seedHash)}
              className="w-full py-2.5 rounded-xl bg-[#28A724] hover:bg-[#31B92C] text-xs font-black text-white cursor-pointer"
            >
              Verify SHA-256 Crash Seed
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
