import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bomb,
  Dice5,
  Flame,
  Gem,
  Info,
  Maximize2,
  Minimize2,
  Minus,
  Plane,
  Plus,
  Repeat,
  RotateCw,
  ShieldAlert,
  Sparkles,
  Star,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { casinoSfx, isCasinoSoundMuted, setCasinoSoundMuted } from '../lib/casinoAudio';

export type CasinoGameId =
  | 'aviator'
  | 'air-ace'
  | 'jetx'
  | 'slot777'
  | 'wheel'
  | 'mines'
  | 'navigator'
  | 'fury-flight'
  | 'heads-tails'
  | 'dice'
  | 'roulette'
  | 'blackjack'
  | 'plinko'
  | 'keno'
  | 'tower'
  | 'hilo'
  | 'baccarat'
  | 'scratch'
  | 'penalty'
  | 'limbo'
  | 'poker'
  | 'sicbo';

export interface CasinoCatalogItem {
  id: CasinoGameId;
  title: string;
  category: 'Crash & Flight' | 'Card & Table' | 'Arcade & Grid' | 'Slots & Scratch';
  popular: boolean;
  hot: boolean;
  badge?: string;
  badgeColor?: 'amber' | 'lime' | 'purple' | 'rose';
  subtitle: string;
}

export const CASINO_CATALOG: CasinoCatalogItem[] = [
  {
    id: 'aviator',
    title: 'Aviator',
    category: 'Crash & Flight',
    popular: true,
    hot: true,
    badge: 'Live Dual Bet',
    badgeColor: 'rose',
    subtitle: 'Climb & cash out before fly-away',
  },
  {
    id: 'roulette',
    title: 'European Roulette',
    category: 'Card & Table',
    popular: true,
    hot: true,
    badge: '36x Straight',
    badgeColor: 'rose',
    subtitle: '37-pocket spinning wheel & chip table',
  },
  {
    id: 'blackjack',
    title: 'Blackjack 21',
    category: 'Card & Table',
    popular: true,
    hot: true,
    badge: '2.5x BJ',
    badgeColor: 'lime',
    subtitle: 'Hit, Stand & Double against dealer',
  },
  {
    id: 'plinko',
    title: 'Plinko Neon',
    category: 'Arcade & Grid',
    popular: true,
    hot: true,
    badge: 'Up to 420x',
    badgeColor: 'amber',
    subtitle: 'Peg-bounce ball drop physics',
  },
  {
    id: 'penalty',
    title: 'Penalty Shootout',
    category: 'Arcade & Grid',
    popular: true,
    hot: true,
    badge: '5-Kick Ladder',
    badgeColor: 'lime',
    subtitle: 'Beat the goalkeeper across 5 zones',
  },
  {
    id: 'slot777',
    title: 'Multi Hot 777',
    category: 'Slots & Scratch',
    popular: true,
    hot: true,
    badge: '3x3 Slot',
    badgeColor: 'amber',
    subtitle: '5-Payline fiery jackpot reels',
  },
  {
    id: 'mines',
    title: 'Pawa Hero',
    category: 'Arcade & Grid',
    popular: true,
    hot: true,
    badge: 'Exclusive',
    badgeColor: 'lime',
    subtitle: '5x5 Grid gem hunt & cashout',
  },
  {
    id: 'tower',
    title: 'Dragon Tower',
    category: 'Arcade & Grid',
    popular: true,
    hot: true,
    badge: '8 Floors',
    badgeColor: 'amber',
    subtitle: 'Climb dragon eggs floor by floor',
  },
  {
    id: 'keno',
    title: 'Egyptian Keno',
    category: 'Arcade & Grid',
    popular: true,
    hot: false,
    badge: '250x Top',
    badgeColor: 'purple',
    subtitle: 'Pick 1–10 numbers · 10-ball draw',
  },
  {
    id: 'poker',
    title: 'Video Poker',
    category: 'Card & Table',
    popular: true,
    hot: false,
    badge: 'Royal 250x',
    badgeColor: 'amber',
    subtitle: 'Jacks or Better 5-card Hold & Draw',
  },
  {
    id: 'baccarat',
    title: 'Baccarat VIP',
    category: 'Card & Table',
    popular: true,
    hot: false,
    badge: 'Punto Banco',
    badgeColor: 'purple',
    subtitle: 'Player, Banker or 9x Tie showdown',
  },
  {
    id: 'hilo',
    title: 'Hi-Lo Streak',
    category: 'Card & Table',
    popular: true,
    hot: false,
    badge: 'Card Chain',
    badgeColor: 'lime',
    subtitle: 'Predict Higher or Lower card streaks',
  },
  {
    id: 'scratch',
    title: 'Scratch Gold',
    category: 'Slots & Scratch',
    popular: true,
    hot: true,
    badge: '50x Crown',
    badgeColor: 'amber',
    subtitle: 'Interactive foil scratch-off card',
  },
  {
    id: 'limbo',
    title: 'Limbo Rocket',
    category: 'Crash & Flight',
    popular: true,
    hot: true,
    badge: '5,000x Max',
    badgeColor: 'purple',
    subtitle: 'Laser target multiplier blast',
  },
  {
    id: 'sicbo',
    title: 'Sic Bo',
    category: 'Card & Table',
    popular: false,
    hot: true,
    badge: '3-Dice 51x',
    badgeColor: 'rose',
    subtitle: 'Triple dice dome · Big, Small & Totals',
  },
  {
    id: 'wheel',
    title: 'Wheel of Luck 2',
    category: 'Arcade & Grid',
    popular: true,
    hot: false,
    badge: 'Exclusive',
    badgeColor: 'purple',
    subtitle: 'Spin up to X20 & X40 sectors',
  },
  {
    id: 'air-ace',
    title: 'Air Ace',
    category: 'Crash & Flight',
    popular: true,
    hot: true,
    badge: '4x Bets',
    badgeColor: 'amber',
    subtitle: 'Dogfight multiplier challenge',
  },
  {
    id: 'jetx',
    title: 'JetX',
    category: 'Crash & Flight',
    popular: true,
    hot: true,
    badge: '1,000,000x',
    badgeColor: 'lime',
    subtitle: 'Supersonic altitude multiplier',
  },
  {
    id: 'navigator',
    title: 'Navigator',
    category: 'Crash & Flight',
    popular: true,
    hot: false,
    subtitle: 'Crimson sky flight radar',
  },
  {
    id: 'fury-flight',
    title: 'Fury Flight',
    category: 'Crash & Flight',
    popular: true,
    hot: false,
    badge: 'Turbo',
    badgeColor: 'amber',
    subtitle: 'Desert squadron climb',
  },
  {
    id: 'heads-tails',
    title: 'Heads & Tails',
    category: 'Arcade & Grid',
    popular: true,
    hot: false,
    badge: '1.96x',
    badgeColor: 'lime',
    subtitle: 'Instant 50/50 3D coin toss',
  },
  {
    id: 'dice',
    title: 'Golden Dice',
    category: 'Arcade & Grid',
    popular: false,
    hot: true,
    badge: '97% RTP',
    badgeColor: 'lime',
    subtitle: 'Custom Over/Under roll',
  },
];

