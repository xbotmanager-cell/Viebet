import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowDown, ArrowUp, RotateCcw, SkipForward } from 'lucide-react';
import { casinoSfx } from '../../lib/casinoAudio';
import { CasinoGameBottomBar, WalletStakeBox, useCasinoControls } from '../CasinoGames';

export interface PlayingCardData {
  rank: number;
  suit: 'S' | 'H' | 'D' | 'C';
  label: string;
}

const SUIT_SYMBOL: Record<PlayingCardData['suit'], string> = {
  S: '♠',
  H: '♥',
  D: '♦',
  C: '♣',
};

function CardView({
  card,
  hidden,
  held,
  highlight,
  onClick,
  size = 'md',
}: {
  card?: PlayingCardData;
  hidden?: boolean;
  held?: boolean;
  highlight?: boolean;
  onClick?: () => void;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dims =
    size === 'sm'
      ? 'w-12 h-17 text-xs'
      : size === 'lg'
        ? 'w-24 h-34 sm:w-28 sm:h-40 text-lg'
        : 'w-16 h-24 sm:w-20 sm:h-28 text-sm';

  if (hidden || !card) {
    return (
      <motion.div
        initial={{ scale: 0.85, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className={`${dims} rounded-xl border-2 border-[#9CE800]/50 bg-gradient-to-br from-[#1C2A32] via-[#11191E] to-[#0B1014] shadow-lg flex items-center justify-center relative overflow-hidden shrink-0`}
      >
        <div
          className="absolute inset-1.5 rounded-lg border border-[#9CE800]/25 opacity-60"
          style={{
            backgroundImage: 'repeating-linear-gradient(45deg, rgba(156,232,0,0.08) 0 4px, transparent 4px 10px)',
          }}
        />
        <span className="font-display font-black text-xs text-[#9CE800] relative">VIE</span>
      </motion.div>
    );
  }

  const isRed = card.suit === 'H' || card.suit === 'D';
  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      initial={{ rotateY: 90, scale: 0.9, opacity: 0 }}
      animate={{ rotateY: 0, scale: 1, opacity: 1 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className={`${dims} relative rounded-xl bg-white border-2 shadow-lg flex flex-col justify-between p-1.5 sm:p-2 select-none shrink-0 transition-transform ${
        highlight
          ? 'border-[#9CE800] ring-2 ring-[#9CE800]/60 -translate-y-1.5'
          : held
            ? 'border-amber-400 ring-2 ring-amber-400/70 -translate-y-2'
            : 'border-zinc-200'
      } ${onClick ? 'cursor-pointer hover:-translate-y-1' : 'cursor-default'}`}
    >
      {held && (
        <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-amber-400 text-[#1B2023] text-[9px] font-black tracking-wider shadow">
          HELD
        </span>
      )}
      <div className={`text-left font-black leading-none ${isRed ? 'text-rose-600' : 'text-[#1B2023]'}`}>
        <div>{card.label}</div>
        <div className="text-[11px]">{SUIT_SYMBOL[card.suit]}</div>
      </div>
      <div className={`text-center text-2xl sm:text-3xl leading-none ${isRed ? 'text-rose-600' : 'text-[#1B2023]'}`}>
        {SUIT_SYMBOL[card.suit]}
      </div>
      <div className={`text-right font-black leading-none rotate-180 ${isRed ? 'text-rose-600' : 'text-[#1B2023]'}`}>
        <div>{card.label}</div>
        <div className="text-[11px]">{SUIT_SYMBOL[card.suit]}</div>
      </div>
    </motion.button>
  );
}

interface CommonProps {
  onCloseGame?: () => void;
  onOpenWallet?: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
}

// ---------------------------------------------------------------------------
// 1. EUROPEAN ROULETTE (37-Pocket Wheel + Counter-Spinning Ball + Felt Table)
// ---------------------------------------------------------------------------
const EURO_WHEEL_ORDER = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
  5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
];
const ROULETTE_REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

type RouletteBetKey = string; // e.g. 'straight:17', 'red', 'black', 'even', 'odd', 'low', 'high', 'dozen1'

export function RouletteGame({ onCloseGame, onOpenWallet, isFavorite, onToggleFavorite }: CommonProps) {
  const controls = useCasinoControls();
  const [chipVal, setChipVal] = useState(500);
  const [tableBets, setTableBets] = useState<Record<RouletteBetKey, number>>({});
  const [lastBets, setLastBets] = useState<Record<RouletteBetKey, number>>({});
  const [spinning, setSpinning] = useState(false);
  const [wheelDeg, setWheelDeg] = useState(0);
  const [ballDeg, setBallDeg] = useState(0);
  const [ballRadius, setBallRadius] = useState(88);
  const [result, setResult] = useState<{ pocket: number; color: string; payout: number } | null>(null);
  const [history, setHistory] = useState<{ pocket: number; color: string }[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const rafRef = useRef(0);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const totalStake = Object.values(tableBets).reduce((a, b) => a + b, 0);

  const addChip = (key: RouletteBetKey) => {
    if (spinning) return;
    casinoSfx.chip();
    setTableBets((prev) => ({
      ...prev,
      [key]: Math.min(2_000_000, (prev[key] ?? 0) + chipVal),
    }));
  };

  const animateSpin = (targetPocket: number) =>
    new Promise<void>((resolve) => {
      const idx = EURO_WHEEL_ORDER.indexOf(targetPocket);
      const sliceDeg = 360 / 37;
      const pocketAngleOnWheel = idx * sliceDeg;
      const startWheel = wheelDeg;
      const startBall = ballDeg;
      const endWheel = startWheel + 720 + Math.random() * 140;
      // Ball lands on target pocket world angle
      const targetWorldAngle = endWheel + pocketAngleOnWheel;
      const endBall = Math.floor(startBall / 360) * 360 - 1800 + (targetWorldAngle % 360);

      const startTime = performance.now();
      const duration = 2600;
      let lastTickIdx = -1;

      const frame = (now: number) => {
        const t = Math.min(1, (now - startTime) / duration);
        const wEase = 1 - Math.pow(1 - t, 3);
        const bEase = 1 - Math.pow(1 - t, 4);
        const curW = startWheel + (endWheel - startWheel) * wEase;
        const curB = startBall + (endBall - startBall) * bEase;
        setWheelDeg(curW);
        setBallDeg(curB);
        // Spiral inward from outer track (88) to pocket rim (63)
        const rad = t < 0.65 ? 88 : 88 - ((t - 0.65) / 0.35) * 24;
        setBallRadius(rad);

        const tickIdx = Math.floor(curB / 20);
        if (tickIdx !== lastTickIdx && t < 0.88) {
          lastTickIdx = tickIdx;
          casinoSfx.tick();
        }
        if (t < 1) {
          rafRef.current = requestAnimationFrame(frame);
        } else {
          resolve();
        }
      };
      rafRef.current = requestAnimationFrame(frame);
    });

  const spin = async () => {
    setErr(null);
    if (!controls.firebaseUser) {
      await controls.signInWithGoogle();
      return;
    }
    if (totalStake < 100 || controls.avail < totalStake) {
      setErr('Place at least 100 TZS in chips and check wallet balance.');
      return;
    }
    setSpinning(true);
    setResult(null);
    setLastBets(tableBets);

    const betsPayload = Object.entries(tableBets).map(([k, amount]) => {
      if (k.startsWith('straight:')) {
        return { type: 'straight', value: Number(k.split(':')[1]), amount };
      }
      return { type: k, amount };
    });

    try {
      await controls.deductCasinoStake(totalStake);
      const res = await fetch('/api/casino/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameId: 'roulette', stake: totalStake, bets: betsPayload }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Roulette spin failed.');

      await animateSpin(data.pocket);
      setResult({ pocket: data.pocket, color: data.color, payout: data.payout });
      setHistory((prev) => [{ pocket: data.pocket, color: data.color }, ...prev].slice(0, 14));
      if (data.payout > 0) {
        casinoSfx.win();
        await controls.creditCasinoPayout(data.payout);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Roulette error.');
    } finally {
      setSpinning(false);
    }
  };

  const ballRad = ((ballDeg - 90) * Math.PI) / 180;
  const ballCx = 110 + ballRadius * Math.cos(ballRad);
  const ballCy = 110 + ballRadius * Math.sin(ballRad);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Wheel & Chip Selector */}
        <div className="lg:col-span-5 bg-[#1E2427] border border-white/10 rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                37-Pocket Single Zero
              </div>
              <h2 className="font-display text-xl font-black text-white">European Roulette</h2>
            </div>
            {controls.privateInfo && (
              <div className="text-right font-mono-num text-xs">
                <div className="text-slate-400 text-[10px]">Balance</div>
                <div className="font-black text-[#9CE800]">{controls.avail.toLocaleString()} TZS</div>
              </div>
            )}
          </div>

          {/* Interactive SVG European Wheel */}
          <div className="relative mx-auto w-60 h-60 sm:w-64 sm:h-64 flex items-center justify-center">
            <svg viewBox="0 0 220 220" className="w-full h-full drop-shadow-2xl">
              <circle cx="110" cy="110" r="106" fill="#2A180D" stroke="#F59E0B" strokeWidth="3" />
              <circle cx="110" cy="110" r="95" fill="#18181B" stroke="#78350F" strokeWidth="2" />

              <g transform={`rotate(${wheelDeg} 110 110)`}>
                {EURO_WHEEL_ORDER.map((num, idx) => {
                  const slice = 360 / 37;
                  const a0 = ((idx * slice - slice / 2 - 90) * Math.PI) / 180;
                  const a1 = (((idx + 1) * slice - slice / 2 - 90) * Math.PI) / 180;
                  const x0 = 110 + 82 * Math.cos(a0);
                  const y0 = 110 + 82 * Math.sin(a0);
                  const x1 = 110 + 82 * Math.cos(a1);
                  const y1 = 110 + 82 * Math.sin(a1);
                  const mid = ((idx * slice - 90) * Math.PI) / 180;
                  const tx = 110 + 70 * Math.cos(mid);
                  const ty = 110 + 70 * Math.sin(mid);
                  const fill = num === 0 ? '#15803D' : ROULETTE_REDS.has(num) ? '#DC2626' : '#18181B';
                  const isWin = !spinning && result?.pocket === num;
                  return (
                    <g key={num}>
                      <path
                        d={`M110,110 L${x0},${y0} A82,82 0 0,1 ${x1},${y1} Z`}
                        fill={fill}
                        stroke={isWin ? '#9CE800' : '#D97706'}
                        strokeWidth={isWin ? '2' : '0.7'}
                      />
                      <text
                        x={tx}
                        y={ty}
                        fill="#FFFFFF"
                        fontSize="5.4"
                        fontWeight="800"
                        textAnchor="middle"
                        dominantBaseline="middle"
                        transform={`rotate(${idx * slice} ${tx} ${ty})`}
                      >
                        {num}
                      </text>
                    </g>
                  );
                })}
                <circle cx="110" cy="110" r="46" fill="#0F291A" stroke="#F59E0B" strokeWidth="2" />
                <line x1="68" y1="110" x2="152" y2="110" stroke="#F59E0B" strokeWidth="2" />
                <line x1="110" y1="68" x2="110" y2="152" stroke="#F59E0B" strokeWidth="2" />
                <circle cx="110" cy="110" r="12" fill="#FBBF24" />
              </g>

              {/* Ivory Spinning Ball */}
              <circle cx={ballCx} cy={ballCy} r="4.8" fill="#FFFFFF" stroke="#9CE800" strokeWidth="1.2" />
            </svg>
          </div>

          {/* Winning Number Display */}
          {result && (
            <div
              className={`rounded-lg p-2.5 text-center font-mono-num text-xs font-black border ${
                result.payout > 0
                  ? 'bg-[#9CE800]/15 border-[#9CE800] text-[#9CE800]'
                  : 'bg-black/40 border-white/10 text-slate-300'
              }`}
            >
              LANDED ON {result.pocket} ({result.color.toUpperCase()}) ·{' '}
              {result.payout > 0 ? `WON +${result.payout.toLocaleString()} TZS!` : 'No Hit'}
            </div>
          )}

          {/* Chip Selector */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-slate-400 uppercase">Select Chip Value</div>
            <div className="grid grid-cols-4 gap-1.5">
              {[200, 500, 2000, 10000].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setChipVal(val)}
                  className={`py-2 rounded-full text-xs font-mono-num font-black border-2 transition cursor-pointer ${
                    chipVal === val
                      ? 'bg-[#9CE800] border-white text-[#1B2023] scale-105'
                      : 'bg-[#121618] border-amber-400/50 text-amber-200 hover:border-[#9CE800]'
                  }`}
                >
                  {val >= 1000 ? `${val / 1000}K` : val}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Interactive Felt Betting Board */}
        <div className="lg:col-span-7 bg-gradient-to-b from-[#0C3B22] to-[#072314] border border-emerald-500/30 rounded-xl p-4 space-y-4">
          {/* Recent Numbers */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-emerald-200">Tap numbers or outside bets to place chips</span>
            <div className="flex items-center gap-1 overflow-x-auto">
              {history.map((h, i) => (
                <span
                  key={i}
                  className={`w-6 h-6 rounded text-[10px] font-mono-num font-black flex items-center justify-center shrink-0 ${
                    h.color === 'green'
                      ? 'bg-emerald-600 text-white'
                      : h.color === 'red'
                        ? 'bg-rose-600 text-white'
                        : 'bg-zinc-900 text-white border border-white/20'
                  }`}
                >
                  {h.pocket}
                </span>
              ))}
            </div>
          </div>

          {/* 0 + 1..36 Number Grid */}
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => addChip('straight:0')}
              className="w-full py-2 rounded bg-emerald-700 hover:bg-emerald-600 border border-white/20 text-white font-mono-num text-sm font-black flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>0 (36x)</span>
              {tableBets['straight:0'] && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-[#1B2023] text-[10px]">
                  {tableBets['straight:0']}
                </span>
              )}
            </button>

            <div className="grid grid-cols-6 sm:grid-cols-9 gap-1">
              {Array.from({ length: 36 }, (_, i) => i + 1).map((n) => {
                const isRed = ROULETTE_REDS.has(n);
                const betAmt = tableBets[`straight:${n}`];
                const isWinner = !spinning && result?.pocket === n;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => addChip(`straight:${n}`)}
                    className={`relative py-2.5 rounded border text-xs font-mono-num font-black transition cursor-pointer ${
                      isWinner
                        ? 'ring-2 ring-[#9CE800] border-[#9CE800] scale-105'
                        : 'border-white/20 hover:brightness-125'
                    } ${isRed ? 'bg-rose-600 text-white' : 'bg-zinc-900 text-white'}`}
                  >
                    {n}
                    {betAmt ? (
                      <span className="absolute -top-1.5 -right-1 px-1 rounded-full bg-amber-300 text-[#1B2023] text-[9px] font-black shadow">
                        {betAmt >= 1000 ? `${Math.round(betAmt / 1000)}k` : betAmt}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {/* Dozens */}
            <div className="grid grid-cols-3 gap-1.5 pt-1">
              {(
                [
                  ['dozen1', '1st 12 (3x)'],
                  ['dozen2', '2nd 12 (3x)'],
                  ['dozen3', '3rd 12 (3x)'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => addChip(k)}
                  className="py-2 rounded bg-[#0A2C19] hover:bg-[#124528] border border-white/20 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>{lbl}</span>
                  {tableBets[k] && (
                    <span className="px-1.5 rounded-full bg-amber-400 text-[#1B2023] text-[10px] font-mono-num font-black">
                      {tableBets[k]}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Even-Money Outside Bets */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {(
                [
                  ['low', '1–18', 'bg-[#0A2C19]'],
                  ['even', 'EVEN', 'bg-[#0A2C19]'],
                  ['red', 'RED', 'bg-rose-700'],
                  ['black', 'BLACK', 'bg-zinc-900'],
                  ['odd', 'ODD', 'bg-[#0A2C19]'],
                  ['high', '19–36', 'bg-[#0A2C19]'],
                ] as const
              ).map(([k, lbl, bg]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => addChip(k)}
                  className={`py-2.5 rounded ${bg} hover:brightness-125 border border-white/25 text-xs font-black text-white flex flex-col items-center justify-center cursor-pointer`}
                >
                  <span>{lbl}</span>
                  {tableBets[k] ? (
                    <span className="mt-0.5 px-1.5 rounded-full bg-amber-300 text-[#1B2023] text-[9px] font-mono-num font-black">
                      {tableBets[k]}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          </div>

          {err && <div className="text-xs text-rose-300 font-bold">{err}</div>}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={spinning}
              onClick={() => setTableBets({})}
              className="px-3 py-3 rounded-lg bg-black/40 border border-white/15 text-xs font-bold text-slate-200 hover:bg-black/60 cursor-pointer"
            >
              Clear
            </button>
            {Object.keys(lastBets).length > 0 && (
              <button
                type="button"
                disabled={spinning}
                onClick={() => setTableBets(lastBets)}
                className="px-3 py-3 rounded-lg bg-black/40 border border-white/15 text-xs font-bold text-amber-300 hover:bg-black/60 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Rebet
              </button>
            )}
            <button
              type="button"
              disabled={spinning || totalStake === 0}
              onClick={() => void spin()}
              className="flex-1 py-3 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] disabled:opacity-50 text-[#1B2023] text-sm font-black cursor-pointer"
            >
              {spinning ? 'SPINNING WHEEL...' : `SPIN ROULETTE (${totalStake.toLocaleString()} TZS)`}
            </button>
          </div>
        </div>
      </div>

      {onCloseGame && onOpenWallet && (
        <CasinoGameBottomBar
          title="European Roulette"
          rules="Place chips on Straight Numbers (36x), Dozens (3x), or Red/Black/Even/Odd (2x). Single-zero European wheel spins with real ball deceleration physics."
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
// 2. BLACKJACK 21 (Stateful Multi-Step Hit / Stand / Double vs Dealer)
// ---------------------------------------------------------------------------
export function BlackjackGame({ onCloseGame, onOpenWallet, isFavorite, onToggleFavorite }: CommonProps) {
  const controls = useCasinoControls();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [playerCards, setPlayerCards] = useState<PlayingCardData[]>([]);
  const [dealerCards, setDealerCards] = useState<PlayingCardData[]>([]);
  const [playerScore, setPlayerScore] = useState(0);
  const [dealerScore, setDealerScore] = useState(0);
  const [status, setStatus] = useState<string>('idle');
  const [payout, setPayout] = useState(0);
  const [activeStake, setActiveStake] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleSettlement = async (st: string, pay: number) => {
    if (st !== 'playing') {
      setSessionId(null);
      if (pay > 0) {
        casinoSfx.win();
        await controls.creditCasinoPayout(pay);
      } else {
        casinoSfx.boom();
      }
    }
  };

  const deal = async () => {
    setErr(null);
    if (!controls.firebaseUser) {
      await controls.signInWithGoogle();
      return;
    }
    if (controls.cleanStake < 100 || controls.avail < controls.cleanStake) {
      setErr('Check your stake (min 100 TZS) and wallet balance.');
      return;
    }
    setBusy(true);
    try {
      await controls.deductCasinoStake(controls.cleanStake);
      const res = await fetch('/api/casino/blackjack/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stake: controls.cleanStake }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      casinoSfx.card();
      setPlayerCards(data.playerCards);
      setDealerCards(data.dealerCards);
      setPlayerScore(data.playerScore);
      setDealerScore(data.dealerScore);
      setStatus(data.status);
      setPayout(data.payout);
      setActiveStake(data.stake);
      setSessionId(data.status === 'playing' ? data.sessionId : null);
      await handleSettlement(data.status, data.payout);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Deal failed.');
    } finally {
      setBusy(false);
    }
  };

  const act = async (action: 'hit' | 'stand' | 'double') => {
    if (!sessionId || busy) return;
    setErr(null);
    if (action === 'double' && controls.avail < activeStake) {
      setErr('Insufficient balance to Double Down.');
      return;
    }
    setBusy(true);
    try {
      if (action === 'double') {
        await controls.deductCasinoStake(activeStake);
      }
      const res = await fetch('/api/casino/blackjack/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      casinoSfx.card();
      setPlayerCards(data.playerCards);
      setDealerCards(data.dealerCards);
      setPlayerScore(data.playerScore);
      setDealerScore(data.dealerScore);
      setStatus(data.status);
      setPayout(data.payout);
      setActiveStake(data.stake);
      await handleSettlement(data.status, data.payout);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const statusLabel: Record<string, string> = {
    player_bj: 'BLACKJACK 21! (2.5x)',
    dealer_bust: 'DEALER BUSTED — YOU WIN!',
    player_win: 'YOU BEAT THE DEALER!',
    push: 'PUSH — STAKE REFUNDED',
    player_bust: 'BUST OVER 21',
    dealer_win: 'DEALER WINS HAND',
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-4 bg-[#1E2427] border border-white/10 rounded-xl p-4 space-y-4">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#9CE800]">
              Blackjack Pays 3:2 (2.5x)
            </div>
            <h2 className="font-display text-xl font-black text-white">Blackjack 21</h2>
          </div>
          <WalletStakeBox controls={controls} disabled={Boolean(sessionId)} />
          {err && <div className="text-xs text-rose-400 font-semibold">{err}</div>}
          {!sessionId ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void deal()}
              className="w-full py-3.5 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] text-[#1B2023] text-sm font-black cursor-pointer"
            >
              {busy ? 'DEALING...' : `DEAL HAND (${controls.cleanStake.toLocaleString()} TZS)`}
            </button>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void act('hit')}
                className="py-3 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] text-[#1B2023] text-xs font-black cursor-pointer"
              >
                HIT
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void act('stand')}
                className="py-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#1B2023] text-xs font-black cursor-pointer"
              >
                STAND
              </button>
              <button
                type="button"
                disabled={busy || playerCards.length !== 2}
                onClick={() => void act('double')}
                className="py-3 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-white text-xs font-black cursor-pointer"
              >
                DOUBLE
              </button>
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-gradient-to-b from-[#0C3B2B] via-[#08291E] to-[#051812] border border-emerald-500/30 rounded-xl p-6 min-h-[360px] flex flex-col justify-between space-y-6">
          {/* Dealer Zone */}
          <div className="space-y-2 text-center">
            <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-200">
              Dealer Hand · <span className="font-mono-num text-[#9CE800]">{dealerCards.length ? dealerScore : '—'}</span>
            </div>
            <div className="flex items-center justify-center gap-2.5 flex-wrap min-h-[112px]">
              {dealerCards.length === 0 ? (
                <div className="text-xs text-emerald-200/50">Tap Deal Hand to begin</div>
              ) : (
                <>
                  {dealerCards.map((c, idx) => (
                    <CardView key={`${c.label}${c.suit}${idx}`} card={c} />
                  ))}
                  {status === 'playing' && <CardView hidden />}
                </>
              )}
            </div>
          </div>

          {/* Outcome Pill */}
          <div className="flex justify-center min-h-[36px]">
            {status !== 'idle' && status !== 'playing' && (
              <motion.div
                initial={{ scale: 0.85, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className={`px-5 py-2 rounded-full font-mono-num text-xs font-black ${
                  payout > activeStake
                    ? 'bg-[#9CE800] text-[#1B2023]'
                    : payout === activeStake && payout > 0
                      ? 'bg-amber-300 text-[#1B2023]'
                      : 'bg-rose-600/80 text-white'
                }`}
              >
                {statusLabel[status]} {payout > 0 ? `· +${payout.toLocaleString()} TZS` : ''}
              </motion.div>
            )}
          </div>

          {/* Player Zone */}
          <div className="space-y-2 text-center">
            <div className="flex items-center justify-center gap-2.5 flex-wrap min-h-[112px]">
              {playerCards.map((c, idx) => (
                <CardView key={`p_${c.label}${c.suit}${idx}`} card={c} highlight={playerScore === 21} />
              ))}
            </div>
            <div className="text-xs font-extrabold uppercase tracking-wider text-white">
              Your Hand · <span className="font-mono-num text-[#9CE800]">{playerCards.length ? playerScore : '—'}</span>
            </div>
          </div>
        </div>
      </div>

      {onCloseGame && onOpenWallet && (
        <CasinoGameBottomBar
          title="Blackjack 21"
          rules="Get closer to 21 than the Dealer without busting. Natural Blackjack pays 2.5x. Dealer stands on 17. Double Down doubles your bet and draws 1 final card."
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
// 3. BACCARAT VIP (Player / Banker / Tie with Punto Banco 3rd-Card Rules)
// ---------------------------------------------------------------------------
export function BaccaratGame({ onCloseGame, onOpenWallet, isFavorite, onToggleFavorite }: CommonProps) {
  const controls = useCasinoControls();
  const [betOn, setBetOn] = useState<'player' | 'banker' | 'tie'>('player');
  const [busy, setBusy] = useState(false);
  const [deal, setDeal] = useState<{
    playerCards: PlayingCardData[];
    bankerCards: PlayingCardData[];
    playerScore: number;
    bankerScore: number;
    outcome: 'player' | 'banker' | 'tie';
    payout: number;
    push: boolean;
  } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const playRound = async () => {
    setErr(null);
    if (!controls.firebaseUser) {
      await controls.signInWithGoogle();
      return;
    }
    if (controls.cleanStake < 100 || controls.avail < controls.cleanStake) {
      setErr('Check your stake and wallet balance.');
      return;
    }
    setBusy(true);
    setDeal(null);
    casinoSfx.card();
    try {
      await controls.deductCasinoStake(controls.cleanStake);
      const res = await fetch('/api/casino/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameId: 'baccarat', stake: controls.cleanStake, betOn }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      await new Promise((r) => setTimeout(r, 380));
      setDeal(data);
      if (data.payout > 0) {
        if (data.won) casinoSfx.win();
        else casinoSfx.tick();
        await controls.creditCasinoPayout(data.payout);
      } else {
        casinoSfx.boom();
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Baccarat deal failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-4 bg-[#1E2427] border border-white/10 rounded-xl p-4 space-y-4">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-purple-300">
              Punto Banco · Tie Refunds P/B
            </div>
            <h2 className="font-display text-xl font-black text-white">Baccarat VIP</h2>
          </div>
          <WalletStakeBox controls={controls} disabled={busy} />
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['player', 'PLAYER', '2.00x'],
                ['tie', 'TIE', '9.00x'],
                ['banker', 'BANKER', '1.95x'],
              ] as const
            ).map(([k, lbl, odds]) => (
              <button
                key={k}
                type="button"
                disabled={busy}
                onClick={() => setBetOn(k)}
                className={`py-2.5 px-2 rounded-lg border text-center cursor-pointer transition ${
                  betOn === k
                    ? 'bg-[#9CE800] border-[#9CE800] text-[#1B2023]'
                    : 'bg-[#121618] border-white/10 text-slate-200'
                }`}
              >
                <div className="text-xs font-black">{lbl}</div>
                <div className="text-[10px] font-mono-num opacity-80">{odds}</div>
              </button>
            ))}
          </div>
          {err && <div className="text-xs text-rose-400 font-semibold">{err}</div>}
          <button
            type="button"
            disabled={busy}
            onClick={() => void playRound()}
            className="w-full py-3.5 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] text-[#1B2023] text-sm font-black cursor-pointer"
          >
            {busy ? 'DEALING...' : `DEAL BACCARAT (${controls.cleanStake.toLocaleString()} TZS)`}
          </button>
        </div>

        <div className="lg:col-span-8 bg-gradient-to-b from-[#3B0764] via-[#22073D] to-[#110420] border border-purple-500/30 rounded-xl p-6 min-h-[340px] flex flex-col justify-between space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
            <div className="space-y-3 text-center p-4 rounded-xl bg-sky-950/35 border border-sky-400/25">
              <div className="text-xs font-black uppercase text-sky-300">
                PLAYER · <span className="font-mono-num text-white">{deal ? deal.playerScore : '—'}</span>
              </div>
              <div className="flex items-center justify-center gap-2 min-h-[112px]">
                {deal ? deal.playerCards.map((c, i) => <CardView key={i} card={c} />) : <CardView hidden />}
              </div>
            </div>

            <div className="space-y-3 text-center p-4 rounded-xl bg-rose-950/35 border border-rose-400/25">
              <div className="text-xs font-black uppercase text-rose-300">
                BANKER · <span className="font-mono-num text-white">{deal ? deal.bankerScore : '—'}</span>
              </div>
              <div className="flex items-center justify-center gap-2 min-h-[112px]">
                {deal ? deal.bankerCards.map((c, i) => <CardView key={i} card={c} />) : <CardView hidden />}
              </div>
            </div>
          </div>

          <div className="text-center min-h-[36px]">
            {deal ? (
              <div
                className={`inline-block px-5 py-2 rounded-full font-mono-num text-xs font-black ${
                  deal.payout > controls.cleanStake
                    ? 'bg-[#9CE800] text-[#1B2023]'
                    : deal.push
                      ? 'bg-amber-300 text-[#1B2023]'
                      : 'bg-white/10 text-slate-200'
                }`}
              >
                {deal.outcome.toUpperCase()} WINS ({deal.playerScore} vs {deal.bankerScore}) ·{' '}
                {deal.push
                  ? `PUSH REFUNDED ${deal.payout.toLocaleString()} TZS`
                  : deal.payout > 0
                    ? `WON +${deal.payout.toLocaleString()} TZS`
                    : 'Try Again'}
              </div>
            ) : (
              <span className="text-xs text-purple-200/70">Pick Player (2x), Banker (1.95x), or Tie (9x) and Deal</span>
            )}
          </div>
        </div>
      </div>

      {onCloseGame && onOpenWallet && (
        <CasinoGameBottomBar
          title="Baccarat VIP"
          rules="Closest hand to 9 wins (10/J/Q/K count as 0). Official Punto Banco 3rd-card drawing rules apply. Tie pushes Player/Banker stakes back to you."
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
// 4. VIDEO POKER (5-Card Draw Jacks or Better with Interactive HOLD)
// ---------------------------------------------------------------------------
export function VideoPokerGame({ onCloseGame, onOpenWallet, isFavorite, onToggleFavorite }: CommonProps) {
  const controls = useCasinoControls();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [hand, setHand] = useState<PlayingCardData[]>([]);
  const [holds, setHolds] = useState<number[]>([]);
  const [winningIndices, setWinningIndices] = useState<number[]>([]);
  const [outcome, setOutcome] = useState<{ handName: string; multiplier: number; payout: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const deal = async () => {
    setErr(null);
    if (!controls.firebaseUser) {
      await controls.signInWithGoogle();
      return;
    }
    if (controls.cleanStake < 100 || controls.avail < controls.cleanStake) {
      setErr('Check your stake and wallet balance.');
      return;
    }
    setBusy(true);
    setOutcome(null);
    setWinningIndices([]);
    setHolds([]);
    try {
      await controls.deductCasinoStake(controls.cleanStake);
      const res = await fetch('/api/casino/poker/deal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stake: controls.cleanStake }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      casinoSfx.card();
      setSessionId(data.sessionId);
      setHand(data.hand);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Deal failed.');
    } finally {
      setBusy(false);
    }
  };

  const draw = async () => {
    if (!sessionId || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/casino/poker/draw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, holds }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      casinoSfx.card();
      setHand(data.hand);
      setWinningIndices(data.winningIndices || []);
      setOutcome({ handName: data.handName, multiplier: data.multiplier, payout: data.payout });
      setSessionId(null);
      setHolds([]);
      if (data.won && data.payout > 0) {
        casinoSfx.win();
        await controls.creditCasinoPayout(data.payout);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Draw failed.');
    } finally {
      setBusy(false);
    }
  };

  const toggleHold = (idx: number) => {
    if (!sessionId) return;
    casinoSfx.tick();
    setHolds((prev) => (prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]));
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-4 bg-[#1E2427] border border-white/10 rounded-xl p-4 space-y-4">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              Jacks or Better · Hold &amp; Draw
            </div>
            <h2 className="font-display text-xl font-black text-white">Video Poker</h2>
          </div>
          <WalletStakeBox controls={controls} disabled={Boolean(sessionId)} />
          {err && <div className="text-xs text-rose-400 font-semibold">{err}</div>}
          {!sessionId ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void deal()}
              className="w-full py-3.5 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] text-[#1B2023] text-sm font-black cursor-pointer"
            >
              {busy ? 'DEALING...' : `DEAL 5 CARDS (${controls.cleanStake.toLocaleString()} TZS)`}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void draw()}
              className="w-full py-3.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#1B2023] text-sm font-black cursor-pointer"
            >
              {busy ? 'DRAWING...' : `DRAW REPLACEMENTS (${5 - holds.length})`}
            </button>
          )}
        </div>

        <div className="lg:col-span-8 bg-gradient-to-b from-[#172554] via-[#0F172A] to-[#090D16] border border-sky-500/30 rounded-xl p-5 space-y-5">
          {/* Compact Paytable */}
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 text-[10px] font-mono-num">
            {[
              ['Royal Flush', '250x'],
              ['Straight Flush', '50x'],
              ['4 of a Kind', '25x'],
              ['Full House', '9x'],
              ['Flush', '6x'],
              ['Straight', '4x'],
              ['3 of a Kind', '3x'],
              ['Two Pair', '2x'],
              ['Jacks+', '1x'],
            ].map(([name, m]) => {
              const hit = outcome?.handName === name;
              return (
                <div
                  key={name}
                  className={`px-2 py-1 rounded border flex justify-between ${
                    hit
                      ? 'bg-[#9CE800] border-[#9CE800] text-[#1B2023] font-black'
                      : 'bg-black/35 border-white/10 text-slate-300'
                  }`}
                >
                  <span className="truncate">{name}</span>
                  <span className="font-bold">{m}</span>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-center gap-2 sm:gap-3 flex-wrap py-4">
            {hand.length === 0
              ? Array.from({ length: 5 }, (_, i) => <CardView key={i} hidden />)
              : hand.map((c, idx) => (
                  <CardView
                    key={`${c.label}${c.suit}_${idx}`}
                    card={c}
                    held={holds.includes(idx)}
                    highlight={winningIndices.includes(idx)}
                    onClick={sessionId ? () => toggleHold(idx) : undefined}
                  />
                ))}
          </div>

          <div className="text-center text-xs font-bold">
            {sessionId ? (
              <span className="text-amber-300">Tap cards you want to HOLD, then press DRAW</span>
            ) : outcome ? (
              <span className={outcome.payout > 0 ? 'text-[#9CE800] font-mono-num text-sm' : 'text-slate-400'}>
                {outcome.handName} {outcome.payout > 0 ? `(${outcome.multiplier}x) · +${outcome.payout.toLocaleString()} TZS!` : '— No Qualifying Hand'}
              </span>
            ) : (
              <span className="text-slate-400">Deal 5 cards to begin</span>
            )}
          </div>
        </div>
      </div>

      {onCloseGame && onOpenWallet && (
        <CasinoGameBottomBar
          title="Video Poker"
          rules="Jacks or Better 5-card draw. Tap any dealt cards to HOLD them, then Draw replacements for the rest. Pair of Jacks+ pays 1x up to 250x for a Royal Flush."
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
// 5. HI-LO STREAK (Card Prediction Chain with Dynamic Odds & Skips)
// ---------------------------------------------------------------------------
export function HiLoGame({ onCloseGame, onOpenWallet, isFavorite, onToggleFavorite }: CommonProps) {
  const controls = useCasinoControls();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [currentCard, setCurrentCard] = useState<PlayingCardData | null>(null);
  const [history, setHistory] = useState<PlayingCardData[]>([]);
  const [multiplier, setMultiplier] = useState(1.0);
  const [odds, setOdds] = useState({ higherMult: 1.8, lowerMult: 1.8 });
  const [skipsLeft, setSkipsLeft] = useState(3);
  const [wins, setWins] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setStatusMsg(null);
    if (!controls.firebaseUser) {
      await controls.signInWithGoogle();
      return;
    }
    if (controls.cleanStake < 100 || controls.avail < controls.cleanStake) {
      setStatusMsg('Check stake and wallet balance.');
      return;
    }
    setBusy(true);
    try {
      await controls.deductCasinoStake(controls.cleanStake);
      const res = await fetch('/api/casino/hilo/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stake: controls.cleanStake }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      casinoSfx.card();
      setSessionId(data.sessionId);
      setCurrentCard(data.currentCard);
      setHistory([data.currentCard]);
      setMultiplier(1.0);
      setOdds({ higherMult: data.higherMult, lowerMult: data.lowerMult });
      setSkipsLeft(data.skipsLeft);
      setWins(0);
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : 'Start failed.');
    } finally {
      setBusy(false);
    }
  };

  const guess = async (action: 'higher' | 'lower' | 'skip') => {
    if (!sessionId || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/casino/hilo/guess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      casinoSfx.card();
      setCurrentCard(data.currentCard);
      setHistory((prev) => [...prev, data.currentCard].slice(-10));
      if (!data.won) {
        casinoSfx.boom();
        setSessionId(null);
        setMultiplier(0);
        setStatusMsg(`Missed on ${data.currentCard.label}${SUIT_SYMBOL[data.currentCard.suit as PlayingCardData['suit']]}! Start a new streak.`);
      } else {
        if (!data.skipped) casinoSfx.gem(data.wins);
        setMultiplier(data.multiplier);
        setOdds({ higherMult: data.higherMult, lowerMult: data.lowerMult });
        setSkipsLeft(data.skipsLeft);
        setWins(data.wins);
      }
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : 'Guess error.');
    } finally {
      setBusy(false);
    }
  };

  const cashout = async () => {
    if (!sessionId || wins === 0 || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/casino/hilo/cashout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      casinoSfx.win();
      setSessionId(null);
      await controls.creditCasinoPayout(data.payout);
      setStatusMsg(`Cashed Out Streak @ ${data.multiplier.toFixed(2)}x · +${data.payout.toLocaleString()} TZS!`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-4 bg-[#1E2427] border border-white/10 rounded-xl p-4 space-y-4">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#9CE800]">
              Card Chain Multiplier
            </div>
            <h2 className="font-display text-xl font-black text-white">Hi-Lo Streak</h2>
          </div>
          <WalletStakeBox controls={controls} disabled={Boolean(sessionId)} />
          {sessionId ? (
            <div className="space-y-2">
              <button
                type="button"
                disabled={busy || wins === 0}
                onClick={() => void cashout()}
                className="w-full py-3.5 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] disabled:opacity-50 text-[#1B2023] text-sm font-black font-mono-num cursor-pointer"
              >
                CASHOUT {Math.round(controls.cleanStake * multiplier).toLocaleString()} TZS ({multiplier.toFixed(2)}x)
              </button>
              <button
                type="button"
                disabled={busy || skipsLeft <= 0}
                onClick={() => void guess('skip')}
                className="w-full py-2.5 rounded-lg bg-[#252A2D] hover:bg-[#353B3F] disabled:opacity-40 text-xs font-bold text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" /> Skip Card ({skipsLeft} left)
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void start()}
              className="w-full py-3.5 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] text-[#1B2023] text-sm font-black cursor-pointer"
            >
              START STREAK ({controls.cleanStake.toLocaleString()} TZS)
            </button>
          )}
          {statusMsg && (
            <div className="p-2.5 rounded bg-black/40 border border-white/10 text-xs font-bold text-[#9CE800]">
              {statusMsg}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-gradient-to-b from-[#064E3B] via-[#0B251E] to-[#081310] border border-emerald-500/30 rounded-xl p-6 flex flex-col items-center justify-between min-h-[360px] space-y-5">
          <div className="w-full flex items-center justify-between text-xs font-mono-num">
            <span className="text-slate-300">
              Streak Wins: <strong className="text-[#9CE800]">{wins}</strong>
            </span>
            <span className="text-slate-300">
              Total Multiplier: <strong className="text-[#9CE800]">{multiplier.toFixed(2)}x</strong>
            </span>
          </div>

          <div className="flex items-center justify-center gap-4 sm:gap-8">
            <button
              type="button"
              disabled={!sessionId || busy}
              onClick={() => void guess('higher')}
              className="px-4 py-4 rounded-xl bg-[#9CE800]/15 border-2 border-[#9CE800] hover:bg-[#9CE800]/25 disabled:opacity-40 text-center space-y-1 cursor-pointer"
            >
              <ArrowUp className="w-6 h-6 text-[#9CE800] mx-auto" />
              <div className="text-xs font-black text-white">HIGHER / SAME</div>
              <div className="text-xs font-mono-num font-black text-[#9CE800]">{odds.higherMult.toFixed(2)}x</div>
            </button>

            <AnimatePresence mode="wait">
              <CardView
                key={`${currentCard?.label}_${currentCard?.suit}_${history.length}`}
                card={currentCard ?? undefined}
                hidden={!currentCard}
                size="lg"
              />
            </AnimatePresence>

            <button
              type="button"
              disabled={!sessionId || busy}
              onClick={() => void guess('lower')}
              className="px-4 py-4 rounded-xl bg-amber-400/15 border-2 border-amber-400 hover:bg-amber-400/25 disabled:opacity-40 text-center space-y-1 cursor-pointer"
            >
              <ArrowDown className="w-6 h-6 text-amber-300 mx-auto" />
              <div className="text-xs font-black text-white">LOWER / SAME</div>
              <div className="text-xs font-mono-num font-black text-amber-300">{odds.lowerMult.toFixed(2)}x</div>
            </button>
          </div>

          {/* Card Streak Trail */}
          <div className="flex items-center gap-2 overflow-x-auto w-full justify-center pt-2">
            {history.map((c, idx) => (
              <CardView key={idx} card={c} size="sm" />
            ))}
          </div>
        </div>
      </div>

      {onCloseGame && onOpenWallet && (
        <CasinoGameBottomBar
          title="Hi-Lo Streak"
          rules="Predict whether the next card drawn will be Higher/Equal or Lower/Equal (Ace is low = 1, King = 13). Chain predictions to compound your multiplier and Cash Out anytime!"
          isFavorite={isFavorite}
          onToggleFavorite={onToggleFavorite}
          onCloseGame={onCloseGame}
          onOpenWallet={onOpenWallet}
        />
      )}
    </div>
  );
}
