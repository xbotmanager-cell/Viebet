import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Crown,
  Diamond,
  Flame,
  Gem,
  Rocket,
  RotateCcw,
  Shield,
  Skull,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import { casinoSfx } from '../../lib/casinoAudio';
import { CasinoGameBottomBar, WalletStakeBox, useCasinoControls } from '../CasinoGames';

interface GameCommonProps {
  onCloseGame?: () => void;
  onOpenWallet?: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
}

// ---------------------------------------------------------------------------
// 1. PLINKO NEON (60fps HTML5 Canvas Peg Bounce Physics)
// ---------------------------------------------------------------------------
const PLINKO_TABLES: Record<number, Record<'low' | 'medium' | 'high', number[]>> = {
  8: {
    low: [5.6, 2.1, 1.1, 1, 0.5, 1, 1.1, 2.1, 5.6],
    medium: [13, 3, 1.3, 0.7, 0.4, 0.7, 1.3, 3, 13],
    high: [29, 4, 1.5, 0.3, 0.2, 0.3, 1.5, 4, 29],
  },
  12: {
    low: [8.9, 3, 1.6, 1.4, 1.1, 1, 0.5, 1, 1.1, 1.4, 1.6, 3, 8.9],
    medium: [25, 11, 4, 2, 1.1, 0.6, 0.3, 0.6, 1.1, 2, 4, 11, 25],
    high: [130, 26, 9, 4, 1.5, 0.3, 0.2, 0.3, 1.5, 4, 9, 26, 130],
  },
  14: {
    low: [7.1, 4, 1.9, 1.4, 1.3, 1.1, 1, 0.5, 1, 1.1, 1.3, 1.4, 1.9, 4, 7.1],
    medium: [58, 15, 7, 4, 1.9, 1, 0.5, 0.2, 0.5, 1, 1.9, 4, 7, 15, 58],
    high: [420, 56, 18, 5, 1.9, 0.3, 0.2, 0.2, 0.2, 0.3, 1.9, 5, 18, 56, 420],
  },
};

interface ActivePlinkoBall {
  id: number;
  path: (0 | 1)[];
  rows: number;
  startTime: number;
  stepMs: number;
  lastStepSound: number;
  bucketIndex: number;
  multiplier: number;
  payout: number;
  settled: boolean;
}

