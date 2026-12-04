import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Flame,
  Repeat,
  Search,
  Star,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  CASINO_CATALOG,
  CasinoGameBottomBar,
  CasinoTileArtwork,
  FlightInstantGame,
  GoldenDiceGame,
  PawaHeroMinesGame,
  Slot777Game,
  WheelOfLuckGame,
  type CasinoGameId,
} from './CasinoGames';
import { HeadsTailsGame } from './HeadsTailsGame';
import {
  BaccaratGame,
  BlackjackGame,
  HiLoGame,
  RouletteGame,
  VideoPokerGame,
} from './casino/TableGames';
import {
  DragonTowerGame,
  KenoGame,
  LimboGame,
  PenaltyShootoutGame,
  PlinkoGame,
  ScratchCardGame,
  SicBoGame,
} from './casino/ArcadeGames';
import { casinoSfx } from '../lib/casinoAudio';

interface CrashHistoryItem {
  roundId: number;
  crashPoint: number;
  crashedAt: number;
}

interface CrashLiveBet {
  betId: string;
  userName: string;
  stake: number;
  slot?: 1 | 2;
  isBot?: boolean;
  autoCashout?: number;
  cashedOutAt?: number;
  payout?: number;
}

interface CrashRoundStats {
  totalBets: number;
  cashedOutCount: number;
  activeCount: number;
  totalWagered: number;
  totalWon: number;
}

interface CrashServerState {
  roundId: number;
  phase: 'betting' | 'flying' | 'crashed';
  seedHash: string;
  countdownMs: number;
  elapsedMs: number;
  currentMultiplier: number;
  crashPoint?: number;
  bets: CrashLiveBet[];
  stats?: CrashRoundStats;
  history: CrashHistoryItem[];
}

type SlotId = 1 | 2;
type LobbyFilter =
  | 'Home'
  | 'All'
  | 'Popular'
  | 'Hot'
  | 'Crash & Flight'
  | 'Card & Table'
  | 'Arcade & Grid'
  | 'Slots & Scratch';

interface ActiveSlotBet {
  betId: string;
  roundId: number;
  stake: number;
}

interface SlotPanelState {
  stake: string;
  autoBet: boolean;
  useAutoCashout: boolean;
  autoCashout: string;
  activeBet: ActiveSlotBet | null;
  busy: boolean;
  msg: { ok: boolean; text: string } | null;
}

function initialSlotState(defaultStake: string, defaultAuto: string): SlotPanelState {
  return {
    stake: defaultStake,
    autoBet: false,
    useAutoCashout: false,
    autoCashout: defaultAuto,
    activeBet: null,
    busy: false,
    msg: null,
  };
}