export function CasinoTileArtwork({ id, title }: { id: CasinoGameId; title: string }) {
  if (id === 'aviator') {
    return (
      <div className="relative w-full h-full bg-[#191D20] overflow-hidden">
        <img
          src="/src/assets/images/aviator_cover_plane_1796369391891.jpg"
          alt={title}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/40" />
        <div className="absolute inset-0 flex flex-col items-center justify-end pb-3 px-2">
          <div className="font-display italic font-black text-2xl sm:text-3xl tracking-tight text-rose-500 drop-shadow-[0_2px_10px_rgba(244,63,94,0.6)]">
            Aviator
          </div>
          <div className="w-12 h-0.5 bg-rose-500 rounded-full mt-0.5" />
        </div>
      </div>
    );
  }

  if (id === 'heads-tails') {
    return (
      <div className="relative w-full h-full bg-[#191D20] overflow-hidden">
        <img
          src="/src/assets/images/heads_tails_cover_1796369391837.jpg"
          alt={title}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-75"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
        <div className="absolute inset-x-0 bottom-2.5 text-center px-2">
          <div className="font-display font-black text-base sm:text-lg text-[#9CE800] tracking-wide uppercase drop-shadow">
            HEADS &amp; TAILS
          </div>
        </div>
      </div>
    );
  }

  if (id === 'air-ace') {
    return (
      <div className="relative w-full h-full bg-gradient-to-br from-[#3A160E] via-[#7C2D12] to-[#1C0D09] overflow-hidden flex flex-col items-center justify-between p-3">
        <div className="w-full flex-1 flex items-center justify-center relative">
          <div className="absolute w-24 h-24 rounded-full bg-amber-500/25 blur-xl" />
          <Plane className="w-14 h-14 text-amber-300 -rotate-12 drop-shadow-[0_6px_14px_rgba(245,158,11,0.5)]" />
        </div>
        <div className="font-display font-black text-xl sm:text-2xl tracking-wider text-amber-200 drop-shadow text-center leading-none">
          AIR ACE
        </div>
      </div>
    );
  }

  if (id === 'jetx') {
    return (
      <div className="relative w-full h-full bg-gradient-to-b from-[#090B0E] via-[#171A21] to-[#050608] overflow-hidden flex flex-col items-center justify-center p-3">
        <img
          src="/src/assets/images/banner_crash_jet_1796360719930.jpg"
          alt={title}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="relative z-10 text-center space-y-1">
          <div className="font-display italic font-black text-3xl text-white tracking-tight drop-shadow">
            Jet<span className="text-yellow-400">X</span>
          </div>
          <div className="font-mono-num font-black text-sm sm:text-base text-yellow-400 tracking-tight">
            1,000,000X
          </div>
        </div>
      </div>
    );
  }

  if (id === 'slot777') {
    return (
      <div className="relative w-full h-full bg-gradient-to-br from-[#064E3B] via-[#15803D] to-[#052E16] overflow-hidden flex flex-col items-center justify-between p-2.5">
        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#9CE800] pt-4">
          MULTI HOT
        </div>
        <div className="font-display font-black text-3xl sm:text-4xl text-transparent bg-clip-text bg-gradient-to-b from-yellow-200 via-amber-400 to-rose-600 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
          $777
        </div>
        <div className="flex items-center gap-1.5 text-[10px] font-mono-num font-extrabold text-amber-200">
          <span>1x</span>
          <span>3x</span>
          <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white border border-amber-300">5x</span>
          <span>4x</span>
          <span>2x</span>
        </div>
      </div>
    );
  }

  if (id === 'wheel') {
    return (
      <div className="relative w-full h-full bg-gradient-to-br from-[#4C1D95] via-[#7E22CE] to-[#1E1B4B] overflow-hidden flex flex-col items-center justify-between p-2.5">
        <div className="flex items-center gap-1 pt-4">
          <span className="px-1.5 py-0.5 rounded bg-amber-400 text-[#1B2023] font-mono-num text-[11px] font-black">
            X20
          </span>
          <span className="px-1.5 py-0.5 rounded bg-fuchsia-500 text-white font-mono-num text-[11px] font-black">
            X40
          </span>
        </div>
        <RotateCw className="w-10 h-10 text-amber-300 drop-shadow" />
        <div className="font-display font-black text-sm sm:text-base text-amber-200 text-center leading-tight">
          Wheel of Luck 2
        </div>
      </div>
    );
  }

  if (id === 'mines') {
    return (
      <div className="relative w-full h-full bg-gradient-to-b from-[#071E26] via-[#0B3B2E] to-[#071510] overflow-hidden flex flex-col items-center justify-between p-3">
        <div className="pt-4 relative">
          <div className="absolute inset-0 bg-[#9CE800]/30 blur-lg rounded-full" />
          <Gem className="relative w-12 h-12 text-[#9CE800] drop-shadow-[0_0_12px_rgba(156,232,0,0.75)]" />
        </div>
        <div className="font-display italic font-black text-base sm:text-lg text-white tracking-wider">
          PAWA <span className="text-[#9CE800]">HERO</span>
        </div>
      </div>
    );
  }

  if (id === 'navigator') {
    return (
      <div className="relative w-full h-full bg-gradient-to-br from-[#450A0A] via-[#7F1D1D] to-[#111317] overflow-hidden flex flex-col items-center justify-center p-3">
        <Plane className="w-12 h-12 text-rose-400 -rotate-45 mb-1 drop-shadow-[0_4px_12px_rgba(244,63,94,0.5)]" />
        <div className="font-display font-black text-base sm:text-lg tracking-widest text-white">
          NAVIGATOR
        </div>
      </div>
    );
  }

  if (id === 'fury-flight') {
    return (
      <div className="relative w-full h-full bg-gradient-to-b from-[#3B82F6]/30 via-[#92400E] to-[#451A03] overflow-hidden flex flex-col items-center justify-between p-3">
        <div className="font-display font-black text-base sm:text-lg text-amber-300 tracking-wide pt-2 text-center leading-tight">
          FURY FLIGHT
        </div>
        <Plane className="w-12 h-12 text-amber-200 rotate-12 drop-shadow" />
        <div className="text-[10px] font-bold uppercase tracking-widest text-amber-100/80">
          TURBO ACE
        </div>
      </div>
    );
  }

  if (id === 'roulette') {
    return (
      <div className="relative w-full h-full bg-gradient-to-br from-[#0F3D24] via-[#0B2919] to-[#08150E] overflow-hidden flex flex-col items-center justify-between p-3">
        <div className="pt-4">
          <svg viewBox="0 0 64 64" className="w-14 h-14 drop-shadow-lg">
            <circle cx="32" cy="32" r="28" fill="#18181B" stroke="#F59E0B" strokeWidth="3" />
            <circle cx="32" cy="32" r="20" fill="#DC2626" stroke="#18181B" strokeWidth="6" strokeDasharray="7 7" />
            <circle cx="32" cy="32" r="10" fill="#15803D" stroke="#FBBF24" strokeWidth="2" />
            <circle cx="48" cy="24" r="3" fill="#FFFFFF" />
          </svg>
        </div>
        <div className="font-display font-black text-sm sm:text-base text-amber-200 tracking-wide text-center leading-tight">
          ROULETTE
        </div>
      </div>
    );
  }

  if (id === 'blackjack') {
    return (
      <div className="relative w-full h-full bg-gradient-to-br from-[#0B3B2B] via-[#062319] to-[#0A1014] overflow-hidden flex flex-col items-center justify-between p-3">
        <div className="pt-4 flex items-center -space-x-2">
          <div className="w-9 h-12 rounded-md bg-white border border-zinc-300 flex flex-col items-center justify-center text-[#1B2023] font-black text-xs -rotate-12 shadow-md">
            <span>A</span>
            <span>♠</span>
          </div>
          <div className="w-9 h-12 rounded-md bg-white border border-zinc-300 flex flex-col items-center justify-center text-rose-600 font-black text-xs rotate-12 shadow-md">
            <span>K</span>
            <span>♥</span>
          </div>
        </div>
        <div className="font-display font-black text-sm sm:text-base text-white tracking-wide">
          BLACKJACK <span className="text-[#9CE800]">21</span>
        </div>
      </div>
    );
  }

  if (id === 'plinko') {
    return (
      <div className="relative w-full h-full bg-gradient-to-b from-[#172554] via-[#0F172A] to-[#090D16] overflow-hidden flex flex-col items-center justify-between p-3">
        <div className="pt-4 flex flex-col items-center gap-1.5">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="flex gap-2">
              {Array.from({ length: row }, (_, idx) => (
                <span
                  key={idx}
                  className={`w-2 h-2 rounded-full ${row === 2 && idx === 1 ? 'bg-[#9CE800] shadow-[0_0_8px_#9CE800]' : 'bg-sky-300/70'}`}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="font-display font-black text-base text-sky-300 tracking-wider">PLINKO</div>
      </div>
    );
  }

  if (id === 'keno') {
    return (
      <div className="relative w-full h-full bg-gradient-to-br from-[#312E81] via-[#1E1B4B] to-[#0F0D24] overflow-hidden flex flex-col items-center justify-between p-3">
        <div className="pt-4 grid grid-cols-3 gap-1">
          {[7, 14, 21, 28, 35, 40].map((n, i) => (
            <span
              key={n}
              className={`w-5 h-5 rounded text-[9px] font-mono-num font-black flex items-center justify-center ${
                i % 2 === 0 ? 'bg-[#9CE800] text-[#1B2023]' : 'bg-white/15 text-white'
              }`}
            >
              {n}
            </span>
          ))}
        </div>
        <div className="font-display font-black text-base text-amber-300 tracking-wider">KENO</div>
      </div>
    );
  }

  if (id === 'tower') {
    return (
      <div className="relative w-full h-full bg-gradient-to-b from-[#451A03] via-[#7C2D12] to-[#1C0A05] overflow-hidden flex flex-col items-center justify-between p-3">
        <div className="pt-4 flex flex-col gap-1 w-20">
          {[3, 2, 1].map((lvl) => (
            <div key={lvl} className="grid grid-cols-3 gap-1">
              {[0, 1, 2].map((c) => (
                <span
                  key={c}
                  className={`h-3 rounded-xs ${c === lvl % 3 ? 'bg-[#9CE800]' : 'bg-amber-950/80 border border-amber-500/30'}`}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="font-display font-black text-sm sm:text-base text-amber-200 tracking-wide text-center leading-tight">
          DRAGON TOWER
        </div>
      </div>
    );
  }

  if (id === 'hilo') {
    return (
      <div className="relative w-full h-full bg-gradient-to-br from-[#064E3B] via-[#0F172A] to-[#0B1120] overflow-hidden flex flex-col items-center justify-between p-3">
        <div className="pt-4 flex items-center gap-2 font-mono-num font-black">
          <span className="text-[#9CE800] text-lg">▲</span>
          <div className="w-9 h-12 rounded bg-white text-[#1B2023] flex flex-col items-center justify-center text-xs shadow">
            <span>Q</span>
            <span className="text-rose-600">♦</span>
          </div>
          <span className="text-rose-400 text-lg">▼</span>
        </div>
        <div className="font-display font-black text-base text-white tracking-wider">HI-LO</div>
      </div>
    );
  }

  if (id === 'baccarat') {
    return (
      <div className="relative w-full h-full bg-gradient-to-br from-[#581C87] via-[#3B0764] to-[#140524] overflow-hidden flex flex-col items-center justify-between p-3">
        <div className="pt-5 flex items-center gap-1.5 text-xs font-black">
          <span className="px-2 py-1 rounded bg-sky-500/30 border border-sky-400 text-sky-200">P 8</span>
          <span className="text-amber-300">VS</span>
          <span className="px-2 py-1 rounded bg-rose-500/30 border border-rose-400 text-rose-200">B 9</span>
        </div>
        <div className="font-display font-black text-sm sm:text-base text-amber-200 tracking-wider">
          BACCARAT
        </div>
      </div>
    );
  }

  if (id === 'scratch') {
    return (
      <div className="relative w-full h-full bg-gradient-to-br from-[#B45309] via-[#78350F] to-[#271506] overflow-hidden flex flex-col items-center justify-between p-3">
        <div className="pt-4">
          <div className="w-16 h-11 rounded-lg bg-gradient-to-r from-amber-200 via-yellow-400 to-amber-300 border-2 border-amber-100 flex items-center justify-center text-[#1B2023] font-black text-xs shadow-lg">
            50x GOLD
          </div>
        </div>
        <div className="font-display font-black text-sm sm:text-base text-amber-200 tracking-wide">
          SCRATCH GOLD
        </div>
      </div>
    );
  }

  if (id === 'penalty') {
    return (
      <div className="relative w-full h-full bg-gradient-to-b from-[#065F46] via-[#064E3B] to-[#022C22] overflow-hidden flex flex-col items-center justify-between p-3">
        <div className="pt-4 w-20 h-11 border-t-4 border-x-4 border-white rounded-t-sm flex items-center justify-center relative">
          <span className="w-4 h-4 rounded-full bg-white border-2 border-[#1B2023] shadow-md" />
        </div>
        <div className="font-display font-black text-sm text-[#9CE800] tracking-wide text-center leading-tight">
          PENALTY KICK
        </div>
      </div>
    );
  }

  if (id === 'limbo') {
    return (
      <div className="relative w-full h-full bg-gradient-to-br from-[#4C1D95] via-[#1E1B4B] to-[#090D16] overflow-hidden flex flex-col items-center justify-between p-3">
        <div className="pt-5 font-mono-num font-black text-2xl text-[#9CE800] drop-shadow-[0_0_10px_rgba(156,232,0,0.65)]">
          99.4x
        </div>
        <div className="font-display font-black text-base text-white tracking-widest">LIMBO</div>
      </div>
    );
  }

  if (id === 'poker') {
    return (
      <div className="relative w-full h-full bg-gradient-to-br from-[#1E3A8A] via-[#172554] to-[#0A1024] overflow-hidden flex flex-col items-center justify-between p-3">
        <div className="pt-5 flex items-center -space-x-1.5">
          {['10', 'J', 'Q', 'K', 'A'].map((r) => (
            <div
              key={r}
              className="w-5 h-8 rounded-xs bg-white text-[#1B2023] text-[9px] font-black flex items-center justify-center border border-zinc-300 shadow"
            >
              {r}
            </div>
          ))}
        </div>
        <div className="font-display font-black text-sm sm:text-base text-amber-300 tracking-wide">
          VIDEO POKER
        </div>
      </div>
    );
  }

  if (id === 'sicbo') {
    return (
      <div className="relative w-full h-full bg-gradient-to-br from-[#7F1D1D] via-[#450A0A] to-[#170404] overflow-hidden flex flex-col items-center justify-between p-3">
        <div className="pt-5 flex items-center gap-1.5">
          {[3, 5, 6].map((n) => (
            <span
              key={n}
              className="w-6 h-6 rounded bg-amber-300 text-[#1B2023] font-mono-num font-black text-xs flex items-center justify-center shadow"
            >
              {n}
            </span>
          ))}
        </div>
        <div className="font-display font-black text-base text-amber-200 tracking-wider">SIC BO</div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full bg-gradient-to-br from-[#14532D] via-[#064E3B] to-[#090D0B] overflow-hidden flex flex-col items-center justify-between p-3">
      <div className="pt-3">
        <Dice5 className="w-12 h-12 text-[#9CE800] drop-shadow-[0_0_10px_rgba(156,232,0,0.5)]" />
      </div>
      <div className="font-display font-black text-base text-white tracking-wide">GOLDEN DICE</div>
    </div>
  );
}

export function CasinoGameBottomBar({
  title,
  rules,
  isFavorite,
  onToggleFavorite,
  onCloseGame,
  onOpenWallet,
}: {
  title: string;
  rules: string;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onCloseGame: () => void;
  onOpenWallet: () => void;
}) {
  const [infoOpen, setInfoOpen] = useState(false);
  const [muted, setMuted] = useState(() => isCasinoSoundMuted());
  const [isFullscreen, setIsFullscreen] = useState(false);

  const toggleFullscreen = () => {
    if (typeof document === 'undefined') return;
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      void document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  return (
    <div className="space-y-2">
      {infoOpen && (
        <div className="rounded-lg border border-white/15 bg-[#1B2024] p-3 text-xs text-slate-200 flex items-start justify-between gap-3">
          <div>
            <div className="font-black text-[#9CE800] mb-0.5">{title} · Game Rules</div>
            <p className="text-slate-300 leading-relaxed">{rules}</p>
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

      {/* BetPawa Casino Bottom Action Bar matching Screenshot 123934 */}
      <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#171B1E] px-3 py-2 text-white shadow-sm">
        <button
          type="button"
          onClick={onCloseGame}
          aria-label="Back to casino lobby"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-slate-200 hover:bg-white/20 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-3 text-slate-300">
          <button
            type="button"
            onClick={() => {
              const next = !muted;
              setCasinoSoundMuted(next);
              setMuted(next);
            }}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-[#9CE800]" />}
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Toggle fullscreen"
            className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>

          {onToggleFavorite && (
            <button
              type="button"
              onClick={onToggleFavorite}
              aria-label="Favorite game"
              className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <Star className={`h-4 w-4 ${isFavorite ? 'fill-[#9CE800] text-[#9CE800]' : ''}`} />
            </button>
          )}

          <button
            type="button"
            onClick={() => setInfoOpen((v) => !v)}
            aria-label="Game info"
            className={`flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer ${
              infoOpen ? 'text-[#9CE800]' : ''
            }`}
          >
            <Info className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenWallet}
          className="rounded-lg bg-[#9CE800] px-4 py-2 text-xs font-black uppercase tracking-wide text-[#1B2023] hover:brightness-105 cursor-pointer"
        >
          DEPOSIT
        </button>
      </div>
    </div>
  );
}

export function useCasinoControls() {
  const {
    firebaseUser,
    privateInfo,
    isBettingPausedByBalance,
    balancePauseReason,
    signInWithGoogle,
    deductCasinoStake,
    creditCasinoPayout,
  } = useAuth();
  const [stake, setStake] = useState('1000');
  const cleanStake = Math.round(Number(stake) || 0);
  const avail =
    (privateInfo?.cashBalance ?? 0) +
    (privateInfo?.bonusBalance ?? 0) +
    (privateInfo?.giftBalance ?? 0);

  return {
    firebaseUser,
    privateInfo,
    isBettingPausedByBalance,
    balancePauseReason,
    signInWithGoogle,
    deductCasinoStake,
    creditCasinoPayout,
    stake,
    setStake,
    cleanStake,
    avail,
  };
}

export function WalletStakeBox({
  controls,
  disabled,
}: {
  controls: ReturnType<typeof useCasinoControls>;
  disabled?: boolean;
}) {
  const { privateInfo, avail, stake, setStake, isBettingPausedByBalance, balancePauseReason } =
    controls;
  const inputDisabled = Boolean(disabled || isBettingPausedByBalance);
  return (
    <div className="space-y-2.5">
      {privateInfo && (
        <div className="px-3 py-2 rounded bg-[#121618] border border-white/10 flex items-center justify-between text-xs">
          <span className="text-slate-400 font-bold">Wallet Balance</span>
          <span className="font-mono-num font-extrabold text-[#9CE800]">
            {avail.toLocaleString()} TZS
          </span>
        </div>
      )}

      {isBettingPausedByBalance && (
        <div className="rounded bg-amber-500/15 border border-amber-400/50 px-3 py-2 text-[11px] text-amber-200 space-y-1">
          <div className="font-black text-amber-300">Betting Paused (&gt; 100M Balance Rule)</div>
          <div>
            {balancePauseReason ||
              'Withdraw to reduce balance <= 100,000,000 TZS (depositing will not unlock).'}
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <label className="block text-xs font-bold text-slate-200">Stake (TZS)</label>
        <input
          type="number"
          min={100}
          max={2000000}
          disabled={inputDisabled}
          value={stake}
          onChange={(e) => setStake(e.target.value)}
          className="w-full px-3 py-2 rounded bg-[#121618] border border-white/15 text-sm font-bold text-white font-mono-num focus:outline-none focus:border-[#9CE800] disabled:opacity-50"
        />
        <div className="grid grid-cols-4 gap-1">
          {[500, 1000, 5000, 20000].map((c) => (
            <button
              key={c}
              type="button"
              disabled={inputDisabled}
              onClick={() => setStake(String(c))}
              className="py-1 rounded bg-[#252A2D] hover:bg-[#353B3F] border border-white/10 text-[11px] font-mono-num font-bold text-slate-200 cursor-pointer disabled:opacity-50"
            >
              {c.toLocaleString()}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 1. MULTI HOT 777 (3-Column Mechanical Reel Animator + 5 Paylines + Multiplier Ladder)
// ---------------------------------------------------------------------------
const SLOT_SYMBOLS_LIST = ['777', 'BAR', 'BELL', 'GOLD', 'STAR', 'PLUM'] as const;

function SlotSymbolArtwork({ sym }: { sym: string }) {
  if (sym === '777') {
    return (
      <div className="relative flex flex-col items-center justify-center select-none">
        <div className="font-display italic font-black text-3xl sm:text-4xl leading-none bg-gradient-to-b from-yellow-200 via-amber-400 to-rose-600 bg-clip-text text-transparent drop-shadow-[0_2px_4px_rgba(225,29,72,0.8)]">
          777
        </div>
      </div>
    );
  }
  if (sym === 'GOLD') {
    return (
      <div className="relative flex items-center justify-center select-none">
        <div className="font-display font-black text-2xl sm:text-3xl leading-none bg-gradient-to-b from-yellow-100 via-amber-300 to-amber-500 bg-clip-text text-transparent drop-shadow-[0_2px_4px_rgba(245,158,11,0.7)]">
          $$
        </div>
      </div>
    );
  }
  if (sym === 'BELL') {
    return (
      <svg viewBox="0 0 48 48" className="w-10 h-10 sm:w-11 sm:h-11 drop-shadow-[0_3px_6px_rgba(245,158,11,0.5)]">
        <defs>
          <linearGradient id="vbBellG" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="50%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
        </defs>
        <path d="M24 6c-7 0-11 5.5-11 13v7l-4 5v3h30v-3l-4-5v-7c0-7.5-4-13-11-13z" fill="url(#vbBellG)" stroke="#FEF9C3" strokeWidth="1.5" />
        <circle cx="24" cy="38" r="4" fill="#FBBF24" />
      </svg>
    );
  }
  if (sym === 'BAR') {
    return (
      <div className="px-2.5 py-1 rounded bg-gradient-to-b from-zinc-700 to-zinc-950 border-2 border-amber-400 shadow-md">
        <span className="font-display font-black text-sm sm:text-base tracking-widest text-amber-300">
          BAR
        </span>
      </div>
    );
  }
  if (sym === 'STAR') {
    return (
      <svg viewBox="0 0 48 48" className="w-10 h-10 sm:w-11 sm:h-11 drop-shadow-[0_0_8px_rgba(168,85,247,0.65)]">
        <polygon
          points="24,4 30,17 44,19 34,29 36,43 24,36 12,43 14,29 4,19 18,17"
          fill="#C084FC"
          stroke="#F3E8FF"
          strokeWidth="2"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 48 48" className="w-10 h-10 sm:w-11 sm:h-11 drop-shadow">
      <circle cx="19" cy="28" r="10" fill="#7E22CE" stroke="#C084FC" strokeWidth="1.5" />
      <circle cx="30" cy="30" r="9.5" fill="#6B21A8" stroke="#A855F7" strokeWidth="1.5" />
      <path d="M24 18c1-5 5-9 10-10-2 5-5 8-10 10z" fill="#4ADE80" />
    </svg>
  );
}

export function Slot777Game({
  onCloseGame,
  onOpenWallet,
  isFavorite,
  onToggleFavorite,
}: {
  onCloseGame?: () => void;
  onOpenWallet?: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
}) {
  const controls = useCasinoControls();
  const [reels, setReels] = useState<string[][]>([
    ['777', 'BAR', 'GOLD'],
    ['777', '777', '777'],
    ['STAR', 'BELL', 'PLUM'],
  ]);
  const [colSpinning, setColSpinning] = useState<[boolean, boolean, boolean]>([false, false, false]);
  const [autoSpin, setAutoSpin] = useState(false);
  const [winLines, setWinLines] = useState<number[]>([]);
  const [lastResult, setLastResult] = useState<{ won: boolean; multiplier: number; payout: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const autoSpinRef = useRef(autoSpin);
  autoSpinRef.current = autoSpin;
  const spinningAny = colSpinning[0] || colSpinning[1] || colSpinning[2];

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const spin = useCallback(async () => {
    if (colSpinning[0] || colSpinning[1] || colSpinning[2]) return;
    setErr(null);
    if (!controls.firebaseUser) {
      setAutoSpin(false);
      await controls.signInWithGoogle();
      return;
    }
    if (controls.cleanStake < 100 || controls.avail < controls.cleanStake) {
      setAutoSpin(false);
      setErr('Check your stake (min 100 TZS) and wallet balance.');
      return;
    }

    setColSpinning([true, true, true]);
    setWinLines([]);
    setLastResult(null);
    casinoSfx.tick();

    // Animate rapid reel ticker while awaiting server outcome
    const ticker = window.setInterval(() => {
      setReels((prev) =>
        prev.map((row) =>
          row.map(() => SLOT_SYMBOLS_LIST[Math.floor(Math.random() * SLOT_SYMBOLS_LIST.length)]),
        ),
      );
    }, 65);

    try {
      await controls.deductCasinoStake(controls.cleanStake);
      const res = await fetch('/api/casino/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameId: 'slot777', stake: controls.cleanStake }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Spin failed.');

      const targetReels: string[][] = data.reels;

      // Staggered mechanical column locks: Col 0 -> Col 1 -> Col 2
      await new Promise((r) => setTimeout(r, 420));
      clearInterval(ticker);
      if (!mountedRef.current) return;

      // Helper to keep spinning remaining columns during stagger
      const lockColumn = async (colIdx: number, delayMs: number) => {
        const subTick = window.setInterval(() => {
          setReels((prev) =>
            prev.map((row, rIdx) =>
              row.map((cell, c) => {
                if (c <= colIdx - 1) return targetReels[rIdx][c];
                return SLOT_SYMBOLS_LIST[Math.floor(Math.random() * SLOT_SYMBOLS_LIST.length)];
              }),
            ),
          );
        }, 65);
        await new Promise((r) => setTimeout(r, delayMs));
        clearInterval(subTick);
        if (!mountedRef.current) return;
        setReels((prev) =>
          prev.map((row, rIdx) => row.map((cell, c) => (c === colIdx ? targetReels[rIdx][c] : cell))),
        );
        setColSpinning((prev) => {
          const next: [boolean, boolean, boolean] = [...prev] as [boolean, boolean, boolean];
          next[colIdx] = false;
          return next;
        });
        casinoSfx.reelStop(colIdx);
      };

      await lockColumn(0, 120);
      await lockColumn(1, 280);
      await lockColumn(2, 320);

      if (!mountedRef.current) return;
      setWinLines(data.winLines || []);
      setLastResult({ won: data.won, multiplier: data.multiplier, payout: data.payout });
      if (data.won && data.payout > 0) {
        casinoSfx.win();
        await controls.creditCasinoPayout(data.payout);
      }

      if (autoSpinRef.current && mountedRef.current) {
        setTimeout(() => {
          if (mountedRef.current && autoSpinRef.current) void spin();
        }, 850);
      }
    } catch (e) {
      clearInterval(ticker);
      if (mountedRef.current) {
        setColSpinning([false, false, false]);
        setAutoSpin(false);
        setErr(e instanceof Error ? e.message : 'Spin error.');
      }
    }
  }, [colSpinning, controls]);

  const activeTier = lastResult?.won
    ? lastResult.multiplier >= 10
      ? '3x'
      : lastResult.multiplier >= 4
        ? '5x'
        : '1x'
    : '5x';

  const paylineCoords: Record<number, { x1: number; y1: number; x2: number; y2: number }> = {
    0: { x1: 20, y1: 50, x2: 280, y2: 50 },
    1: { x1: 20, y1: 150, x2: 280, y2: 150 },
    2: { x1: 20, y1: 250, x2: 280, y2: 250 },
    3: { x1: 24, y1: 24, x2: 276, y2: 276 },
    4: { x1: 276, y1: 24, x2: 24, y2: 276 },
  };

  return (
    <div className="space-y-3">
      {/* Arcade Cabinet inspired by BetPawa Multi Hot 5 */}
      <div className="relative overflow-hidden rounded-2xl border border-[#9CE800]/35 bg-gradient-to-b from-[#083D24] via-[#0B2A1A] to-[#06180E] p-4 sm:p-6 shadow-2xl">
        {/* Clover ambient pattern overlay */}
        <div
          className="pointer-events-none absolute inset-0 opacity-10"
          style={{
            backgroundImage: 'radial-gradient(#9CE800 1.2px, transparent 1.2px)',
            backgroundSize: '20px 20px',
          }}
        />

        {/* Top Cabinet Title */}
        <div className="relative z-10 flex items-center justify-between mb-4">
          <div className="text-[11px] font-extrabold uppercase tracking-widest text-amber-300">
            Multiplier Ladder
          </div>
          <div className="font-display font-black text-2xl sm:text-3xl tracking-wide bg-gradient-to-b from-yellow-200 via-amber-400 to-rose-500 bg-clip-text text-transparent drop-shadow">
            MULTI HOT 777
          </div>
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-200">
            5 Lines Fixed
          </div>
        </div>

        {/* Main Reels + Multiplier Ladder Row */}
        <div className="relative z-10 mx-auto flex max-w-2xl items-center justify-center gap-3 sm:gap-5">
          {/* Left Multiplier Ladder (3x, 5x, 1x matching Screenshot 123934) */}
          <div className="hidden xs:flex sm:flex flex-col gap-2.5 shrink-0">
            {(['3x', '5x', '1x'] as const).map((tier) => {
              const isActive = activeTier === tier;
              return (
                <div
                  key={tier}
                  className={`flex h-16 w-16 sm:h-20 sm:w-20 items-center justify-center rounded-xl border-2 font-display text-2xl sm:text-3xl font-black transition-all ${
                    isActive
                      ? 'border-fuchsia-500 bg-emerald-900/90 text-lime-200 shadow-[0_0_20px_rgba(217,70,239,0.55)] scale-105'
                      : 'border-amber-400/35 bg-[#062214]/90 text-amber-200/50'
                  }`}
                >
                  {tier}
                </div>
              );
            })}
          </div>

          {/* 3x3 Animated Mechanical Slot Matrix */}
          <div className="relative flex-1 max-w-md rounded-xl border-2 border-amber-400/60 bg-[#051B11]/95 p-2.5 sm:p-3.5 shadow-[inset_0_0_35px_rgba(0,0,0,0.85)]">
            <div className="grid grid-cols-3 gap-2 sm:gap-3 relative z-10">
              {reels.flat().map((sym, idx) => {
                const row = Math.floor(idx / 3);
                const col = idx % 3;
                const isColSpinning = colSpinning[col];
                const isWinCell =
                  !spinningAny &&
                  ((winLines.includes(0) && row === 0) ||
                    (winLines.includes(1) && row === 1) ||
                    (winLines.includes(2) && row === 2) ||
                    (winLines.includes(3) && [0, 4, 8].includes(idx)) ||
                    (winLines.includes(4) && [2, 4, 6].includes(idx)));

                return (
                  <div
                    key={idx}
                    className={`relative h-20 sm:h-24 overflow-hidden rounded-lg border flex items-center justify-center transition-all duration-150 ${
                      isWinCell
                        ? 'border-[#9CE800] bg-[#9CE800]/15 shadow-[0_0_18px_rgba(156,232,0,0.55)] scale-[1.03]'
                        : 'border-emerald-700/60 bg-gradient-to-b from-[#0A2D1C] via-[#061F13] to-[#0A2D1C]'
                    }`}
                  >
                    <motion.div
                      animate={
                        isColSpinning
                          ? { y: [-26, 26], filter: 'blur(1.5px)' }
                          : { y: 0, filter: 'blur(0px)' }
                      }
                      transition={
                        isColSpinning
                          ? { repeat: Infinity, duration: 0.14, ease: 'linear' }
                          : { type: 'spring', stiffness: 450, damping: 20 }
                      }
                      className="flex items-center justify-center w-full h-full"
                    >
                      <SlotSymbolArtwork sym={sym} />
                    </motion.div>
                  </div>
                );
              })}
            </div>

            {/* Animated SVG Payline Laser Beams */}
            {!spinningAny && winLines.length > 0 && (
              <svg
                viewBox="0 0 300 300"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 z-20 h-full w-full p-3"
              >
                {winLines.map((lineId) => {
                  const c = paylineCoords[lineId];
                  if (!c) return null;
                  return (
                    <motion.line
                      key={lineId}
                      x1={c.x1}
                      y1={c.y1}
                      x2={c.x2}
                      y2={c.y2}
                      stroke="#9CE800"
                      strokeWidth="5"
                      strokeLinecap="round"
                      initial={{ pathLength: 0, opacity: 0.4 }}
                      animate={{ pathLength: 1, opacity: 1 }}
                      transition={{ duration: 0.35, ease: 'easeOut' }}
                      style={{ filter: 'drop-shadow(0 0 8px #9CE800)' }}
                    />
                  );
                })}
              </svg>
            )}
          </div>
        </div>

        {/* Neon Wallet / Last Win / Stake Strip matching Screenshot 123934 */}
        <div className="relative z-10 mx-auto mt-4 grid max-w-xl grid-cols-3 divide-x divide-emerald-500/30 rounded-lg border border-emerald-400/35 bg-[#04140C]/90 py-2 text-center text-xs font-mono-num">
          <div className="px-2">
            <div className="text-[10px] text-emerald-300/70">BALANCE</div>
            <div className="font-black text-white">{controls.avail.toLocaleString()} TZS</div>
          </div>
          <div className="px-2">
            <div className="text-[10px] text-emerald-300/70">WIN</div>
            <div className={`font-black ${lastResult?.won ? 'text-[#9CE800]' : 'text-white'}`}>
              {(lastResult?.payout ?? 0).toLocaleString()} TZS
            </div>
          </div>
          <div className="px-2">
            <div className="text-[10px] text-emerald-300/70">BET</div>
            <div className="font-black text-amber-300">{controls.cleanStake.toLocaleString()} TZS</div>
          </div>
        </div>

        {/* Outcome Toast Banner */}
        <div className="relative z-10 mt-3 flex min-h-8 items-center justify-center">
          <AnimatePresence mode="wait">
            {lastResult && (
              <motion.div
                key={`${lastResult.won}_${lastResult.payout}`}
                initial={{ scale: 0.85, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ opacity: 0 }}
                className={`px-4 py-1.5 rounded-full font-mono-num text-xs font-black ${
                  lastResult.won
                    ? 'bg-[#9CE800] text-[#1B2023] shadow-[0_0_20px_rgba(156,232,0,0.5)]'
                    : 'bg-black/60 text-slate-300 border border-white/10'
                }`}
              >
                {lastResult.won
                  ? `JACKPOT LINE (${lastResult.multiplier}x) · +${lastResult.payout.toLocaleString()} TZS`
                  : 'No Payline Hit — Spin Again!'}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Hexagonal Arcade Control Deck + Chunky Stake Stepper matching Screenshot 123934 */}
        <div className="relative z-10 mx-auto mt-3 max-w-md space-y-4">
          {err && <div className="text-center text-xs text-rose-400 font-bold">{err}</div>}

          <div className="flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => setAutoSpin((v) => !v)}
              className={`flex h-14 w-14 flex-col items-center justify-center rounded-xl border-2 text-[10px] font-black transition cursor-pointer ${
                autoSpin
                  ? 'border-[#9CE800] bg-[#9CE800]/20 text-[#9CE800]'
                  : 'border-amber-400/50 bg-[#0A301D] text-amber-200 hover:border-[#9CE800]'
              }`}
              title="Toggle Auto Spin"
            >
              <Repeat className={`h-4 w-4 ${autoSpin ? 'animate-spin' : ''}`} />
              <span>AUTO</span>
            </button>

            <button
              type="button"
              disabled={spinningAny}
              onClick={() => void spin()}
              className="flex h-20 w-20 flex-col items-center justify-center rounded-2xl border-2 border-[#9CE800] bg-gradient-to-b from-[#9CE800] to-[#65A30D] text-[#1B2023] shadow-[0_0_25px_rgba(156,232,0,0.45)] transition hover:brightness-110 active:scale-95 disabled:opacity-60 cursor-pointer"
            >
              <RotateCw className={`h-7 w-7 stroke-[2.5] ${spinningAny ? 'animate-spin' : ''}`} />
              <span className="mt-0.5 text-[10px] font-black uppercase">
                {spinningAny ? 'SPIN...' : 'SPIN'}
              </span>
            </button>

            <button
              type="button"
              disabled={spinningAny}
              onClick={() =>
                controls.setStake(String(Math.min(2_000_000, Math.max(100, controls.cleanStake * 2))))
              }
              className="flex h-14 w-14 flex-col items-center justify-center rounded-xl border-2 border-amber-400/50 bg-[#0A301D] text-sm font-black text-amber-200 hover:border-[#9CE800] cursor-pointer"
              title="Double Stake"
            >
              2x
            </button>
          </div>

          {/* Stake Selector (- [ Stake ] +) */}
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              disabled={spinningAny}
              onClick={() =>
                controls.setStake(String(Math.max(100, Math.round(controls.cleanStake / 2))))
              }
              className="flex h-11 w-12 items-center justify-center rounded-lg border border-emerald-400/40 bg-[#0D4329] text-white hover:bg-[#135A37] cursor-pointer"
            >
              <Minus className="h-5 w-5" />
            </button>

            <div className="flex flex-col items-center rounded-xl border-2 border-fuchsia-500/80 bg-[#0A2B1B] px-6 py-1.5 text-center shadow-[0_0_12px_rgba(217,70,239,0.3)]">
              <input
                type="number"
                min={100}
                max={2000000}
                disabled={spinningAny}
                value={controls.stake}
                onChange={(e) => controls.setStake(e.target.value)}
                className="w-24 bg-transparent text-center font-mono-num text-base font-black text-white focus:outline-none"
              />
              <span className="text-[10px] font-extrabold text-amber-300">TZS STAKE</span>
            </div>

            <button
              type="button"
              disabled={spinningAny}
              onClick={() =>
                controls.setStake(String(Math.min(2_000_000, Math.max(100, controls.cleanStake + 500))))
              }
              className="flex h-11 w-12 items-center justify-center rounded-lg border border-emerald-400/40 bg-[#0D4329] text-white hover:bg-[#135A37] cursor-pointer"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>

      {onCloseGame && onOpenWallet && (
        <CasinoGameBottomBar
          title="Multi Hot 777"
          rules="5 fixed paylines (3 rows + 2 diagonals). Match 3x 777 (25x), BAR (10x), BELL (6x), $$ (4x), STAR (3x), or PLUM (2x). Two 777s on middle row pays 1.5x."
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
// 2. WHEEL OF LUCK 2 (24 Chasing Rim LEDs + Spring-Loaded Spoke Clacker)
// ---------------------------------------------------------------------------
const WHEEL_LABELS = ['0x', '1.5x', '0x', '2x', '0.5x', '5x', '0x', '1.5x', '10x', '0x', '20x', '40x'];
const WHEEL_COLORS = ['#27272A', '#497B00', '#1F2937', '#0EA5E9', '#3F3F46', '#F59E0B', '#27272A', '#65A30D', '#A855F7', '#1F2937', '#EC4899', '#9CE800'];

export function WheelOfLuckGame({
  onCloseGame,
  onOpenWallet,
  isFavorite,
  onToggleFavorite,
}: {
  onCloseGame?: () => void;
  onOpenWallet?: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
}) {
  const controls = useCasinoControls();
  const [angle, setAngle] = useState(0);
  const [clackerTilt, setClackerTilt] = useState(0);
  const [ledPhase, setLedPhase] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<{ label: string; won: boolean; payout: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const rafRef = useRef(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setLedPhase((p) => (p + 1) % 24);
    }, spinning ? 70 : 320);
    return () => window.clearInterval(id);
  }, [spinning]);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const animateWheelSpin = (fromAngle: number, toAngle: number, durationMs: number) =>
    new Promise<void>((resolve) => {
      const start = performance.now();
      let lastPeg = Math.floor(fromAngle / 30);

      const frame = (now: number) => {
        const t = Math.min(1, (now - start) / durationMs);
        // Smooth quintic deceleration so wheel slows naturally past pegs
        const eased = 1 - Math.pow(1 - t, 4);
        const cur = fromAngle + (toAngle - fromAngle) * eased;
        setAngle(cur);

        const curPeg = Math.floor(cur / 30);
        if (curPeg !== lastPeg) {
          lastPeg = curPeg;
          casinoSfx.tick();
          setClackerTilt(-26);
        } else {
          setClackerTilt((prev) => prev * 0.78);
        }

        if (t < 1) {
          rafRef.current = requestAnimationFrame(frame);
        } else {
          setClackerTilt(0);
          resolve();
        }
      };
      rafRef.current = requestAnimationFrame(frame);
    });

  const spinWheel = async () => {
    setErr(null);
    if (!controls.firebaseUser) {
      await controls.signInWithGoogle();
      return;
    }
    if (controls.cleanStake < 100 || controls.avail < controls.cleanStake) {
      setErr('Check your stake (min 100 TZS) and wallet balance.');
      return;
    }
    setSpinning(true);
    setResult(null);
    try {
      await controls.deductCasinoStake(controls.cleanStake);
      const res = await fetch('/api/casino/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameId: 'wheel', stake: controls.cleanStake }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Wheel failed.');

      const segAngle = 360 / 12;
      const targetSegCenter = data.segmentIndex * segAngle + segAngle / 2;
      const base = Math.floor(angle / 360) * 360;
      const finalAngle = base + 1800 + (360 - targetSegCenter);

      await animateWheelSpin(angle, finalAngle, 2300);
      setResult({ label: data.label, won: data.won, payout: data.payout });
      if (data.won && data.payout > 0) {
        casinoSfx.win();
        await controls.creditCasinoPayout(data.payout);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Wheel spin failed.');
    } finally {
      setSpinning(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-4 bg-[#1E2427] border border-white/10 rounded-xl p-4 space-y-4">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-purple-300">
              Exclusive Prize Wheel
            </div>
            <h2 className="font-display text-xl font-black text-white">Wheel of Luck 2</h2>
          </div>
          <WalletStakeBox controls={controls} disabled={spinning} />
          {err && <div className="text-xs text-rose-400 font-semibold">{err}</div>}
          <button
            type="button"
            disabled={spinning}
            onClick={() => void spinWheel()}
            className="w-full py-3.5 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] disabled:opacity-60 text-[#1B2023] text-sm font-black cursor-pointer"
          >
            {spinning ? 'SPINNING WHEEL...' : `SPIN WHEEL (${controls.cleanStake.toLocaleString()} TZS)`}
          </button>
        </div>

        <div className="lg:col-span-8 relative overflow-hidden bg-gradient-to-b from-[#2E1065] via-[#1B0A3E] to-[#110824] border border-purple-500/30 rounded-xl p-6 flex flex-col items-center justify-center space-y-5">
          {/* Win Glow Halo */}
          {result?.won && (
            <div className="pointer-events-none absolute inset-0 bg-radial from-[#9CE800]/20 via-transparent to-transparent animate-pulse" />
          )}

          <div className="relative w-72 h-72 sm:w-80 sm:h-80 flex items-center justify-center">
            {/* Spring-Deflecting Top Clacker */}
            <div
              style={{ transform: `rotate(${clackerTilt}deg)`, transformOrigin: '50% 4px' }}
              className="absolute -top-3.5 z-30 transition-transform duration-75"
            >
              <div className="w-0 h-0 border-l-[12px] border-r-[12px] border-t-[24px] border-l-transparent border-r-transparent border-t-[#9CE800] drop-shadow-[0_4px_10px_rgba(156,232,0,0.85)]" />
            </div>

            {/* Outer LED Bezel */}
            <svg viewBox="0 0 220 220" className="w-full h-full drop-shadow-2xl">
              <circle cx="110" cy="110" r="106" fill="#18181B" stroke="#F59E0B" strokeWidth="3" />
              {Array.from({ length: 24 }, (_, b) => {
                const rad = (b * 15 * Math.PI) / 180;
                const bx = 110 + 101 * Math.cos(rad);
                const by = 110 + 101 * Math.sin(rad);
                const lit = (b + ledPhase) % 3 === 0 || (result?.won && b % 2 === ledPhase % 2);
                return (
                  <circle
                    key={b}
                    cx={bx}
                    cy={by}
                    r={lit ? '2.6' : '1.8'}
                    fill={lit ? '#9CE800' : '#4C1D95'}
                  />
                );
              })}

              <g transform={`rotate(${angle} 110 110)`}>
                {WHEEL_LABELS.map((lbl, i) => {
                  const a0 = ((i * 30 - 90) * Math.PI) / 180;
                  const a1 = (((i + 1) * 30 - 90) * Math.PI) / 180;
                  const x0 = 110 + 94 * Math.cos(a0);
                  const y0 = 110 + 94 * Math.sin(a0);
                  const x1 = 110 + 94 * Math.cos(a1);
                  const y1 = 110 + 94 * Math.sin(a1);
                  const mid = ((i * 30 + 15 - 90) * Math.PI) / 180;
                  const tx = 110 + 66 * Math.cos(mid);
                  const ty = 110 + 66 * Math.sin(mid);
                  return (
                    <g key={i}>
                      <path
                        d={`M110,110 L${x0},${y0} A94,94 0 0,1 ${x1},${y1} Z`}
                        fill={WHEEL_COLORS[i]}
                        stroke="#111827"
                        strokeWidth="1.5"
                      />
                      <circle cx={x0} cy={y0} r="2.2" fill="#FBBF24" />
                      <text
                        x={tx}
                        y={ty}
                        fill={lbl === '40x' ? '#1B2023' : '#FFFFFF'}
                        fontSize="9.5"
                        fontWeight="900"
                        textAnchor="middle"
                        dominantBaseline="middle"
                      >
                        {lbl}
                      </text>
                    </g>
                  );
                })}
              </g>

              <circle cx="110" cy="110" r="20" fill="#1B2023" stroke="#9CE800" strokeWidth="3.5" />
              <text
                x="110"
                y="112"
                fill="#9CE800"
                fontSize="8"
                fontWeight="900"
                textAnchor="middle"
                dominantBaseline="middle"
              >
                VIE
              </text>
            </svg>
          </div>

          <AnimatePresence mode="wait">
            {result && (
              <motion.div
                key={`${result.label}_${result.payout}`}
                initial={{ scale: 0.85, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className={`px-5 py-2 rounded-full font-mono-num text-xs font-black ${
                  result.won
                    ? 'bg-[#9CE800] text-[#1B2023] shadow-[0_0_20px_rgba(156,232,0,0.45)]'
                    : 'bg-white/10 text-slate-200'
                }`}
              >
                {result.won
                  ? `LANDED ON ${result.label} · WON +${result.payout.toLocaleString()} TZS!`
                  : 'Landed on 0x — Spin Again!'}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {onCloseGame && onOpenWallet && (
        <CasinoGameBottomBar
          title="Wheel of Luck 2"
          rules="12-sector prize wheel with multipliers from 0.5x up to 40x. Spin and watch the clacker settle onto your prize sector."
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
// 3. PAWA HERO (5x5 3D Vault Tile Flip + Mine Shockwave)
// ---------------------------------------------------------------------------
export function PawaHeroMinesGame({
  onCloseGame,
  onOpenWallet,
  isFavorite,
  onToggleFavorite,
}: {
  onCloseGame?: () => void;
  onOpenWallet?: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
}) {
  const controls = useCasinoControls();
  const [minesCount, setMinesCount] = useState(3);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<number[]>([]);
  const [minesPositions, setMinesPositions] = useState<number[]>([]);
  const [multiplier, setMultiplier] = useState(1.0);
  const [currentPayout, setCurrentPayout] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [shaken, setShaken] = useState(false);
  const [busy, setBusy] = useState(false);

  const startGame = async () => {
    setStatusMsg(null);
    setShaken(false);
    if (!controls.firebaseUser) {
      await controls.signInWithGoogle();
      return;
    }
    if (controls.cleanStake < 100 || controls.avail < controls.cleanStake) {
      setStatusMsg('Insufficient balance or invalid stake (min 100 TZS).');
      return;
    }
    setBusy(true);
    try {
      await controls.deductCasinoStake(controls.cleanStake);
      const res = await fetch('/api/casino/mines/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stake: controls.cleanStake, minesCount }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      casinoSfx.tick();
      setSessionId(data.sessionId);
      setRevealed([]);
      setMinesPositions([]);
      setMultiplier(1.0);
      setCurrentPayout(controls.cleanStake);
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : 'Failed to start.');
    } finally {
      setBusy(false);
    }
  };

  const revealTile = async (idx: number) => {
    if (!sessionId || busy || revealed.includes(idx)) return;
    setBusy(true);
    try {
      const res = await fetch('/api/casino/mines/reveal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, tileIndex: idx }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (data.isMine) {
        casinoSfx.boom();
        setShaken(true);
        setTimeout(() => setShaken(false), 450);
        setMinesPositions(data.minesPositions || []);
        setSessionId(null);
        setStatusMsg('Trap hit! Start a new mission to hunt again.');
      } else {
        const nextRevealed = [...revealed, idx];
        casinoSfx.gem(nextRevealed.length);
        setRevealed(nextRevealed);
        setMultiplier(data.multiplier);
        setCurrentPayout(data.payout);
        if (data.clearedAll) {
          casinoSfx.win();
          setMinesPositions(data.minesPositions || []);
          setSessionId(null);
          await controls.creditCasinoPayout(data.payout);
          setStatusMsg(`All gems cleared at ${data.multiplier}x! +${data.payout.toLocaleString()} TZS`);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const cashout = async () => {
    if (!sessionId || revealed.length === 0 || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/casino/mines/cashout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      casinoSfx.win();
      setMinesPositions(data.minesPositions || []);
      setSessionId(null);
      await controls.creditCasinoPayout(data.payout);
      setStatusMsg(`Cashed out @ ${data.multiplier}x · +${data.payout.toLocaleString()} TZS!`);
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
              Exclusive 5x5 Vault Gem Hunt
            </div>
            <h2 className="font-display text-xl font-black text-white">Pawa Hero</h2>
          </div>

          <WalletStakeBox controls={controls} disabled={Boolean(sessionId)} />

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-bold text-slate-200">
              <span>Traps (Mines)</span>
              <span className="font-mono-num text-[#9CE800]">{minesCount} Mines</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[1, 3, 5, 8].map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={Boolean(sessionId)}
                  onClick={() => setMinesCount(m)}
                  className={`py-1.5 rounded text-xs font-mono-num font-bold cursor-pointer ${
                    minesCount === m
                      ? 'bg-[#9CE800] text-[#1B2023]'
                      : 'bg-[#121618] text-slate-300 border border-white/10'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {sessionId ? (
            <button
              type="button"
              disabled={busy || revealed.length === 0}
              onClick={() => void cashout()}
              className="w-full py-3.5 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] disabled:opacity-50 text-[#1B2023] text-sm font-black font-mono-num cursor-pointer"
            >
              CASHOUT {currentPayout.toLocaleString()} TZS ({multiplier.toFixed(2)}x)
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void startGame()}
              className="w-full py-3.5 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] text-[#1B2023] text-sm font-black cursor-pointer"
            >
              START MISSION ({controls.cleanStake.toLocaleString()} TZS)
            </button>
          )}

          {statusMsg && (
            <div className="px-3 py-2 rounded bg-black/40 border border-white/10 text-xs font-bold text-[#9CE800]">
              {statusMsg}
            </div>
          )}
        </div>

        <motion.div
          animate={shaken ? { x: [0, -8, 8, -6, 6, 0] } : { x: 0 }}
          transition={{ duration: 0.35 }}
          className="lg:col-span-8 bg-gradient-to-b from-[#0D1E1A] to-[#081210] border border-[#9CE800]/25 rounded-xl p-5 flex flex-col items-center space-y-4"
        >
          <div className="flex items-center justify-between w-full max-w-md text-xs font-mono-num">
            <span className="text-slate-300">
              Gems Found: <strong className="text-[#9CE800]">{revealed.length}</strong> / {25 - minesCount}
            </span>
            <span className="text-slate-300">
              Multiplier: <strong className="text-[#9CE800]">{multiplier.toFixed(2)}x</strong>
            </span>
          </div>

          {/* 3D Flip Tile Grid */}
          <div className="grid grid-cols-5 gap-2 sm:gap-2.5 w-full max-w-md">
            {Array.from({ length: 25 }, (_, idx) => {
              const isGem = revealed.includes(idx);
              const isMine = minesPositions.includes(idx);
              const flipped = isGem || isMine;

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={!sessionId || isGem || busy}
                  onClick={() => void revealTile(idx)}
                  style={{ perspective: '600px' }}
                  className="aspect-square cursor-pointer focus:outline-none"
                >
                  <motion.div
                    animate={{ rotateY: flipped ? 180 : 0 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                    style={{ transformStyle: 'preserve-3d' }}
                    className="relative w-full h-full"
                  >
                    {/* Front Unopened Vault Tile */}
                    <div
                      style={{ backfaceVisibility: 'hidden' }}
                      className={`absolute inset-0 rounded-lg border flex items-center justify-center transition-colors ${
                        sessionId
                          ? 'bg-gradient-to-br from-[#233136] to-[#161F22] border-white/15 hover:border-[#9CE800]/75 hover:brightness-110'
                          : 'bg-[#192326] border-white/10 opacity-75'
                      }`}
                    >
                      <Sparkles className="w-4 h-4 text-slate-400/40" />
                    </div>

                    {/* Back Revealed Tile (Gem or Bomb) */}
                    <div
                      style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
                      className={`absolute inset-0 rounded-lg border-2 flex items-center justify-center ${
                        isMine
                          ? 'bg-rose-600/35 border-rose-500 text-rose-300 shadow-[0_0_20px_rgba(244,63,94,0.5)]'
                          : 'bg-[#9CE800]/20 border-[#9CE800] text-[#9CE800] shadow-[0_0_18px_rgba(156,232,0,0.4)]'
                      }`}
                    >
                      {isMine ? (
                        <Bomb className="w-6 h-6 sm:w-7 sm:h-7 animate-pulse" />
                      ) : (
                        <Gem className="w-6 h-6 sm:w-7 sm:h-7 drop-shadow-[0_0_8px_rgba(156,232,0,0.85)]" />
                      )}
                    </div>
                  </motion.div>
                </button>
              );
            })}
          </div>
        </motion.div>
      </div>

      {onCloseGame && onOpenWallet && (
        <CasinoGameBottomBar
          title="Pawa Hero"
          rules="Select trap count (1–8 mines) and open vault tiles to reveal Gems. Each gem climbs your payout multiplier — Cash Out anytime before hitting a mine!"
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
// 4. GOLDEN DICE (Tumbling 3D Dice + Animated Sweeping Gauge Needle)
// ---------------------------------------------------------------------------
function DiePipFace({ pips }: { pips: number }) {
  const layout: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  const active = layout[pips] || layout[5];
  return (
    <div className="grid grid-cols-3 grid-rows-3 gap-1 w-11 h-11 p-2 rounded-xl bg-gradient-to-br from-amber-300 to-amber-500 border-2 border-amber-100 shadow-lg">
      {Array.from({ length: 9 }, (_, i) => (
        <span
          key={i}
          className={`rounded-full ${active.includes(i) ? 'bg-[#1B2023]' : 'bg-transparent'}`}
        />
      ))}
    </div>
  );
}

export function GoldenDiceGame({
  onCloseGame,
  onOpenWallet,
  isFavorite,
  onToggleFavorite,
}: {
  onCloseGame?: () => void;
  onOpenWallet?: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
}) {
  const controls = useCasinoControls();
  const [target, setTarget] = useState(50);
  const [direction, setDirection] = useState<'over' | 'under'>('over');
  const [rolling, setRolling] = useState(false);
  const [needlePos, setNeedlePos] = useState(50);
  const [pipPair, setPipPair] = useState<[number, number]>([5, 6]);
  const [lastRoll, setLastRoll] = useState<{ roll: number; won: boolean; payout: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const rafRef = useRef(0);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const winChance = direction === 'over' ? 100 - target : target;
  const mult = Math.round((97 / Math.max(2, winChance)) * 100) / 100;

  const animateNeedle = (from: number, to: number, durationMs: number) =>
    new Promise<void>((resolve) => {
      const start = performance.now();
      const frame = (now: number) => {
        const t = Math.min(1, (now - start) / durationMs);
        const eased = 1 - Math.pow(1 - t, 3);
        const cur = from + (to - from) * eased;
        setNeedlePos(cur);
        if (t < 1) {
          rafRef.current = requestAnimationFrame(frame);
        } else {
          resolve();
        }
      };
      rafRef.current = requestAnimationFrame(frame);
    });

  const rollDice = async () => {
    setErr(null);
    if (!controls.firebaseUser) {
      await controls.signInWithGoogle();
      return;
    }
    if (controls.cleanStake < 100 || controls.avail < controls.cleanStake) {
      setErr('Check your stake and wallet balance.');
      return;
    }
    setRolling(true);
    setLastRoll(null);
    casinoSfx.dice();

    const pipInterval = window.setInterval(() => {
      setPipPair([
        1 + Math.floor(Math.random() * 6),
        1 + Math.floor(Math.random() * 6),
      ]);
    }, 80);

    try {
      await controls.deductCasinoStake(controls.cleanStake);
      const res = await fetch('/api/casino/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameId: 'dice', stake: controls.cleanStake, target, direction }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      await animateNeedle(needlePos, data.roll, 550);
      clearInterval(pipInterval);

      const p1 = Math.max(1, Math.min(6, Math.ceil((data.roll % 36) / 6) || 1));
      const p2 = Math.max(1, Math.min(6, Math.ceil(((100 - data.roll) % 36) / 6) || 1));
      setPipPair([p1, p2]);
      setLastRoll({ roll: data.roll, won: data.won, payout: data.payout });
      if (data.won && data.payout > 0) {
        casinoSfx.win();
        await controls.creditCasinoPayout(data.payout);
      } else {
        casinoSfx.tick();
      }
    } catch (e) {
      clearInterval(pipInterval);
      setErr(e instanceof Error ? e.message : 'Roll error.');
    } finally {
      setRolling(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-4 bg-[#1E2427] border border-white/10 rounded-xl p-4 space-y-4">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#9CE800]">
              Instant Number Roll · 97% RTP
            </div>
            <h2 className="font-display text-xl font-black text-white">Golden Dice</h2>
          </div>
          <WalletStakeBox controls={controls} disabled={rolling} />
          <div className="grid grid-cols-2 gap-2">
            {(['over', 'under'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDirection(d)}
                className={`py-2 rounded text-xs font-extrabold uppercase cursor-pointer ${
                  direction === d
                    ? 'bg-[#9CE800] text-[#1B2023]'
                    : 'bg-[#121618] text-slate-300 border border-white/10'
                }`}
              >
                Roll {d} {target}
              </button>
            ))}
          </div>
          {err && <div className="text-xs text-rose-400 font-semibold">{err}</div>}
          <button
            type="button"
            disabled={rolling}
            onClick={() => void rollDice()}
            className="w-full py-3.5 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] text-[#1B2023] text-sm font-black cursor-pointer"
          >
            {rolling ? 'ROLLING...' : `ROLL FOR ${Math.round(controls.cleanStake * mult).toLocaleString()} TZS`}
          </button>
        </div>

        <div className="lg:col-span-8 bg-[#12181B] border border-white/10 rounded-xl p-6 flex flex-col justify-center space-y-6">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded-lg bg-[#1E2427]">
              <div className="text-[11px] text-slate-400">Multiplier</div>
              <div className="text-xl font-black text-[#9CE800] font-mono-num">{mult.toFixed(2)}x</div>
            </div>
            <div className="p-3 rounded-lg bg-[#1E2427]">
              <div className="text-[11px] text-slate-400">Win Chance</div>
              <div className="text-xl font-black text-white font-mono-num">{winChance}%</div>
            </div>
            <div className="p-3 rounded-lg bg-[#1E2427]">
              <div className="text-[11px] text-slate-400">Target</div>
              <div className="text-xl font-black text-amber-300 font-mono-num">
                {direction.toUpperCase()} {target}
              </div>
            </div>
          </div>

          {/* Animated Twin Dice */}
          <div className="flex items-center justify-center gap-5 py-1">
            {pipPair.map((pips, idx) => (
              <motion.div
                key={idx}
                animate={
                  rolling
                    ? { rotate: [0, 90, 180, 270, 360], y: [0, -14, 0], scale: [1, 1.12, 1] }
                    : { rotate: 0, y: 0, scale: 1 }
                }
                transition={
                  rolling
                    ? { repeat: Infinity, duration: 0.35, ease: 'linear', delay: idx * 0.08 }
                    : { type: 'spring', stiffness: 320, damping: 18 }
                }
              >
                <DiePipFace pips={pips} />
              </motion.div>
            ))}
          </div>

          {/* Sweeping Gauge Bar + Interactive Slider */}
          <div className="space-y-3">
            <div className="relative h-5 rounded-full bg-rose-500/30 border border-white/15 overflow-visible">
              <div
                className="absolute top-0 bottom-0 bg-[#9CE800]/75 rounded-full transition-all duration-150"
                style={{
                  left: direction === 'over' ? `${target}%` : '0%',
                  width: direction === 'over' ? `${100 - target}%` : `${target}%`,
                }}
              />
              {/* Animated Result Pin */}
              <div
                style={{ left: `calc(${Math.max(2, Math.min(98, needlePos))}% - 10px)` }}
                className={`absolute -top-2 h-9 w-5 rounded-md border-2 border-white shadow-lg flex items-center justify-center ${
                  lastRoll ? (lastRoll.won ? 'bg-[#9CE800]' : 'bg-rose-500') : 'bg-amber-400'
                }`}
              >
                <div className="h-4 w-0.5 bg-[#1B2023]" />
              </div>
            </div>

            <input
              type="range"
              min={5}
              max={95}
              value={target}
              onChange={(e) => setTarget(Number(e.target.value))}
              className="w-full accent-[#9CE800] cursor-pointer"
            />
            <div className="flex justify-between text-[11px] font-mono-num text-slate-400">
              <span>0</span><span>25</span><span>50</span><span>75</span><span>100</span>
            </div>
          </div>

          <div className="text-center py-2">
            {lastRoll ? (
              <motion.div
                initial={{ scale: 0.85, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="space-y-2"
              >
                <div className={`text-5xl font-black font-mono-num ${lastRoll.won ? 'text-[#9CE800]' : 'text-rose-400'}`}>
                  {lastRoll.roll.toFixed(2)}
                </div>
                <div className="text-xs font-bold text-slate-200">
                  {lastRoll.won
                    ? `WON +${lastRoll.payout.toLocaleString()} TZS!`
                    : 'Missed target — try again!'}
                </div>
              </motion.div>
            ) : (
              <div className="text-sm text-slate-400">
                {rolling ? 'Tumbling dice onto the table...' : 'Adjust target slider and tap Roll'}
              </div>
            )}
          </div>
        </div>
      </div>

      {onCloseGame && onOpenWallet && (
        <CasinoGameBottomBar
          title="Golden Dice"
          rules="Set your Over/Under threshold between 5 and 95. Lower win probability raises payout odds up to 19.4x with 97% RTP."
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
// 5. FLIGHT MULTIPLIER GAMES (JetX, Air Ace, Navigator, Fury Flight)
// Real 60fps HTML5 Canvas Flight Simulators!
// ---------------------------------------------------------------------------
export function FlightInstantGame({
  gameId,
  title,
  subtitle,
  onCloseGame,
  onOpenWallet,
  isFavorite,
  onToggleFavorite,
}: {
  gameId: 'jetx' | 'air-ace' | 'navigator' | 'fury-flight';
  title: string;
  subtitle: string;
  onCloseGame?: () => void;
  onOpenWallet?: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
}) {
  const controls = useCasinoControls();
  const [targetMult, setTargetMult] = useState('2.00');
  const [flying, setFlying] = useState(false);
  const [displayMult, setDisplayMult] = useState(1.0);
  const [result, setResult] = useState<{ crashPoint: number; won: boolean; payout: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animRef = useRef<{
    status: 'idle' | 'flying' | 'won' | 'crashed';
    mult: number;
    target: number;
    crashAtMs: number;
    startedAt: number;
  }>({
    status: 'idle',
    mult: 1.0,
    target: 2.0,
    crashAtMs: 0,
    startedAt: 0,
  });

  useEffect(() => {
    let rafId = 0;

    const palette =
      gameId === 'jetx'
        ? { bgTop: '#050816', bgBot: '#0F172A', trail: '#FACC15', jet: '#F8FAFC', accent: '#FACC15' }
        : gameId === 'air-ace'
          ? { bgTop: '#2A1208', bgBot: '#5C1F0E', trail: '#F59E0B', jet: '#FDE68A', accent: '#F59E0B' }
          : gameId === 'navigator'
            ? { bgTop: '#2B0709', bgBot: '#0E1117', trail: '#FB7185', jet: '#FDA4AF', accent: '#F43F5E' }
            : { bgTop: '#1E293B', bgBot: '#6B2E0D', trail: '#F59E0B', jet: '#FBBF24', accent: '#9CE800' };

    const draw = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          const st = animRef.current;

          const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
          bgGrad.addColorStop(0, palette.bgTop);
          bgGrad.addColorStop(1, palette.bgBot);
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, w, h);

          // Moving stars / velocity streaks
          const speed = st.status === 'flying' ? 2.4 : 0.4;
          ctx.fillStyle = 'rgba(255,255,255,0.4)';
          for (let i = 0; i < 28; i++) {
            const sx = ((i * 97 - (now * 0.08 * speed)) % w + w) % w;
            const sy = (i * 53) % (h - 40);
            const len = st.status === 'flying' ? 10 : 2;
            ctx.fillRect(sx, sy, len, 1.6);
          }

          // Navigator radar rings or horizon grid
          if (gameId === 'navigator') {
            ctx.strokeStyle = 'rgba(244, 63, 94, 0.14)';
            ctx.lineWidth = 1;
            for (let r = 60; r <= 240; r += 60) {
              ctx.beginPath();
              ctx.arc(w * 0.25, h - 40, r, 0, Math.PI * 2);
              ctx.stroke();
            }
          } else {
            ctx.strokeStyle = 'rgba(255,255,255,0.06)';
            ctx.lineWidth = 1;
            for (let y = 50; y < h; y += 55) {
              ctx.beginPath();
              ctx.moveTo(0, y);
              ctx.lineTo(w, y);
              ctx.stroke();
            }
          }

          // Target Cashout Altitude Dashed Line
          const targetProg = Math.min(0.92, Math.log(Math.max(1.05, st.target)) / Math.log(12));
          const targetY = h - 38 - targetProg * (h - 90);
          ctx.save();
          ctx.setLineDash([7, 5]);
          ctx.strokeStyle = 'rgba(156, 232, 0, 0.45)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(30, targetY);
          ctx.lineTo(w - 24, targetY);
          ctx.stroke();
          ctx.restore();

          // Flight Trajectory + Craft
          const prog = Math.min(1, Math.log(Math.max(1, st.mult)) / Math.log(12));
          const curX = 48 + prog * (w - 130);
          const curY = h - 38 - prog * (h - 90);

          if (st.mult > 1.01) {
            const fillG = ctx.createLinearGradient(0, curY, 0, h);
            fillG.addColorStop(0, st.status === 'crashed' ? 'rgba(244,63,94,0.32)' : 'rgba(156,232,0,0.22)');
            fillG.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.beginPath();
            ctx.moveTo(36, h - 32);
            ctx.quadraticCurveTo(curX * 0.55, h - 32, curX, curY);
            ctx.lineTo(curX, h - 32);
            ctx.closePath();
            ctx.fillStyle = fillG;
            ctx.fill();

            ctx.beginPath();
            ctx.moveTo(36, h - 32);
            ctx.quadraticCurveTo(curX * 0.55, h - 32, curX, curY);
            ctx.strokeStyle = st.status === 'crashed' ? '#F43F5E' : palette.trail;
            ctx.lineWidth = 4;
            ctx.stroke();
          }

          if (st.status === 'crashed') {
            const elapsed = (now - st.crashAtMs) / 1000;
            for (let p = 0; p < 12; p++) {
              const age = Math.max(0, elapsed - p * 0.04);
              if (age > 1.1) continue;
              const px = curX + Math.cos(p * 1.4) * age * 65;
              const py = curY + Math.sin(p * 1.9) * age * 65;
              ctx.beginPath();
              ctx.arc(px, py, 6 + age * 20, 0, Math.PI * 2);
              ctx.fillStyle = p % 2 === 0
                ? `rgba(249, 115, 22, ${Math.max(0, 0.55 - age * 0.5)})`
                : `rgba(244, 63, 94, ${Math.max(0, 0.45 - age * 0.4)})`;
              ctx.fill();
            }
          } else {
            // Draw sleek supersonic jet
            ctx.save();
            ctx.translate(curX, curY - 4);
            const pitch = st.status === 'idle' ? -0.1 : -0.25 - prog * 0.25 + Math.sin(now * 0.008) * 0.03;
            ctx.rotate(pitch);

            // Afterburner cone
            const flameLen = st.status === 'flying' ? 22 + Math.sin(now * 0.04) * 7 : 10;
            const flameGrad = ctx.createLinearGradient(-18, 0, -18 - flameLen, 0);
            flameGrad.addColorStop(0, '#9CE800');
            flameGrad.addColorStop(0.5, palette.trail);
            flameGrad.addColorStop(1, 'rgba(245,158,11,0)');
            ctx.fillStyle = flameGrad;
            ctx.beginPath();
            ctx.moveTo(-18, -4);
            ctx.lineTo(-18 - flameLen, 0);
            ctx.lineTo(-18, 4);
            ctx.closePath();
            ctx.fill();

            // Delta Wing + Fuselage
            ctx.fillStyle = palette.jet;
            ctx.beginPath();
            ctx.moveTo(28, 0);
            ctx.lineTo(-14, -12);
            ctx.lineTo(-10, -2);
            ctx.lineTo(-20, 0);
            ctx.lineTo(-10, 2);
            ctx.lineTo(-14, 12);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = palette.accent;
            ctx.beginPath();
            ctx.ellipse(8, -1, 7, 2.6, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [gameId]);

  const launch = async () => {
    setErr(null);
    if (!controls.firebaseUser) {
      await controls.signInWithGoogle();
      return;
    }
    const target = Math.max(1.05, Number(targetMult) || 2.0);
    if (controls.cleanStake < 100 || controls.avail < controls.cleanStake) {
      setErr('Check your stake (min 100 TZS) and wallet balance.');
      return;
    }
    setFlying(true);
    setResult(null);
    setDisplayMult(1.0);
    animRef.current = {
      status: 'flying',
      mult: 1.0,
      target,
      crashAtMs: 0,
      startedAt: performance.now(),
    };
    casinoSfx.flip();

    try {
      await controls.deductCasinoStake(controls.cleanStake);
      const res = await fetch('/api/casino/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameId, stake: controls.cleanStake, targetMultiplier: target }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      const stopAt = Math.min(data.crashPoint, target);
      const durationMs = Math.min(1800, Math.max(700, Math.round(Math.log(Math.max(1.05, stopAt)) * 950)));
      const start = performance.now();

      await new Promise<void>((resolve) => {
        const tick = (now: number) => {
          const t = Math.min(1, (now - start) / durationMs);
          const curM = 1 + (stopAt - 1) * (t * t * 0.4 + t * 0.6);
          setDisplayMult(curM);
          animRef.current.mult = curM;
          if (t < 1) {
            requestAnimationFrame(tick);
          } else {
            resolve();
          }
        };
        requestAnimationFrame(tick);
      });

      setDisplayMult(data.crashPoint);
      animRef.current.mult = data.crashPoint;
      animRef.current.status = data.won ? 'won' : 'crashed';
      animRef.current.crashAtMs = performance.now();

      if (data.won) casinoSfx.win();
      else casinoSfx.boom();

      setResult({ crashPoint: data.crashPoint, won: data.won, payout: data.payout });
      if (data.won && data.payout > 0) {
        await controls.creditCasinoPayout(data.payout);
      }
    } catch (e) {
      animRef.current.status = 'idle';
      setErr(e instanceof Error ? e.message : 'Launch failed.');
    } finally {
      setFlying(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-4 bg-[#1E2427] border border-white/10 rounded-xl p-4 space-y-4">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1">
              <Flame className="w-3.5 h-3.5" />
              <span>{subtitle}</span>
            </div>
            <h2 className="font-display text-xl font-black text-white">{title}</h2>
          </div>

          <WalletStakeBox controls={controls} disabled={flying} />

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-200">Target Cashout Multiplier (x)</label>
            <input
              type="number"
              step="0.1"
              min="1.05"
              max="1000"
              disabled={flying}
              value={targetMult}
              onChange={(e) => {
                setTargetMult(e.target.value);
                animRef.current.target = Math.max(1.05, Number(e.target.value) || 2);
              }}
              className="w-full px-3 py-2 rounded bg-[#121618] border border-white/15 text-sm font-bold text-white font-mono-num"
            />
            <div className="grid grid-cols-4 gap-1">
              {['1.50', '2.00', '5.00', '10.0'].map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={flying}
                  onClick={() => {
                    setTargetMult(m);
                    animRef.current.target = Number(m);
                  }}
                  className="py-1 rounded bg-[#252A2D] hover:bg-[#353B3F] border border-white/10 text-[11px] font-mono-num font-bold text-[#9CE800] cursor-pointer"
                >
                  {m}x
                </button>
              ))}
            </div>
          </div>

          {err && <div className="text-xs text-rose-400 font-semibold">{err}</div>}

          <button
            type="button"
            disabled={flying}
            onClick={() => void launch()}
            className="w-full py-3.5 rounded-lg bg-[#9CE800] hover:bg-[#ADFA0D] text-[#1B2023] text-sm font-black cursor-pointer"
          >
            {flying
              ? 'CLIMBING...'
              : `LAUNCH FOR ${Math.round(controls.cleanStake * (Number(targetMult) || 2)).toLocaleString()} TZS`}
          </button>
        </div>

        <div className="lg:col-span-8 bg-[#121618] border border-white/10 rounded-xl h-[330px] sm:h-[370px] flex flex-col items-center justify-center relative overflow-hidden">
          <canvas
            ref={canvasRef}
            width={800}
            height={360}
            className="absolute inset-0 w-full h-full"
          />

          <div className="relative z-10 text-center space-y-3 pointer-events-none px-4">
            <div className="text-xs font-extrabold uppercase tracking-widest text-amber-300">
              {flying
                ? 'Supersonic Ascent'
                : result
                  ? result.won
                    ? 'Target Altitude Reached'
                    : 'Flight Crashed'
                  : `Target ${Number(targetMult || 2).toFixed(2)}x`}
            </div>
            <div
              className={`text-6xl font-black font-mono-num drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)] ${
                result ? (result.won ? 'text-[#9CE800]' : 'text-rose-500') : 'text-white'
              }`}
            >
              {displayMult.toFixed(2)}x
            </div>
            {result && (
              <div
                className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-extrabold font-mono-num ${
                  result.won
                    ? 'bg-[#9CE800] text-[#1B2023]'
                    : 'bg-rose-600/90 text-white'
                }`}
              >
                {result.won ? <Trophy className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
                <span>
                  {result.won
                    ? `TARGET HIT @ ${Number(targetMult || 2).toFixed(2)}x · +${result.payout.toLocaleString()} TZS`
                    : `Flew away @ ${result.crashPoint.toFixed(2)}x`}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {onCloseGame && onOpenWallet && (
        <CasinoGameBottomBar
          title={title}
          rules={`Set your target cashout multiplier before launch. If ${title} reaches or climbs past your target altitude, you win stake × target multiplier instantly!`}
          isFavorite={isFavorite}
          onToggleFavorite={onToggleFavorite}
          onCloseGame={onCloseGame}
          onOpenWallet={onOpenWallet}
        />
      )}
    </div>
  );
}