export function PlinkoGame({ onCloseGame, onOpenWallet, isFavorite, onToggleFavorite }: GameCommonProps) {
  const controls = useCasinoControls();
  const [rows, setRows] = useState<8 | 12 | 14>(12);
  const [risk, setRisk] = useState<'low' | 'medium' | 'high'>('medium');
  const [dropping, setDropping] = useState(false);
  const [lastDrop, setLastDrop] = useState<{ mult: number; payout: number; bucket: number } | null>(null);
  const [history, setHistory] = useState<{ id: number; mult: number }[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ballsRef = useRef<ActivePlinkoBall[]>([]);
  const pegGlowRef = useRef<Map<string, number>>(new Map());
  const bucketFlashRef = useRef<{ idx: number; ts: number } | null>(null);
  const nextBallId = useRef(1);
  const controlsRef = useRef(controls);
  controlsRef.current = controls;

  const mults = PLINKO_TABLES[rows][risk];

  useEffect(() => {
    let raf = 0;
    const render = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const W = canvas.width;
          const H = canvas.height;
          ctx.clearRect(0, 0, W, H);

          const topY = 34;
          const botY = H - 56;
          const rowGap = (botY - topY) / rows;
          const maxCols = rows + 2;
          const colGap = (W - 44) / maxCols;
          const cx = W / 2;

          // Subtle background radial
          const bg = ctx.createRadialGradient(cx, H * 0.35, 10, cx, H * 0.5, W * 0.6);
          bg.addColorStop(0, 'rgba(156,232,0,0.08)');
          bg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, W, H);

          // Draw pegs
          for (let r = 0; r < rows; r++) {
            const pegCount = r + 3;
            const y = topY + r * rowGap;
            for (let p = 0; p < pegCount; p++) {
              const x = cx + (p - (pegCount - 1) / 2) * colGap;
              const key = `${r}_${p}`;
              const glowTs = pegGlowRef.current.get(key) ?? 0;
              const glowAge = now - glowTs;
              const glowing = glowAge >= 0 && glowAge < 320;
              const intensity = glowing ? 1 - glowAge / 320 : 0;

              if (intensity > 0) {
                ctx.beginPath();
                ctx.arc(x, y, 4 + intensity * 6, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(156, 232, 0, ${intensity * 0.35})`;
                ctx.fill();
              }

              ctx.beginPath();
              ctx.arc(x, y, rows === 14 ? 3.2 : 4, 0, Math.PI * 2);
              ctx.fillStyle = intensity > 0.1 ? '#9CE800' : '#E2E8F0';
              ctx.fill();
            }
          }

          // Update & draw active balls
          const active: ActivePlinkoBall[] = [];
          for (const b of ballsRef.current) {
            const elapsed = now - b.startTime;
            const totalSteps = b.rows;
            const rawStep = elapsed / b.stepMs;
            const stepIdx = Math.min(totalSteps - 1, Math.floor(rawStep));
            const frac = Math.min(1, rawStep - stepIdx);

            // Compute cumulative horizontal offset at start and end of current peg bounce
            let offsetStart = 0;
            for (let i = 0; i < stepIdx; i++) {
              offsetStart += b.path[i] === 1 ? 0.5 : -0.5;
            }
            const dir = b.path[stepIdx] ?? 0;
            const offsetEnd = offsetStart + (dir === 1 ? 0.5 : -0.5);

            // Sound & peg flash when hitting peg at start of step
            if (stepIdx > b.lastStepSound && rawStep < totalSteps) {
              b.lastStepSound = stepIdx;
              casinoSfx.plinkoPeg(stepIdx);
              const pegIndex = Math.round(offsetStart + (stepIdx + 2) / 2);
              pegGlowRef.current.set(`${stepIdx}_${pegIndex}`, now);
            }

            if (rawStep < totalSteps) {
              const x0 = cx + offsetStart * colGap;
              const x1 = cx + offsetEnd * colGap;
              const y0 = topY + stepIdx * rowGap;
              const y1 = topY + (stepIdx + 1) * rowGap;

              // Parabolic bounce arc between peg rows
              const bx = x0 + (x1 - x0) * frac;
              const arc = Math.sin(frac * Math.PI) * (rowGap * 0.32);
              const by = y0 + (y1 - y0) * frac - arc;

              // Ball trail glow
              ctx.beginPath();
              ctx.arc(bx, by, 10, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(156, 232, 0, 0.28)';
              ctx.fill();

              ctx.beginPath();
              ctx.arc(bx, by, rows === 14 ? 5.5 : 6.5, 0, Math.PI * 2);
              ctx.fillStyle = '#9CE800';
              ctx.fill();
              ctx.strokeStyle = '#FEF08A';
              ctx.lineWidth = 1.5;
              ctx.stroke();

              active.push(b);
            } else if (!b.settled) {
              b.settled = true;
              bucketFlashRef.current = { idx: b.bucketIndex, ts: now };
              setLastDrop({ mult: b.multiplier, payout: b.payout, bucket: b.bucketIndex });
              setHistory((prev) => [{ id: b.id, mult: b.multiplier }, ...prev.slice(0, 11)]);
              if (b.payout > 0) {
                if (b.multiplier >= 2) casinoSfx.win();
                else casinoSfx.tick();
                void controlsRef.current.creditCasinoPayout(b.payout);
              } else {
                casinoSfx.tick();
              }
            }
          }
          ballsRef.current = active;
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [rows]);

  const dropBall = async () => {
    setErr(null);
    if (!controls.firebaseUser) {
      await controls.signInWithGoogle();
      return;
    }
    if (controls.cleanStake < 100 || controls.avail < controls.cleanStake) {
      setErr('Check your stake (min 100 TZS) and wallet balance.');
      return;
    }
    setDropping(true);
    try {
      await controls.deductCasinoStake(controls.cleanStake);
      const res = await fetch('/api/casino/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameId: 'plinko', stake: controls.cleanStake, rows, risk }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Plinko drop failed.');

      const ball: ActivePlinkoBall = {
        id: nextBallId.current++,
        path: data.path,
        rows: data.rows,
        startTime: performance.now(),
        stepMs: 115,
        lastStepSound: -1,
        bucketIndex: data.bucketIndex,
        multiplier: data.multiplier,
        payout: data.payout,
        settled: false,
      };
      ballsRef.current = [...ballsRef.current, ball];
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Plinko failed.');
    } finally {
      setDropping(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-4 bg-[#1E2427] border border-white/10 rounded-xl p-4 space-y-4">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              Physics Peg Pyramid
            </div>
            <h2 className="font-display text-xl font-black text-white">Plinko Neon</h2>
          </div>

          <WalletStakeBox controls={controls} />

          <div className="space-y-1.5">
            <span className="text-xs font-bold text-slate-200 block">Risk Level</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['low', 'medium', 'high'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRisk(r)}
                  className={`py-2 rounded text-xs font-black uppercase cursor-pointer ${
                    risk === r
                      ? 'bg-[#9CE800] text-[#1B2023]'
                      : 'bg-[#121618] text-slate-300 border border-white/10 hover:border-white/25'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-bold text-slate-200 block">Peg Rows</span>
            <div className="grid grid-cols-3 gap-1.5">
              {([8, 12, 14] as const).map((rw) => (
                <button
                  key={rw}
                  type="button"
                  onClick={() => setRows(rw)}
                  className={`py-2 rounded text-xs font-mono-num font-black cursor-pointer ${
                    rows === rw
                      ? 'bg-amber-400 text-[#1B2023]'
                      : 'bg-[#121618] text-slate-300 border border-white/10 hover:border-white/25'
                  }`}
                >
                  {rw} Rows
                </button>
              ))}
            </div>
          </div>

          {err && <div className="text-xs text-rose-400 font-semibold">{err}</div>}

          <button
            type="button"
            disabled={dropping}
            onClick={() => void dropBall()}
            className="w-full py-3.5 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] disabled:opacity-60 text-[#1B2023] text-sm font-black cursor-pointer shadow-[0_0_20px_rgba(156,232,0,0.3)]"
          >
            DROP BALL ({controls.cleanStake.toLocaleString()} TZS)
          </button>

          {history.length > 0 && (
            <div className="space-y-1">
              <div className="text-[11px] font-bold text-slate-400">Recent Drops</div>
              <div className="flex flex-wrap gap-1.5">
                {history.map((h) => (
                  <span
                    key={h.id}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono-num font-black ${
                      h.mult >= 4
                        ? 'bg-[#9CE800] text-[#1B2023]'
                        : h.mult >= 1
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {h.mult}x
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-gradient-to-b from-[#131922] via-[#0B1016] to-[#080B0E] border border-white/10 rounded-xl p-4 sm:p-5 flex flex-col items-center space-y-3">
          <div className="w-full max-w-xl relative">
            <canvas
              ref={canvasRef}
              width={560}
              height={370}
              className="w-full h-auto block rounded-lg"
            />
            {/* Bottom Multiplier Buckets Row */}
            <div
              className="grid gap-1 -mt-8 relative z-10 px-3"
              style={{ gridTemplateColumns: `repeat(${mults.length}, minmax(0, 1fr))` }}
            >
              {mults.map((m, idx) => {
                const distFromCenter = Math.abs(idx - (mults.length - 1) / 2) / ((mults.length - 1) / 2);
                const bgClass =
                  distFromCenter > 0.75
                    ? 'bg-rose-600 text-white border-rose-400'
                    : distFromCenter > 0.4
                      ? 'bg-amber-500 text-[#1B2023] border-amber-300'
                      : 'bg-zinc-800 text-slate-200 border-white/15';
                const hit = lastDrop?.bucket === idx;
                return (
                  <div
                    key={idx}
                    className={`py-1.5 rounded text-center font-mono-num font-black border transition-transform ${
                      rows === 14 ? 'text-[9px]' : 'text-[10px] sm:text-xs'
                    } ${bgClass} ${hit ? 'ring-2 ring-[#9CE800] scale-110' : ''}`}
                  >
                    {m}x
                  </div>
                );
              })}
            </div>
          </div>

          {lastDrop && (
            <div className="px-4 py-1.5 rounded bg-black/50 border border-white/10 font-mono-num text-xs font-black text-white">
              Last Drop: <span className="text-[#9CE800]">{lastDrop.mult}x</span> · Returned{' '}
              <span className="text-[#9CE800]">{lastDrop.payout.toLocaleString()} TZS</span>
            </div>
          )}
        </div>
      </div>

      {onCloseGame && onOpenWallet && (
        <CasinoGameBottomBar
          title="Plinko Neon"
          rules="Select Peg Rows (8, 12, or 14) and Risk (Low, Medium, High), then drop neon balls through the pin pyramid. Outer buckets pay up to 420x."
          isFavorite={isFavorite}
          onToggleFavorite={onToggleFavorite}
          onCloseGame={onCloseGame}
          onOpenWallet={onOpenWallet}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. DRAGON TOWER (8-Floor Vertical Ladder Climb)
// ---------------------------------------------------------------------------
export function DragonTowerGame({ onCloseGame, onOpenWallet, isFavorite, onToggleFavorite }: GameCommonProps) {
  const controls = useCasinoControls();
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [cols, setCols] = useState(3);
  const [currentLevel, setCurrentLevel] = useState(0);
  const [picks, setPicks] = useState<number[]>([]);
  const [rowBombs, setRowBombs] = useState<number[][]>([]);
  const [multiplier, setMultiplier] = useState(1);
  const [payout, setPayout] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const multForRow = (diff: 'easy' | 'medium' | 'hard', lvl: number) => {
    const factor = diff === 'easy' ? 0.97 * (4 / 3) : diff === 'medium' ? 0.97 * (3 / 2) : 0.97 * 3;
    return Math.round(Math.pow(factor, lvl + 1) * 100) / 100;
  };

  const start = async () => {
    setMsg(null);
    if (!controls.firebaseUser) {
      await controls.signInWithGoogle();
      return;
    }
    if (controls.cleanStake < 100 || controls.avail < controls.cleanStake) {
      setMsg('Check stake (min 100 TZS) and wallet balance.');
      return;
    }
    setBusy(true);
    try {
      await controls.deductCasinoStake(controls.cleanStake);
      const res = await fetch('/api/casino/tower/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stake: controls.cleanStake, difficulty }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      casinoSfx.tick();
      setSessionId(data.sessionId);
      setCols(data.cols);
      setCurrentLevel(0);
      setPicks([]);
      setRowBombs([]);
      setMultiplier(1);
      setPayout(controls.cleanStake);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Failed to start tower.');
    } finally {
      setBusy(false);
    }
  };

  const pickTile = async (col: number) => {
    if (!sessionId || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/casino/tower/pick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, col }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (data.hitBomb) {
        casinoSfx.boom();
        setRowBombs(data.fullMap || []);
        setSessionId(null);
        setMsg(`Dragon trap at floor ${data.level + 1}! Try again.`);
      } else {
        const nextPicks = [...picks, col];
        setPicks(nextPicks);
        setCurrentLevel(data.level);
        setMultiplier(data.multiplier);
        setPayout(data.payout);
        if (data.rowBombs) {
          setRowBombs((prev) => {
            const copy = [...prev];
            copy[data.level - 1] = data.rowBombs;
            return copy;
          });
        }
        casinoSfx.gem(data.level);
        if (data.clearedTop) {
          casinoSfx.win();
          setRowBombs(data.fullMap || []);
          setSessionId(null);
          await controls.creditCasinoPayout(data.payout);
          setMsg(`TOP FLOOR CONQUERED @ ${data.multiplier}x · +${data.payout.toLocaleString()} TZS!`);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const cashout = async () => {
    if (!sessionId || currentLevel === 0 || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/casino/tower/cashout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      casinoSfx.win();
      setRowBombs(data.fullMap || []);
      setSessionId(null);
      await controls.creditCasinoPayout(data.payout);
      setMsg(`Cashed out on floor ${currentLevel} @ ${data.multiplier}x · +${data.payout.toLocaleString()} TZS`);
    } finally {
      setBusy(false);
    }
  };

  const displayCols = sessionId ? cols : difficulty === 'easy' ? 4 : 3;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-4 bg-[#1E2427] border border-white/10 rounded-xl p-4 space-y-4">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              8-Floor Progressive Climb
            </div>
            <h2 className="font-display text-xl font-black text-white">Dragon Tower</h2>
          </div>

          <WalletStakeBox controls={controls} disabled={Boolean(sessionId)} />

          <div className="space-y-1.5">
            <span className="text-xs font-bold text-slate-200 block">Difficulty</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['easy', 'medium', 'hard'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  disabled={Boolean(sessionId)}
                  onClick={() => setDifficulty(d)}
                  className={`py-2 rounded text-xs font-black uppercase cursor-pointer ${
                    difficulty === d
                      ? 'bg-[#9CE800] text-[#1B2023]'
                      : 'bg-[#121618] text-slate-300 border border-white/10'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
            <div className="text-[11px] text-slate-400">
              {difficulty === 'easy'
                ? '4 tiles · 1 trap per floor'
                : difficulty === 'medium'
                  ? '3 tiles · 1 trap per floor'
                  : '3 tiles · 2 traps per floor (high multipliers)'}
            </div>
          </div>

          {sessionId ? (
            <button
              type="button"
              disabled={busy || currentLevel === 0}
              onClick={() => void cashout()}
              className="w-full py-3.5 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] disabled:opacity-50 text-[#1B2023] text-sm font-black font-mono-num cursor-pointer"
            >
              CASHOUT {payout.toLocaleString()} TZS ({multiplier.toFixed(2)}x)
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void start()}
              className="w-full py-3.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#1B2023] text-sm font-black cursor-pointer"
            >
              CLIMB TOWER ({controls.cleanStake.toLocaleString()} TZS)
            </button>
          )}

          {msg && (
            <div className="px-3 py-2 rounded bg-black/40 border border-white/10 text-xs font-bold text-[#9CE800]">
              {msg}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-gradient-to-b from-[#2A1008] via-[#170907] to-[#0D0605] border border-amber-500/25 rounded-xl p-4 sm:p-5 flex flex-col items-center">
          <div className="w-full max-w-lg space-y-1.5">
            {Array.from({ length: 8 }, (_, idx) => {
              const lvl = 7 - idx;
              const isCurrent = Boolean(sessionId && currentLevel === lvl);
              const isCleared = lvl < picks.length;
              const pickedCol = picks[lvl];
              const bombs = rowBombs[lvl] ?? [];
              const rowMult = multForRow(difficulty, lvl);

              return (
                <div
                  key={lvl}
                  className={`flex items-center gap-2 p-1.5 rounded-lg border transition-all ${
                    isCurrent
                      ? 'border-[#9CE800] bg-[#9CE800]/10 shadow-[0_0_15px_rgba(156,232,0,0.2)]'
                      : isCleared
                        ? 'border-emerald-500/35 bg-emerald-950/35'
                        : 'border-white/10 bg-black/30'
                  }`}
                >
                  <div className="w-16 shrink-0 text-center font-mono-num text-[11px] font-black text-amber-300">
                    F{lvl + 1} · {rowMult}x
                  </div>
                  <div
                    className="flex-1 grid gap-1.5"
                    style={{ gridTemplateColumns: `repeat(${displayCols}, minmax(0, 1fr))` }}
                  >
                    {Array.from({ length: displayCols }, (_, c) => {
                      const isBomb = bombs.includes(c);
                      const isEgg = isCleared && pickedCol === c;

                      return (
                        <button
                          key={c}
                          type="button"
                          disabled={!isCurrent || busy}
                          onClick={() => void pickTile(c)}
                          className={`h-10 rounded-md border flex items-center justify-center transition-all ${
                            isEgg
                              ? 'bg-[#9CE800] border-[#ADFA0D] text-[#1B2023]'
                              : isBomb
                                ? 'bg-rose-950/90 border-rose-500/70 text-rose-400'
                                : isCurrent
                                  ? 'bg-[#2C1810] hover:bg-amber-500/25 border-amber-400/50 text-amber-200 cursor-pointer'
                                  : 'bg-white/5 border-white/10 text-slate-500'
                          }`}
                        >
                          {isEgg ? (
                            <Gem className="w-4 h-4" />
                          ) : isBomb ? (
                            <Skull className="w-4 h-4" />
                          ) : isCurrent ? (
                            <Flame className="w-4 h-4 opacity-80" />
                          ) : (
                            <span className="w-2 h-2 rounded-full bg-white/15" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {onCloseGame && onOpenWallet && (
        <CasinoGameBottomBar
          title="Dragon Tower"
          rules="Climb from Floor 1 to Floor 8. Pick a safe dragon egg tile on the highlighted floor to advance and grow your multiplier. Cash out any time or conquer Floor 8."
          isFavorite={isFavorite}
          onToggleFavorite={onToggleFavorite}
          onCloseGame={onCloseGame}
          onOpenWallet={onOpenWallet}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. EGYPTIAN KENO (40-Number Grid + 10-Ball Draw Reveal)
// ---------------------------------------------------------------------------
const KENO_PAYTABLES: Record<number, Record<number, number>> = {
  1: { 1: 3.85 },
  2: { 1: 1.8, 2: 5.2 },
  3: { 1: 1, 2: 2.8, 3: 14 },
  4: { 2: 2.2, 3: 6.5, 4: 32 },
  5: { 2: 1.5, 3: 4, 4: 13, 5: 55 },
  6: { 3: 2.5, 4: 8, 5: 25, 6: 80 },
  7: { 3: 2, 4: 5, 5: 15, 6: 45, 7: 100 },
  8: { 3: 1.5, 4: 4, 5: 11, 6: 30, 7: 70, 8: 120 },
  9: { 4: 3, 5: 8, 6: 22, 7: 55, 8: 100, 9: 150 },
  10: { 4: 2.5, 5: 6, 6: 16, 7: 40, 8: 85, 9: 140, 10: 250 },
};

export function KenoGame({ onCloseGame, onOpenWallet, isFavorite, onToggleFavorite }: GameCommonProps) {
  const controls = useCasinoControls();
  const [picks, setPicks] = useState<number[]>([3, 7, 14, 21, 28, 36]);
  const [drawnVisible, setDrawnVisible] = useState<number[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [result, setResult] = useState<{ hits: number[]; multiplier: number; payout: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const toggleNumber = (n: number) => {
    if (drawing) return;
    setResult(null);
    setDrawnVisible([]);
    setPicks((prev) => {
      if (prev.includes(n)) return prev.filter((x) => x !== n);
      if (prev.length >= 10) return prev;
      return [...prev, n].sort((a, b) => a - b);
    });
  };

  const quickPick = () => {
    if (drawing) return;
    setResult(null);
    setDrawnVisible([]);
    const pool = Array.from({ length: 40 }, (_, i) => i + 1).sort(() => Math.random() - 0.5);
    setPicks(pool.slice(0, 6).sort((a, b) => a - b));
  };

  const playKeno = async () => {
    setErr(null);
    if (picks.length === 0) {
      setErr('Pick between 1 and 10 numbers first.');
      return;
    }
    if (!controls.firebaseUser) {
      await controls.signInWithGoogle();
      return;
    }
    if (controls.cleanStake < 100 || controls.avail < controls.cleanStake) {
      setErr('Check your stake (min 100 TZS) and wallet balance.');
      return;
    }
    setDrawing(true);
    setDrawnVisible([]);
    setResult(null);
    try {
      await controls.deductCasinoStake(controls.cleanStake);
      const res = await fetch('/api/casino/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameId: 'keno', stake: controls.cleanStake, picks }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Keno draw failed.');

      const drawn: number[] = data.drawn;
      let hitCounter = 0;
      for (let i = 0; i < drawn.length; i++) {
        await new Promise((r) => setTimeout(r, 110));
        if (!mountedRef.current) return;
        const ball = drawn[i];
        setDrawnVisible((prev) => [...prev, ball]);
        if (picks.includes(ball)) {
          hitCounter += 1;
          casinoSfx.gem(hitCounter);
        } else {
          casinoSfx.tick();
        }
      }

      if (!mountedRef.current) return;
      setResult({ hits: data.hits, multiplier: data.multiplier, payout: data.payout });
      if (data.payout > 0) {
        casinoSfx.win();
        await controls.creditCasinoPayout(data.payout);
      }
    } catch (e) {
      if (mountedRef.current) setErr(e instanceof Error ? e.message : 'Keno error.');
    } finally {
      if (mountedRef.current) setDrawing(false);
    }
  };

  const activeTable = KENO_PAYTABLES[picks.length] ?? {};

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-4 bg-[#1E2427] border border-white/10 rounded-xl p-4 space-y-4">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-purple-300">
              40-Ball Number Draw
            </div>
            <h2 className="font-display text-xl font-black text-white">Egyptian Keno</h2>
          </div>

          <WalletStakeBox controls={controls} disabled={drawing} />

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={drawing}
              onClick={quickPick}
              className="flex-1 py-2 rounded bg-[#252A2D] hover:bg-[#353B3F] border border-white/15 text-xs font-extrabold text-white cursor-pointer"
            >
              Quick Pick (6)
            </button>
            <button
              type="button"
              disabled={drawing}
              onClick={() => {
                setPicks([]);
                setDrawnVisible([]);
                setResult(null);
              }}
              className="px-4 py-2 rounded bg-[#121618] border border-white/10 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
            >
              Clear
            </button>
          </div>

          {err && <div className="text-xs text-rose-400 font-semibold">{err}</div>}

          <button
            type="button"
            disabled={drawing || picks.length === 0}
            onClick={() => void playKeno()}
            className="w-full py-3.5 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] disabled:opacity-60 text-[#1B2023] text-sm font-black cursor-pointer"
          >
            {drawing ? 'DRAWING 10 BALLS...' : `DRAW KENO (${picks.length}/10 PICKS)`}
          </button>
        </div>

        <div className="lg:col-span-8 bg-gradient-to-b from-[#1E1436] to-[#0D0A18] border border-purple-500/25 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-8 gap-1.5 sm:gap-2">
            {Array.from({ length: 40 }, (_, i) => i + 1).map((n) => {
              const isPick = picks.includes(n);
              const isDrawn = drawnVisible.includes(n);
              const isHit = isPick && isDrawn;

              return (
                <button
                  key={n}
                  type="button"
                  disabled={drawing}
                  onClick={() => toggleNumber(n)}
                  className={`h-10 sm:h-11 rounded-lg font-mono-num text-xs sm:text-sm font-black border transition-all cursor-pointer ${
                    isHit
                      ? 'bg-[#9CE800] border-[#ADFA0D] text-[#1B2023] shadow-[0_0_16px_rgba(156,232,0,0.65)] scale-105'
                      : isDrawn
                        ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                        : isPick
                          ? 'bg-purple-600 border-purple-300 text-white shadow'
                          : 'bg-[#17122B] hover:bg-[#241D42] border-white/10 text-slate-200'
                  }`}
                >
                  {n}
                </button>
              );
            })}
          </div>

          {/* Live Paytable Ladder */}
          {picks.length > 0 && (
            <div className="bg-black/35 border border-white/10 rounded-lg p-3">
              <div className="text-[11px] font-bold text-slate-400 mb-2">
                Paytable for {picks.length} {picks.length === 1 ? 'Pick' : 'Picks'}
              </div>
              <div className="flex flex-wrap gap-2">
                {Object.entries(activeTable).map(([hitCount, mult]) => {
                  const matched = result && result.hits.length === Number(hitCount);
                  return (
                    <div
                      key={hitCount}
                      className={`px-2.5 py-1 rounded text-[11px] font-mono-num font-black border ${
                        matched
                          ? 'bg-[#9CE800] text-[#1B2023] border-[#ADFA0D]'
                          : 'bg-white/5 text-slate-200 border-white/10'
                      }`}
                    >
                      {hitCount}x Hit = <span className={matched ? 'text-[#1B2023]' : 'text-amber-300'}>{mult}x</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {result && (
            <div className="text-center font-mono-num text-xs font-black text-white">
              {result.payout > 0 ? (
                <span className="text-[#9CE800]">
                  {result.hits.length} HITS ({result.multiplier}x) · WON +{result.payout.toLocaleString()} TZS!
                </span>
              ) : (
                <span className="text-slate-300">{result.hits.length} Hits — Try Another Draw!</span>
              )}
            </div>
          )}
        </div>
      </div>

      {onCloseGame && onOpenWallet && (
        <CasinoGameBottomBar
          title="Egyptian Keno"
          rules="Select 1 to 10 numbers out of 40. Ten golden balls are drawn every round — match numbers to trigger multipliers up to 250x."
          isFavorite={isFavorite}
          onToggleFavorite={onToggleFavorite}
          onCloseGame={onCloseGame}
          onOpenWallet={onOpenWallet}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. SCRATCH GOLD (Interactive HTML5 Canvas Metallic Foil Scratch Card)
// ---------------------------------------------------------------------------
const SCRATCH_LABEL_MAP: Record<string, { label: string; mult: string; color: string }> = {
  CROWN: { label: 'CROWN', mult: '50x', color: 'text-amber-300' },
  DIAMOND: { label: 'GEM', mult: '15x', color: 'text-sky-300' },
  COIN: { label: 'COIN', mult: '5x', color: 'text-yellow-300' },
  CLOVER: { label: 'LUCK', mult: '2x', color: 'text-[#9CE800]' },
  STAR: { label: 'STAR', mult: '1.5x', color: 'text-purple-300' },
  RING: { label: 'RING', mult: '1.2x', color: 'text-pink-300' },
};

function ScratchSymIcon({ sym }: { sym: string }) {
  if (sym === 'CROWN') return <Crown className="w-7 h-7 text-amber-300" />;
  if (sym === 'DIAMOND') return <Diamond className="w-7 h-7 text-sky-300" />;
  if (sym === 'COIN') return <Sparkles className="w-7 h-7 text-yellow-300" />;
  if (sym === 'CLOVER') return <Gem className="w-7 h-7 text-[#9CE800]" />;
  if (sym === 'STAR') return <Zap className="w-7 h-7 text-purple-300" />;
  return <Shield className="w-7 h-7 text-pink-300" />;
}

export function ScratchCardGame({ onCloseGame, onOpenWallet, isFavorite, onToggleFavorite }: GameCommonProps) {
  const controls = useCasinoControls();
  const [card, setCard] = useState<{
    grid: string[];
    winningSymbol: string | null;
    multiplier: number;
    payout: number;
  } | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const settledRef = useRef(false);
  const controlsRef = useRef(controls);
  controlsRef.current = controls;

  const paintFoil = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.globalCompositeOperation = 'source-over';
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#B45309');
    grad.addColorStop(0.35, '#FACC15');
    grad.addColorStop(0.65, '#CA8A04');
    grad.addColorStop(1, '#EAB308');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Metallic diagonal stripes
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 6;
    for (let x = -H; x < W + H; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + H, H);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(27,32,35,0.85)';
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SCRATCH GOLD', W / 2, H / 2 - 10);
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText('Drag across card or click Reveal All', W / 2, H / 2 + 18);
  };

  useEffect(() => {
    if (card && !revealed) {
      paintFoil();
    }
  }, [card, revealed]);

  const settleCardOnce = async (targetCard: NonNullable<typeof card>) => {
    if (settledRef.current) return;
    settledRef.current = true;
    setRevealed(true);
    if (targetCard.payout > 0) {
      casinoSfx.win();
      await controlsRef.current.creditCasinoPayout(targetCard.payout);
    } else {
      casinoSfx.tick();
    }
  };

  const buyCard = async () => {
    setErr(null);
    if (!controls.firebaseUser) {
      await controls.signInWithGoogle();
      return;
    }
    if (controls.cleanStake < 100 || controls.avail < controls.cleanStake) {
      setErr('Check stake (min 100 TZS) and wallet balance.');
      return;
    }
    setBusy(true);
    settledRef.current = false;
    setRevealed(false);
    try {
      await controls.deductCasinoStake(controls.cleanStake);
      const res = await fetch('/api/casino/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameId: 'scratch', stake: controls.cleanStake }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not buy card.');
      casinoSfx.tick();
      setCard({
        grid: data.grid,
        winningSymbol: data.winningSymbol,
        multiplier: data.multiplier,
        payout: data.payout,
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to buy scratch card.');
    } finally {
      setBusy(false);
    }
  };

  const scratchAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || revealed) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * canvas.width;
    const y = ((clientY - rect.top) / rect.height) * canvas.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(x, y, 26, 0, Math.PI * 2);
    ctx.fill();
  };

  const checkCoverageAndSettle = () => {
    const canvas = canvasRef.current;
    if (!canvas || !card || revealed || settledRef.current) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let cleared = 0;
    const step = 16;
    let total = 0;
    for (let i = 3; i < data.length; i += 4 * step) {
      total += 1;
      if (data[i] < 64) cleared += 1;
    }
    if (total > 0 && cleared / total >= 0.52) {
      void settleCardOnce(card);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-4 bg-[#1E2427] border border-white/10 rounded-xl p-4 space-y-4">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              Match 3 Symbols · Up to 50x
            </div>
            <h2 className="font-display text-xl font-black text-white">Scratch Gold</h2>
          </div>

          <WalletStakeBox controls={controls} disabled={Boolean(card && !revealed)} />

          <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono-num">
            {Object.entries(SCRATCH_LABEL_MAP).map(([k, v]) => (
              <div key={k} className="px-2 py-1 rounded bg-[#121618] border border-white/10 flex justify-between">
                <span className="text-slate-300">{v.label}</span>
                <span className={`font-black ${v.color}`}>{v.mult}</span>
              </div>
            ))}
          </div>

          {err && <div className="text-xs text-rose-400 font-semibold">{err}</div>}

          {card && !revealed ? (
            <button
              type="button"
              onClick={() => void settleCardOnce(card)}
              className="w-full py-3.5 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] text-[#1B2023] text-sm font-black cursor-pointer"
            >
              REVEAL ALL FOIL
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void buyCard()}
              className="w-full py-3.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#1B2023] text-sm font-black cursor-pointer"
            >
              {busy ? 'MINTING CARD...' : `BUY CARD (${controls.cleanStake.toLocaleString()} TZS)`}
            </button>
          )}
        </div>

        <div className="lg:col-span-8 bg-gradient-to-b from-[#2A1D06] to-[#110C04] border border-amber-500/30 rounded-xl p-5 flex flex-col items-center justify-center space-y-4">
          <div className="relative w-full max-w-md aspect-[4/3] rounded-2xl overflow-hidden border-2 border-amber-400/60 bg-[#14181B] shadow-2xl select-none">
            {card ? (
              <>
                <div className="grid grid-cols-3 grid-rows-3 gap-2.5 p-4 w-full h-full">
                  {card.grid.map((sym, idx) => {
                    const isWinner = revealed && card.winningSymbol === sym;
                    const meta = SCRATCH_LABEL_MAP[sym];
                    return (
                      <div
                        key={idx}
                        className={`rounded-xl border flex flex-col items-center justify-center gap-1 transition-all ${
                          isWinner
                            ? 'bg-[#9CE800]/20 border-[#9CE800] shadow-[0_0_18px_rgba(156,232,0,0.45)]'
                            : 'bg-[#1D2227] border-white/10'
                        }`}
                      >
                        <ScratchSymIcon sym={sym} />
                        <span className={`font-mono-num text-[11px] font-black ${meta?.color || 'text-white'}`}>
                          {meta?.mult || ''}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {!revealed && (
                  <canvas
                    ref={canvasRef}
                    width={440}
                    height={330}
                    onPointerDown={(e) => {
                      isDrawingRef.current = true;
                      casinoSfx.scratch();
                      scratchAt(e.clientX, e.clientY);
                    }}
                    onPointerMove={(e) => {
                      if (!isDrawingRef.current) return;
                      scratchAt(e.clientX, e.clientY);
                    }}
                    onPointerUp={() => {
                      isDrawingRef.current = false;
                      checkCoverageAndSettle();
                    }}
                    onPointerLeave={() => {
                      if (isDrawingRef.current) {
                        isDrawingRef.current = false;
                        checkCoverageAndSettle();
                      }
                    }}
                    className="absolute inset-0 w-full h-full touch-none cursor-crosshair"
                  />
                )}
              </>
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-center p-6 space-y-2">
                <Crown className="w-12 h-12 text-amber-400" />
                <div className="font-display text-lg font-black text-white">Gold Foil Ticket Ready</div>
                <p className="text-xs text-slate-400 max-w-xs">
                  Buy a ticket to reveal 9 hidden symbols. Scratch manually with your finger or mouse to uncover 3 matching prizes.
                </p>
              </div>
            )}
          </div>

          {card && revealed && (
            <div className="px-4 py-1.5 rounded bg-black/55 border border-white/10 font-mono-num text-xs font-black">
              {card.payout > 0 ? (
                <span className="text-[#9CE800]">
                  3x {card.winningSymbol} ({card.multiplier}x) · WON +{card.payout.toLocaleString()} TZS!
                </span>
              ) : (
                <span className="text-slate-300">No 3-of-a-Kind Match — Buy Another Card!</span>
              )}
            </div>
          )}
        </div>
      </div>

      {onCloseGame && onOpenWallet && (
        <CasinoGameBottomBar
          title="Scratch Gold"
          rules="Buy a golden foil ticket and scratch across the card surface (or click Reveal All). Match any 3 identical symbols anywhere on the 3x3 board to win up to 50x."
          isFavorite={isFavorite}
          onToggleFavorite={onToggleFavorite}
          onCloseGame={onCloseGame}
          onOpenWallet={onOpenWallet}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. PENALTY SHOOTOUT (5-Zone Goalpost + Animated Keeper + 5-Kick Ladder)
// ---------------------------------------------------------------------------
const PENALTY_ZONES = [
  { id: 0, label: 'Top Left', bx: 20, by: 24, kx: -62, ky: -26 },
  { id: 1, label: 'Bottom Left', bx: 22, by: 72, kx: -62, ky: 12 },
  { id: 2, label: 'Center', bx: 50, by: 38, kx: 0, ky: -10 },
  { id: 3, label: 'Top Right', bx: 80, by: 24, kx: 62, ky: -26 },
  { id: 4, label: 'Bottom Right', bx: 78, by: 72, kx: 62, ky: 12 },
] as const;

const PENALTY_STEPS = [1.62, 2.62, 4.25, 6.88, 11.15];

export function PenaltyShootoutGame({ onCloseGame, onOpenWallet, isFavorite, onToggleFavorite }: GameCommonProps) {
  const controls = useCasinoControls();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [multiplier, setMultiplier] = useState(1);
  const [payout, setPayout] = useState(0);
  const [animShot, setAnimShot] = useState<{ shotZone: number; keeperZone: number; goal: boolean } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const startShootout = async () => {
    setMsg(null);
    setAnimShot(null);
    if (!controls.firebaseUser) {
      await controls.signInWithGoogle();
      return;
    }
    if (controls.cleanStake < 100 || controls.avail < controls.cleanStake) {
      setMsg('Check stake (min 100 TZS) and wallet balance.');
      return;
    }
    setBusy(true);
    try {
      await controls.deductCasinoStake(controls.cleanStake);
      const res = await fetch('/api/casino/penalty/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stake: controls.cleanStake }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      casinoSfx.tick();
      setSessionId(data.sessionId);
      setRound(0);
      setMultiplier(1);
      setPayout(controls.cleanStake);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Failed to start shootout.');
    } finally {
      setBusy(false);
    }
  };

  const shootZone = async (zone: number) => {
    if (!sessionId || busy) return;
    setBusy(true);
    casinoSfx.kick();
    try {
      const res = await fetch('/api/casino/penalty/kick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, zone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setAnimShot({ shotZone: data.shotZone, keeperZone: data.keeperZone, goal: data.goal });

      await new Promise((r) => setTimeout(r, 480));
      if (!data.goal) {
        casinoSfx.boom();
        setSessionId(null);
        setMsg('SAVED by the keeper! Start a new shootout.');
      } else {
        casinoSfx.goal();
        setRound(data.round);
        setMultiplier(data.multiplier);
        setPayout(data.payout);
        if (data.finished) {
          casinoSfx.win();
          setSessionId(null);
          await controls.creditCasinoPayout(data.payout);
          setMsg(`5/5 HAT-TRICK PENALTIES SCORED @ ${data.multiplier}x · +${data.payout.toLocaleString()} TZS!`);
        } else {
          setMsg(`GOAL #${data.round}! Shoot again or Collect ${data.payout.toLocaleString()} TZS.`);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const collect = async () => {
    if (!sessionId || round === 0 || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/casino/penalty/cashout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      casinoSfx.win();
      setSessionId(null);
      await controls.creditCasinoPayout(data.payout);
      setMsg(`Collected @ ${data.multiplier}x · +${data.payout.toLocaleString()} TZS!`);
    } finally {
      setBusy(false);
    }
  };

  const keeperZ = animShot ? PENALTY_ZONES[animShot.keeperZone] : null;
  const ballZ = animShot ? PENALTY_ZONES[animShot.shotZone] : null;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-4 bg-[#1E2427] border border-white/10 rounded-xl p-4 space-y-4">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#9CE800]">
              5-Shot Striker Duel
            </div>
            <h2 className="font-display text-xl font-black text-white">Penalty Shootout</h2>
          </div>

          <WalletStakeBox controls={controls} disabled={Boolean(sessionId)} />

          {sessionId ? (
            <button
              type="button"
              disabled={busy || round === 0}
              onClick={() => void collect()}
              className="w-full py-3.5 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] disabled:opacity-50 text-[#1B2023] text-sm font-black font-mono-num cursor-pointer"
            >
              COLLECT {payout.toLocaleString()} TZS ({multiplier.toFixed(2)}x)
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void startShootout()}
              className="w-full py-3.5 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] text-[#1B2023] text-sm font-black cursor-pointer"
            >
              STEP UP TO SPOT ({controls.cleanStake.toLocaleString()} TZS)
            </button>
          )}

          {msg && (
            <div className="px-3 py-2 rounded bg-black/40 border border-white/10 text-xs font-bold text-[#9CE800]">
              {msg}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-gradient-to-b from-[#0C2F1C] via-[#104126] to-[#155732] border border-[#9CE800]/25 rounded-xl p-4 sm:p-5 space-y-4">
          {/* 5-Kick Progress Ladder */}
          <div className="grid grid-cols-5 gap-2">
            {PENALTY_STEPS.map((m, i) => {
              const scored = round >= i + 1;
              const current = Boolean(sessionId && round === i);
              return (
                <div
                  key={m}
                  className={`py-1.5 rounded text-center font-mono-num text-xs font-black border ${
                    scored
                      ? 'bg-[#9CE800] text-[#1B2023] border-[#ADFA0D]'
                      : current
                        ? 'bg-black/60 text-[#9CE800] border-[#9CE800]'
                        : 'bg-black/35 text-slate-300 border-white/10'
                  }`}
                >
                  #{i + 1} · {m}x
                </div>
              );
            })}
          </div>

          {/* Football Goalpost Stage */}
          <div className="relative mx-auto max-w-xl h-72 rounded-xl overflow-hidden border-2 border-white/80 bg-[#0A2516] shadow-inner">
            {/* Goal Net Grid */}
            <div
              className="absolute inset-4 border-t-4 border-x-4 border-white rounded-t-md opacity-85"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(255,255,255,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.12) 1px, transparent 1px)',
                backgroundSize: '20px 20px',
              }}
            />

            {/* Animated Diving Goalkeeper */}
            <motion.div
              animate={
                keeperZ
                  ? { x: keeperZ.kx, y: keeperZ.ky, rotate: keeperZ.kx * 0.35 }
                  : { x: 0, y: 0, rotate: 0 }
              }
              transition={{ type: 'spring', stiffness: 260, damping: 18 }}
              className="absolute left-1/2 bottom-10 -translate-x-1/2 pointer-events-none z-10 flex flex-col items-center"
            >
              <div className="w-8 h-8 rounded-full bg-amber-300 border-2 border-white flex items-center justify-center text-[10px] font-black text-[#1B2023]">
                GK
              </div>
              <div className="w-12 h-14 -mt-1 rounded-t-xl bg-amber-500 border-2 border-white shadow-lg flex items-center justify-center">
                <span className="text-[10px] font-black text-white">1</span>
              </div>
            </motion.div>

            {/* 5 Interactive Target Reticles */}
            {PENALTY_ZONES.map((z) => (
              <button
                key={z.id}
                type="button"
                disabled={!sessionId || busy}
                onClick={() => void shootZone(z.id)}
                style={{ left: `${z.bx}%`, top: `${z.by}%` }}
                title={`Shoot ${z.label}`}
                className={`-translate-x-1/2 -translate-y-1/2 absolute z-20 w-11 h-11 rounded-full border-2 flex items-center justify-center transition-all ${
                  sessionId
                    ? 'border-[#9CE800] bg-[#9CE800]/20 hover:bg-[#9CE800] hover:text-[#1B2023] text-[#9CE800] cursor-pointer hover:scale-110'
                    : 'border-white/25 bg-black/30 text-white/40'
                }`}
              >
                <Target className="w-5 h-5" />
              </button>
            ))}

            {/* Animated Football */}
            <AnimatePresence>
              {ballZ && (
                <motion.div
                  key={`${animShot?.shotZone}_${round}_${String(animShot?.goal)}`}
                  initial={{ left: '50%', top: '92%', scale: 1.35 }}
                  animate={{ left: `${ballZ.bx}%`, top: `${ballZ.by}%`, scale: 0.8 }}
                  transition={{ duration: 0.42, ease: 'easeOut' }}
                  className="-translate-x-1/2 -translate-y-1/2 absolute z-30 w-8 h-8 rounded-full bg-white border-2 border-zinc-900 shadow-xl flex items-center justify-center"
                >
                  <div className="w-3.5 h-3.5 rounded-full bg-zinc-900" />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {onCloseGame && onOpenWallet && (
        <CasinoGameBottomBar
          title="Penalty Shootout"
          rules="Click any of the 5 goal zones to kick past the goalkeeper. Each goal climbs the multiplier ladder from 1.62x up to 11.15x on the 5th goal."
          isFavorite={isFavorite}
          onToggleFavorite={onToggleFavorite}
          onCloseGame={onCloseGame}
          onOpenWallet={onOpenWallet}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. LIMBO ROCKET (Rolling Odometer Target Multiplier up to 5,000x)
// ---------------------------------------------------------------------------
export function LimboGame({ onCloseGame, onOpenWallet, isFavorite, onToggleFavorite }: GameCommonProps) {
  const controls = useCasinoControls();
  const [targetMult, setTargetMult] = useState('2.00');
  const [displayMult, setDisplayMult] = useState(1.0);
  const [launching, setLaunching] = useState(false);
  const [outcome, setOutcome] = useState<{ won: boolean; resultMult: number; payout: number } | null>(null);
  const [history, setHistory] = useState<number[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const cleanTarget = Math.min(5000, Math.max(1.01, Number(targetMult) || 2.0));
  const winChance = Math.min(96.04, Math.round((97 / cleanTarget) * 100) / 100);

  const launch = async () => {
    setErr(null);
    if (!controls.firebaseUser) {
      await controls.signInWithGoogle();
      return;
    }
    if (controls.cleanStake < 100 || controls.avail < controls.cleanStake) {
      setErr('Check stake (min 100 TZS) and wallet balance.');
      return;
    }
    setLaunching(true);
    setOutcome(null);
    casinoSfx.tick();
    try {
      await controls.deductCasinoStake(controls.cleanStake);
      const res = await fetch('/api/casino/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameId: 'limbo',
          stake: controls.cleanStake,
          targetMultiplier: cleanTarget,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Limbo launch failed.');

      const targetVal: number = data.resultMultiplier;
      const start = performance.now();
      const duration = 520;
      await new Promise<void>((resolve) => {
        const frame = (now: number) => {
          const t = Math.min(1, (now - start) / duration);
          const eased = 1 - Math.pow(1 - t, 3);
          setDisplayMult(Math.max(1, 1 + (targetVal - 1) * eased));
          if (t < 1) requestAnimationFrame(frame);
          else resolve();
        };
        requestAnimationFrame(frame);
      });

      setDisplayMult(targetVal);
      setOutcome({ won: data.won, resultMult: targetVal, payout: data.payout });
      setHistory((prev) => [targetVal, ...prev.slice(0, 9)]);
      if (data.won && data.payout > 0) {
        casinoSfx.win();
        await controls.creditCasinoPayout(data.payout);
      } else {
        casinoSfx.boom();
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Limbo error.');
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-4 bg-[#1E2427] border border-white/10 rounded-xl p-4 space-y-4">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-purple-300">
              High-Velocity Target Multiplier
            </div>
            <h2 className="font-display text-xl font-black text-white">Limbo Rocket</h2>
          </div>

          <WalletStakeBox controls={controls} disabled={launching} />

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-bold text-slate-200">
              <span>Target Multiplier</span>
              <span className="font-mono-num text-[#9CE800]">{winChance}% Win Chance</span>
            </div>
            <input
              type="number"
              step="0.1"
              min="1.01"
              max="5000"
              disabled={launching}
              value={targetMult}
              onChange={(e) => setTargetMult(e.target.value)}
              className="w-full px-3 py-2 rounded bg-[#121618] border border-white/15 text-sm font-mono-num font-black text-white focus:outline-none focus:border-[#9CE800]"
            />
            <div className="grid grid-cols-5 gap-1">
              {['1.5', '2.0', '5.0', '10', '50'].map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={launching}
                  onClick={() => setTargetMult(m)}
                  className="py-1 rounded bg-[#252A2D] hover:bg-[#353B3F] border border-white/10 text-[11px] font-mono-num font-bold text-slate-200 cursor-pointer"
                >
                  {m}x
                </button>
              ))}
            </div>
          </div>

          {err && <div className="text-xs text-rose-400 font-semibold">{err}</div>}

          <button
            type="button"
            disabled={launching}
            onClick={() => void launch()}
            className="w-full py-3.5 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] disabled:opacity-60 text-[#1B2023] text-sm font-black cursor-pointer"
          >
            {launching ? 'BLASTING...' : `LAUNCH @ ${cleanTarget.toFixed(2)}x`}
          </button>
        </div>

        <div className="lg:col-span-8 bg-gradient-to-b from-[#170933] via-[#0B0619] to-[#07050F] border border-purple-500/30 rounded-xl p-6 flex flex-col items-center justify-center space-y-6 min-h-[340px]">
          {history.length > 0 && (
            <div className="flex flex-wrap gap-1.5 justify-center">
              {history.map((m, idx) => (
                <span
                  key={idx}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono-num font-black ${
                    m >= cleanTarget ? 'bg-[#9CE800]/20 text-[#9CE800]' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {m.toFixed(2)}x
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-col items-center space-y-3">
            <motion.div
              animate={launching ? { y: [-4, 4, -4] } : { y: 0 }}
              transition={{ repeat: Infinity, duration: 0.25 }}
            >
              <Rocket
                className={`w-12 h-12 -rotate-45 ${
                  outcome ? (outcome.won ? 'text-[#9CE800]' : 'text-rose-400') : 'text-purple-400'
                }`}
              />
            </motion.div>

            <div
              className={`font-mono-num text-5xl sm:text-7xl font-black tracking-tight ${
                outcome
                  ? outcome.won
                    ? 'text-[#9CE800] drop-shadow-[0_0_24px_rgba(156,232,0,0.45)]'
                    : 'text-rose-400'
                  : 'text-white'
              }`}
            >
              {displayMult.toFixed(2)}x
            </div>

            <div className="text-xs font-mono-num text-slate-300">
              Target Threshold: <strong className="text-white">{cleanTarget.toFixed(2)}x</strong> · Potential Win:{' '}
              <strong className="text-[#9CE800]">
                {Math.round(controls.cleanStake * cleanTarget).toLocaleString()} TZS
              </strong>
            </div>
          </div>

          {outcome && (
            <div
              className={`px-4 py-1.5 rounded font-mono-num text-xs font-black ${
                outcome.won
                  ? 'bg-[#9CE800] text-[#1B2023]'
                  : 'bg-rose-500/20 border border-rose-500/40 text-rose-300'
              }`}
            >
              {outcome.won
                ? `TARGET CLEARED! WON +${outcome.payout.toLocaleString()} TZS`
                : `Missed target (${outcome.resultMult.toFixed(2)}x < ${cleanTarget.toFixed(2)}x)`}
            </div>
          )}
        </div>
      </div>

      {onCloseGame && onOpenWallet && (
        <CasinoGameBottomBar
          title="Limbo Rocket"
          rules="Set any target multiplier between 1.01x and 5,000x. If the rocket blast reaches or exceeds your target multiplier, you win stake x target."
          isFavorite={isFavorite}
          onToggleFavorite={onToggleFavorite}
          onCloseGame={onCloseGame}
          onOpenWallet={onOpenWallet}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. SIC BO (3-Dice Shaker Dome with Big/Small/Odd/Even/Triple/Totals)
// ---------------------------------------------------------------------------
const PIP_LAYOUT: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function DieFace({ value, rolling }: { value: number; rolling: boolean }) {
  const pips = PIP_LAYOUT[value] ?? [4];
  return (
    <motion.div
      animate={rolling ? { rotate: [0, 14, -14, 0], scale: [1, 1.07, 1] } : { rotate: 0, scale: 1 }}
      transition={rolling ? { repeat: Infinity, duration: 0.18 } : { duration: 0.25 }}
      className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-amber-100 to-amber-300 border-2 border-amber-500 shadow-[0_8px_20px_rgba(0,0,0,0.45)] p-2.5 grid grid-cols-3 grid-rows-3 gap-1"
    >
      {Array.from({ length: 9 }, (_, i) => (
        <div key={i} className="flex items-center justify-center">
          {pips.includes(i) && (
            <div className={`w-2.5 h-2.5 rounded-full ${value === 1 ? 'bg-rose-600' : 'bg-[#1B2023]'}`} />
          )}
        </div>
      ))}
    </motion.div>
  );
}

const SICBO_TOTAL_ODDS: Record<number, number> = {
  4: 51, 5: 19, 6: 15, 7: 13, 8: 9, 9: 7, 10: 7,
  11: 7, 12: 7, 13: 9, 14: 13, 15: 15, 16: 19, 17: 51,
};

export function SicBoGame({ onCloseGame, onOpenWallet, isFavorite, onToggleFavorite }: GameCommonProps) {
  const controls = useCasinoControls();
  const [betType, setBetType] = useState<'small' | 'big' | 'odd' | 'even' | 'any_triple' | 'total'>('big');
  const [targetTotal, setTargetTotal] = useState(10);
  const [dice, setDice] = useState<[number, number, number]>([3, 5, 6]);
  const [rolling, setRolling] = useState(false);
  const [result, setResult] = useState<{ total: number; isTriple: boolean; won: boolean; payout: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const roll = async () => {
    setErr(null);
    if (!controls.firebaseUser) {
      await controls.signInWithGoogle();
      return;
    }
    if (controls.cleanStake < 100 || controls.avail < controls.cleanStake) {
      setErr('Check stake (min 100 TZS) and wallet balance.');
      return;
    }
    setRolling(true);
    setResult(null);
    casinoSfx.tick();

    const tumbler = window.setInterval(() => {
      setDice([
        Math.floor(Math.random() * 6) + 1,
        Math.floor(Math.random() * 6) + 1,
        Math.floor(Math.random() * 6) + 1,
      ]);
    }, 75);

    try {
      await controls.deductCasinoStake(controls.cleanStake);
      const res = await fetch('/api/casino/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gameId: 'sicbo',
          stake: controls.cleanStake,
          betType,
          targetTotal,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sic Bo failed.');

      await new Promise((r) => setTimeout(r, 600));
      clearInterval(tumbler);
      setDice(data.dice);
      setResult({ total: data.total, isTriple: data.isTriple, won: data.won, payout: data.payout });
      if (data.won && data.payout > 0) {
        casinoSfx.win();
        await controls.creditCasinoPayout(data.payout);
      } else {
        casinoSfx.tick();
      }
    } catch (e) {
      clearInterval(tumbler);
      setErr(e instanceof Error ? e.message : 'Sic Bo error.');
    } finally {
      setRolling(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-4 bg-[#1E2427] border border-white/10 rounded-xl p-4 space-y-4">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              Triple Dice Shaker
            </div>
            <h2 className="font-display text-xl font-black text-white">Sic Bo</h2>
          </div>

          <WalletStakeBox controls={controls} disabled={rolling} />

          <div className="space-y-1.5">
            <span className="text-xs font-bold text-slate-200 block">Select Bet Board</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'small', label: 'SMALL 4–10 (2x)' },
                  { id: 'big', label: 'BIG 11–17 (2x)' },
                  { id: 'odd', label: 'ODD (2x)' },
                  { id: 'even', label: 'EVEN (2x)' },
                  { id: 'any_triple', label: 'ANY TRIPLE (30x)' },
                  { id: 'total', label: 'EXACT TOTAL' },
                ] as const
              ).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  disabled={rolling}
                  onClick={() => setBetType(b.id)}
                  className={`py-2 px-2 rounded text-[11px] font-black cursor-pointer ${
                    betType === b.id
                      ? 'bg-[#9CE800] text-[#1B2023]'
                      : 'bg-[#121618] text-slate-300 border border-white/10'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          {betType === 'total' && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-bold text-slate-200">
                <span>Exact Sum</span>
                <span className="font-mono-num text-amber-300">
                  Total {targetTotal} = {SICBO_TOTAL_ODDS[targetTotal]}x
                </span>
              </div>
              <div className="grid grid-cols-7 gap-1">
                {Object.keys(SICBO_TOTAL_ODDS).map((numStr) => {
                  const n = Number(numStr);
                  return (
                    <button
                      key={n}
                      type="button"
                      disabled={rolling}
                      onClick={() => setTargetTotal(n)}
                      className={`py-1 rounded font-mono-num text-[11px] font-black cursor-pointer ${
                        targetTotal === n
                          ? 'bg-amber-400 text-[#1B2023]'
                          : 'bg-[#121618] text-slate-300 border border-white/10'
                      }`}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {err && <div className="text-xs text-rose-400 font-semibold">{err}</div>}

          <button
            type="button"
            disabled={rolling}
            onClick={() => void roll()}
            className="w-full py-3.5 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] disabled:opacity-60 text-[#1B2023] text-sm font-black cursor-pointer"
          >
            {rolling ? 'SHAKING DICE...' : `ROLL 3 DICE (${controls.cleanStake.toLocaleString()} TZS)`}
          </button>
        </div>

        <div className="lg:col-span-8 bg-gradient-to-b from-[#450A0A] via-[#280606] to-[#140404] border border-amber-500/30 rounded-xl p-6 flex flex-col items-center justify-center space-y-6 min-h-[340px]">
          {/* Glass Shaker Dome */}
          <div className="px-8 py-8 rounded-3xl border-2 border-amber-400/45 bg-black/45 shadow-[inset_0_0_30px_rgba(251,191,36,0.12)] flex flex-col items-center gap-5">
            <div className="flex items-center gap-4">
              <DieFace value={dice[0]} rolling={rolling} />
              <DieFace value={dice[1]} rolling={rolling} />
              <DieFace value={dice[2]} rolling={rolling} />
            </div>

            <div className="flex items-center gap-3 font-mono-num text-xs">
              <span className="px-3 py-1 rounded bg-white/10 text-amber-200 font-black">
                TOTAL: {dice[0] + dice[1] + dice[2]}
              </span>
              {dice[0] === dice[1] && dice[1] === dice[2] && (
                <span className="px-3 py-1 rounded bg-[#9CE800] text-[#1B2023] font-black">
                  TRIPLE {dice[0]}!
                </span>
              )}
            </div>
          </div>

          {result && (
            <div
              className={`px-4 py-1.5 rounded font-mono-num text-xs font-black ${
                result.won ? 'bg-[#9CE800] text-[#1B2023]' : 'bg-black/55 text-slate-300 border border-white/10'
              }`}
            >
              {result.won
                ? `WINNER! Total ${result.total} · WON +${result.payout.toLocaleString()} TZS!`
                : `Total ${result.total}${result.isTriple ? ' (Triple)' : ''} — Roll Again!`}
            </div>
          )}

          <div className="flex items-center gap-2 text-[11px] text-amber-200/70">
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Big/Small/Odd/Even exclude Triples per classic Macau rules</span>
          </div>
        </div>
      </div>

      {onCloseGame && onOpenWallet && (
        <CasinoGameBottomBar
          title="Sic Bo"
          rules="Predict the outcome of three shaken dice: Small (4–10), Big (11–17), Odd, Even (2x), Any Triple (30x), or an Exact Sum (up to 51x)."
          isFavorite={isFavorite}
          onToggleFavorite={onToggleFavorite}
          onCloseGame={onCloseGame}
          onOpenWallet={onOpenWallet}
        />
      )}
    </div>
  );
}