function drawAviatorPlane(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angleRad: number,
  propPhase: number,
  dying: boolean,
  dieProgress: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angleRad);

  if (dying) {
    ctx.globalAlpha = Math.max(0.15, 1 - dieProgress * 0.7);
  }

  if (!dying) {
    const flameLen = 14 + Math.sin(propPhase * 1.7) * 5;
    const fGrad = ctx.createLinearGradient(-22, 0, -22 - flameLen, 0);
    fGrad.addColorStop(0, '#ADFA0D');
    fGrad.addColorStop(0.5, '#F59E0B');
    fGrad.addColorStop(1, 'rgba(245,158,11,0)');
    ctx.fillStyle = fGrad;
    ctx.beginPath();
    ctx.moveTo(-22, -3);
    ctx.lineTo(-22 - flameLen, 0);
    ctx.lineTo(-22, 3);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#B91C1C';
  ctx.beginPath();
  ctx.moveTo(-22, -2);
  ctx.lineTo(-30, -15);
  ctx.lineTo(-19, -15);
  ctx.lineTo(-12, -2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#DC2626';
  ctx.beginPath();
  ctx.moveTo(-24, 2);
  ctx.lineTo(-31, 6);
  ctx.lineTo(-16, 4);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = dying ? '#991B1B' : '#EF4444';
  ctx.beginPath();
  ctx.moveTo(26, 0);
  ctx.quadraticCurveTo(18, -9, -18, -5);
  ctx.lineTo(-24, 2);
  ctx.quadraticCurveTo(-8, 8, 18, 6);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(16, -1);
  ctx.lineTo(-16, -2);
  ctx.lineTo(-18, 1);
  ctx.lineTo(15, 2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#E0F2FE';
  ctx.beginPath();
  ctx.moveTo(6, -6);
  ctx.quadraticCurveTo(0, -13, -8, -6);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#B91C1C';
  ctx.beginPath();
  ctx.moveTo(6, 3);
  ctx.lineTo(-12, 13);
  ctx.lineTo(-18, 11);
  ctx.lineTo(-4, 3);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.arc(26, 0, 3.6, 0, Math.PI * 2);
  ctx.fill();

  const bladeH = 14 * (0.25 + 0.75 * Math.abs(Math.cos(propPhase)));
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(27, -bladeH);
  ctx.lineTo(27, bladeH);
  ctx.stroke();

  ctx.restore();
}

const FAV_STORAGE_KEY = 'viebet_casino_favorites_v1';

export function CrashView({ onOpenWallet }: { onOpenWallet: () => void }) {
  const {
    firebaseUser,
    account,
    privateInfo,
    crashBets,
    signInWithGoogle,
    placeCrashBet,
    cashoutCrashBet,
    markCrashBetLost,
  } = useAuth();

  const [selectedGame, setSelectedGame] = useState<CasinoGameId | null>(null);
  const [lobbyFilter, setLobbyFilter] = useState<LobbyFilter>('Home');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [favorites, setFavorites] = useState<CasinoGameId[]>(() => {
    try {
      const saved = localStorage.getItem(FAV_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as CasinoGameId[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage failure
    }
    return ['aviator'];
  });

  const [state, setState] = useState<CrashServerState | null>(null);
  const [feedFilter, setFeedFilter] = useState<'all' | 'wins'>('all');

  const [slots, setSlots] = useState<{ 1: SlotPanelState; 2: SlotPanelState }>({
    1: initialSlotState('1000', '2.00'),
    2: initialSlotState('2000', '3.50'),
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<CrashServerState | null>(null);
  const lastPollAtRef = useRef<number>(Date.now());
  const crashAnimRef = useRef<{ roundId: number; startedAt: number; lastX: number; lastY: number } | null>(null);

  const settledBetsRef = useRef<Set<string>>(new Set());
  const autoPlacedRoundRef = useRef<{ 1: number; 2: number }>({ 1: 0, 2: 0 });
  const slotsRef = useRef(slots);
  slotsRef.current = slots;

  const toggleFavorite = useCallback((id: CasinoGameId) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage failure
      }
      return next;
    });
  }, []);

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
      // ignore transient poll hiccup
    }
  }, []);

  useEffect(() => {
    if (selectedGame !== 'aviator') return;
    void fetchState();
    const id = setInterval(() => void fetchState(), 120);
    return () => clearInterval(id);
  }, [fetchState, selectedGame]);

  const handlePlaceBet = useCallback(
    async (slotId: SlotId) => {
      const cur = slotsRef.current[slotId];
      updateSlot(slotId, { msg: null });

      if (!firebaseUser) {
        updateSlot(slotId, { autoBet: false });
        await signInWithGoogle();
        return;
      }
      const srv = stateRef.current;
      if (!privateInfo || !srv) return;
      if (srv.phase !== 'betting') {
        updateSlot(slotId, { msg: { ok: false, text: 'Wait for next takeoff countdown.' } });
        return;
      }

      const cleanStake = Math.round(Number(cur.stake) || 0);
      if (cleanStake < 100 || cleanStake > 2_000_000) {
        updateSlot(slotId, {
          autoBet: false,
          msg: { ok: false, text: 'Stake must be 100 - 2,000,000 TZS.' },
        });
        return;
      }

      const avail =
        privateInfo.cashBalance + privateInfo.bonusBalance + privateInfo.giftBalance;
      if (avail < cleanStake) {
        updateSlot(slotId, {
          autoBet: false,
          msg: { ok: false, text: 'Insufficient wallet balance.' },
        });
        return;
      }

      const auto = cur.useAutoCashout ? Math.max(1.05, Number(cur.autoCashout) || 2.0) : undefined;
      updateSlot(slotId, { busy: true });

      try {
        const betId = await placeCrashBet({
          roundId: srv.roundId,
          seedHash: srv.seedHash,
          stake: cleanStake,
          autoCashout: auto,
        });
        const res = await fetch('/api/crash/bet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            betId,
            userName: `${account?.displayName || 'Player'} #${slotId}`,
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
          activeBet: {
            betId,
            roundId: srv.roundId,
            stake: cleanStake,
          },
          msg: { ok: true, text: `Bet ${slotId} locked (#${srv.roundId})` },
        });
      } catch (err) {
        updateSlot(slotId, {
          busy: false,
          autoBet: false,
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
        if (!res.ok) throw new Error(data.error || 'Plane already flew away.');
        settledBetsRef.current.add(cur.activeBet.betId);
        await cashoutCrashBet(cur.activeBet.betId, data.multiplier, data.payout);
        updateSlot(slotId, {
          busy: false,
          activeBet: null,
          msg: {
            ok: true,
            text: `Bet ${slotId} cashed out @ ${Number(data.multiplier).toFixed(2)}x (+${Number(data.payout).toLocaleString()} TZS)`,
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

  useEffect(() => {
    if (!state || selectedGame !== 'aviator') return;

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
              msg: { ok: false, text: `Flew away at ${(state.crashPoint ?? 1).toFixed(2)}x` },
            });
          }
        }
      }

      if (
        cur.autoBet &&
        !cur.activeBet &&
        !cur.busy &&
        firebaseUser &&
        privateInfo &&
        state.phase === 'betting' &&
        state.countdownMs > 400 &&
        autoPlacedRoundRef.current[slotId] !== state.roundId
      ) {
        autoPlacedRoundRef.current[slotId] = state.roundId;
        void handlePlaceBet(slotId);
      }
    });
  }, [state, selectedGame, firebaseUser, privateInfo, cashoutCrashBet, markCrashBetLost, handlePlaceBet, updateSlot]);

  useEffect(() => {
    if (selectedGame !== 'aviator') return;
    let rafId = 0;

    const render = (nowPerf: number) => {
      const canvas = canvasRef.current;
      const srv = stateRef.current;
      if (canvas && srv) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          ctx.strokeStyle = 'rgba(255,255,255,0.07)';
          ctx.lineWidth = 1;
          for (let i = 1; i <= 5; i++) {
            const y = (h / 6) * i;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
          }
          for (let j = 1; j <= 6; j++) {
            const x = (w / 7) * j;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
          }

          // Parallax starfield & drifting radar particles during flight
          const flightSpeed = srv.phase === 'flying' ? 2.6 : 0.45;
          ctx.fillStyle = 'rgba(255,255,255,0.32)';
          for (let s = 0; s < 22; s++) {
            const sx = ((s * 109 - nowPerf * 0.055 * flightSpeed) % w + w) % w;
            const sy = (s * 47) % (h - 50);
            ctx.fillRect(sx, sy, srv.phase === 'flying' ? 7 : 2, 1.5);
          }

          ctx.strokeStyle = 'rgba(156,232,0,0.22)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(28, h - 28);
          ctx.lineTo(w - 28, h - 28);
          ctx.stroke();

          const propPhase = nowPerf * 0.032;

          if (srv.phase === 'betting') {
            crashAnimRef.current = null;
            drawAviatorPlane(ctx, 56, h - 42, -0.06, propPhase * 0.65, false, 0);
          } else {
            const dtSec = Math.max(0, (nowPerf - lastPollAtRef.current) / 1000);
            const smoothMult =
              srv.phase === 'flying'
                ? Math.max(1.0, srv.currentMultiplier * Math.exp(0.088 * Math.min(0.25, dtSec)))
                : srv.currentMultiplier;

            const progress = Math.min(1, Math.log(Math.max(1, smoothMult)) / Math.log(14));
            const curveX = 48 + progress * (w - 115);
            const curveY = h - 38 - progress * (h - 95);

            const grad = ctx.createLinearGradient(0, curveY, 0, h);
            if (srv.phase === 'crashed') {
              grad.addColorStop(0, 'rgba(244, 63, 94, 0.36)');
              grad.addColorStop(1, 'rgba(244, 63, 94, 0.0)');
            } else {
              grad.addColorStop(0, 'rgba(156, 232, 0, 0.36)');
              grad.addColorStop(1, 'rgba(156, 232, 0, 0.0)');
            }

            ctx.beginPath();
            ctx.moveTo(36, h - 30);
            ctx.quadraticCurveTo(curveX * 0.58, h - 30, curveX, curveY);
            ctx.lineTo(curveX, h - 30);
            ctx.closePath();
            ctx.fillStyle = grad;
            ctx.fill();

            ctx.beginPath();
            ctx.moveTo(36, h - 30);
            ctx.quadraticCurveTo(curveX * 0.58, h - 30, curveX, curveY);
            ctx.strokeStyle = srv.phase === 'crashed' ? '#F43F5E' : '#9CE800';
            ctx.lineWidth = 4;
            ctx.stroke();

            if (srv.phase === 'flying') {
              crashAnimRef.current = null;
              const pitch = -0.22 - progress * 0.28 + Math.sin(nowPerf * 0.006) * 0.03;
              drawAviatorPlane(ctx, curveX, curveY - 8, pitch, propPhase, false, 0);
            } else {
              if (!crashAnimRef.current || crashAnimRef.current.roundId !== srv.roundId) {
                casinoSfx.boom();
                crashAnimRef.current = {
                  roundId: srv.roundId,
                  startedAt: nowPerf,
                  lastX: curveX,
                  lastY: curveY - 8,
                };
              }
              const elapsedDie = (nowPerf - crashAnimRef.current.startedAt) / 1000;
              const dieT = Math.min(1, elapsedDie / 1.45);

              for (let p = 0; p < 10; p++) {
                const age = Math.max(0, elapsedDie - p * 0.055);
                if (age <= 0 || age > 1.2) continue;
                const px = crashAnimRef.current.lastX + age * 45 + Math.sin(p * 2.1) * 14;
                const py = crashAnimRef.current.lastY + age * age * 120 - Math.cos(p * 1.7) * 10;
                const radius = 5 + age * 18;
                ctx.beginPath();
                ctx.arc(px, py, radius, 0, Math.PI * 2);
                ctx.fillStyle =
                  p % 2 === 0
                    ? `rgba(249, 115, 22, ${Math.max(0, 0.45 - age * 0.35)})`
                    : `rgba(100, 116, 139, ${Math.max(0, 0.5 - age * 0.38)})`;
                ctx.fill();
              }

              if (dieT < 1) {
                const fallX = crashAnimRef.current.lastX + elapsedDie * 95;
                const fallY = crashAnimRef.current.lastY + elapsedDie * elapsedDie * 230;
                const shake = Math.sin(nowPerf * 0.09) * 0.14 * (1 - dieT);
                const noseDownAngle = 0.25 + dieT * 1.15 + shake;
                drawAviatorPlane(ctx, fallX, fallY, noseDownAngle, propPhase * (1 - dieT), true, dieT);
              }
            }
          }
        }
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [selectedGame]);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CASINO_CATALOG.filter((g) => {
      if (onlyFavorites && !favorites.includes(g.id)) return false;
      if (q && !g.title.toLowerCase().includes(q) && !g.subtitle.toLowerCase().includes(q)) return false;
      if (lobbyFilter === 'Popular') return g.popular;
      if (lobbyFilter === 'Hot') return g.hot;
      if (
        lobbyFilter === 'Crash & Flight' ||
        lobbyFilter === 'Card & Table' ||
        lobbyFilter === 'Arcade & Grid' ||
        lobbyFilter === 'Slots & Scratch'
      ) {
        return g.category === lobbyFilter;
      }
      return true;
    });
  }, [favorites, lobbyFilter, onlyFavorites, searchQuery]);

  const favoriteGames = useMemo(
    () => CASINO_CATALOG.filter((g) => favorites.includes(g.id)),
    [favorites],
  );

  const badgeStyle = (color?: 'amber' | 'lime' | 'purple' | 'rose') => {
    if (color === 'amber') return 'bg-gradient-to-r from-amber-500 to-orange-500 text-white';
    if (color === 'purple') return 'bg-fuchsia-600 text-white';
    if (color === 'rose') return 'bg-rose-600 text-white';
    return 'bg-[#9CE800] text-[#1B2023]';
  };

  const renderGameTile = (game: (typeof CASINO_CATALOG)[number]) => {
    const isFav = favorites.includes(game.id);
    return (
      <div
        key={game.id}
        className="group relative aspect-square rounded-xl overflow-hidden bg-[#1D2225] border border-white/10 hover:border-[#9CE800] transition-all cursor-pointer shadow-md"
        onClick={() => setSelectedGame(game.id)}
      >
        <CasinoTileArtwork id={game.id} title={game.title} />

        {game.badge && (
          <div
            className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-extrabold shadow flex items-center gap-1 ${badgeStyle(game.badgeColor)}`}
          >
            {game.badge === '4x Bets' && <Flame className="w-3 h-3" />}
            <span>{game.badge}</span>
          </div>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleFavorite(game.id);
          }}
          aria-label={`Toggle favorite ${game.title}`}
          className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/55 hover:bg-black/80 flex items-center justify-center transition-colors cursor-pointer"
        >
          <Star
            className={`w-4 h-4 ${isFav ? 'text-[#9CE800] fill-[#9CE800]' : 'text-white/80'}`}
          />
        </button>
      </div>
    );
  };

  // --- CASINO LOBBY VIEW (Matches betPawa.co.tz/casino layout) ---
  if (!selectedGame) {
    return (
      <div className="bg-[#121618] text-white min-h-[calc(100vh-140px)]">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-5 py-4 space-y-5">
          {/* betPawa-Style Dark Filter Pill Ribbon */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Search casino games"
              className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center border cursor-pointer ${
                searchOpen
                  ? 'bg-[#9CE800] text-[#1B2023] border-[#9CE800]'
                  : 'bg-[#252A2D] text-slate-200 border-white/10 hover:border-white/30'
              }`}
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setOnlyFavorites((v) => !v)}
              aria-label="Filter favorite games"
              className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center border cursor-pointer ${
                onlyFavorites
                  ? 'bg-[#9CE800] text-[#1B2023] border-[#9CE800]'
                  : 'bg-[#252A2D] text-slate-200 border-white/10 hover:border-white/30'
              }`}
            >
              <Star className={`w-4 h-4 ${onlyFavorites ? 'fill-[#1B2023]' : ''}`} />
            </button>

            {(
              [
                'Home',
                'All',
                'Popular',
                'Hot',
                'Crash & Flight',
                'Card & Table',
                'Arcade & Grid',
                'Slots & Scratch',
              ] as const
            ).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setLobbyFilter(cat)}
                className={`px-3.5 py-2 rounded-full text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  lobbyFilter === cat
                    ? 'bg-[#6F9F00] text-white border border-[#9CE800]/60'
                    : 'bg-[#252A2D] text-slate-200 border border-white/10 hover:bg-[#32383C]'
                }`}
              >
                {cat === 'Popular' && '💥 '}
                {cat === 'Hot' && '🔥 '}
                {cat}
              </button>
            ))}
          </div>

          {searchOpen && (
            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Roulette, Blackjack, Plinko, Penalty, Keno, Aviator..."
                className="w-full pl-9 pr-9 py-2 rounded-lg bg-[#1F2427] border border-white/15 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#9CE800]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {/* Favorites Section */}
          {lobbyFilter === 'Home' && !onlyFavorites && !searchQuery && favoriteGames.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Star className="w-4 h-4 text-slate-300" />
                <h2 className="text-sm sm:text-base font-extrabold text-white">Favorites</h2>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
                {favoriteGames.map(renderGameTile)}
              </div>
            </section>
          )}

          {/* Popular in Tanzania / Filtered Casino Grid */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-2">
                <span className="inline-block w-4 h-3 rounded-xs bg-gradient-to-br from-emerald-500 via-black to-sky-400 border border-white/20" />
                <span>
                  {onlyFavorites
                    ? 'Your Favorite Games'
                    : lobbyFilter === 'Home'
                      ? 'Popular in Tanzania'
                      : `${lobbyFilter} Games (${filteredGames.length})`}
                </span>
              </h2>
              <span className="text-xs text-slate-400 font-semibold">
                {CASINO_CATALOG.length} Instant Games
              </span>
            </div>

            {filteredGames.length === 0 ? (
              <div className="p-8 rounded-xl bg-[#1D2225] border border-white/10 text-center text-xs text-slate-300">
                No casino games matched your filter.
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
                {filteredGames.map(renderGameTile)}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  // --- ACTIVE GAME VIEW ---
  const renderBetPanel = (slotId: SlotId) => {
    const panel = slots[slotId];
    const hasActiveThisRound = Boolean(panel.activeBet && state && panel.activeBet.roundId === state.roundId);
    const canCashout = Boolean(hasActiveThisRound && state?.phase === 'flying');
    const livePayout = Math.round((panel.activeBet?.stake ?? 0) * (state?.currentMultiplier ?? 1));

    return (
      <div className="bg-white border border-[#E2E5DF] rounded-lg p-3.5 space-y-3 shadow-xs text-[#252A2D]">
        <div className="flex items-center justify-between pb-2 border-b border-[#E2E5DF]">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-[#252A2D] text-[#9CE800] text-[11px] font-extrabold">
              BET {slotId}
            </span>
            <span className="text-xs font-bold text-[#252A2D]">
              {slotId === 1 ? 'Primary Ticket' : 'Secondary Ticket'}
            </span>
          </div>

          <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#252A2D] cursor-pointer">
            <Repeat className={`w-3.5 h-3.5 ${panel.autoBet ? 'text-[#497B00]' : 'text-[#6F7679]'}`} />
            <span>Auto Bet</span>
            <input
              type="checkbox"
              checked={panel.autoBet}
              onChange={(e) => updateSlot(slotId, { autoBet: e.target.checked })}
              className="rounded border-[#D4D8D2] accent-[#497B00]"
            />
          </label>
        </div>

        {privateInfo && (
          <div className="px-2.5 py-1.5 rounded bg-[#F4F5F0] border border-[#E2E5DF] flex items-center justify-between text-[11px]">
            <span className="font-bold text-[#6F7679]">Balance</span>
            <span className="font-mono-num font-extrabold text-[#252A2D]">
              {(privateInfo.cashBalance + privateInfo.bonusBalance + privateInfo.giftBalance).toLocaleString()} TZS
            </span>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-[#252A2D]">Stake (TZS)</span>
            <button
              type="button"
              onClick={onOpenWallet}
              className="text-[#497B00] hover:underline font-bold cursor-pointer"
            >
              Deposit
            </button>
          </div>
          <input
            type="number"
            min={100}
            max={2000000}
            value={panel.stake}
            onChange={(e) => updateSlot(slotId, { stake: e.target.value })}
            className="w-full px-3 py-1.5 rounded bg-[#F4F5F0] border border-[#D4D8D2] text-sm font-bold text-[#252A2D] font-mono-num focus:outline-none focus:border-[#252A2D]"
          />
          <div className="grid grid-cols-4 gap-1">
            {[500, 1000, 5000, 20000].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => updateSlot(slotId, { stake: String(c) })}
                className="py-1 rounded bg-[#F4F5F0] border border-[#D4D8D2] hover:border-[#252A2D] text-[11px] font-mono-num font-bold text-[#252A2D] cursor-pointer"
              >
                {c.toLocaleString()}
              </button>
            ))}
          </div>
        </div>

        <div className="p-2.5 rounded bg-[#F4F5F0] border border-[#E2E5DF] space-y-1.5">
          <label className="flex items-center justify-between text-[11px] font-bold text-[#252A2D] cursor-pointer">
            <span>Auto Cashout</span>
            <input
              type="checkbox"
              checked={panel.useAutoCashout}
              onChange={(e) => updateSlot(slotId, { useAutoCashout: e.target.checked })}
              className="rounded border-[#D4D8D2] accent-[#497B00]"
            />
          </label>
          {panel.useAutoCashout && (
            <div className="flex items-center gap-2">
              <input
                type="number"
                step="0.1"
                min="1.05"
                max="100"
                value={panel.autoCashout}
                onChange={(e) => updateSlot(slotId, { autoCashout: e.target.value })}
                className="w-full px-2.5 py-1 rounded bg-white border border-[#D4D8D2] text-xs font-bold text-[#252A2D] font-mono-num"
              />
              <span className="text-xs font-extrabold text-[#6F7679]">x</span>
            </div>
          )}
        </div>

        {panel.msg && (
          <div
            className={`px-2.5 py-1.5 rounded text-[11px] font-semibold border ${
              panel.msg.ok
                ? 'bg-[#E9F9C4] border-[#9CE800] text-[#1B2023]'
                : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}
          >
            {panel.msg.text}
          </div>
        )}

        {canCashout ? (
          <button
            type="button"
            disabled={panel.busy}
            onClick={() => void handleCashout(slotId)}
            className="w-full py-3 rounded bg-[#9CE800] hover:bg-[#ADFA0D] text-[#1B2023] text-sm font-extrabold font-mono-num transition-colors cursor-pointer"
          >
            CASH OUT {livePayout.toLocaleString()} TZS
          </button>
        ) : (
          <button
            type="button"
            disabled={panel.busy || hasActiveThisRound}
            onClick={() => void handlePlaceBet(slotId)}
            className="w-full py-3 rounded bg-[#252A2D] hover:bg-[#353B3F] disabled:opacity-55 text-[#9CE800] text-xs font-extrabold transition-colors cursor-pointer"
          >
            {!firebaseUser
              ? `Login to Place Bet ${slotId}`
              : hasActiveThisRound
                ? `Bet ${slotId} Active (${panel.activeBet?.stake.toLocaleString()} TZS)`
                : state?.phase === 'betting'
                  ? `Place Bet ${slotId} (${Math.ceil((state.countdownMs ?? 0) / 1000)}s)`
                  : panel.autoBet
                    ? `Auto Bet ${slotId} Armed`
                    : 'Wait for Next Takeoff'}
          </button>
        )}
      </div>
    );
  };

  const displayedFeedBets = (state?.bets ?? []).filter((b) =>
    feedFilter === 'wins' ? Boolean(b.cashedOutAt) : true,
  );
  const currentMeta = CASINO_CATALOG.find((g) => g.id === selectedGame);

  return (
    <div className="bg-[#121618] min-h-[calc(100vh-140px)]">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-5 py-4 space-y-4">
        {/* Back to Casino Lobby + Quick Switcher Strip */}
        <div className="bg-[#1E2427] border border-white/10 rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => setSelectedGame(null)}
              className="px-3 py-1.5 rounded bg-[#252A2D] hover:bg-[#353B3F] text-[#9CE800] text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Casino Lobby</span>
            </button>
            <span className="text-xs font-extrabold text-white px-1 shrink-0">
              {currentMeta?.title}
            </span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {CASINO_CATALOG.slice(0, 12).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setSelectedGame(g.id)}
                className={`px-2.5 py-1 rounded text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedGame === g.id
                    ? 'bg-[#9CE800] text-[#1B2023]'
                    : 'bg-[#252A2D] text-slate-300 hover:text-white'
                }`}
              >
                {g.title}
              </button>
            ))}
          </div>
        </div>

        {selectedGame === 'heads-tails' ? (
          <div className="space-y-3">
            <HeadsTailsGame onOpenWallet={onOpenWallet} />
            <CasinoGameBottomBar
              title="Heads & Tails"
              rules="Pick Heads or Tails before tossing the 3D coin. Every winning flip pays 1.96x stake straight to your VieBet balance."
              isFavorite={favorites.includes('heads-tails')}
              onToggleFavorite={() => toggleFavorite('heads-tails')}
              onCloseGame={() => setSelectedGame(null)}
              onOpenWallet={onOpenWallet}
            />
          </div>
        ) : selectedGame === 'slot777' ? (
          <Slot777Game
            isFavorite={favorites.includes('slot777')}
            onToggleFavorite={() => toggleFavorite('slot777')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={onOpenWallet}
          />
        ) : selectedGame === 'wheel' ? (
          <WheelOfLuckGame
            isFavorite={favorites.includes('wheel')}
            onToggleFavorite={() => toggleFavorite('wheel')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={onOpenWallet}
          />
        ) : selectedGame === 'mines' ? (
          <PawaHeroMinesGame
            isFavorite={favorites.includes('mines')}
            onToggleFavorite={() => toggleFavorite('mines')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={onOpenWallet}
          />
        ) : selectedGame === 'dice' ? (
          <GoldenDiceGame
            isFavorite={favorites.includes('dice')}
            onToggleFavorite={() => toggleFavorite('dice')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={onOpenWallet}
          />
        ) : selectedGame === 'roulette' ? (
          <RouletteGame
            isFavorite={favorites.includes('roulette')}
            onToggleFavorite={() => toggleFavorite('roulette')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={onOpenWallet}
          />
        ) : selectedGame === 'blackjack' ? (
          <BlackjackGame
            isFavorite={favorites.includes('blackjack')}
            onToggleFavorite={() => toggleFavorite('blackjack')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={onOpenWallet}
          />
        ) : selectedGame === 'baccarat' ? (
          <BaccaratGame
            isFavorite={favorites.includes('baccarat')}
            onToggleFavorite={() => toggleFavorite('baccarat')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={onOpenWallet}
          />
        ) : selectedGame === 'poker' ? (
          <VideoPokerGame
            isFavorite={favorites.includes('poker')}
            onToggleFavorite={() => toggleFavorite('poker')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={onOpenWallet}
          />
        ) : selectedGame === 'hilo' ? (
          <HiLoGame
            isFavorite={favorites.includes('hilo')}
            onToggleFavorite={() => toggleFavorite('hilo')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={onOpenWallet}
          />
        ) : selectedGame === 'plinko' ? (
          <PlinkoGame
            isFavorite={favorites.includes('plinko')}
            onToggleFavorite={() => toggleFavorite('plinko')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={onOpenWallet}
          />
        ) : selectedGame === 'tower' ? (
          <DragonTowerGame
            isFavorite={favorites.includes('tower')}
            onToggleFavorite={() => toggleFavorite('tower')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={onOpenWallet}
          />
        ) : selectedGame === 'keno' ? (
          <KenoGame
            isFavorite={favorites.includes('keno')}
            onToggleFavorite={() => toggleFavorite('keno')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={onOpenWallet}
          />
        ) : selectedGame === 'scratch' ? (
          <ScratchCardGame
            isFavorite={favorites.includes('scratch')}
            onToggleFavorite={() => toggleFavorite('scratch')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={onOpenWallet}
          />
        ) : selectedGame === 'penalty' ? (
          <PenaltyShootoutGame
            isFavorite={favorites.includes('penalty')}
            onToggleFavorite={() => toggleFavorite('penalty')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={onOpenWallet}
          />
        ) : selectedGame === 'limbo' ? (
          <LimboGame
            isFavorite={favorites.includes('limbo')}
            onToggleFavorite={() => toggleFavorite('limbo')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={onOpenWallet}
          />
        ) : selectedGame === 'sicbo' ? (
          <SicBoGame
            isFavorite={favorites.includes('sicbo')}
            onToggleFavorite={() => toggleFavorite('sicbo')}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={onOpenWallet}
          />
        ) : selectedGame === 'jetx' ||
          selectedGame === 'air-ace' ||
          selectedGame === 'navigator' ||
          selectedGame === 'fury-flight' ? (
          <FlightInstantGame
            gameId={selectedGame}
            title={currentMeta?.title || 'Flight'}
            subtitle={currentMeta?.subtitle || 'Instant Flight Multiplier'}
            isFavorite={favorites.includes(selectedGame)}
            onToggleFavorite={() => toggleFavorite(selectedGame)}
            onCloseGame={() => setSelectedGame(null)}
            onOpenWallet={onOpenWallet}
          />
        ) : (
          /* AVIATOR LIVE MULTIPLAYER CRASH STAGE */
          <>
            <div className="p-2.5 rounded-lg bg-[#252A2D] text-white flex items-center gap-2 overflow-x-auto shadow-xs">
              <span className="text-xs font-extrabold text-[#9CE800] shrink-0 px-2">
                Aviator History
              </span>
              {(state?.history ?? []).map((h) => (
                <span
                  key={h.roundId}
                  className={`px-2.5 py-1 rounded text-xs font-extrabold font-mono-num shrink-0 ${
                    h.crashPoint >= 10
                      ? 'bg-[#9CE800] text-[#1B2023]'
                      : h.crashPoint >= 2
                        ? 'bg-[#353B3F] text-[#9CE800]'
                        : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {h.crashPoint.toFixed(2)}x
                </span>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-8 space-y-4">
                <div className="relative rounded-lg overflow-hidden border border-[#252A2D] bg-[#14181B] h-[320px] sm:h-[360px] shadow-sm">
                  <img
                    src="/src/assets/images/aviator_cover_plane_1796369391891.jpg"
                    alt="VieBet Aviator stunt plane flight radar"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-30"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#14181B] via-[#14181B]/60 to-[#14181B]/35" />

                  <div className="relative z-20 px-4 pt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-black/55 border border-white/10 text-slate-200 font-bold">
                        Round #{state?.roundId ?? '...'}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-black/55 border border-white/10 text-[#9CE800] font-bold">
                        {state?.stats?.totalBets ?? state?.bets.length ?? 0} Players
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 font-bold">
                        {state?.stats?.cashedOutCount ?? 0} Wins
                      </span>
                      <span className="px-2 py-0.5 rounded bg-black/55 border border-white/10 text-slate-200 font-bold">
                        {(state?.stats?.totalWon ?? 0).toLocaleString()} TZS Won
                      </span>
                    </div>
                  </div>

                  <canvas
                    ref={canvasRef}
                    width={800}
                    height={340}
                    className="absolute inset-0 z-10 w-full h-full"
                  />

                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center pointer-events-none">
                    {state?.phase === 'betting' ? (
                      <div className="text-center space-y-1.5">
                        <div className="text-xs font-extrabold uppercase tracking-widest text-[#9CE800]">
                          Preparing Runway · Next Takeoff In
                        </div>
                        <div className="text-5xl font-extrabold text-white font-mono-num">
                          {((state.countdownMs ?? 0) / 1000).toFixed(1)}s
                        </div>
                        <div className="text-xs text-slate-300">Lock Bet 1 &amp; Bet 2 before launch</div>
                      </div>
                    ) : (
                      <div className="text-center space-y-1">
                        <div
                          className={`text-5xl sm:text-6xl font-extrabold font-mono-num drop-shadow ${
                            state?.phase === 'crashed' ? 'text-rose-500' : 'text-[#9CE800]'
                          }`}
                        >
                          {(state?.currentMultiplier ?? 1).toFixed(2)}x
                        </div>
                        {state?.phase === 'crashed' && (
                          <div className="px-3 py-1 rounded bg-rose-600/85 text-white text-xs font-extrabold uppercase tracking-wider inline-block">
                            Crashed · Plane Went Down
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {renderBetPanel(1)}
                  {renderBetPanel(2)}
                </div>
              </div>

              <div className="lg:col-span-4 space-y-4">
                <div className="p-4 rounded-lg bg-white border border-[#E2E5DF] space-y-3 shadow-xs">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold text-[#252A2D] uppercase tracking-wide flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#497B00]" />
                      <span>Live Players ({state?.bets.length ?? 0})</span>
                    </h3>
                    <span className="text-[11px] font-mono-num font-extrabold text-[#497B00] flex items-center gap-1">
                      <Trophy className="w-3 h-3" />
                      {state?.stats?.cashedOutCount ?? 0} Cashed Out
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-center p-2 rounded bg-[#F4F5F0] border border-[#E2E5DF] font-mono-num">
                    <div>
                      <div className="text-[10px] text-[#6F7679] font-sans">Bets</div>
                      <div className="text-xs font-extrabold text-[#252A2D]">
                        {state?.stats?.totalBets ?? 0}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6F7679] font-sans">Wins</div>
                      <div className="text-xs font-extrabold text-[#497B00]">
                        {state?.stats?.cashedOutCount ?? 0}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6F7679] font-sans">Paid Out</div>
                      <div className="text-xs font-extrabold text-[#252A2D]">
                        {(state?.stats?.totalWon ?? 0).toLocaleString()}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded bg-[#F4F5F0] border border-[#E2E5DF]">
                    <button
                      type="button"
                      onClick={() => setFeedFilter('all')}
                      className={`py-1 rounded text-[11px] font-bold cursor-pointer ${
                        feedFilter === 'all' ? 'bg-white text-[#252A2D] shadow-2xs' : 'text-[#6F7679]'
                      }`}
                    >
                      All Bets ({state?.bets.length ?? 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFeedFilter('wins')}
                      className={`py-1 rounded text-[11px] font-bold cursor-pointer ${
                        feedFilter === 'wins' ? 'bg-white text-[#497B00] shadow-2xs' : 'text-[#6F7679]'
                      }`}
                    >
                      Wins Only ({state?.stats?.cashedOutCount ?? 0})
                    </button>
                  </div>

                  {displayedFeedBets.length > 0 ? (
                    <div className="space-y-1.5 max-h-72 overflow-y-auto text-xs">
                      {displayedFeedBets.map((b) => {
                        const isMine = !b.isBot;
                        return (
                          <div
                            key={b.betId}
                            className={`flex items-center justify-between py-1.5 px-2.5 rounded border ${
                              b.cashedOutAt
                                ? 'bg-[#E9F9C4]/65 border-[#9CE800]/60'
                                : isMine
                                  ? 'bg-amber-50 border-amber-300'
                                  : 'bg-[#F4F5F0] border-transparent'
                            }`}
                          >
                            <div className="min-w-0 pr-2">
                              <div className="text-[#252A2D] font-bold truncate flex items-center gap-1">
                                <span>{b.userName}</span>
                                {isMine && (
                                  <span className="px-1 py-0.2 rounded bg-[#252A2D] text-[#9CE800] text-[9px] font-extrabold">
                                    YOU
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] font-mono-num text-[#6F7679]">
                                Stake: {b.stake.toLocaleString()} TZS
                              </div>
                            </div>
                            <div className="font-mono-num text-right shrink-0">
                              {b.cashedOutAt ? (
                                <>
                                  <div className="text-[#497B00] font-extrabold">
                                    {b.cashedOutAt.toFixed(2)}x
                                  </div>
                                  <div className="text-[10px] font-bold text-[#1B2023]">
                                    +{(b.payout ?? 0).toLocaleString()}
                                  </div>
                                </>
                              ) : (
                                <span className="text-[11px] text-[#6F7679] font-semibold">
                                  {state?.phase === 'crashed' ? 'Crashed' : 'In Flight'}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-[#6F7679] py-6 text-center">
                      {feedFilter === 'wins'
                        ? 'Waiting for first cashout this flight...'
                        : 'Loading round players...'}
                    </p>
                  )}
                </div>

                <div className="p-4 rounded-lg bg-white border border-[#E2E5DF] space-y-2 shadow-xs">
                  <h3 className="text-xs font-extrabold text-[#252A2D] uppercase tracking-wide">
                    Your Aviator History ({crashBets.length})
                  </h3>
                  {crashBets.length > 0 ? (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto text-xs">
                      {crashBets.slice(0, 14).map((b) => (
                        <div
                          key={b.id}
                          className="flex items-center justify-between py-1.5 px-2.5 rounded bg-[#F4F5F0] font-mono-num"
                        >
                          <span className="text-[#6F7679]">
                            #{b.roundId} · {b.stake.toLocaleString()}
                          </span>
                          <span
                            className={
                              b.status === 'cashed_out'
                                ? 'text-[#497B00] font-extrabold'
                                : b.status === 'crashed'
                                  ? 'text-rose-600 font-bold'
                                  : 'text-amber-600 font-bold'
                            }
                          >
                            {b.status === 'cashed_out'
                              ? `${(b.cashoutMultiplier ?? 1).toFixed(2)}x (+${b.payout.toLocaleString()})`
                              : b.status === 'crashed'
                                ? `Crashed ${(b.crashPoint ?? 1).toFixed(2)}x`
                                : 'Active'}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#6F7679] py-4">Place Bet 1 or Bet 2 to start flying.</p>
                  )}
                </div>
              </div>
            </div>

            <CasinoGameBottomBar
              title="Aviator"
              rules="Lock Bet 1 and/or Bet 2 before takeoff. Watch the multiplier climb and hit Cash Out (or set Auto Cashout) before the plane flies away!"
              isFavorite={favorites.includes('aviator')}
              onToggleFavorite={() => toggleFavorite('aviator')}
              onCloseGame={() => setSelectedGame(null)}
              onOpenWallet={onOpenWallet}
            />
          </>
        )}
      </div>
    </div>
  );
}
