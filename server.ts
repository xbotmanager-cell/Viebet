import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer as createViteServer } from 'vite';
// Hardcoded provisioned Firebase Configuration for Server Token Verification
const firebaseConfig = {
  projectId: 'gen-lang-client-0842648270',
  appId: '1:563348645436:web:b1ae5069c27ec3be6e8539',
  apiKey: 'AIzaSyAEARVTXbo4IMt_LEtWEckp8ngdTEg6lFQ',
  authDomain: 'gen-lang-client-0842648270.firebaseapp.com',
  firestoreDatabaseId: 'ai-studio-viebetvirtualspo-5dcfda46-c8e1-439b-bf55-ac2d55ec3794',
  storageBucket: 'gen-lang-client-0842648270.firebasestorage.app',
  messagingSenderId: '563348645436',
  measurementId: '',
  oAuthClientId: '563348645436-2p03jng7tp7e0edqj33m411sbq6uc4lk.apps.googleusercontent.com',
  recaptchaSiteKey: '',
};
import { getCatalog, getRoundPairings, toSimSide, type SeedLeague, type SeedParticipant } from './src/lib/catalog';
import {
  buildMarketsForMatch,
  parseScoreString,
  pickQuickMarkets,
  settleMarketSelection,
  settleSelectionFromScore,
  type LiveOddsContext,
  type MarketGroup,
} from './src/lib/markets';
import { evaluateBetOutcome } from './src/lib/codes';
import { ENGINE_VERSION, resultHash, sha256, simulate, verifyCommitment } from './src/lib/sim/index';
import type { SimInput, SimResult, SportKey, Winner } from './src/lib/sim/types';

const PORT = 3000;
const ADMIN_EMAIL = 'zbunnymd@gmail.com';
// Permanent salt so daily match schedules, kickoff times, and pre-committed outcomes never alter across restarts.
const PERMANENT_SIM_SALT = process.env.VIEBET_SIM_SALT || 'viebet_permanent_schedule_2026_v1';
const INTERNAL_SIGNING_SECRET =
  process.env.VIEBET_SIGNING_SECRET ||
  createHash('sha256').update(`${PERMANENT_SIM_SALT}:${firebaseConfig.apiKey}:viebet_server_hmac_v1`).digest('hex');

const MALIPOPAY_CHECKOUT_URL = 'https://app.malipopay.co.tz/pay/payviebet';
const MALIPOPAY_MERCHANT_ID = process.env.MALIPOPAY_MERCHANT_ID || '';
const MALIPOPAY_API_KEY = process.env.MALIPOPAY_API_KEY || '';
const MALIPOPAY_WEBHOOK_SECRET = process.env.MALIPOPAY_WEBHOOK_SECRET || '';
const MALIPOPAY_WITHDRAWAL_ENABLED = process.env.MALIPOPAY_WITHDRAWAL_ENABLED === 'true';

// East Africa Time (UTC+3) calendar anchoring
const TZ_OFFSET_MS = 3 * 3600_000;
const DAY_MS = 24 * 3600_000;
const SLOTS_PER_DAY = 12;
const EPOCH_BASE_MS = Date.UTC(2026, 0, 1, 0, 0, 0);
const BOOKING_STORE_PATH = path.resolve(process.cwd(), '.viebet_booking_codes.json');
const PAYMENT_STORE_PATH = path.resolve(process.cwd(), '.viebet_payments.json');
const TICKET_STORE_PATH = path.resolve(process.cwd(), '.viebet_tickets.json');
const PAYMENT_SETTINGS_PATH = path.resolve(process.cwd(), '.viebet_payment_settings.json');
const BLACK_SYSTEM_STORE_PATH = path.resolve(process.cwd(), '.viebet_black_system.json');
const MATCH_OUTCOMES_PATH = path.resolve(process.cwd(), '.viebet_match_outcomes.json');
const JACKPOTS_STORE_PATH = path.resolve(process.cwd(), '.viebet_jackpots.json');
const API_KEYS_STORE_PATH = path.resolve(process.cwd(), '.viebet_api_keys.json');
const SECONDARY_DB_CONFIG_PATH = path.resolve(process.cwd(), '.viebet_secondary_firebase.json');
const DB_MIRROR_STORE_PATH = path.resolve(process.cwd(), '.viebet_db_mirror.json');

// Real-world standard match kickoff slots (EAT UTC+3) — strictly clean :00, :30, :45 minutes
const WORLD_SLOTS_FOOTBALL: readonly [number, number][] = [
  [9, 0],
  [10, 0],
  [11, 30],
  [13, 0],
  [14, 30],
  [16, 0],
  [17, 30],
  [18, 30],
  [19, 30],
  [20, 45],
  [21, 45],
  [22, 30],
];

const WORLD_SLOTS_BASKETBALL: readonly [number, number][] = [
  [1, 0],
  [2, 30],
  [4, 0],
  [9, 30],
  [11, 0],
  [13, 30],
  [15, 30],
  [17, 30],
  [19, 0],
  [20, 30],
  [21, 30],
  [23, 0],
];

const WORLD_SLOTS_GENERAL: readonly [number, number][] = [
  [9, 0],
  [10, 30],
  [12, 0],
  [13, 30],
  [15, 0],
  [16, 30],
  [18, 0],
  [19, 30],
  [20, 30],
  [21, 30],
  [22, 30],
  [23, 30],
];

function getWorldScheduleSlots(sport: SportKey): readonly [number, number][] {
  if (sport === 'football') return WORLD_SLOTS_FOOTBALL;
  if (sport === 'basketball') return WORLD_SLOTS_BASKETBALL;
  return WORLD_SLOTS_GENERAL;
}

interface StandingRow {
  teamId: number;
  teamName: string;
  shortName: string;
  colors: { primary: string; secondary: string };
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
  homeRecord: string;
  awayRecord: string;
  form: string[];
}

interface InternalMatch {
  matchId: string;
  leagueId: string;
  leagueName: string;
  country: string;
  sport: SportKey;
  seasonNumber: number;
  round: number;
  dateStr: string;
  dayIndex: number;
  slotIndex: number;
  home: SeedParticipant;
  away: SeedParticipant;
  kickoffAt: number;
  endsAt: number;
  duration: number;
  simInput: SimInput;
  seed: string;
  seedHash: string;
  resultHash: string;
  homeScore: number;
  awayScore: number;
  winner: Winner;
  periods: { label: string; home: number; away: number }[];
  quickMarkets: ReturnType<typeof pickQuickMarkets>;
  marketsCount: number;
  simulated: boolean;
  standingsApplied: boolean;
}

interface LeagueRuntime {
  league: SeedLeague;
  leagueIdx: number;
  seasonNumber: number;
  currentRound: number;
  standings: Map<number, StandingRow & { hw: number; hd: number; hl: number; aw: number; ad: number; al: number }>;
  matches: Map<string, InternalMatch>;
  generatedDays: Set<number>;
}

const catalog = getCatalog();
const leagueRuntimes = new Map<string, LeagueRuntime>();
const allMatches = new Map<string, InternalMatch>();
// Strictly prevents any team from playing more than one match on the same human EAT calendar day
const usedTeamsByDay = new Map<number, Set<string>>();
// Enforces world minimum recovery rest between consecutive matchdays (at least 14h between matches)
const lastTeamEndMs = new Map<string, number>();

// Bounded LRU caches for full SimResult + 113+ MarketGroups
const simCache = new Map<string, SimResult>();
const marketsCache = new Map<string, MarketGroup[]>();

interface PersistedMatchOutcome {
  matchId: string;
  leagueId: string;
  sport: SportKey;
  dateStr: string;
  dayIndex: number;
  slotIndex: number;
  kickoffAt: number;
  endsAt: number;
  homeScore: number;
  awayScore: number;
  winner: Winner;
  seed: string;
  simInput: SimInput;
}

const persistedOutcomes = new Map<string, PersistedMatchOutcome>();
try {
  if (fs.existsSync(MATCH_OUTCOMES_PATH)) {
    const saved = JSON.parse(fs.readFileSync(MATCH_OUTCOMES_PATH, 'utf8')) as PersistedMatchOutcome[];
    if (Array.isArray(saved)) {
      for (const item of saved) {
        if (item?.matchId && item.seed && item.simInput) {
          persistedOutcomes.set(item.matchId, item);
        }
      }
    }
  }
} catch {
  // ignore corrupt outcome store
}

interface DbMirrorStore {
  docs: Record<string, Record<string, unknown>>;
  updatedAt: number;
}

let dbMirrorStore: DbMirrorStore = { docs: {}, updatedAt: Date.now() };
try {
  if (fs.existsSync(DB_MIRROR_STORE_PATH)) {
    const parsed = JSON.parse(fs.readFileSync(DB_MIRROR_STORE_PATH, 'utf8')) as Partial<DbMirrorStore>;
    if (parsed && parsed.docs && typeof parsed.docs === 'object' && !Array.isArray(parsed.docs)) {
      dbMirrorStore = {
        docs: parsed.docs,
        updatedAt: Number(parsed.updatedAt) || Date.now(),
      };
    }
  }
} catch {
  // start clean if corrupt
}

let outcomesPersistTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePersistOutcomes() {
  if (outcomesPersistTimer) return;
  outcomesPersistTimer = setTimeout(() => {
    outcomesPersistTimer = null;
    try {
      const list = [...persistedOutcomes.values()].slice(-6000);
      fs.writeFileSync(MATCH_OUTCOMES_PATH, JSON.stringify(list));
    } catch {
      // non-fatal
    }
  }, 1500);
}

function recordPersistedOutcome(m: InternalMatch) {
  if (!m.simulated) return;
  if (persistedOutcomes.has(m.matchId)) return;
  if (persistedOutcomes.size >= 6500) {
    const oldest = persistedOutcomes.keys().next().value;
    if (oldest) persistedOutcomes.delete(oldest);
  }
  persistedOutcomes.set(m.matchId, {
    matchId: m.matchId,
    leagueId: m.leagueId,
    sport: m.sport,
    dateStr: m.dateStr,
    dayIndex: m.dayIndex,
    slotIndex: m.slotIndex,
    kickoffAt: m.kickoffAt,
    endsAt: m.endsAt,
    homeScore: m.homeScore,
    awayScore: m.awayScore,
    winner: m.winner,
    seed: m.seed,
    simInput: m.simInput,
  });
  schedulePersistOutcomes();
}

function resolveOrReconstructMatch(matchId: string): {
  simResult: SimResult;
  homeScore: number;
  awayScore: number;
  endsAt: number;
  sport: SportKey;
} | null {
  const active = allMatches.get(matchId);
  if (active) {
    ensureMatchSimulated(active);
    const full = getFullSimResult(active);
    return {
      simResult: full,
      homeScore: active.homeScore,
      awayScore: active.awayScore,
      endsAt: active.endsAt,
      sport: active.sport,
    };
  }

  const persisted = persistedOutcomes.get(matchId);
  if (persisted) {
    let cached = simCache.get(matchId);
    if (!cached) {
      cached = simulate(persisted.simInput, persisted.seed);
      if (simCache.size >= 450) {
        const oldest = simCache.keys().next().value;
        if (oldest) simCache.delete(oldest);
      }
      simCache.set(matchId, cached);
    }
    return {
      simResult: cached,
      homeScore: cached.home,
      awayScore: cached.away,
      endsAt: persisted.endsAt,
      sport: persisted.sport,
    };
  }

  // Deterministic schedule reconstruction for pruned historical matches:
  // matchId format: `${league.id}_${YYYY-MM-DD}_s${slotIndex}_p${pairIdx}`
  const parsed = matchId.match(/^(.+)_(\d{4})-(\d{2})-(\d{2})_s(\d+)_p(\d+)$/);
  if (!parsed) return null;
  const [, leagueId, yyyy, mm, dd, slotStr, pairStr] = parsed;
  const leagueIdx = catalog.findIndex((l) => l.id === leagueId);
  if (leagueIdx < 0) return null;
  const league = catalog[leagueIdx];

  const utcMidnight = Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), 0, 0, 0);
  if (!Number.isFinite(utcMidnight)) return null;
  const dayIndex = Math.round((utcMidnight - EPOCH_BASE_MS) / DAY_MS);
  const totalRoundsInSeason = Math.max(2, (league.teams.length - 1) * 2);
  const round = (Math.abs(dayIndex + leagueIdx) % totalRoundsInSeason) + 1;
  const pairings = getRoundPairings(league.teams, round);
  const pairIdx = Number(pairStr);
  const pair = pairings[pairIdx];
  if (!pair) return null;
  const [home, away] = pair;

  const seed = createHash('sha256')
    .update(`${PERMANENT_SIM_SALT}:${matchId}:${home.id}:${away.id}`)
    .digest('hex');
  const simInput: SimInput = {
    sport: league.sport,
    knockout: league.knockout,
    secondsPerMinute: league.secondsPerMinute,
    config: league.config,
    home: toSimSide(home),
    away: toSimSide(away),
  };

  const full = simulate(simInput, seed);
  const worldSlots = getWorldScheduleSlots(league.sport);
  const slotIdx = Number(slotStr) % worldSlots.length;
  const [hh, min] = worldSlots[slotIdx];
  const kickoffAt = getDayStartUtcMs(dayIndex) + (hh * 60 + min) * 60_000;
  const endsAt = kickoffAt + Math.max(60_000, Math.round(full.duration * 1000));

  persistedOutcomes.set(matchId, {
    matchId,
    leagueId: league.id,
    sport: league.sport,
    dateStr: `${yyyy}-${mm}-${dd}`,
    dayIndex,
    slotIndex: slotIdx,
    kickoffAt,
    endsAt,
    homeScore: full.home,
    awayScore: full.away,
    winner: full.winner,
    seed,
    simInput,
  });
  schedulePersistOutcomes();

  return {
    simResult: full,
    homeScore: full.home,
    awayScore: full.away,
    endsAt,
    sport: league.sport,
  };
}

function getEatDayIndex(utcMs: number): number {
  return Math.floor((utcMs + TZ_OFFSET_MS - EPOCH_BASE_MS) / DAY_MS);
}

function getDateStrForDayIndex(dayIndex: number): string {
  const localMs = EPOCH_BASE_MS + dayIndex * DAY_MS;
  const d = new Date(localMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getDayStartUtcMs(dayIndex: number): number {
  return EPOCH_BASE_MS + dayIndex * DAY_MS - TZ_OFFSET_MS;
}

function formatWeekDateLabel(
  dayIndex: number,
  todayIdx: number,
): { label: string; shortLabel: string; labelSw: string; shortLabelSw: string } {
  const localDate = new Date(EPOCH_BASE_MS + dayIndex * DAY_MS);
  const dow = localDate.getUTCDay();
  const weekdaysEn = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const weekdaysSw = ['Jumapili', 'Jumatatu', 'Jumanne', 'Jumatano', 'Alhamisi', 'Ijumaa', 'Jumamosi'];
  const shortEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const wdEn = weekdaysEn[dow];
  const wdSw = weekdaysSw[dow];
  const dd = String(localDate.getUTCDate()).padStart(2, '0');
  const mm = months[localDate.getUTCMonth()];
  if (dayIndex === todayIdx) {
    return {
      label: `Today · ${dd} ${mm}`,
      shortLabel: 'Today',
      labelSw: `Leo · ${dd} ${mm}`,
      shortLabelSw: 'Leo',
    };
  }
  if (dayIndex === todayIdx + 1) {
    return {
      label: `Tomorrow · ${dd} ${mm}`,
      shortLabel: 'Tomorrow',
      labelSw: `Kesho · ${dd} ${mm}`,
      shortLabelSw: 'Kesho',
    };
  }
  return {
    label: `${wdEn} · ${dd} ${mm}`,
    shortLabel: `${shortEn[dow]} ${dd}`,
    labelSw: `${wdSw} · ${dd} ${mm}`,
    shortLabelSw: wdSw,
  };
}

function estimateDurationSec(sport: SportKey): number {
  switch (sport) {
    case 'football':
      return 111 * 60;
    case 'basketball':
      return 60 * 60;
    case 'tennis':
      return 85 * 60;
    case 'cricket':
      return 95 * 60;
    case 'baseball':
      return 100 * 60;
    case 'ice-hockey':
      return 95 * 60;
    case 'rugby':
      return 95 * 60;
    case 'american-football':
      return 80 * 60;
    default:
      return 60 * 60;
  }
}

function ensureMatchSimulated(m: InternalMatch): InternalMatch {
  if (m.simulated) return m;
  const full = simulate(m.simInput, m.seed);
  m.resultHash = resultHash(ENGINE_VERSION, m.simInput, full);
  m.duration = full.duration;
  m.endsAt = m.kickoffAt + Math.max(60_000, Math.round(full.duration * 1000));
  m.homeScore = full.home;
  m.awayScore = full.away;
  m.winner = full.winner;
  m.periods = full.periods;
  m.simulated = true;

  if (simCache.size >= 450) {
    const oldest = simCache.keys().next().value;
    if (oldest) simCache.delete(oldest);
  }
  simCache.set(m.matchId, full);
  if (m.endsAt <= Date.now() + 2 * 3600_000) {
    recordPersistedOutcome(m);
  }
  return m;
}

function getFullSimResult(m: InternalMatch): SimResult {
  if (!m.simulated) {
    ensureMatchSimulated(m);
  }
  const cached = simCache.get(m.matchId);
  if (cached) return cached;
  const full = simulate(m.simInput, m.seed);
  if (simCache.size >= 450) {
    const oldest = simCache.keys().next().value;
    if (oldest) simCache.delete(oldest);
  }
  simCache.set(m.matchId, full);
  return full;
}

function getLiveOddsContext(m: InternalMatch, now = Date.now()): LiveOddsContext {
  if (now < m.kickoffAt) {
    return { status: 'upcoming', homeScore: 0, awayScore: 0, progressPct: 0 };
  }
  if (!m.simulated) ensureMatchSimulated(m);
  if (now >= m.endsAt) {
    return {
      status: 'finished',
      homeScore: m.homeScore,
      awayScore: m.awayScore,
      progressPct: 100,
    };
  }
  const full = getFullSimResult(m);
  const elapsedSec = (now - m.kickoffAt) / 1000;
  let homeScore = 0;
  let awayScore = 0;
  let homeRed = 0;
  let awayRed = 0;
  let maxHomeLead = 0;
  let maxAwayLead = 0;
  let past1H = false;
  let h1HomeScore = 0;
  let h1AwayScore = 0;
  let hadPenalty = false;
  let hadOwnGoal = false;
  let curThrees = 0;

  for (const ev of full.events) {
    if (ev.r > elapsedSec) break;
    if (ev.s) {
      homeScore = ev.s[0];
      awayScore = ev.s[1];
      if (!past1H) {
        h1HomeScore = homeScore;
        h1AwayScore = awayScore;
      }
      if (homeScore - awayScore > maxHomeLead) maxHomeLead = homeScore - awayScore;
      if (awayScore - homeScore > maxAwayLead) maxAwayLead = awayScore - homeScore;
    }
    if (ev.t === 'halftime') {
      past1H = true;
      if (ev.s) {
        h1HomeScore = ev.s[0];
        h1AwayScore = ev.s[1];
      }
    }
    if (ev.t === 'red') {
      if (ev.side === 'home') homeRed += 1;
      else if (ev.side === 'away') awayRed += 1;
    }
    if (ev.t === 'penalty' || ev.v === 'pen') {
      hadPenalty = true;
    }
    if (ev.t === 'goal' && ev.v === 'og') {
      hadOwnGoal = true;
    }
    if (ev.t === 'three') {
      curThrees += 1;
    }
  }

  if (!past1H && full.clock.length > 0 && elapsedSec > full.clock[0].r1) {
    past1H = true;
  }

  let latestStats: Record<string, [number, number]> | null = null;
  for (const snap of full.snapshots) {
    if (snap.r > elapsedSec) break;
    latestStats = snap.stats;
  }

  const curCorners: [number, number] | undefined = latestStats?.corners
    ? [Number(latestStats.corners[0]) || 0, Number(latestStats.corners[1]) || 0]
    : undefined;
  const curCards: [number, number] | undefined =
    latestStats?.yellow || latestStats?.red
      ? [
          (Number(latestStats.yellow?.[0]) || 0) + (Number(latestStats.red?.[0]) || 0),
          (Number(latestStats.yellow?.[1]) || 0) + (Number(latestStats.red?.[1]) || 0),
        ]
      : undefined;
  const curSot: [number, number] | undefined = latestStats?.on_target
    ? [Number(latestStats.on_target[0]) || 0, Number(latestStats.on_target[1]) || 0]
    : undefined;

  return {
    status: 'live',
    homeScore,
    awayScore,
    progressPct: Math.min(99, Math.round((elapsedSec / Math.max(1, full.duration)) * 100)),
    homeRed,
    awayRed,
    maxHomeLead,
    maxAwayLead,
    past1H,
    h1HomeScore,
    h1AwayScore,
    curCorners,
    curCards,
    curSot,
    curThrees,
    hadPenalty,
    hadOwnGoal,
  };
}

function getFullMarkets(m: InternalMatch, now = Date.now()): MarketGroup[] {
  const isLive = now >= m.kickoffAt && now < m.endsAt;
  if (isLive) {
    return buildMarketsForMatch(
      m.sport,
      m.home.rating,
      m.away.rating,
      m.home.attack,
      m.home.defence,
      m.away.attack,
      m.away.defence,
      getLiveOddsContext(m, now),
    );
  }
  const cached = marketsCache.get(m.matchId);
  if (cached) return cached;
  const mkts = buildMarketsForMatch(
    m.sport,
    m.home.rating,
    m.away.rating,
    m.home.attack,
    m.home.defence,
    m.away.attack,
    m.away.defence,
  );
  if (marketsCache.size >= 300) {
    const oldest = marketsCache.keys().next().value;
    if (oldest) marketsCache.delete(oldest);
  }
  marketsCache.set(m.matchId, mkts);
  return mkts;
}

function buildQuickMarkets(league: SeedLeague, home: SeedParticipant, away: SeedParticipant) {
  const mkts = buildMarketsForMatch(
    league.sport,
    home.rating,
    away.rating,
    home.attack,
    home.defence,
    away.attack,
    away.defence,
  );
  return {
    marketsCount: mkts.length,
    quickMarkets: pickQuickMarkets(mkts),
  };
}

function createScheduledMatch(
  league: SeedLeague,
  dayIndex: number,
  slotIndex: number,
  pairIdx: number,
  seasonNumber: number,
  round: number,
  home: SeedParticipant,
  away: SeedParticipant,
  kickoffAt: number,
  eagerSimulate: boolean,
): InternalMatch {
  const dateStr = getDateStrForDayIndex(dayIndex);
  const matchId = `${league.id}_${dateStr}_s${slotIndex}_p${pairIdx}`;
  const seed = createHash('sha256')
    .update(`${PERMANENT_SIM_SALT}:${matchId}:${home.id}:${away.id}`)
    .digest('hex');

  const simInput: SimInput = {
    sport: league.sport,
    knockout: league.knockout,
    secondsPerMinute: league.secondsPerMinute,
    config: league.config,
    home: toSimSide(home),
    away: toSimSide(away),
  };

  const estDuration = estimateDurationSec(league.sport);
  const qm = buildQuickMarkets(league, home, away);

  const m: InternalMatch = {
    matchId,
    leagueId: league.id,
    leagueName: league.name,
    country: league.country,
    sport: league.sport,
    seasonNumber,
    round,
    dateStr,
    dayIndex,
    slotIndex,
    home,
    away,
    kickoffAt,
    endsAt: kickoffAt + estDuration * 1000,
    duration: estDuration,
    simInput,
    seed,
    seedHash: sha256(seed),
    resultHash: '',
    homeScore: 0,
    awayScore: 0,
    winner: 'home',
    periods: [],
    quickMarkets: qm.quickMarkets,
    marketsCount: qm.marketsCount,
    simulated: false,
    standingsApplied: false,
  };

  if (eagerSimulate) {
    ensureMatchSimulated(m);
  }

  allMatches.set(matchId, m);
  return m;
}

function applyMatchToStandings(rt: LeagueRuntime, m: InternalMatch) {
  if (m.standingsApplied) return;
  if (!m.simulated) ensureMatchSimulated(m);
  m.standingsApplied = true;
  const hRow = rt.standings.get(m.home.id);
  const aRow = rt.standings.get(m.away.id);
  if (!hRow || !aRow) return;

  const hs = m.homeScore;
  const as = m.awayScore;
  hRow.played += 1;
  aRow.played += 1;
  hRow.gf += hs;
  hRow.ga += as;
  aRow.gf += as;
  aRow.ga += hs;
  hRow.gd = hRow.gf - hRow.ga;
  aRow.gd = aRow.gf - aRow.ga;

  const winPts = m.sport === 'football' || m.sport === 'rugby' ? 3 : 2;
  if (m.winner === 'home') {
    hRow.won += 1;
    hRow.hw += 1;
    hRow.points += winPts;
    hRow.form = [...hRow.form.slice(-4), 'W'];
    aRow.lost += 1;
    aRow.al += 1;
    aRow.form = [...aRow.form.slice(-4), 'L'];
  } else if (m.winner === 'away') {
    aRow.won += 1;
    aRow.aw += 1;
    aRow.points += winPts;
    aRow.form = [...aRow.form.slice(-4), 'W'];
    hRow.lost += 1;
    hRow.hl += 1;
    hRow.form = [...hRow.form.slice(-4), 'L'];
  } else {
    hRow.drawn += 1;
    hRow.hd += 1;
    hRow.points += 1;
    hRow.form = [...hRow.form.slice(-4), 'D'];
    aRow.drawn += 1;
    aRow.ad += 1;
    aRow.points += 1;
    aRow.form = [...aRow.form.slice(-4), 'D'];
  }
  hRow.homeRecord = `${hRow.hw}-${hRow.hd}-${hRow.hl}`;
  hRow.awayRecord = `${hRow.aw}-${hRow.ad}-${hRow.al}`;
  aRow.homeRecord = `${aRow.hw}-${aRow.hd}-${aRow.al}`;
  aRow.awayRecord = `${aRow.aw}-${aRow.ad}-${aRow.al}`;
}

function getSortedStandings(rt: LeagueRuntime): StandingRow[] {
  return [...rt.standings.values()]
    .map(({ hw: _hw, hd: _hd, hl: _hl, aw: _aw, ad: _ad, al: _al, ...rest }) => rest)
    .sort((a, b) => b.points - a.points || b.gd - a.gd || b.gf - a.gf || a.teamName.localeCompare(b.teamName));
}

function generateDayForLeague(rt: LeagueRuntime, dayIndex: number, now: number) {
  if (rt.generatedDays.has(dayIndex)) return;
  rt.generatedDays.add(dayIndex);

  const dayStartUtc = getDayStartUtcMs(dayIndex);
  const worldSlots = getWorldScheduleSlots(rt.league.sport);
  const totalRoundsInSeason = Math.max(2, (rt.league.teams.length - 1) * 2);

  // Strictly ONE round per human calendar day so each team plays at most ONE match per day
  const seasonNumber = Math.max(1, Math.floor((dayIndex + rt.leagueIdx) / totalRoundsInSeason) + 1);
  const round = (Math.abs(dayIndex + rt.leagueIdx) % totalRoundsInSeason) + 1;
  const pairings = getRoundPairings(rt.league.teams, round);
  if (pairings.length === 0) return;

  let dayTeams = usedTeamsByDay.get(dayIndex);
  if (!dayTeams) {
    dayTeams = new Set<string>();
    usedTeamsByDay.set(dayIndex, dayTeams);
  }

  const MIN_REST_MS = 14 * 3600_000;

  for (let pIdx = 0; pIdx < pairings.length; pIdx++) {
    const [home, away] = pairings[pIdx];
    if (home.id === away.id) continue;

    const hNameKey = `name:${home.name.trim().toLowerCase()}`;
    const aNameKey = `name:${away.name.trim().toLowerCase()}`;
    const hIdKey = `id:${rt.league.id}:${home.id}`;
    const aIdKey = `id:${rt.league.id}:${away.id}`;

    // World rule: same team cannot play more than 1 match on the same calendar day
    if (
      dayTeams.has(hNameKey) ||
      dayTeams.has(aNameKey) ||
      dayTeams.has(hIdKey) ||
      dayTeams.has(aIdKey)
    ) {
      continue;
    }

    // Spread fixtures across real-world kickoff slots while enforcing >=14h minimum recovery rest from previous day
    let slot = (rt.leagueIdx + Math.floor(pIdx / 2)) % worldSlots.length;
    const prevHomeEnd = lastTeamEndMs.get(hNameKey) ?? 0;
    const prevAwayEnd = lastTeamEndMs.get(aNameKey) ?? 0;
    const minKickoffAllowed = Math.max(prevHomeEnd, prevAwayEnd) + MIN_REST_MS;

    let [hh, mm] = worldSlots[slot];
    let kickoffAt = dayStartUtc + (hh * 60 + mm) * 60_000;
    if (kickoffAt < minKickoffAllowed) {
      for (let sTry = 0; sTry < worldSlots.length; sTry++) {
        const candIdx = (slot + sTry) % worldSlots.length;
        const [ch, cm] = worldSlots[candIdx];
        const candTs = dayStartUtc + (ch * 60 + cm) * 60_000;
        if (candTs >= minKickoffAllowed) {
          slot = candIdx;
          hh = ch;
          mm = cm;
          kickoffAt = candTs;
          break;
        }
      }
      // Fallback to latest world slot of the day if all earlier slots violated rest gap
      if (kickoffAt < minKickoffAllowed) {
        slot = worldSlots.length - 1;
        [hh, mm] = worldSlots[slot];
        kickoffAt = dayStartUtc + (hh * 60 + mm) * 60_000;
      }
    }

    dayTeams.add(hNameKey);
    dayTeams.add(aNameKey);
    dayTeams.add(hIdKey);
    dayTeams.add(aIdKey);

    // Simulate eagerly only if already ended, currently live, or kicking off within 3 hours
    const eager = kickoffAt <= now + 3 * 3600_000;
    const m = createScheduledMatch(
      rt.league,
      dayIndex,
      slot,
      pIdx,
      seasonNumber,
      round,
      home,
      away,
      kickoffAt,
      eager,
    );
    lastTeamEndMs.set(hNameKey, m.endsAt);
    lastTeamEndMs.set(aNameKey, m.endsAt);

    rt.matches.set(m.matchId, m);
    if (now >= m.endsAt) {
      applyMatchToStandings(rt, m);
    }
    if (now >= m.kickoffAt && round > rt.currentRound) {
      rt.currentRound = round;
      rt.seasonNumber = seasonNumber;
    }
  }
}

function initLeagues() {
  const now = Date.now();
  const todayIdx = getEatDayIndex(now);

  catalog.forEach((league, lIdx) => {
    const standings = new Map<number, StandingRow & { hw: number; hd: number; hl: number; aw: number; ad: number; al: number }>();
    for (const t of league.teams) {
      standings.set(t.id, {
        teamId: t.id,
        teamName: t.name,
        shortName: t.shortName,
        colors: t.colors,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        gf: 0,
        ga: 0,
        gd: 0,
        points: 0,
        homeRecord: '0-0-0',
        awayRecord: '0-0-0',
        form: [],
        hw: 0,
        hd: 0,
        hl: 0,
        aw: 0,
        ad: 0,
        al: 0,
      });
    }

    const rt: LeagueRuntime = {
      league,
      leagueIdx: lIdx,
      seasonNumber: 1,
      currentRound: 1,
      standings,
      matches: new Map(),
      generatedDays: new Set(),
    };

    // Auto-create permanent daily fixtures from yesterday (-1) through full upcoming week (+7)
    for (let d = todayIdx - 1; d <= todayIdx + 7; d++) {
      generateDayForLeague(rt, d, now);
    }

    leagueRuntimes.set(league.id, rt);
  });
}

function tickLeagues() {
  const now = Date.now();
  const todayIdx = getEatDayIndex(now);

  for (const rt of leagueRuntimes.values()) {
    // Automatically ensure today through +7 days exist every day in order
    for (let d = todayIdx; d <= todayIdx + 7; d++) {
      if (!rt.generatedDays.has(d)) {
        generateDayForLeague(rt, d, now);
      }
    }

    for (const [id, m] of rt.matches.entries()) {
      // Simulate upcoming matches before kickoff so exact endsAt & events are live-ready
      if (!m.simulated && m.kickoffAt <= now + 30 * 60_000) {
        ensureMatchSimulated(m);
      }
      if (now >= m.endsAt && !m.standingsApplied) {
        applyMatchToStandings(rt, m);
      }
      // Prune days older than 2 days ago to keep memory constant forever
      if (m.dayIndex < todayIdx - 2) {
        rt.matches.delete(id);
        allMatches.delete(id);
        simCache.delete(id);
        marketsCache.delete(id);
      }
    }
  }

  for (const dKey of usedTeamsByDay.keys()) {
    if (dKey < todayIdx - 2) {
      usedTeamsByDay.delete(dKey);
    }
  }
}

function getLiveScoreQuick(m: InternalMatch, now = Date.now()) {
  if (now < m.kickoffAt) {
    return {
      status: 'upcoming' as const,
      clockLabel: 'PRE',
      minute: 0,
      homeScore: 0,
      awayScore: 0,
      progressPct: 0,
    };
  }
  if (!m.simulated) ensureMatchSimulated(m);
  if (now >= m.endsAt) {
    return {
      status: 'finished' as const,
      clockLabel: 'FT',
      minute: m.sport === 'football' ? 90 : 100,
      homeScore: m.homeScore,
      awayScore: m.awayScore,
      progressPct: 100,
    };
  }

  const full = getFullSimResult(m);
  const elapsedSec = (now - m.kickoffAt) / 1000;
  let homeScore = 0;
  let awayScore = 0;
  for (let i = full.events.length - 1; i >= 0; i--) {
    const ev = full.events[i];
    if (ev.r <= elapsedSec && ev.s) {
      homeScore = ev.s[0];
      awayScore = ev.s[1];
      break;
    }
  }
  let clockLabel = 'LIVE';
  let minute = 0;
  for (const seg of full.clock) {
    if (elapsedSec >= seg.r0 && elapsedSec <= seg.r1) {
      if (!seg.timed) {
        clockLabel = seg.label === 'Half-time' ? 'HT' : seg.label;
      } else {
        const frac = (elapsedSec - seg.r0) / Math.max(0.01, seg.r1 - seg.r0);
        const c = Math.round(seg.c0 + frac * (seg.c1 - seg.c0));
        minute = c;
        clockLabel =
          m.sport === 'football'
            ? c > 90
              ? `90+${c - 90}'`
              : c > 45 && seg.label === '1st half'
                ? `45+${c - 45}'`
                : `${c}'`
            : `${seg.label} ${c}'`;
      }
      break;
    }
  }
  return {
    status: 'live' as const,
    clockLabel,
    minute,
    homeScore,
    awayScore,
    progressPct: Math.min(99, Math.round((elapsedSec / Math.max(1, full.duration)) * 100)),
  };
}

function serializeOverviewMatch(m: InternalMatch, now = Date.now()) {
  const snap = getLiveScoreQuick(m, now);
  let quickMarkets = m.quickMarkets;
  let liveMarketsCount: number | null = null;
  if (snap.status === 'live') {
    const liveMkts = buildMarketsForMatch(
      m.sport,
      m.home.rating,
      m.away.rating,
      m.home.attack,
      m.home.defence,
      m.away.attack,
      m.away.defence,
      getLiveOddsContext(m, now),
    );
    quickMarkets = pickQuickMarkets(liveMkts);
    liveMarketsCount = liveMkts.length;
  }
  return {
    matchId: m.matchId,
    leagueId: m.leagueId,
    leagueName: m.leagueName,
    country: m.country,
    sport: m.sport,
    seasonNumber: m.seasonNumber,
    round: m.round,
    kickoffAt: m.kickoffAt,
    endsAt: m.endsAt,
    dateStr: m.dateStr,
    status: snap.status,
    clockLabel: snap.clockLabel,
    minute: snap.minute,
    progressPct: snap.progressPct,
    homeScore: snap.homeScore,
    awayScore: snap.awayScore,
    home: {
      id: m.home.id,
      name: m.home.name,
      shortName: m.home.shortName,
      rating: m.home.rating,
      colors: m.home.colors,
      formation: m.home.formation,
    },
    away: {
      id: m.away.id,
      name: m.away.name,
      shortName: m.away.shortName,
      rating: m.away.rating,
      colors: m.away.colors,
      formation: m.away.formation,
    },
    quickMarkets,
    marketsCount: liveMarketsCount ?? m.marketsCount,
    events: [],
    stats: null,
    seedHash: '',
    resultHash: '',
    engineVersion: ENGINE_VERSION,
  };
}

function buildMatchInsights(m: InternalMatch, markets: ReturnType<typeof getFullMarkets>, now: number) {
  const hashSeed = (str: string) => {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };
  const nextRand = (seedObj: { s: number }) => {
    seedObj.s = (seedObj.s + 0x6d2b79f5) | 0;
    let t = Math.imul(seedObj.s ^ (seedObj.s >>> 15), 1 | seedObj.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // 1. Win probability from main 1X2 / Winner odds
  const mainGroup = markets.find((g) => g.key === '1x2') || markets[0];
  let homePct = 44;
  let drawPct = m.sport === 'basketball' || m.sport === 'tennis' ? 0 : 26;
  let awayPct = 100 - homePct - drawPct;

  if (mainGroup && mainGroup.outcomes.length >= 2) {
    const o1 = mainGroup.outcomes.find((o) => o.key === '1' || o.key === 'home')?.odds ?? mainGroup.outcomes[0].odds;
    const ox = mainGroup.outcomes.find((o) => o.key === 'X' || o.key === 'draw')?.odds;
    const o2 = mainGroup.outcomes.find((o) => o.key === '2' || o.key === 'away')?.odds ?? mainGroup.outcomes[mainGroup.outcomes.length - 1].odds;
    const p1 = 1 / Math.max(1.02, o1);
    const px = ox ? 1 / Math.max(1.02, ox) : 0;
    const p2 = 1 / Math.max(1.02, o2);
    const sum = p1 + px + p2;
    if (sum > 0) {
      homePct = Math.max(5, Math.round((p1 / sum) * 100));
      drawPct = ox ? Math.max(5, Math.round((px / sum) * 100)) : 0;
      awayPct = Math.max(5, 100 - homePct - drawPct);
    }
  }

  const rt = leagueRuntimes.get(m.leagueId);
  const leagueMatches = rt ? [...rt.matches.values()] : [];
  const finishedMatches = leagueMatches
    .filter((x) => x.matchId !== m.matchId && x.endsAt <= now && x.simulated)
    .sort((a, b) => b.kickoffAt - a.kickoffAt);

  const fmtDate = (ts: number) => {
    const d = new Date(ts);
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  };

  // 2. Real finished H2H + deterministic previous meetings history
  const realH2h = finishedMatches.filter(
    (x) =>
      (x.home.id === m.home.id && x.away.id === m.away.id) ||
      (x.home.id === m.away.id && x.away.id === m.home.id),
  );

  let homeWins = 0;
  let draws = 0;
  let awayWins = 0;
  const h2hMatches: {
    dateLabel: string;
    homeName: string;
    awayName: string;
    homeScore: number;
    awayScore: number;
    leagueName: string;
  }[] = [];

  for (const hm of realH2h) {
    const isSameOrder = hm.home.id === m.home.id;
    const hs = hm.homeScore;
    const as = hm.awayScore;
    if (hs === as) draws++;
    else if ((hs > as && isSameOrder) || (as > hs && !isSameOrder)) homeWins++;
    else awayWins++;
    h2hMatches.push({
      dateLabel: fmtDate(hm.kickoffAt),
      homeName: hm.home.name,
      awayName: hm.away.name,
      homeScore: hs,
      awayScore: as,
      leagueName: hm.leagueName,
    });
  }

  // Deterministic historical seasons archive between the two teams
  const minId = Math.min(m.home.id, m.away.id);
  const maxId = Math.max(m.home.id, m.away.id);
  const h2hSeed = { s: hashSeed(`h2h:${m.leagueId}:${minId}:${maxId}`) };
  const totalHist = 10 + Math.floor(nextRand(h2hSeed) * 28);
  const ratingDiff = (m.home.rating - m.away.rating) / 100;
  for (let i = 0; i < totalHist; i++) {
    const homeFirst = i % 2 === 0;
    const r = nextRand(h2hSeed);
    const pHome = Math.min(0.68, Math.max(0.18, 0.38 + ratingDiff * 0.6));
    const pDraw = drawPct > 0 ? 0.25 : 0;
    let gH = Math.floor(nextRand(h2hSeed) * 3);
    let gA = Math.floor(nextRand(h2hSeed) * 3);
    if (r < pHome) {
      gH = Math.max(gA + 1, 1 + Math.floor(nextRand(h2hSeed) * 2));
      homeWins++;
    } else if (r < pHome + pDraw) {
      gA = gH;
      draws++;
    } else {
      gA = Math.max(gH + 1, 1 + Math.floor(nextRand(h2hSeed) * 2));
      awayWins++;
    }

    if (h2hMatches.length < 6) {
      const daysBack = 25 + i * 38;
      const pastTs = m.kickoffAt - daysBack * 86_400_000;
      h2hMatches.push({
        dateLabel: fmtDate(pastTs),
        homeName: homeFirst ? m.home.name : m.away.name,
        awayName: homeFirst ? m.away.name : m.home.name,
        homeScore: homeFirst ? gH : gA,
        awayScore: homeFirst ? gA : gH,
        leagueName: m.leagueName,
      });
    }
  }

  // 3. Last 5 Recent Matches per Team (using real finished fixtures first, supplemented deterministically)
  const leagueTeams = rt?.league.teams ?? [];
  const buildTeamRecent = (team: InternalMatch['home']) => {
    const items: {
      matchId: string;
      dateLabel: string;
      opponentName: string;
      opponentShort: string;
      isHome: boolean;
      goalsFor: number;
      goalsAgainst: number;
      result: 'W' | 'D' | 'L';
      leagueName: string;
    }[] = [];

    for (const fm of finishedMatches) {
      if (fm.home.id !== team.id && fm.away.id !== team.id) continue;
      const isHome = fm.home.id === team.id;
      const gf = isHome ? fm.homeScore : fm.awayScore;
      const ga = isHome ? fm.awayScore : fm.homeScore;
      const opp = isHome ? fm.away : fm.home;
      items.push({
        matchId: fm.matchId,
        dateLabel: fmtDate(fm.kickoffAt),
        opponentName: opp.name,
        opponentShort: opp.shortName,
        isHome,
        goalsFor: gf,
        goalsAgainst: ga,
        result: gf > ga ? 'W' : gf === ga ? 'D' : 'L',
        leagueName: fm.leagueName,
      });
      if (items.length >= 5) break;
    }

    const rSeed = { s: hashSeed(`recent:${m.leagueId}:${team.id}:${m.round}`) };
    const others = leagueTeams.filter((t) => t.id !== team.id && t.id !== (team.id === m.home.id ? m.away.id : m.home.id));
    let step = 1;
    while (items.length < 5 && others.length > 0) {
      const opp = others[Math.floor(nextRand(rSeed) * others.length)];
      const isHome = step % 2 === 1;
      const edge = (team.rating - opp.rating) / 100 + (isHome ? 0.06 : -0.04);
      const roll = nextRand(rSeed);
      const pWin = Math.min(0.72, Math.max(0.22, 0.42 + edge));
      const pDraw = drawPct > 0 ? 0.24 : 0;
      let gf = 0;
      let ga = 0;
      if (roll < pWin) {
        ga = Math.floor(nextRand(rSeed) * 2);
        gf = ga + 1 + Math.floor(nextRand(rSeed) * 2);
      } else if (roll < pWin + pDraw) {
        gf = Math.floor(nextRand(rSeed) * 3);
        ga = gf;
      } else {
        gf = Math.floor(nextRand(rSeed) * 2);
        ga = gf + 1 + Math.floor(nextRand(rSeed) * 2);
      }
      if (m.sport === 'basketball') {
        gf = 82 + gf * 8;
        ga = 82 + ga * 8;
      } else if (m.sport === 'tennis') {
        const w = gf > ga;
        gf = w ? 2 : Math.floor(nextRand(rSeed) * 2);
        ga = w ? Math.floor(nextRand(rSeed) * 2) : 2;
      }
      const pastTs = m.kickoffAt - step * 3 * 86_400_000;
      items.push({
        matchId: `hist_${m.leagueId}_${team.id}_${step}`,
        dateLabel: fmtDate(pastTs),
        opponentName: opp.name,
        opponentShort: opp.shortName,
        isHome,
        goalsFor: gf,
        goalsAgainst: ga,
        result: gf > ga ? 'W' : gf === ga ? 'D' : 'L',
        leagueName: m.leagueName,
      });
      step++;
    }

    return items;
  };

  const homeRecentMatches = buildTeamRecent(m.home);
  const awayRecentMatches = buildTeamRecent(m.away);

  return {
    winProbability: { homePct, drawPct, awayPct },
    h2hSummary: { homeWins, draws, awayWins },
    h2hMatches,
    homeForm: homeRecentMatches.map((x) => x.result),
    awayForm: awayRecentMatches.map((x) => x.result),
    homeRecentMatches,
    awayRecentMatches,
  };
}

function serializeFullMatch(m: InternalMatch, now = Date.now()) {
  if (!m.simulated) ensureMatchSimulated(m);
  const snap = getLiveScoreQuick(m, now);
  const full = getFullSimResult(m);
  const finished = snap.status === 'finished';
  const elapsedSec = finished ? full.duration : Math.max(0, (now - m.kickoffAt) / 1000);
  const visibleEvents = snap.status === 'upcoming' ? [] : full.events.filter((e) => e.r <= elapsedSec);

  let latestStats = snap.status === 'upcoming' ? null : (full.snapshots[0]?.stats ?? null);
  if (snap.status === 'live') {
    for (const s of full.snapshots) {
      if (s.r <= elapsedSec) latestStats = s.stats;
    }
  } else if (finished) {
    latestStats = full.stats;
  }

  const markets = getFullMarkets(m, now);

  return {
    ...serializeOverviewMatch(m, now),
    markets,
    events: visibleEvents,
    stats: latestStats,
    insights: buildMatchInsights(m, markets, now),
    seedHash: '',
    resultHash: '',
    winner: finished ? m.winner : undefined,
    periods: finished ? m.periods : undefined,
    extra: finished ? full.extra : undefined,
  };
}

// --- Provably Fair Aviator Crash Engine + Live Crowd Feed ------------------

interface CrashFeedBet {
  betId: string;
  userName: string;
  stake: number;
  slot?: 1 | 2;
  isBot?: boolean;
  autoCashout?: number;
  cashedOutAt?: number;
  payout?: number;
}

interface CrashHistoryEntry {
  roundId: number;
  crashPoint: number;
  seed: string;
  seedHash: string;
  crashedAt: number;
}

const AVIATOR_PLAYER_HANDLES = [
  'b***0', 'b***8', 'b***4', 'b***6', 'b***d', '7***0', 'b***3', 'j***2',
  'a***9', 'k***5', 's***1', 'm***7', 'z***4', 'h***8', 'p***3', 't***6',
  'n***2', 'f***0', 'd***9', 'r***5', 'e***7', 'y***1',
];

const CRASH_CHAIN_SIZE = 2000;
const crashChainSeeds: string[] = [];

function initCrashChain() {
  let cur = createHash('sha256').update(`${PERMANENT_SIM_SALT}:crash_genesis`).digest('hex');
  for (let i = 0; i < CRASH_CHAIN_SIZE; i++) {
    crashChainSeeds.push(cur);
    cur = sha256(cur);
  }
  crashChainSeeds.reverse();
}

function computeCrashPointFromSeed(seed: string): number {
  const hash = createHash('sha256').update(seed).digest('hex');
  const hInt = parseInt(hash.slice(0, 13), 16);
  if (hInt % 100 === 0) return 1.0;
  const maxVal = 0x10000000000000;
  const r = hInt / maxVal;
  const mult = Math.floor(99 / (1 - r)) / 100;
  return Math.min(500, Math.max(1.01, mult));
}

const BETTING_DURATION_MS = 7000;
const CRASHED_PAUSE_MS = 4000;

interface CrashTopWin {
  betId: string;
  userName: string;
  stake: number;
  multiplier: number;
  payout: number;
  roundId: number;
  crashPoint: number;
}

const crashState = {
  roundIdx: 0,
  roundId: 1001,
  phase: 'betting' as 'betting' | 'flying' | 'crashed',
  phaseStartedAt: Date.now(),
  seed: '',
  seedHash: '',
  crashPoint: 1.0,
  currentMultiplier: 1.0,
  bets: new Map<string, CrashFeedBet>(),
  history: [] as CrashHistoryEntry[],
  previousRound: null as {
    roundId: number;
    crashPoint: number;
    seed: string;
    seedHash: string;
    bets: CrashFeedBet[];
  } | null,
  topWins: [] as CrashTopWin[],
};

function generateCrowdBetsList(roundId: number, seed: string): CrashFeedBet[] {
  const hash = createHash('sha256').update(`${seed}:crowd`).digest('hex');
  const count = 18 + (parseInt(hash.slice(0, 2), 16) % 10);
  const stakes = [500, 1000, 2000, 3500, 5000, 10000, 15000, 25000, 50000, 80000, 100000, 140000, 163200];
  const out: CrashFeedBet[] = [];
  for (let i = 0; i < count; i++) {
    const seg = parseInt(hash.slice((i * 3) % 52, ((i * 3) % 52) + 4), 16);
    const name = AVIATOR_PLAYER_HANDLES[(seg + i) % AVIATOR_PLAYER_HANDLES.length];
    const stake = stakes[seg % stakes.length];
    const rawTarget = 1.15 + ((seg % 120) / 120) * 6.5 + (seg % 11 === 0 ? 5.2 : 0);
    const autoCashout = Math.round(rawTarget * 100) / 100;
    out.push({
      betId: `crowd_${roundId}_${i}`,
      userName: name,
      stake,
      isBot: true,
      autoCashout,
    });
  }
  return out;
}

function seedRoundCrowdBets(roundId: number, seed: string) {
  for (const b of generateCrowdBetsList(roundId, seed)) {
    crashState.bets.set(b.betId, b);
  }
}

function startCrashRound(idx: number) {
  const safeIdx = idx % CRASH_CHAIN_SIZE;
  const seed = crashChainSeeds[safeIdx];
  crashState.roundIdx = safeIdx;
  crashState.roundId += 1;
  crashState.phase = 'betting';
  crashState.phaseStartedAt = Date.now();
  crashState.seed = seed;
  crashState.seedHash = sha256(seed);
  crashState.crashPoint = computeCrashPointFromSeed(seed);
  crashState.currentMultiplier = 1.0;
  crashState.bets.clear();
  seedRoundCrowdBets(crashState.roundId, seed);
}

function initCrash() {
  initCrashChain();
  const now = Date.now();
  for (let i = 0; i < 16; i++) {
    const seed = crashChainSeeds[i];
    const rId = 985 + i;
    const cp = computeCrashPointFromSeed(seed);
    const sHash = sha256(seed);
    crashState.history.unshift({
      roundId: rId,
      crashPoint: cp,
      seed,
      seedHash: sHash,
      crashedAt: now - (16 - i) * 15_000,
    });
    // Seed previousRound & topWins deterministically from latest initial rounds
    const sampleBets = generateCrowdBetsList(rId, seed).map((b) => {
      if (b.autoCashout && b.autoCashout <= cp) {
        const payout = Math.round(b.stake * b.autoCashout);
        crashState.topWins.push({
          betId: b.betId,
          userName: b.userName,
          stake: b.stake,
          multiplier: b.autoCashout,
          payout,
          roundId: rId,
          crashPoint: cp,
        });
        return { ...b, cashedOutAt: b.autoCashout, payout };
      }
      return b;
    });
    if (i === 15) {
      sampleBets.sort((a, b) => (b.payout ?? 0) - (a.payout ?? 0) || b.stake - a.stake);
      crashState.previousRound = {
        roundId: rId,
        crashPoint: cp,
        seed,
        seedHash: sHash,
        bets: sampleBets,
      };
    }
  }
  crashState.topWins.sort((a, b) => b.payout - a.payout);
  if (crashState.topWins.length > 30) crashState.topWins.length = 30;
  startCrashRound(16);
}

function tickCrash() {
  const now = Date.now();
  const elapsed = now - crashState.phaseStartedAt;

  if (crashState.phase === 'betting') {
    if (elapsed >= BETTING_DURATION_MS) {
      crashState.phase = 'flying';
      crashState.phaseStartedAt = now;
      crashState.currentMultiplier = 1.0;
      if (crashState.crashPoint <= 1.0) {
        crashState.phase = 'crashed';
        crashState.phaseStartedAt = now;
        crashState.currentMultiplier = 1.0;
        recordCrashHistory(now);
      }
    }
  } else if (crashState.phase === 'flying') {
    const sec = elapsed / 1000;
    const m = Math.floor(Math.exp(0.088 * sec) * 100) / 100;
    if (m >= crashState.crashPoint) {
      crashState.currentMultiplier = crashState.crashPoint;
      crashState.phase = 'crashed';
      crashState.phaseStartedAt = now;
      recordCrashHistory(now);
    } else {
      crashState.currentMultiplier = m;
      for (const bet of crashState.bets.values()) {
        if (!bet.cashedOutAt && bet.autoCashout && m >= bet.autoCashout) {
          bet.cashedOutAt = bet.autoCashout;
          bet.payout = Math.round(bet.stake * bet.autoCashout);
        }
      }
    }
  } else if (crashState.phase === 'crashed') {
    if (elapsed >= CRASHED_PAUSE_MS) {
      startCrashRound(crashState.roundIdx + 1);
    }
  }
}

function recordCrashHistory(now: number) {
  crashState.history.unshift({
    roundId: crashState.roundId,
    crashPoint: crashState.crashPoint,
    seed: crashState.seed,
    seedHash: crashState.seedHash,
    crashedAt: now,
  });
  if (crashState.history.length > 28) {
    crashState.history.length = 28;
  }

  const snapshotBets = [...crashState.bets.values()];
  snapshotBets.sort((a, b) => {
    if (!a.isBot && b.isBot) return -1;
    if (a.isBot && !b.isBot) return 1;
    return (b.payout ?? 0) - (a.payout ?? 0) || b.stake - a.stake;
  });

  crashState.previousRound = {
    roundId: crashState.roundId,
    crashPoint: crashState.crashPoint,
    seed: crashState.seed,
    seedHash: crashState.seedHash,
    bets: snapshotBets,
  };

  for (const b of snapshotBets) {
    if (b.cashedOutAt && b.payout) {
      crashState.topWins.push({
        betId: b.betId,
        userName: b.userName,
        stake: b.stake,
        multiplier: b.cashedOutAt,
        payout: b.payout,
        roundId: crashState.roundId,
        crashPoint: crashState.crashPoint,
      });
    }
  }
  crashState.topWins.sort((a, b) => b.payout - a.payout);
  if (crashState.topWins.length > 30) {
    crashState.topWins.length = 30;
  }
}

// --- Firebase ID Token Verification for Authenticated & Admin Routes ----------

async function verifyUserBearer(
  authHeader: string | undefined,
): Promise<{ ok: boolean; uid?: string; email?: string; emailVerified?: boolean }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return { ok: false };
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) return { ok: false };
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseConfig.apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as {
      users?: { localId?: string; email?: string; emailVerified?: boolean }[];
    };
    const user = data.users?.[0];
    if (!user?.localId) return { ok: false };
    return {
      ok: true,
      uid: user.localId,
      email: user.email,
      emailVerified: user.emailVerified === true,
    };
  } catch {
    return { ok: false };
  }
}

const adminRoleCache = new Map<string, { isAdmin: boolean; checkedAt: number }>();

async function verifyAdminBearer(
  authHeader: string | undefined,
): Promise<{ ok: boolean; uid?: string; email?: string }> {
  const user = await verifyUserBearer(authHeader);
  if (!user.ok || !user.uid || user.emailVerified !== true) {
    return { ok: false };
  }
  if (user.email === ADMIN_EMAIL) {
    return { ok: true, uid: user.uid, email: user.email };
  }
  const now = Date.now();
  const cached = adminRoleCache.get(user.uid);
  if (cached && now - cached.checkedAt < 5_000) {
    return cached.isAdmin ? { ok: true, uid: user.uid, email: user.email } : { ok: false };
  }
  const idToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken) return { ok: false };
  try {
    const docUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/admins/${encodeURIComponent(user.uid)}`;
    const r = await fetch(docUrl, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    const allowed = r.ok || (!r.ok && r.status === 429 && Boolean(dbMirrorStore.docs[`admins/${user.uid}`]));
    adminRoleCache.set(user.uid, { isAdmin: allowed, checkedAt: now });
    return allowed ? { ok: true, uid: user.uid, email: user.email } : { ok: false };
  } catch {
    const mirrorAllowed = Boolean(dbMirrorStore.docs[`admins/${user.uid}`]);
    return mirrorAllowed ? { ok: true, uid: user.uid, email: user.email } : { ok: false };
  }
}

function hmacSignHex(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

// --- Boot Express + Vite -----------------------------------------------------

async function bootstrap() {
  initLeagues();
  initCrash();
  setInterval(tickLeagues, 5000);

  // --- Configurable Payment / Win Limits & Black System Mode ----------------
  interface ServerPaymentSettings {
    customLimitsEnabled: boolean;
    minDeposit: number;
    maxDeposit: number;
    minWithdrawal: number;
    maxWithdrawal: number;
    maxWinAmount: number;
    maxBetAmount: number;
    blackSystemEnabled: boolean;
    blackSystemPct: number;
    predictorPublic: boolean;
    balancePauseThreshold: number;
    updatedAt: number;
  }

  const DEFAULT_PAYMENT_SETTINGS: ServerPaymentSettings = {
    customLimitsEnabled: false,
    minDeposit: 1000,
    maxDeposit: 2_000_000,
    minWithdrawal: 2000,
    maxWithdrawal: 2_000_000,
    maxWinAmount: 50_000_000,
    maxBetAmount: 2_000_000,
    blackSystemEnabled: false,
    blackSystemPct: 30,
    predictorPublic: true,
    balancePauseThreshold: 100_000_000,
    updatedAt: 0,
  };

  let paymentSettings: ServerPaymentSettings = { ...DEFAULT_PAYMENT_SETTINGS };
  try {
    if (fs.existsSync(PAYMENT_SETTINGS_PATH)) {
      const saved = JSON.parse(fs.readFileSync(PAYMENT_SETTINGS_PATH, 'utf8')) as Partial<ServerPaymentSettings>;
      if (saved && typeof saved === 'object') {
        paymentSettings = {
          ...DEFAULT_PAYMENT_SETTINGS,
          customLimitsEnabled: Boolean(saved.customLimitsEnabled),
          minDeposit: Number.isFinite(Number(saved.minDeposit))
            ? Math.max(100, Math.round(Number(saved.minDeposit)))
            : DEFAULT_PAYMENT_SETTINGS.minDeposit,
          maxDeposit: Number.isFinite(Number(saved.maxDeposit))
            ? Math.max(100, Math.round(Number(saved.maxDeposit)))
            : DEFAULT_PAYMENT_SETTINGS.maxDeposit,
          minWithdrawal: Number.isFinite(Number(saved.minWithdrawal))
            ? Math.max(100, Math.round(Number(saved.minWithdrawal)))
            : DEFAULT_PAYMENT_SETTINGS.minWithdrawal,
          maxWithdrawal: Number.isFinite(Number(saved.maxWithdrawal))
            ? Math.max(100, Math.round(Number(saved.maxWithdrawal)))
            : DEFAULT_PAYMENT_SETTINGS.maxWithdrawal,
          maxWinAmount: Number.isFinite(Number(saved.maxWinAmount))
            ? Math.max(1000, Math.round(Number(saved.maxWinAmount)))
            : DEFAULT_PAYMENT_SETTINGS.maxWinAmount,
          maxBetAmount: Number.isFinite(Number(saved.maxBetAmount))
            ? Math.max(100, Math.round(Number(saved.maxBetAmount)))
            : DEFAULT_PAYMENT_SETTINGS.maxBetAmount,
          blackSystemEnabled: Boolean(saved.blackSystemEnabled),
          blackSystemPct: Number.isFinite(Number(saved.blackSystemPct))
            ? Math.min(95, Math.max(1, Math.round(Number(saved.blackSystemPct))))
            : 30,
          predictorPublic: saved.predictorPublic !== false,
          balancePauseThreshold: Number.isFinite(Number(saved.balancePauseThreshold))
            ? Math.max(100_000, Math.round(Number(saved.balancePauseThreshold)))
            : 100_000_000,
          updatedAt: Number(saved.updatedAt) || 0,
        };
      }
    }
  } catch {
    // ignore corrupt cache
  }

  function persistPaymentSettings() {
    try {
      fs.writeFileSync(PAYMENT_SETTINGS_PATH, JSON.stringify(paymentSettings));
    } catch {
      // non-fatal
    }
  }

  function getEffectivePaymentLimits() {
    const custom = paymentSettings.customLimitsEnabled;
    const minDep = custom ? paymentSettings.minDeposit : DEFAULT_PAYMENT_SETTINGS.minDeposit;
    const maxDep = custom
      ? Math.max(minDep, paymentSettings.maxDeposit)
      : DEFAULT_PAYMENT_SETTINGS.maxDeposit;
    const minWd = custom ? paymentSettings.minWithdrawal : DEFAULT_PAYMENT_SETTINGS.minWithdrawal;
    const maxWd = custom
      ? Math.max(minWd, paymentSettings.maxWithdrawal)
      : DEFAULT_PAYMENT_SETTINGS.maxWithdrawal;
    const maxWin = custom ? paymentSettings.maxWinAmount : DEFAULT_PAYMENT_SETTINGS.maxWinAmount;
    const maxBet = custom ? paymentSettings.maxBetAmount : DEFAULT_PAYMENT_SETTINGS.maxBetAmount;
    return {
      customLimitsEnabled: custom,
      minDeposit: minDep,
      maxDeposit: maxDep,
      minWithdrawal: minWd,
      maxWithdrawal: maxWd,
      maxWinAmount: maxWin,
      maxBetAmount: maxBet,
      blackSystemEnabled: paymentSettings.blackSystemEnabled,
      blackSystemPct: paymentSettings.blackSystemPct || 30,
      predictorPublic: paymentSettings.predictorPublic,
      balancePauseThreshold: paymentSettings.balancePauseThreshold || 100_000_000,
    };
  }

  const blackSystemCredits = new Map<string, number>();
  const pendingBlackSystemReservations = new Map<
    string,
    { uid: string; amount: number; createdAt: number }
  >();
  try {
    if (fs.existsSync(BLACK_SYSTEM_STORE_PATH)) {
      const savedCredits = JSON.parse(
        fs.readFileSync(BLACK_SYSTEM_STORE_PATH, 'utf8'),
      ) as Record<string, number>;
      for (const [uidKey, val] of Object.entries(savedCredits || {})) {
        if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
          blackSystemCredits.set(uidKey, Math.round(val));
        }
      }
    }
  } catch {
    // ignore corrupt cache
  }

  function persistBlackSystemCredits() {
    try {
      const obj: Record<string, number> = {};
      for (const [k, v] of blackSystemCredits.entries()) obj[k] = v;
      fs.writeFileSync(BLACK_SYSTEM_STORE_PATH, JSON.stringify(obj));
    } catch {
      // non-fatal
    }
  }
  setInterval(tickCrash, 80);

  const app = express();
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    }),
  );

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, leagues: leagueRuntimes.size, engine: ENGINE_VERSION });
  });

  // Compact Sportsbook Overview with Weekly Date Filter & Week Schedule Metadata
  app.get('/api/sportsbook/overview', (req, res) => {
    tickLeagues();
    const sportFilter = typeof req.query.sport === 'string' ? req.query.sport : 'all';
    const dateFilter = typeof req.query.date === 'string' ? req.query.date : 'all';
    const now = Date.now();
    const todayIdx = getEatDayIndex(now);

    // Build 7-day weekly date bar metadata (Today / Leo through Day +6)
    const weekMap = new Map<
      string,
      {
        date: string;
        label: string;
        shortLabel: string;
        labelSw: string;
        shortLabelSw: string;
        matchCount: number;
        liveCount: number;
      }
    >();
    for (let offset = 0; offset < 7; offset++) {
      const dIdx = todayIdx + offset;
      const dateStr = getDateStrForDayIndex(dIdx);
      const { label, shortLabel, labelSw, shortLabelSw } = formatWeekDateLabel(dIdx, todayIdx);
      weekMap.set(dateStr, {
        date: dateStr,
        label,
        shortLabel,
        labelSw,
        shortLabelSw,
        matchCount: 0,
        liveCount: 0,
      });
    }

    const leagues = [...leagueRuntimes.values()].map((rt) => {
      let liveCount = 0;
      let upcomingCount = 0;
      for (const m of rt.matches.values()) {
        const w = weekMap.get(m.dateStr);
        if (w && (sportFilter === 'all' || m.sport === sportFilter)) {
          if (now < m.endsAt) {
            w.matchCount += 1;
          }
          if (now >= m.kickoffAt && now < m.endsAt) {
            w.liveCount += 1;
          }
        }
        if (dateFilter !== 'all' && m.dateStr !== dateFilter) continue;
        if (now >= m.kickoffAt && now < m.endsAt) liveCount++;
        else if (now < m.kickoffAt) upcomingCount++;
      }
      return {
        id: rt.league.id,
        sport: rt.league.sport,
        name: rt.league.name,
        shortName: rt.league.shortName,
        country: rt.league.country,
        tier: rt.league.tier,
        knockout: rt.league.knockout,
        teamCount: rt.league.teamCount,
        seasonNumber: rt.seasonNumber,
        currentRound: rt.currentRound,
        liveCount,
        upcomingCount,
      };
    });

    // Collect balanced matches across ALL 17 sports AND across ALL 7 upcoming days (Today + After Today)
    const featured: ReturnType<typeof serializeOverviewMatch>[] = [];
    const seenIds = new Set<string>();
    const pushMatch = (m: InternalMatch) => {
      if (seenIds.has(m.matchId)) return false;
      seenIds.add(m.matchId);
      featured.push(serializeOverviewMatch(m, now));
      return true;
    };

    const bySport = new Map<SportKey, LeagueRuntime[]>();
    for (const rt of leagueRuntimes.values()) {
      if (sportFilter !== 'all' && rt.league.sport !== sportFilter) continue;
      const list = bySport.get(rt.league.sport) ?? [];
      list.push(rt);
      bySport.set(rt.league.sport, list);
    }

    const collectForSport = (
      sportLeagues: LeagueRuntime[],
      sportQuota: number,
      perLeagueCap: { live: number; upPerDay: number; fin: number },
    ) => {
      let picked = 0;

      // 1. Live & finished matches (for Live & Results tabs)
      for (const rt of sportLeagues) {
        if (picked >= sportQuota) break;
        const allForDate = [...rt.matches.values()]
          .filter((m) => (dateFilter === 'all' ? m.dayIndex >= todayIdx : m.dateStr === dateFilter))
          .sort((a, b) => a.kickoffAt - b.kickoffAt);

        let livePicked = 0;
        let finPicked = 0;
        for (const m of allForDate) {
          if (picked >= sportQuota) break;
          if (now >= m.kickoffAt && now < m.endsAt) {
            if (livePicked < perLeagueCap.live && pushMatch(m)) {
              livePicked++;
              picked++;
            }
          } else if (now >= m.endsAt) {
            if (finPicked < perLeagueCap.fin && pushMatch(m)) {
              finPicked++;
              picked++;
            }
          }
        }
      }

      // 2. Upcoming matches distributed across EVERY day (Today + Tomorrow + +2..+6) so After Today matches always appear
      const dayOffsets = dateFilter === 'all' ? [0, 1, 2, 3, 4, 5, 6] : [0];
      for (const offset of dayOffsets) {
        if (picked >= sportQuota) break;
        const targetDate = dateFilter === 'all' ? getDateStrForDayIndex(todayIdx + offset) : dateFilter;
        for (const rt of sportLeagues) {
          if (picked >= sportQuota) break;
          const dayUpcoming = [...rt.matches.values()]
            .filter((m) => m.dateStr === targetDate && now < m.kickoffAt)
            .sort((a, b) => a.kickoffAt - b.kickoffAt);

          let upPickedForLeagueDay = 0;
          for (const m of dayUpcoming) {
            if (picked >= sportQuota || upPickedForLeagueDay >= perLeagueCap.upPerDay) break;
            if (pushMatch(m)) {
              upPickedForLeagueDay++;
              picked++;
            }
          }
        }
      }
    };

    if (sportFilter !== 'all') {
      const sportLeagues = bySport.get(sportFilter as SportKey) ?? [];
      collectForSport(sportLeagues, 220, {
        live: 8,
        upPerDay: dateFilter === 'all' ? 2 : 12,
        fin: 3,
      });
    } else {
      for (const [sp, sportLeagues] of bySport.entries()) {
        const quota = sp === 'football' ? 112 : sp === 'basketball' || sp === 'tennis' ? 35 : 14;
        const perLeagueCap = {
          live: 2,
          upPerDay: dateFilter === 'all' ? (sp === 'football' ? 1 : 1) : sp === 'football' ? 4 : 4,
          fin: 1,
        };
        collectForSport(sportLeagues, quota, perLeagueCap);
      }
    }

    res.json({
      leagues,
      weekDates: [...weekMap.values()],
      matches: featured,
      serverTime: now,
    });
  });

  // Single League Details + Standings + Schedule + Records
  app.get('/api/leagues/:leagueId', (req, res) => {
    tickLeagues();
    const rt = leagueRuntimes.get(req.params.leagueId);
    if (!rt) {
      res.status(404).json({ error: 'League not found' });
      return;
    }
    const dateFilter = typeof req.query.date === 'string' ? req.query.date : 'all';
    const now = Date.now();
    const matches = [...rt.matches.values()]
      .filter((m) => (dateFilter === 'all' ? true : m.dateStr === dateFilter))
      .sort((a, b) => {
        const rank = (m: InternalMatch) => (now >= m.kickoffAt && now < m.endsAt ? 0 : now < m.kickoffAt ? 1 : 2);
        return rank(a) - rank(b) || a.kickoffAt - b.kickoffAt;
      })
      .slice(0, 70)
      .map((m) => serializeOverviewMatch(m, now));

    res.json({
      league: {
        id: rt.league.id,
        sport: rt.league.sport,
        name: rt.league.name,
        country: rt.league.country,
        tier: rt.league.tier,
        knockout: rt.league.knockout,
        teamCount: rt.league.teamCount,
        seasonNumber: rt.seasonNumber,
        currentRound: rt.currentRound,
      },
      standings: getSortedStandings(rt),
      matches,
      serverTime: now,
    });
  });

  // Match Center (Full 113+ Markets + Live Minute-by-Minute + How It Went)
  app.get('/api/matches/:matchId', (req, res) => {
    tickLeagues();
    const now = Date.now();
    let m = allMatches.get(req.params.matchId);
    if (!m) {
      const parsed = req.params.matchId.match(/^(.+)_(\d{4}-\d{2}-\d{2})_s(\d+)_p(\d+)$/);
      const resolved = resolveOrReconstructMatch(req.params.matchId);
      if (parsed && resolved) {
        const [, leagueId, dateStr, slotStr, pairStr] = parsed;
        const leagueIdx = catalog.findIndex((l) => l.id === leagueId);
        const league = leagueIdx >= 0 ? catalog[leagueIdx] : null;
        if (league) {
          const utcMidnight = Date.UTC(
            Number(dateStr.slice(0, 4)),
            Number(dateStr.slice(5, 7)) - 1,
            Number(dateStr.slice(8, 10)),
            0,
            0,
            0,
          );
          const dayIndex = Math.round((utcMidnight - EPOCH_BASE_MS) / DAY_MS);
          const totalRoundsInSeason = Math.max(2, (league.teams.length - 1) * 2);
          const round = (Math.abs(dayIndex + leagueIdx) % totalRoundsInSeason) + 1;
          const pairings = getRoundPairings(league.teams, round);
          const pair = pairings[Number(pairStr)];
          if (pair) {
            const [home, away] = pair;
            const full = resolved.simResult;
            const quickInfo = buildQuickMarkets(league, home, away);
            const transient: InternalMatch = {
              matchId: req.params.matchId,
              leagueId: league.id,
              leagueName: league.name,
              country: league.country,
              sport: league.sport,
              seasonNumber: 1,
              round,
              dayIndex,
              slotIndex: Number(slotStr),
              dateStr,
              kickoffAt: resolved.endsAt - Math.max(60_000, Math.round(full.duration * 1000)),
              endsAt: resolved.endsAt,
              duration: full.duration,
              home,
              away,
              simInput: {
                sport: league.sport,
                knockout: league.knockout,
                secondsPerMinute: league.secondsPerMinute,
                config: league.config,
                home: toSimSide(home),
                away: toSimSide(away),
              },
              seed: '',
              seedHash: '',
              resultHash: '',
              simulated: true,
              homeScore: full.home,
              awayScore: full.away,
              winner: full.winner,
              periods: full.periods,
              quickMarkets: quickInfo.quickMarkets,
              marketsCount: quickInfo.marketsCount,
              standingsApplied: false,
            };
            simCache.set(transient.matchId, full);
            m = transient;
          }
        }
      }
    }
    if (!m) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    res.json({
      match: serializeFullMatch(m, now),
      serverTime: now,
    });
  });

  // Deterministic Bet Settlement (settles finished matches & reports live progress/odds for running legs)
  app.post('/api/bets/settle', (req, res) => {
    tickLeagues();
    const selections = Array.isArray(req.body?.selections) ? req.body.selections : [];
    const now = Date.now();
    const outcomes: Record<
      string,
      {
        finished: boolean;
        state?: 'won' | 'lost' | 'void';
        score?: string;
        matchStatus?: 'upcoming' | 'live' | 'finished' | 'suspended';
        liveScore?: string;
        clockLabel?: string;
        currentOdds?: number;
      }
    > = {};

    for (const sel of selections) {
      if (!sel || typeof sel.matchId !== 'string' || typeof sel.marketKey !== 'string' || typeof sel.selectionKey !== 'string') {
        continue;
      }
      const key = `${sel.matchId}::${sel.marketKey}::${sel.selectionKey}`;
      const m = allMatches.get(sel.matchId);
      if (m) {
        ensureMatchSimulated(m);
        const snap = getLiveScoreQuick(m, now);
        const liveScore = snap.status === 'upcoming' ? undefined : `${snap.homeScore}:${snap.awayScore}`;
        if (now < m.endsAt) {
          const mkts = getFullMarkets(m, now);
          const grp = mkts.find((g) => g.key === sel.marketKey);
          const out = grp?.outcomes.find((o) => o.key === sel.selectionKey);
          const isOvercome = snap.status === 'live' && (snap.progressPct >= 93 || !out);
          outcomes[key] = {
            finished: false,
            matchStatus: isOvercome ? 'suspended' : snap.status,
            liveScore,
            clockLabel: snap.clockLabel,
            currentOdds: out?.odds,
          };
        } else {
          const full = getFullSimResult(m);
          const state = settleMarketSelection(full, sel.marketKey, sel.selectionKey);
          outcomes[key] = {
            finished: true,
            state,
            score: `${m.homeScore}:${m.awayScore}`,
            matchStatus: 'finished',
            liveScore: `${m.homeScore}:${m.awayScore}`,
            clockLabel: 'FT',
          };
        }
        continue;
      }

      const resolved = resolveOrReconstructMatch(sel.matchId);
      if (!resolved) {
        outcomes[key] = { finished: false };
        continue;
      }
      if (now < resolved.endsAt) {
        outcomes[key] = { finished: false, matchStatus: 'upcoming', clockLabel: 'PRE' };
      } else {
        const state = settleMarketSelection(resolved.simResult, sel.marketKey, sel.selectionKey);
        outcomes[key] = {
          finished: true,
          state,
          score: `${resolved.homeScore}:${resolved.awayScore}`,
          matchStatus: 'finished',
          liveScore: `${resolved.homeScore}:${resolved.awayScore}`,
          clockLabel: 'FT',
        };
      }
    }
    res.json({ outcomes });
  });

  // Bypass & Re-Audit Settled Bets (re-evaluates every leg & payout using repaired settlement rules)
  app.post('/api/bets/audit-settled', async (req, res) => {
    const authUser = await verifyUserBearer(req.headers.authorization);
    if (!authUser.ok || !authUser.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    tickLeagues();

    const incomingBets = Array.isArray(req.body?.bets) ? req.body.bets.slice(0, 500) : [];
    const reqMaxWin = Number(req.body?.maxWinAmount);
    const defaultMaxWin = getEffectivePaymentLimits().maxWinAmount;
    const now = Date.now();

    const corrections: {
      betId: string;
      oldStatus: 'won' | 'lost' | 'void';
      newStatus: 'won' | 'lost' | 'void';
      oldPayout: number;
      newPayout: number;
      selections: Record<string, unknown>[];
    }[] = [];

    for (const bet of incomingBets) {
      if (!bet || typeof bet.id !== 'string' || !Array.isArray(bet.selections) || bet.selections.length === 0) {
        continue;
      }
      if (bet.status !== 'lost' && bet.status !== 'won' && bet.status !== 'void') {
        continue;
      }

      const betType: 'single' | 'express' | 'system' =
        bet.betType === 'express' || bet.betType === 'system' ? bet.betType : 'single';
      const stake = Math.max(0, Math.round(Number(bet.stake) || 0));
      const oldPayout = Math.max(0, Math.round(Number(bet.payout) || 0));
      const potentialPayout = Math.max(0, Math.round(Number(bet.potentialPayout) || 0));
      const effectiveMaxWin = Math.max(
        Number.isFinite(reqMaxWin) && reqMaxWin > 0 ? Math.round(reqMaxWin) : defaultMaxWin,
        potentialPayout,
        defaultMaxWin,
      );

      let legChanged = false;
      let allFinished = true;
      const updatedSelections = bet.selections.map((sel: Record<string, unknown>) => {
        const matchId = typeof sel.matchId === 'string' ? sel.matchId : '';
        const marketKey = typeof sel.marketKey === 'string' ? sel.marketKey : '';
        const selectionKey = typeof sel.selectionKey === 'string' ? sel.selectionKey : '';
        const sport = typeof sel.sport === 'string' ? sel.sport : 'football';
        const prevResult =
          sel.result === 'won' || sel.result === 'lost' || sel.result === 'void'
            ? sel.result
            : 'pending';
        const prevLiveScore = typeof sel.liveScore === 'string' ? sel.liveScore : undefined;

        let newResult: 'won' | 'lost' | 'void' | 'pending' = prevResult;
        let newLiveScore = prevLiveScore;

        const resolved = matchId ? resolveOrReconstructMatch(matchId) : null;
        if (resolved && (now >= resolved.endsAt || parseScoreString(prevLiveScore))) {
          newResult = settleMarketSelection(resolved.simResult, marketKey, selectionKey);
          newLiveScore = `${resolved.homeScore}:${resolved.awayScore}`;
        } else {
          const parsedScore = parseScoreString(prevLiveScore);
          if (parsedScore) {
            const scoreState = settleSelectionFromScore(
              sport,
              parsedScore[0],
              parsedScore[1],
              marketKey,
              selectionKey,
            );
            if (scoreState) {
              newResult = scoreState;
            }
          }
        }

        if (newResult === 'pending') {
          allFinished = false;
        }
        if (newResult !== prevResult || (newLiveScore && newLiveScore !== prevLiveScore)) {
          legChanged = true;
        }

        return {
          ...sel,
          result: newResult,
          matchStatus: 'finished',
          liveScore: newLiveScore ?? prevLiveScore,
          clockLabel: 'FT',
        };
      });

      if (!allFinished) continue;

      const evalSelections = updatedSelections.map((s: Record<string, unknown>) => ({
        odds: Number(s.odds) || 1,
        result: s.result as 'pending' | 'won' | 'lost' | 'void',
      }));
      const expected = evaluateBetOutcome(betType, stake, evalSelections, effectiveMaxWin);

      if (legChanged || expected.status !== bet.status || expected.payout !== oldPayout) {
        corrections.push({
          betId: bet.id,
          oldStatus: bet.status,
          newStatus: expected.status,
          oldPayout,
          newPayout: expected.payout,
          selections: updatedSelections,
        });
      }
    }

    res.json({ ok: true, scanned: incomingBets.length, corrections });
  });

  // Account-Only Match Proof Lookup (by exact Match ID)
  app.post('/api/verify-match', (req, res) => {
    const matchId = typeof req.body?.matchId === 'string' ? req.body.matchId.trim() : '';
    const m = allMatches.get(matchId);
    if (!m) {
      res.status(404).json({ error: 'Match ID not found. Check the exact Match ID from your bet history.' });
      return;
    }
    ensureMatchSimulated(m);
    const now = Date.now();
    if (now < m.endsAt) {
      res.status(400).json({
        error: 'Proof & seed for this Match ID unlock only after Full-Time.',
      });
      return;
    }
    const report = verifyCommitment({
      engine: ENGINE_VERSION,
      input: m.simInput,
      seed: m.seed,
      seedHash: m.seedHash,
      resultHash: m.resultHash,
    });
    res.json({
      matchId: m.matchId,
      matchLabel: `${m.home.name} vs ${m.away.name}`,
      leagueName: m.leagueName,
      sport: m.sport,
      dateStr: m.dateStr,
      kickoffAt: m.kickoffAt,
      score: `${m.homeScore} : ${m.awayScore}`,
      winner: m.winner,
      engineVersion: ENGINE_VERSION,
      seedHash: m.seedHash,
      resultHash: m.resultHash,
      seed: m.seed,
      report,
    });
  });

  // --- Booking Codes Series (Generate, Persist & One-Click Load) -----------
  interface StoredBookingCode {
    code: string;
    title: string;
    tag: string;
    selections: {
      matchId: string;
      leagueId: string;
      leagueName: string;
      sport: SportKey;
      matchLabel: string;
      marketKey: string;
      marketLabel: string;
      selectionKey: string;
      selectionLabel: string;
      odds: number;
    }[];
    createdAt: number;
  }

  const userBookingCodes = new Map<string, StoredBookingCode>();
  try {
    if (fs.existsSync(BOOKING_STORE_PATH)) {
      const saved = JSON.parse(fs.readFileSync(BOOKING_STORE_PATH, 'utf8')) as StoredBookingCode[];
      for (const item of saved) {
        if (item?.code) userBookingCodes.set(item.code, item);
      }
    }
  } catch {
    // ignore corrupt booking cache
  }

  function persistBookingCodes() {
    try {
      const arr = [...userBookingCodes.values()].slice(-300);
      fs.writeFileSync(BOOKING_STORE_PATH, JSON.stringify(arr));
    } catch {
      // non-fatal
    }
  }

  function refreshSelectionsWithCurrentOdds<
    T extends {
      matchId: string;
      leagueId?: string;
      leagueName?: string;
      sport?: SportKey;
      matchLabel?: string;
      marketKey: string;
      marketLabel?: string;
      selectionKey: string;
      selectionLabel?: string;
      odds: number;
    },
  >(rawSelections: T[], now = Date.now()): T[] {
    return rawSelections.map((s) => {
      const m = allMatches.get(s.matchId);
      if (!m || now >= m.endsAt) return s;
      const mkts = getFullMarkets(m, now);
      const grp = mkts.find((g) => g.key === s.marketKey);
      const out = grp?.outcomes.find((o) => o.key === s.selectionKey);
      if (!grp || !out) return s;
      return {
        ...s,
        odds: out.odds,
        marketLabel: grp.label,
        selectionLabel: out.label,
      };
    });
  }

  function buildCuratedBookingCodes(): StoredBookingCode[] {
    const now = Date.now();
    const upcomingFootball: InternalMatch[] = [];
    const upcomingMulti: InternalMatch[] = [];

    for (const m of allMatches.values()) {
      if (now < m.endsAt && m.quickMarkets.main) {
        if (m.sport === 'football') upcomingFootball.push(m);
        upcomingMulti.push(m);
      }
    }
    upcomingFootball.sort((a, b) => a.kickoffAt - b.kickoffAt);
    upcomingMulti.sort((a, b) => a.kickoffAt - b.kickoffAt);

    const pickOutcome = (
      group: MarketGroup | null,
      mode: 'fav' | 'draw' | 'over' | 'btts',
    ) => {
      if (!group || group.outcomes.length === 0) return null;
      if (mode === 'fav') return [...group.outcomes].sort((a, b) => a.odds - b.odds)[0];
      if (mode === 'draw') return group.outcomes.find((o) => o.key === 'X') ?? group.outcomes[0];
      if (mode === 'over') return group.outcomes.find((o) => o.key === 'over') ?? group.outcomes[0];
      return group.outcomes.find((o) => o.key === 'yes') ?? group.outcomes[0];
    };

    const makeSel = (m: InternalMatch, g: MarketGroup, o: { key: string; label: string; odds: number }) => ({
      matchId: m.matchId,
      leagueId: m.leagueId,
      leagueName: m.leagueName,
      sport: m.sport,
      matchLabel: `${m.home.name} vs ${m.away.name}`,
      marketKey: g.key,
      marketLabel: g.label,
      selectionKey: o.key,
      selectionLabel: o.label,
      odds: o.odds,
    });

    const blueprints: { code: string; title: string; tag: string; list: InternalMatch[]; count: number; mode: 'fav' | 'over' | 'btts' | 'draw' }[] = [
      { code: 'SAFE3', title: 'Top 3 Safe Favorites', tag: 'Low Risk · 3 Legs', list: upcomingFootball, count: 3, mode: 'fav' },
      { code: 'PAWA5X', title: '5-Leg Football Express (+10% Bonus)', tag: 'Win Bonus +10%', list: upcomingFootball.slice(2), count: 5, mode: 'fav' },
      { code: 'GOALS6', title: '6-Match Over Goals Special', tag: 'Goals Rush +15%', list: upcomingFootball.slice(4), count: 6, mode: 'over' },
      { code: 'GG8', title: '8-Leg Both Teams To Score', tag: 'BTTS +25% Bonus', list: upcomingFootball.slice(1), count: 8, mode: 'btts' },
      { code: 'MULTI10', title: '10-Sport Global Mix (+35% Bonus)', tag: 'All Sports +35%', list: upcomingMulti, count: 10, mode: 'fav' },
      { code: 'MEGA15', title: '15-Leg Mega Accumulator (+100% Bonus)', tag: 'Mega +100% Boost', list: upcomingFootball, count: 15, mode: 'fav' },
    ];

    const out: StoredBookingCode[] = [];
    for (const bp of blueprints) {
      const sels: StoredBookingCode['selections'] = [];
      for (const m of bp.list) {
        if (sels.length >= bp.count) break;
        const liveQ =
          now >= m.kickoffAt
            ? pickQuickMarkets(getFullMarkets(m, now))
            : m.quickMarkets;
        const g =
          bp.mode === 'over'
            ? liveQ.total
            : bp.mode === 'btts'
              ? liveQ.btts
              : liveQ.main;
        if (!g) continue;
        const o = pickOutcome(g, bp.mode);
        if (!o) continue;
        sels.push(makeSel(m, g, o));
      }
      if (sels.length > 0) {
        out.push({
          code: bp.code,
          title: bp.title,
          tag: bp.tag,
          selections: sels,
          createdAt: now,
        });
      }
    }
    return out;
  }

  app.get('/api/booking-codes', (_req, res) => {
    tickLeagues();
    res.json({ codes: buildCuratedBookingCodes() });
  });

  app.get('/api/booking-codes/:code', (req, res) => {
    tickLeagues();
    const now = Date.now();
    const cleanCode = req.params.code.trim().toUpperCase();
    const userSaved = userBookingCodes.get(cleanCode);
    if (userSaved) {
      res.json({
        booking: {
          ...userSaved,
          selections: refreshSelectionsWithCurrentOdds(userSaved.selections, now),
        },
      });
      return;
    }
    const curated = buildCuratedBookingCodes().find((c) => c.code === cleanCode);
    if (!curated) {
      res.status(404).json({ error: `Booking code "${cleanCode}" not found or expired.` });
      return;
    }
    res.json({
      booking: {
        ...curated,
        selections: refreshSelectionsWithCurrentOdds(curated.selections, now),
      },
    });
  });

  app.post('/api/booking-codes', (req, res) => {
    tickLeagues();
    const rawSelections = Array.isArray(req.body?.selections) ? req.body.selections : [];
    if (rawSelections.length === 0 || rawSelections.length > 60) {
      res.status(400).json({ error: 'Select 1 to 60 outcomes to create a booking code.' });
      return;
    }
    const normalized: StoredBookingCode['selections'] = rawSelections.map((s: Record<string, unknown>) => ({
      matchId: String(s?.matchId ?? ''),
      leagueId: String(s?.leagueId ?? ''),
      leagueName: String(s?.leagueName ?? ''),
      sport: (s?.sport ?? 'football') as SportKey,
      matchLabel: String(s?.matchLabel ?? ''),
      marketKey: String(s?.marketKey ?? ''),
      marketLabel: String(s?.marketLabel ?? ''),
      selectionKey: String(s?.selectionKey ?? ''),
      selectionLabel: String(s?.selectionLabel ?? ''),
      odds: Number(s?.odds) || 1,
    }));
    const refreshed = refreshSelectionsWithCurrentOdds(normalized, Date.now());
    const code = `VB${randomBytes(3).toString('hex').toUpperCase()}`;
    const entry: StoredBookingCode = {
      code,
      title: `Custom ${refreshed.length}-Leg Ticket`,
      tag: 'Shared Ticket',
      selections: refreshed,
      createdAt: Date.now(),
    };
    if (userBookingCodes.size > 500) {
      const oldest = userBookingCodes.keys().next().value;
      if (oldest) userBookingCodes.delete(oldest);
    }
    userBookingCodes.set(code, entry);
    persistBookingCodes();
    res.json({ booking: entry });
  });

  app.post('/api/betslip/refresh-odds', (req, res) => {
    tickLeagues();
    const raw = Array.isArray(req.body?.selections) ? req.body.selections.slice(0, 60) : [];
    res.json({ selections: refreshSelectionsWithCurrentOdds(raw, Date.now()) });
  });

  // Strictly Read-Only Admin Match Inspector (Pre-Match Across Whole Week + Live + Post-Match)
  app.get('/api/admin/matches', async (req, res) => {
    const authCheck = await verifyAdminBearer(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(403).json({ error: 'Admin authentication required.' });
      return;
    }
    tickLeagues();
    const sportFilter = typeof req.query.sport === 'string' ? req.query.sport : 'all';
    const dateFilter = typeof req.query.date === 'string' ? req.query.date : 'all';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
    const limit = Math.min(250, Math.max(10, Number(req.query.limit ?? 140)));
    const now = Date.now();
    const candidates: InternalMatch[] = [];

    for (const m of allMatches.values()) {
      if (sportFilter !== 'all' && m.sport !== sportFilter) continue;
      if (dateFilter !== 'all' && m.dateStr !== dateFilter) continue;
      const quickStatus = now < m.kickoffAt ? 'upcoming' : now >= m.endsAt ? 'finished' : 'live';
      if (statusFilter !== 'all' && quickStatus !== statusFilter) continue;
      candidates.push(m);
    }

    candidates.sort((a, b) => {
      const stA = now < a.kickoffAt ? 0 : now < a.endsAt ? 1 : 2;
      const stB = now < b.kickoffAt ? 0 : now < b.endsAt ? 1 : 2;
      return stA - stB || a.kickoffAt - b.kickoffAt;
    });

    const sliced = candidates.slice(0, limit).map((m) => {
      ensureMatchSimulated(m);
      const full = getFullSimResult(m);
      const snap = getLiveScoreQuick(m, now);
      const redEvents = full.events.filter((e) => e.t === 'red');
      const yellowEvents = full.events.filter((e) => e.t === 'yellow');
      return {
        matchId: m.matchId,
        leagueId: m.leagueId,
        leagueName: m.leagueName,
        country: m.country,
        sport: m.sport,
        round: m.round,
        dateStr: m.dateStr,
        status: snap.status,
        clockLabel: snap.clockLabel,
        kickoffAt: m.kickoffAt,
        endsAt: m.endsAt,
        homeName: m.home.name,
        awayName: m.away.name,
        home: {
          id: m.home.id,
          name: m.home.name,
          shortName: m.home.shortName,
          colors: m.home.colors,
          rating: m.home.rating,
          formation: m.home.formation ?? null,
        },
        away: {
          id: m.away.id,
          name: m.away.name,
          shortName: m.away.shortName,
          colors: m.away.colors,
          rating: m.away.rating,
          formation: m.away.formation ?? null,
        },
        committedHomeScore: m.homeScore,
        committedAwayScore: m.awayScore,
        committedWinner: m.winner,
        periods: m.periods,
        homeRedCards: redEvents.filter((e) => e.side === 'home').length,
        awayRedCards: redEvents.filter((e) => e.side === 'away').length,
        homeYellowCards: yellowEvents.filter((e) => e.side === 'home').length,
        awayYellowCards: yellowEvents.filter((e) => e.side === 'away').length,
        seedHash: m.seedHash,
        resultHash: m.resultHash,
        readOnly: true,
      };
    });

    res.json({
      matches: sliced,
      totalCount: candidates.length,
      readOnlyNotice: 'Match commitments are cryptographically locked at generation and cannot be altered.',
    });
  });

  app.get('/api/admin/matches/:matchId', async (req, res) => {
    const authCheck = await verifyAdminBearer(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(403).json({ error: 'Admin authentication required.' });
      return;
    }
    tickLeagues();
    const m = allMatches.get(req.params.matchId);
    if (!m) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    ensureMatchSimulated(m);
    const full = getFullSimResult(m);
    const now = Date.now();
    const snap = getLiveScoreQuick(m, now);
    const redCards = full.events
      .filter((e) => e.t === 'red')
      .map((e) => ({
        clock: e.c,
        side: e.side || 'home',
        teamName: e.side === 'away' ? m.away.name : m.home.name,
        reason: e.v === 'second_yellow' ? '2nd Yellow Card' : 'Straight Red Card',
      }));
    const yellowCards = full.events
      .filter((e) => e.t === 'yellow')
      .map((e) => ({
        clock: e.c,
        side: e.side || 'home',
        teamName: e.side === 'away' ? m.away.name : m.home.name,
      }));

    res.json({
      match: {
        matchId: m.matchId,
        leagueId: m.leagueId,
        leagueName: m.leagueName,
        country: m.country,
        sport: m.sport,
        round: m.round,
        dateStr: m.dateStr,
        status: snap.status,
        clockLabel: snap.clockLabel,
        kickoffAt: m.kickoffAt,
        endsAt: m.endsAt,
        home: {
          id: m.home.id,
          name: m.home.name,
          shortName: m.home.shortName,
          colors: m.home.colors,
          rating: m.home.rating,
          formation: m.home.formation ?? null,
        },
        away: {
          id: m.away.id,
          name: m.away.name,
          shortName: m.away.shortName,
          colors: m.away.colors,
          rating: m.away.rating,
          formation: m.away.formation ?? null,
        },
        committedHomeScore: m.homeScore,
        committedAwayScore: m.awayScore,
        committedWinner: m.winner,
        periods: m.periods,
        stats: full.stats,
        events: full.events,
        redCards,
        yellowCards,
        seedHash: m.seedHash,
        resultHash: m.resultHash,
        readOnly: true,
      },
    });
  });

  // Aviator Crash Casino Endpoints (Dual Bet 1 & Bet 2 + Live Round Stats)
  app.get('/api/crash/state', (_req, res) => {
    tickCrash();
    const now = Date.now();
    const elapsed = now - crashState.phaseStartedAt;
    const countdownMs = crashState.phase === 'betting' ? Math.max(0, BETTING_DURATION_MS - elapsed) : 0;

    const betsList = [...crashState.bets.values()];
    let cashedOutCount = 0;
    let totalWagered = 0;
    let totalWon = 0;
    for (const b of betsList) {
      totalWagered += b.stake;
      if (b.cashedOutAt && b.payout) {
        cashedOutCount += 1;
        totalWon += b.payout;
      }
    }

    // Sort human player bets + highest payouts first
    betsList.sort((a, b) => {
      if (!a.isBot && b.isBot) return -1;
      if (a.isBot && !b.isBot) return 1;
      return (b.payout ?? 0) - (a.payout ?? 0) || b.stake - a.stake;
    });

    res.json({
      roundId: crashState.roundId,
      phase: crashState.phase,
      seedHash: crashState.seedHash,
      countdownMs,
      elapsedMs: elapsed,
      currentMultiplier: crashState.currentMultiplier,
      crashPoint: crashState.phase === 'crashed' ? crashState.crashPoint : undefined,
      revealedSeed: crashState.phase === 'crashed' ? crashState.seed : undefined,
      bets: betsList,
      previousRound: crashState.previousRound,
      topWins: crashState.topWins,
      stats: {
        totalBets: betsList.length,
        cashedOutCount,
        activeCount: betsList.length - cashedOutCount,
        totalWagered,
        totalWon,
      },
      history: crashState.history,
    });
  });

  app.post('/api/crash/bet', (req, res) => {
    tickCrash();
    if (crashState.phase !== 'betting') {
      res.status(409).json({ error: 'Betting window closed for this round.' });
      return;
    }
    const { betId, userName, stake, autoCashout, slot } = req.body ?? {};
    const maxBet = getEffectivePaymentLimits().maxBetAmount;
    if (typeof betId !== 'string' || typeof stake !== 'number' || stake < 100 || stake > maxBet) {
      res.status(400).json({ error: `Dau lazima liwe kati ya TSh 100 na TSh ${maxBet.toLocaleString()}.` });
      return;
    }
    crashState.bets.set(betId, {
      betId,
      userName: typeof userName === 'string' && userName.trim() ? userName.slice(0, 24) : 'Player',
      stake,
      slot: slot === 2 ? 2 : 1,
      isBot: false,
      autoCashout: typeof autoCashout === 'number' && autoCashout >= 1.05 ? autoCashout : undefined,
    });
    res.json({ ok: true, roundId: crashState.roundId, seedHash: crashState.seedHash });
  });

  app.post('/api/crash/cashout', (req, res) => {
    tickCrash();
    const { betId } = req.body ?? {};
    const bet = typeof betId === 'string' ? crashState.bets.get(betId) : undefined;
    if (!bet) {
      res.status(404).json({ error: 'Active bet not found in current round.' });
      return;
    }
    if (bet.cashedOutAt) {
      res.json({ ok: true, multiplier: bet.cashedOutAt, payout: bet.payout });
      return;
    }
    if (crashState.phase !== 'flying' || crashState.currentMultiplier >= crashState.crashPoint) {
      res.status(409).json({ error: 'Plane already flew away.' });
      return;
    }
    const mult = crashState.currentMultiplier;
    bet.cashedOutAt = mult;
    bet.payout = Math.min(getEffectivePaymentLimits().maxWinAmount, Math.round(bet.stake * mult));
    res.json({ ok: true, multiplier: mult, payout: bet.payout });
  });

  app.post('/api/crash/verify', (req, res) => {
    const seed = typeof req.body?.seed === 'string' ? req.body.seed.trim() : '';
    const expectedHash = typeof req.body?.seedHash === 'string' ? req.body.seedHash.trim() : '';
    if (!seed) {
      res.status(400).json({ error: 'Seed is required.' });
      return;
    }
    const computedHash = sha256(seed);
    const computedCrashPoint = computeCrashPointFromSeed(seed);
    res.json({
      computedHash,
      hashMatches: expectedHash ? computedHash === expectedHash : true,
      computedCrashPoint,
    });
  });

  // --- Shared Deterministic Casino Seed Queue (Predictor <-> Live Game Sync) ---
  interface QueuedCasinoSeed {
    predictionId: string;
    gameId: string;
    seed: string;
    seedHash: string;
    params: Record<string, unknown>;
    createdAt: number;
  }
  const nextCasinoSeeds = new Map<string, QueuedCasinoSeed>();

  function normalizeCasinoGameId(raw: string): string {
    const clean = raw.trim().toLowerCase();
    if (clean === 'heads-tails' || clean === 'coin-flip') return 'coinflip';
    if (clean === 'crash') return 'aviator';
    return clean;
  }

  function seedUInt(seed: string, counter: number): number {
    const h = createHash('sha256').update(`${seed}:u:${counter}`).digest();
    return h.readUInt32BE(0);
  }

  function seedFloat(seed: string, counter: number): number {
    return seedUInt(seed, counter) / 0x1_0000_0000;
  }

  function peekOrCreateCasinoSeed(
    rawGameId: string,
    params: Record<string, unknown> = {},
    forceNew = false,
  ): QueuedCasinoSeed {
    const gameId = normalizeCasinoGameId(rawGameId);
    const existing = nextCasinoSeeds.get(gameId);
    if (existing && !forceNew) {
      if (Object.keys(params).length > 0) {
        existing.params = { ...existing.params, ...params };
      }
      return existing;
    }
    const seed = randomBytes(32).toString('hex');
    const entry: QueuedCasinoSeed = {
      predictionId: `pred_${gameId}_${Date.now()}_${randomBytes(3).toString('hex')}`,
      gameId,
      seed,
      seedHash: sha256(seed),
      params,
      createdAt: Date.now(),
    };
    nextCasinoSeeds.set(gameId, entry);
    return entry;
  }

  function consumeCasinoSeed(rawGameId: string): { seed: string; seedHash: string; params: Record<string, unknown> } {
    const gameId = normalizeCasinoGameId(rawGameId);
    const queued = nextCasinoSeeds.get(gameId);
    if (queued) {
      nextCasinoSeeds.delete(gameId);
      return { seed: queued.seed, seedHash: queued.seedHash, params: queued.params };
    }
    const seed = randomBytes(32).toString('hex');
    return { seed, seedHash: sha256(seed), params: {} };
  }

  // Provably Fair Heads & Tails Coin Flip Casino Endpoint
  app.post('/api/casino/coinflip', (req, res) => {
    const { choice, stake } = req.body ?? {};
    const maxBet = getEffectivePaymentLimits().maxBetAmount;
    if ((choice !== 'heads' && choice !== 'tails') || typeof stake !== 'number' || stake < 100 || stake > maxBet) {
      res.status(400).json({ error: `Chagua Heads au Tails na dau 100 - ${maxBet.toLocaleString()} TZS.` });
      return;
    }
    const { seed, seedHash } = consumeCasinoSeed('coinflip');
    const rollByte = parseInt(seedHash.slice(0, 8), 16);
    const outcome: 'heads' | 'tails' = rollByte % 2 === 0 ? 'heads' : 'tails';
    const multiplier = 1.96;
    const won = outcome === choice;
    const payout = won
      ? Math.min(getEffectivePaymentLimits().maxWinAmount, Math.round(stake * multiplier))
      : 0;

    res.json({
      choice,
      outcome,
      won,
      multiplier,
      payout,
      seed,
      seedHash,
    });
  });

  app.post('/api/casino/coinflip/verify', (req, res) => {
    const seed = typeof req.body?.seed === 'string' ? req.body.seed.trim() : '';
    const expectedHash = typeof req.body?.seedHash === 'string' ? req.body.seedHash.trim() : '';
    if (!seed) {
      res.status(400).json({ error: 'Seed is required.' });
      return;
    }
    const computedHash = sha256(seed);
    const outcome: 'heads' | 'tails' = parseInt(computedHash.slice(0, 8), 16) % 2 === 0 ? 'heads' : 'tails';
    res.json({
      computedHash,
      hashMatches: expectedHash ? computedHash === expectedHash : true,
      outcome,
    });
  });

  // --- Multi-Game Casino Server RNG Engines (Slots, Wheel, Mines, Dice, Instant Flights) ---
  interface MinesSession {
    id: string;
    stake: number;
    minesCount: number;
    mineSet: Set<number>;
    revealed: number[];
    active: boolean;
    createdAt: number;
  }
  const minesSessions = new Map<string, MinesSession>();

  function computeMinesMultiplier(minesCount: number, revealedSafe: number): number {
    if (revealedSafe <= 0) return 1.0;
    let mult = 0.97;
    for (let i = 0; i < revealedSafe; i++) {
      mult *= (25 - i) / Math.max(1, 25 - minesCount - i);
    }
    return Math.min(250, Math.round(mult * 100) / 100);
  }

  function buildMinesBoardFromSeed(seed: string, minesCount: number): { mineSet: Set<number>; minePositions: number[]; safeTiles: number[] } {
    const indices = Array.from({ length: 25 }, (_, i) => i);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = seedUInt(seed, 10 + i) % (i + 1);
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    const minePositions = indices.slice(0, minesCount).sort((a, b) => a - b);
    const safeTiles = indices.slice(minesCount).sort((a, b) => a - b);
    return { mineSet: new Set(minePositions), minePositions, safeTiles };
  }

  app.post('/api/casino/mines/start', (req, res) => {
    const stake = Math.round(Number(req.body?.stake) || 0);
    const minesCount = Math.min(12, Math.max(1, Math.round(Number(req.body?.minesCount) || 3)));
    const maxBet = getEffectivePaymentLimits().maxBetAmount;
    if (stake < 100 || stake > maxBet) {
      res.status(400).json({ error: `Dau lazima liwe kati ya 100 na ${maxBet.toLocaleString()} TZS.` });
      return;
    }
    const { seed } = consumeCasinoSeed('mines');
    const { mineSet } = buildMinesBoardFromSeed(seed, minesCount);
    const id = `ms_${Date.now()}_${randomBytes(4).toString('hex')}`;
    if (minesSessions.size > 300) {
      const oldest = minesSessions.keys().next().value;
      if (oldest) minesSessions.delete(oldest);
    }
    minesSessions.set(id, {
      id,
      stake,
      minesCount,
      mineSet,
      revealed: [],
      active: true,
      createdAt: Date.now(),
    });
    res.json({ sessionId: id, minesCount, stake });
  });

  app.post('/api/casino/mines/reveal', (req, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
    const tileIndex = Math.round(Number(req.body?.tileIndex));
    const session = minesSessions.get(sessionId);
    if (!session || !session.active || tileIndex < 0 || tileIndex >= 25) {
      res.status(400).json({ error: 'Invalid or finished Mines round.' });
      return;
    }
    if (session.revealed.includes(tileIndex)) {
      res.status(400).json({ error: 'Tile already opened.' });
      return;
    }
    if (session.mineSet.has(tileIndex)) {
      session.active = false;
      res.json({
        isMine: true,
        multiplier: 0,
        payout: 0,
        revealedSafe: session.revealed.length,
        minesPositions: [...session.mineSet],
      });
      return;
    }
    session.revealed.push(tileIndex);
    const mult = computeMinesMultiplier(session.minesCount, session.revealed.length);
    const currentPayout = Math.round(session.stake * mult);
    const autoWin = session.revealed.length >= 25 - session.minesCount;
    if (autoWin) session.active = false;
    res.json({
      isMine: false,
      multiplier: mult,
      payout: currentPayout,
      revealedSafe: session.revealed.length,
      clearedAll: autoWin,
      minesPositions: autoWin ? [...session.mineSet] : undefined,
    });
  });

  app.post('/api/casino/mines/cashout', (req, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
    const session = minesSessions.get(sessionId);
    if (!session || !session.active || session.revealed.length === 0) {
      res.status(400).json({ error: 'Open at least 1 safe tile before cashing out.' });
      return;
    }
    session.active = false;
    const mult = computeMinesMultiplier(session.minesCount, session.revealed.length);
    const payout = Math.round(session.stake * mult);
    res.json({
      multiplier: mult,
      payout,
      minesPositions: [...session.mineSet],
    });
  });

  const SLOT_SYMBOLS = ['777', 'BAR', 'BELL', 'GOLD', 'STAR', 'PLUM'] as const;
  const SLOT_WEIGHTS = [5, 10, 14, 18, 25, 28]; // weighted distribution
  const SLOT_PAYOUTS: Record<string, number> = {
    '777': 25,
    BAR: 10,
    BELL: 6,
    GOLD: 4,
    STAR: 3,
    PLUM: 2,
  };

  function pickWeightedSlotSymbol(): string {
    const roll = randomBytes(4).readUInt32BE(0) % 100;
    let acc = 0;
    for (let i = 0; i < SLOT_SYMBOLS.length; i++) {
      acc += SLOT_WEIGHTS[i];
      if (roll < acc) return SLOT_SYMBOLS[i];
    }
    return 'PLUM';
  }

  const WHEEL_SEGMENTS = [
    { label: '0x', mult: 0 },
    { label: '1.5x', mult: 1.5 },
    { label: '0x', mult: 0 },
    { label: '2x', mult: 2 },
    { label: '0.5x', mult: 0.5 },
    { label: '5x', mult: 5 },
    { label: '0x', mult: 0 },
    { label: '1.5x', mult: 1.5 },
    { label: '10x', mult: 10 },
    { label: '0x', mult: 0 },
    { label: '20x', mult: 20 },
    { label: '40x', mult: 40 },
  ];
  const WHEEL_WEIGHTS = [18, 16, 16, 14, 14, 8, 5, 4, 2.5, 1.5, 0.7, 0.3];

  // --- 12 Additional Distinct Casino Engines (Instant + Stateful Tables/Ladders) ---
  const ROULETTE_RED_NUMS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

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

  const SCRATCH_SYMBOLS = ['CROWN', 'DIAMOND', 'COIN', 'CLOVER', 'STAR', 'RING'] as const;
  const SCRATCH_MULTS: Record<string, number> = {
    CROWN: 50,
    DIAMOND: 15,
    COIN: 5,
    CLOVER: 2,
    STAR: 1.5,
    RING: 1.2,
  };

  interface CardItem {
    rank: number; // 1 (A) .. 13 (K)
    suit: 'S' | 'H' | 'D' | 'C';
    label: string;
  }

  function createShuffledDeck(): CardItem[] {
    const suits: ('S' | 'H' | 'D' | 'C')[] = ['S', 'H', 'D', 'C'];
    const labels = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    const deck: CardItem[] = [];
    for (const s of suits) {
      for (let r = 1; r <= 13; r++) {
        deck.push({ rank: r, suit: s, label: labels[r] });
      }
    }
    for (let i = deck.length - 1; i > 0; i--) {
      const j = randomBytes(4).readUInt32BE(0) % (i + 1);
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  function bjHandScore(cards: CardItem[]): { total: number; isSoft: boolean } {
    let total = 0;
    let aces = 0;
    for (const c of cards) {
      if (c.rank === 1) {
        total += 11;
        aces += 1;
      } else if (c.rank >= 10) {
        total += 10;
      } else {
        total += c.rank;
      }
    }
    while (total > 21 && aces > 0) {
      total -= 10;
      aces -= 1;
    }
    return { total, isSoft: aces > 0 };
  }

  function baccaratCardVal(c: CardItem): number {
    return c.rank >= 10 ? 0 : c.rank;
  }

  function evaluateVideoPokerHand(hand: CardItem[]): {
    handName: string;
    multiplier: number;
    winningIndices: number[];
  } {
    const counts = new Map<number, number[]>();
    hand.forEach((c, idx) => {
      const arr = counts.get(c.rank) ?? [];
      arr.push(idx);
      counts.set(c.rank, arr);
    });
    const isFlush = hand.every((c) => c.suit === hand[0].suit);
    const ranksAsc = hand.map((c) => c.rank).sort((a, b) => a - b);
    const uniqueRanks = [...new Set(ranksAsc)];
    let isStraight = false;
    let isRoyal = false;
    if (uniqueRanks.length === 5) {
      if (uniqueRanks[4] - uniqueRanks[0] === 4) {
        isStraight = true;
      } else if (
        uniqueRanks[0] === 1 &&
        uniqueRanks[1] === 10 &&
        uniqueRanks[2] === 11 &&
        uniqueRanks[3] === 12 &&
        uniqueRanks[4] === 13
      ) {
        isStraight = true;
        isRoyal = true;
      }
    }

    if (isFlush && isRoyal) {
      return { handName: 'Royal Flush', multiplier: 250, winningIndices: [0, 1, 2, 3, 4] };
    }
    if (isFlush && isStraight) {
      return { handName: 'Straight Flush', multiplier: 50, winningIndices: [0, 1, 2, 3, 4] };
    }
    const entries = [...counts.entries()].sort((a, b) => b[1].length - a[1].length);
    if (entries[0][1].length === 4) {
      return { handName: 'Four of a Kind', multiplier: 25, winningIndices: entries[0][1] };
    }
    if (entries[0][1].length === 3 && entries[1]?.[1].length === 2) {
      return { handName: 'Full House', multiplier: 9, winningIndices: [0, 1, 2, 3, 4] };
    }
    if (isFlush) {
      return { handName: 'Flush', multiplier: 6, winningIndices: [0, 1, 2, 3, 4] };
    }
    if (isStraight) {
      return { handName: 'Straight', multiplier: 4, winningIndices: [0, 1, 2, 3, 4] };
    }
    if (entries[0][1].length === 3) {
      return { handName: 'Three of a Kind', multiplier: 3, winningIndices: entries[0][1] };
    }
    if (entries[0][1].length === 2 && entries[1]?.[1].length === 2) {
      return {
        handName: 'Two Pair',
        multiplier: 2,
        winningIndices: [...entries[0][1], ...entries[1][1]],
      };
    }
    if (entries[0][1].length === 2) {
      const r = entries[0][0];
      if (r === 1 || r >= 11) {
        return { handName: 'Jacks or Better', multiplier: 1, winningIndices: entries[0][1] };
      }
    }
    return { handName: 'High Card', multiplier: 0, winningIndices: [] };
  }

  function createShuffledDeckFromSeed(seed: string): CardItem[] {
    const suits: ('S' | 'H' | 'D' | 'C')[] = ['S', 'H', 'D', 'C'];
    const labels = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    const deck: CardItem[] = [];
    for (const s of suits) {
      for (let r = 1; r <= 13; r++) {
        deck.push({ rank: r, suit: s, label: labels[r] });
      }
    }
    for (let i = deck.length - 1; i > 0; i--) {
      const j = seedUInt(seed, 50 + i) % (i + 1);
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  function pickWeightedSlotSymbolFromSeed(seed: string, counter: number): string {
    const roll = seedUInt(seed, counter) % 100;
    let acc = 0;
    for (let i = 0; i < SLOT_SYMBOLS.length; i++) {
      acc += SLOT_WEIGHTS[i];
      if (roll < acc) return SLOT_SYMBOLS[i];
    }
    return 'PLUM';
  }

  function runInstantCasinoRound(
    rawGameId: string,
    seed: string,
    stake: number,
    params: Record<string, unknown>,
  ): { status: number; body: Record<string, unknown> } {
    const gameId = normalizeCasinoGameId(rawGameId);
    const seedHash = sha256(seed);

    if (gameId === 'slot777') {
      const reels: string[][] = [
        [
          pickWeightedSlotSymbolFromSeed(seed, 0),
          pickWeightedSlotSymbolFromSeed(seed, 1),
          pickWeightedSlotSymbolFromSeed(seed, 2),
        ],
        [
          pickWeightedSlotSymbolFromSeed(seed, 3),
          pickWeightedSlotSymbolFromSeed(seed, 4),
          pickWeightedSlotSymbolFromSeed(seed, 5),
        ],
        [
          pickWeightedSlotSymbolFromSeed(seed, 6),
          pickWeightedSlotSymbolFromSeed(seed, 7),
          pickWeightedSlotSymbolFromSeed(seed, 8),
        ],
      ];
      const lines: number[][] = [
        [0, 1, 2],
        [3, 4, 5],
        [6, 7, 8],
        [0, 4, 8],
        [2, 4, 6],
      ];
      const flat = reels.flat();
      let totalMult = 0;
      const winLines: number[] = [];
      lines.forEach((line, idx) => {
        const [a, b, c] = line;
        if (flat[a] === flat[b] && flat[b] === flat[c]) {
          winLines.push(idx);
          totalMult += SLOT_PAYOUTS[flat[a]] ?? 2;
        }
      });
      if (winLines.length === 0 && reels[1].filter((s) => s === '777').length === 2) {
        totalMult = 1.5;
        winLines.push(1);
      }
      const payout = Math.round(stake * totalMult);
      return {
        status: 200,
        body: { gameId, seedHash, reels, winLines, multiplier: totalMult, won: payout > 0, payout },
      };
    }

    if (gameId === 'wheel') {
      const r = seedFloat(seed, 0) * 100;
      let acc = 0;
      let segIdx = 0;
      for (let i = 0; i < WHEEL_WEIGHTS.length; i++) {
        acc += WHEEL_WEIGHTS[i];
        if (r <= acc) {
          segIdx = i;
          break;
        }
      }
      const seg = WHEEL_SEGMENTS[segIdx];
      const payout = Math.round(stake * seg.mult);
      return {
        status: 200,
        body: { gameId, seedHash, segmentIndex: segIdx, label: seg.label, multiplier: seg.mult, won: payout > 0, payout },
      };
    }

    if (gameId === 'dice') {
      const target = Math.min(95, Math.max(5, Math.round(Number(params?.target) || 50)));
      const direction: 'over' | 'under' = params?.direction === 'under' ? 'under' : 'over';
      const roll = Math.round(seedFloat(seed, 0) * 10000) / 100;
      const winChance = direction === 'over' ? 100 - target : target;
      const mult = Math.round((97 / Math.max(2, winChance)) * 100) / 100;
      const won = direction === 'over' ? roll > target : roll < target;
      const payout = won ? Math.round(stake * mult) : 0;
      return {
        status: 200,
        body: {
          gameId,
          seedHash,
          roll,
          target,
          direction,
          recommendedDirection: roll >= 50 ? 'over' : 'under',
          multiplier: won ? mult : 0,
          offerMultiplier: mult,
          won,
          payout,
        },
      };
    }

    if (['jetx', 'air-ace', 'navigator', 'fury-flight'].includes(gameId)) {
      const targetMult = Math.min(1000, Math.max(1.05, Number(params?.targetMultiplier) || 2.0));
      const hInt = parseInt(sha256(`${seed}:flight`).slice(0, 13), 16);
      const r = hInt / 0x10000000000000;
      const rawCrash = hInt % 50 === 0 ? 1.0 : Math.floor(97 / Math.max(0.000001, 1 - r)) / 100;
      const maxCap = gameId === 'jetx' ? 1_000_000 : 10_000;
      const crashPoint = Math.min(maxCap, Math.max(1.0, rawCrash));
      const won = crashPoint >= targetMult;
      const payout = won ? Math.round(stake * targetMult) : 0;
      return {
        status: 200,
        body: {
          gameId,
          seedHash,
          crashPoint,
          safeCashoutTarget: Math.max(1.01, Math.round(Math.min(crashPoint * 0.85, crashPoint - 0.05) * 100) / 100),
          targetMultiplier: targetMult,
          multiplier: won ? targetMult : 0,
          won,
          payout,
        },
      };
    }

    if (gameId === 'roulette') {
      const rawBets = Array.isArray(params?.bets) ? params.bets : [{ type: 'red', amount: stake }];
      if (rawBets.length === 0) {
        return { status: 400, body: { error: 'Place at least one chip on the roulette table.' } };
      }
      const pocket = seedUInt(seed, 0) % 37;
      const color: 'green' | 'red' | 'black' =
        pocket === 0 ? 'green' : ROULETTE_RED_NUMS.has(pocket) ? 'red' : 'black';
      let payout = 0;
      let sumCheck = 0;
      for (const b of rawBets) {
        const amt = Math.round(Number((b as Record<string, unknown>)?.amount) || 0);
        if (amt <= 0) continue;
        sumCheck += amt;
        const type = String((b as Record<string, unknown>)?.type || '');
        if (type === 'straight' && Number((b as Record<string, unknown>)?.value) === pocket) payout += amt * 36;
        else if (type === 'red' && color === 'red') payout += amt * 2;
        else if (type === 'black' && color === 'black') payout += amt * 2;
        else if (type === 'even' && pocket > 0 && pocket % 2 === 0) payout += amt * 2;
        else if (type === 'odd' && pocket % 2 === 1) payout += amt * 2;
        else if (type === 'low' && pocket >= 1 && pocket <= 18) payout += amt * 2;
        else if (type === 'high' && pocket >= 19 && pocket <= 36) payout += amt * 2;
        else if (type === 'dozen1' && pocket >= 1 && pocket <= 12) payout += amt * 3;
        else if (type === 'dozen2' && pocket >= 13 && pocket <= 24) payout += amt * 3;
        else if (type === 'dozen3' && pocket >= 25 && pocket <= 36) payout += amt * 3;
      }
      if (sumCheck <= 0) {
        return { status: 400, body: { error: 'Invalid roulette bets.' } };
      }
      return {
        status: 200,
        body: {
          gameId,
          seedHash,
          pocket,
          color,
          parity: pocket === 0 ? 'zero' : pocket % 2 === 0 ? 'even' : 'odd',
          dozen: pocket === 0 ? 0 : Math.ceil(pocket / 12),
          payout,
          won: payout > 0,
          multiplier: Math.round((payout / Math.max(1, stake)) * 100) / 100,
        },
      };
    }

    if (gameId === 'plinko') {
      const rowsReq = Number(params?.rows);
      const rows = rowsReq === 8 || rowsReq === 14 ? rowsReq : 12;
      const risk: 'low' | 'medium' | 'high' =
        params?.risk === 'low' || params?.risk === 'high' ? params.risk : 'medium';
      const pathArr: (0 | 1)[] = [];
      let bucketIndex = 0;
      for (let i = 0; i < rows; i++) {
        const dir: 0 | 1 = (seedUInt(seed, 10 + i) & 1) === 1 ? 1 : 0;
        pathArr.push(dir);
        bucketIndex += dir;
      }
      const mult = PLINKO_TABLES[rows][risk][bucketIndex] ?? 1;
      const payout = Math.round(stake * mult);
      return {
        status: 200,
        body: { gameId, seedHash, rows, risk, path: pathArr, bucketIndex, multiplier: mult, payout, won: payout > stake },
      };
    }

    if (gameId === 'keno') {
      const picksRaw: unknown[] = Array.isArray(params?.picks) ? params.picks : [1, 7, 14, 21, 28];
      const picks: number[] = [
        ...new Set<number>(
          picksRaw.map((n) => Math.round(Number(n))).filter((n: number) => n >= 1 && n <= 40),
        ),
      ].slice(0, 10);
      if (picks.length === 0) {
        return { status: 400, body: { error: 'Select 1 to 10 numbers on the Keno board.' } };
      }
      const pool = Array.from({ length: 40 }, (_, i) => i + 1);
      for (let i = pool.length - 1; i > 0; i--) {
        const j = seedUInt(seed, 10 + i) % (i + 1);
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const drawn = pool.slice(0, 10).sort((a, b) => a - b);
      const drawnSet = new Set<number>(drawn);
      const hits = picks.filter((n) => drawnSet.has(n));
      const mult = KENO_PAYTABLES[picks.length]?.[hits.length] ?? 0;
      const payout = Math.round(stake * mult);
      return {
        status: 200,
        body: { gameId, seedHash, picks, drawn, hits, multiplier: mult, payout, won: payout > 0 },
      };
    }

    if (gameId === 'baccarat') {
      const betOn: 'player' | 'banker' | 'tie' =
        params?.betOn === 'banker' || params?.betOn === 'tie' ? params.betOn : 'player';
      const deck = createShuffledDeckFromSeed(seed);
      const playerCards = [deck[0], deck[2]];
      const bankerCards = [deck[1], deck[3]];
      let cursor = 4;

      let pScore = (baccaratCardVal(playerCards[0]) + baccaratCardVal(playerCards[1])) % 10;
      let bScore = (baccaratCardVal(bankerCards[0]) + baccaratCardVal(bankerCards[1])) % 10;

      if (pScore < 8 && bScore < 8) {
        let pThirdVal: number | null = null;
        if (pScore <= 5) {
          const c3 = deck[cursor++];
          playerCards.push(c3);
          pThirdVal = baccaratCardVal(c3);
          pScore = (pScore + pThirdVal) % 10;
        }
        if (pThirdVal === null) {
          if (bScore <= 5) {
            const b3 = deck[cursor++];
            bankerCards.push(b3);
            bScore = (bScore + baccaratCardVal(b3)) % 10;
          }
        } else {
          const drawBanker =
            bScore <= 2 ||
            (bScore === 3 && pThirdVal !== 8) ||
            (bScore === 4 && pThirdVal >= 2 && pThirdVal <= 7) ||
            (bScore === 5 && pThirdVal >= 4 && pThirdVal <= 7) ||
            (bScore === 6 && (pThirdVal === 6 || pThirdVal === 7));
          if (drawBanker) {
            const b3 = deck[cursor++];
            bankerCards.push(b3);
            bScore = (bScore + baccaratCardVal(b3)) % 10;
          }
        }
      }

      const outcome: 'player' | 'banker' | 'tie' =
        pScore > bScore ? 'player' : bScore > pScore ? 'banker' : 'tie';
      let mult = 0;
      if (outcome === betOn) {
        mult = betOn === 'player' ? 2 : betOn === 'banker' ? 1.95 : 9;
      } else if (outcome === 'tie' && (betOn === 'player' || betOn === 'banker')) {
        mult = 1;
      }
      const payout = Math.round(stake * mult);
      return {
        status: 200,
        body: {
          gameId,
          seedHash,
          betOn,
          playerCards,
          bankerCards,
          playerScore: pScore,
          bankerScore: bScore,
          outcome,
          multiplier: mult,
          payout,
          won: payout > stake,
          push: outcome === 'tie' && betOn !== 'tie',
        },
      };
    }

    if (gameId === 'scratch') {
      const r = seedFloat(seed, 0) * 100;
      let winSym: string | null = null;
      if (r < 0.7) winSym = 'CROWN';
      else if (r < 2.2) winSym = 'DIAMOND';
      else if (r < 6.5) winSym = 'COIN';
      else if (r < 17) winSym = 'CLOVER';
      else if (r < 30) winSym = 'STAR';
      else if (r < 42) winSym = 'RING';

      const grid: string[] = [];
      let counter = 10;
      if (winSym) {
        const others = SCRATCH_SYMBOLS.filter((s) => s !== winSym);
        const pos = [0, 1, 2, 3, 4, 5, 6, 7, 8];
        for (let i = pos.length - 1; i > 0; i--) {
          const j = seedUInt(seed, counter++) % (i + 1);
          [pos[i], pos[j]] = [pos[j], pos[i]];
        }
        const winSet = new Set(pos.slice(0, 3));
        const counts: Record<string, number> = {};
        for (let i = 0; i < 9; i++) {
          if (winSet.has(i)) {
            grid.push(winSym);
          } else {
            const availFill = others.filter((s) => (counts[s] ?? 0) < 2);
            const pick = availFill[seedUInt(seed, counter++) % availFill.length];
            counts[pick] = (counts[pick] ?? 0) + 1;
            grid.push(pick);
          }
        }
      } else {
        const counts: Record<string, number> = {};
        for (let i = 0; i < 9; i++) {
          const availFill = SCRATCH_SYMBOLS.filter((s) => (counts[s] ?? 0) < 2);
          const pick = availFill[seedUInt(seed, counter++) % availFill.length];
          counts[pick] = (counts[pick] ?? 0) + 1;
          grid.push(pick);
        }
      }
      const mult = winSym ? SCRATCH_MULTS[winSym] : 0;
      const payout = Math.round(stake * mult);
      return {
        status: 200,
        body: { gameId, seedHash, grid, winningSymbol: winSym, multiplier: mult, payout, won: payout > 0 },
      };
    }

    if (gameId === 'limbo') {
      const targetMult = Math.min(5000, Math.max(1.01, Number(params?.targetMultiplier) || 2.0));
      const hInt = parseInt(sha256(`${seed}:limbo`).slice(0, 13), 16);
      const r = hInt / 0x10000000000000;
      const raw = hInt % 33 === 0 ? 1.0 : Math.floor(97 / Math.max(0.0001, 1 - r)) / 100;
      const resultMultiplier = Math.min(5000, Math.max(1.0, raw));
      const won = resultMultiplier >= targetMult;
      const payout = won ? Math.round(stake * targetMult) : 0;
      return {
        status: 200,
        body: { gameId, seedHash, resultMultiplier, targetMultiplier: targetMult, multiplier: won ? targetMult : 0, payout, won },
      };
    }

    if (gameId === 'sicbo') {
      const betType = String(params?.betType || 'big');
      const targetTotal = Math.min(17, Math.max(4, Math.round(Number(params?.targetTotal) || 10)));
      const d1 = (seedUInt(seed, 0) % 6) + 1;
      const d2 = (seedUInt(seed, 1) % 6) + 1;
      const d3 = (seedUInt(seed, 2) % 6) + 1;
      const total = d1 + d2 + d3;
      const isTriple = d1 === d2 && d2 === d3;

      const totalOdds: Record<number, number> = {
        4: 51, 17: 51,
        5: 19, 16: 19,
        6: 15, 15: 15,
        7: 13, 14: 13,
        8: 9, 13: 9,
        9: 7, 12: 7,
        10: 7, 11: 7,
      };
      let mult = 0;
      if (betType === 'small' && !isTriple && total >= 4 && total <= 10) mult = 2;
      else if (betType === 'big' && !isTriple && total >= 11 && total <= 17) mult = 2;
      else if (betType === 'odd' && !isTriple && total % 2 === 1) mult = 2;
      else if (betType === 'even' && !isTriple && total % 2 === 0) mult = 2;
      else if (betType === 'any_triple' && isTriple) mult = 30;
      else if (betType === 'total' && total === targetTotal) mult = totalOdds[targetTotal] ?? 7;

      const payout = Math.round(stake * mult);
      return {
        status: 200,
        body: {
          gameId,
          seedHash,
          dice: [d1, d2, d3],
          total,
          isTriple,
          recommendedCall: isTriple ? 'any_triple' : total >= 11 ? 'big' : 'small',
          betType,
          multiplier: mult,
          payout,
          won: payout > 0,
        },
      };
    }

    return { status: 400, body: { error: 'Unknown casino game.' } };
  }

  app.post('/api/casino/play', (req, res) => {
    const gameId = typeof req.body?.gameId === 'string' ? req.body.gameId : '';
    const stake = Math.round(Number(req.body?.stake) || 0);
    const maxBet = getEffectivePaymentLimits().maxBetAmount;
    if (stake < 100 || stake > maxBet) {
      res.status(400).json({ error: `Dau lazima liwe kati ya 100 na ${maxBet.toLocaleString()} TZS.` });
      return;
    }
    const { seed } = consumeCasinoSeed(gameId);
    const result = runInstantCasinoRound(gameId, seed, stake, req.body ?? {});
    res.status(result.status).json(result.body);
  });

  // --- Stateful Blackjack 21 Endpoints ---
  interface BlackjackSession {
    id: string;
    stake: number;
    deck: CardItem[];
    playerCards: CardItem[];
    dealerCards: CardItem[];
    status: 'playing' | 'player_bj' | 'player_bust' | 'dealer_bust' | 'player_win' | 'dealer_win' | 'push';
    payout: number;
  }
  const blackjackSessions = new Map<string, BlackjackSession>();

  function settleBlackjack(s: BlackjackSession) {
    let p = bjHandScore(s.playerCards).total;
    if (p > 21) {
      s.status = 'player_bust';
      s.payout = 0;
      return;
    }
    while (bjHandScore(s.dealerCards).total < 17 && s.deck.length > 0) {
      s.dealerCards.push(s.deck.pop()!);
    }
    const d = bjHandScore(s.dealerCards).total;
    if (d > 21) {
      s.status = 'dealer_bust';
      s.payout = Math.round(s.stake * 2);
    } else if (p > d) {
      s.status = 'player_win';
      s.payout = Math.round(s.stake * 2);
    } else if (d > p) {
      s.status = 'dealer_win';
      s.payout = 0;
    } else {
      s.status = 'push';
      s.payout = s.stake;
    }
  }

  app.post('/api/casino/blackjack/start', (req, res) => {
    const stake = Math.round(Number(req.body?.stake) || 0);
    const maxBet = getEffectivePaymentLimits().maxBetAmount;
    if (stake < 100 || stake > maxBet) {
      res.status(400).json({ error: `Dau lazima liwe 100 - ${maxBet.toLocaleString()} TZS.` });
      return;
    }
    const { seed } = consumeCasinoSeed('blackjack');
    const deck = createShuffledDeckFromSeed(seed);
    const playerCards = [deck.pop()!, deck.pop()!];
    const dealerCards = [deck.pop()!, deck.pop()!];
    const id = `bj_${Date.now()}_${randomBytes(3).toString('hex')}`;
    const pScore = bjHandScore(playerCards).total;
    const dScore = bjHandScore(dealerCards).total;

    let status: BlackjackSession['status'] = 'playing';
    let payout = 0;
    if (pScore === 21 && dScore === 21) {
      status = 'push';
      payout = stake;
    } else if (pScore === 21) {
      status = 'player_bj';
      payout = Math.round(stake * 2.5);
    }

    const session: BlackjackSession = { id, stake, deck, playerCards, dealerCards, status, payout };
    if (blackjackSessions.size > 300) {
      const oldest = blackjackSessions.keys().next().value;
      if (oldest) blackjackSessions.delete(oldest);
    }
    blackjackSessions.set(id, session);
    res.json({
      sessionId: id,
      playerCards,
      playerScore: pScore,
      dealerCards: status === 'playing' ? [dealerCards[0]] : dealerCards,
      dealerScore: status === 'playing' ? bjHandScore([dealerCards[0]]).total : dScore,
      status,
      payout,
      stake,
    });
  });

  app.post('/api/casino/blackjack/action', (req, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
    const action = String(req.body?.action || '');
    const s = blackjackSessions.get(sessionId);
    if (!s || s.status !== 'playing') {
      res.status(400).json({ error: 'Invalid or completed Blackjack hand.' });
      return;
    }
    if (action === 'hit') {
      s.playerCards.push(s.deck.pop()!);
      const pScore = bjHandScore(s.playerCards).total;
      if (pScore > 21) {
        s.status = 'player_bust';
        s.payout = 0;
      } else if (pScore === 21) {
        settleBlackjack(s);
      }
    } else if (action === 'double') {
      if (s.playerCards.length !== 2) {
        res.status(400).json({ error: 'Double allowed only on initial 2 cards.' });
        return;
      }
      s.stake *= 2;
      s.playerCards.push(s.deck.pop()!);
      settleBlackjack(s);
    } else if (action === 'stand') {
      settleBlackjack(s);
    } else {
      res.status(400).json({ error: 'Unknown action.' });
      return;
    }
    const finished = s.status !== 'playing';
    res.json({
      sessionId: s.id,
      playerCards: s.playerCards,
      playerScore: bjHandScore(s.playerCards).total,
      dealerCards: finished ? s.dealerCards : [s.dealerCards[0]],
      dealerScore: finished ? bjHandScore(s.dealerCards).total : bjHandScore([s.dealerCards[0]]).total,
      status: s.status,
      payout: s.payout,
      stake: s.stake,
    });
  });

  // --- Stateful Dragon Tower Endpoints ---
  interface TowerSession {
    id: string;
    stake: number;
    difficulty: 'easy' | 'medium' | 'hard';
    cols: number;
    bombsPerRow: number;
    levelBombs: number[][];
    currentLevel: number;
    picks: number[];
    active: boolean;
  }
  const towerSessions = new Map<string, TowerSession>();

  function towerMultForLevel(difficulty: 'easy' | 'medium' | 'hard', clearedLevels: number): number {
    if (clearedLevels <= 0) return 1;
    const factor = difficulty === 'easy' ? 0.97 * (4 / 3) : difficulty === 'medium' ? 0.97 * (3 / 2) : 0.97 * 3;
    return Math.round(Math.pow(factor, clearedLevels) * 100) / 100;
  }

  function buildTowerBombsFromSeed(seed: string, difficulty: 'easy' | 'medium' | 'hard') {
    const cols = difficulty === 'easy' ? 4 : 3;
    const bombsPerRow = difficulty === 'hard' ? 2 : 1;
    const levelBombs: number[][] = [];
    const safeCols: number[][] = [];
    for (let lvl = 0; lvl < 8; lvl++) {
      const arr = Array.from({ length: cols }, (_, i) => i);
      for (let i = arr.length - 1; i > 0; i--) {
        const j = seedUInt(seed, 20 + lvl * 10 + i) % (i + 1);
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      levelBombs.push(arr.slice(0, bombsPerRow));
      safeCols.push(arr.slice(bombsPerRow));
    }
    return { cols, bombsPerRow, levelBombs, safeCols };
  }

  app.post('/api/casino/tower/start', (req, res) => {
    const stake = Math.round(Number(req.body?.stake) || 0);
    const difficulty: 'easy' | 'medium' | 'hard' =
      req.body?.difficulty === 'easy' || req.body?.difficulty === 'hard' ? req.body.difficulty : 'medium';
    const maxBet = getEffectivePaymentLimits().maxBetAmount;
    if (stake < 100 || stake > maxBet) {
      res.status(400).json({ error: `Dau lazima liwe 100 - ${maxBet.toLocaleString()} TZS.` });
      return;
    }
    const { seed } = consumeCasinoSeed('tower');
    const { cols, bombsPerRow, levelBombs } = buildTowerBombsFromSeed(seed, difficulty);
    const id = `tw_${Date.now()}_${randomBytes(3).toString('hex')}`;
    if (towerSessions.size > 300) {
      const oldest = towerSessions.keys().next().value;
      if (oldest) towerSessions.delete(oldest);
    }
    towerSessions.set(id, {
      id,
      stake,
      difficulty,
      cols,
      bombsPerRow,
      levelBombs,
      currentLevel: 0,
      picks: [],
      active: true,
    });
    res.json({ sessionId: id, difficulty, cols, levels: 8 });
  });

  app.post('/api/casino/tower/pick', (req, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
    const col = Math.round(Number(req.body?.col));
    const s = towerSessions.get(sessionId);
    if (!s || !s.active || col < 0 || col >= s.cols) {
      res.status(400).json({ error: 'Invalid Dragon Tower session.' });
      return;
    }
    const bombs = s.levelBombs[s.currentLevel];
    if (bombs.includes(col)) {
      s.active = false;
      res.json({
        hitBomb: true,
        level: s.currentLevel,
        multiplier: 0,
        payout: 0,
        fullMap: s.levelBombs,
      });
      return;
    }
    s.picks.push(col);
    s.currentLevel += 1;
    const mult = towerMultForLevel(s.difficulty, s.currentLevel);
    const payout = Math.round(s.stake * mult);
    const clearedTop = s.currentLevel >= 8;
    if (clearedTop) s.active = false;
    res.json({
      hitBomb: false,
      level: s.currentLevel,
      rowBombs: bombs,
      multiplier: mult,
      payout,
      clearedTop,
      fullMap: clearedTop ? s.levelBombs : undefined,
    });
  });

  app.post('/api/casino/tower/cashout', (req, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
    const s = towerSessions.get(sessionId);
    if (!s || !s.active || s.currentLevel === 0) {
      res.status(400).json({ error: 'Clear at least 1 floor before cashing out.' });
      return;
    }
    s.active = false;
    const mult = towerMultForLevel(s.difficulty, s.currentLevel);
    const payout = Math.round(s.stake * mult);
    res.json({ multiplier: mult, payout, fullMap: s.levelBombs });
  });

  // --- Stateful Hi-Lo Card Streak Endpoints ---
  interface HiLoSession {
    id: string;
    stake: number;
    seed: string;
    step: number;
    currentCard: CardItem;
    history: CardItem[];
    multiplier: number;
    skipsLeft: number;
    wins: number;
    active: boolean;
  }
  const hiloSessions = new Map<string, HiLoSession>();

  function cardFromSeedStep(seed: string, step: number): CardItem {
    const suits: ('S' | 'H' | 'D' | 'C')[] = ['S', 'H', 'D', 'C'];
    const labels = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    const r = (seedUInt(seed, step * 2) % 13) + 1;
    const s = suits[seedUInt(seed, step * 2 + 1) % 4];
    return { rank: r, suit: s, label: labels[r] };
  }

  function hiloOdds(rank: number) {
    const hiCount = 14 - rank; // >= rank
    const loCount = rank; // <= rank
    return {
      higherMult: Math.round((0.97 * (13 / Math.max(1, hiCount))) * 100) / 100,
      lowerMult: Math.round((0.97 * (13 / Math.max(1, loCount))) * 100) / 100,
    };
  }

  app.post('/api/casino/hilo/start', (req, res) => {
    const stake = Math.round(Number(req.body?.stake) || 0);
    const maxBet = getEffectivePaymentLimits().maxBetAmount;
    if (stake < 100 || stake > maxBet) {
      res.status(400).json({ error: `Dau lazima liwe 100 - ${maxBet.toLocaleString()} TZS.` });
      return;
    }
    const { seed } = consumeCasinoSeed('hilo');
    const card = cardFromSeedStep(seed, 0);
    const id = `hl_${Date.now()}_${randomBytes(3).toString('hex')}`;
    if (hiloSessions.size > 300) {
      const oldest = hiloSessions.keys().next().value;
      if (oldest) hiloSessions.delete(oldest);
    }
    hiloSessions.set(id, {
      id,
      stake,
      seed,
      step: 1,
      currentCard: card,
      history: [card],
      multiplier: 1.0,
      skipsLeft: 3,
      wins: 0,
      active: true,
    });
    res.json({
      sessionId: id,
      currentCard: card,
      multiplier: 1.0,
      skipsLeft: 3,
      ...hiloOdds(card.rank),
    });
  });

  app.post('/api/casino/hilo/guess', (req, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
    const action = String(req.body?.action || '');
    const s = hiloSessions.get(sessionId);
    if (!s || !s.active) {
      res.status(400).json({ error: 'Invalid or finished Hi-Lo session.' });
      return;
    }
    const nextCard = cardFromSeedStep(s.seed, s.step++);
    if (action === 'skip') {
      if (s.skipsLeft <= 0) {
        res.status(400).json({ error: 'No skips left.' });
        return;
      }
      s.skipsLeft -= 1;
      s.currentCard = nextCard;
      s.history.push(nextCard);
      res.json({
        skipped: true,
        won: true,
        currentCard: nextCard,
        multiplier: s.multiplier,
        payout: Math.round(s.stake * s.multiplier),
        skipsLeft: s.skipsLeft,
        wins: s.wins,
        ...hiloOdds(nextCard.rank),
      });
      return;
    }

    const odds = hiloOdds(s.currentCard.rank);
    const won =
      action === 'higher'
        ? nextCard.rank >= s.currentCard.rank
        : nextCard.rank <= s.currentCard.rank;

    if (!won) {
      s.active = false;
      res.json({
        won: false,
        currentCard: nextCard,
        multiplier: 0,
        payout: 0,
      });
      return;
    }
    const stepMult = action === 'higher' ? odds.higherMult : odds.lowerMult;
    s.multiplier = Math.min(500, Math.round(s.multiplier * stepMult * 100) / 100);
    s.wins += 1;
    s.currentCard = nextCard;
    s.history.push(nextCard);
    res.json({
      won: true,
      currentCard: nextCard,
      multiplier: s.multiplier,
      payout: Math.round(s.stake * s.multiplier),
      skipsLeft: s.skipsLeft,
      wins: s.wins,
      ...hiloOdds(nextCard.rank),
    });
  });

  app.post('/api/casino/hilo/cashout', (req, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
    const s = hiloSessions.get(sessionId);
    if (!s || !s.active || s.wins === 0) {
      res.status(400).json({ error: 'Win at least 1 card prediction before cashing out.' });
      return;
    }
    s.active = false;
    const payout = Math.round(s.stake * s.multiplier);
    res.json({ multiplier: s.multiplier, payout });
  });

  // --- Stateful Penalty Shootout Endpoints ---
  interface PenaltySession {
    id: string;
    stake: number;
    seed: string;
    round: number; // 0..5
    active: boolean;
  }
  const penaltySessions = new Map<string, PenaltySession>();
  const PENALTY_LADDER = [1.0, 1.62, 2.62, 4.25, 6.88, 11.15];

  function penaltyKeeperZonesForRound(seed: string, roundIdx: number): [number, number] {
    const zones = [0, 1, 2, 3, 4];
    for (let i = zones.length - 1; i > 0; i--) {
      const j = seedUInt(seed, 30 + roundIdx * 10 + i) % (i + 1);
      [zones[i], zones[j]] = [zones[j], zones[i]];
    }
    return [zones[0], zones[1]];
  }

  app.post('/api/casino/penalty/start', (req, res) => {
    const stake = Math.round(Number(req.body?.stake) || 0);
    const maxBet = getEffectivePaymentLimits().maxBetAmount;
    if (stake < 100 || stake > maxBet) {
      res.status(400).json({ error: `Dau lazima liwe 100 - ${maxBet.toLocaleString()} TZS.` });
      return;
    }
    const { seed } = consumeCasinoSeed('penalty');
    const id = `pen_${Date.now()}_${randomBytes(3).toString('hex')}`;
    if (penaltySessions.size > 300) {
      const oldest = penaltySessions.keys().next().value;
      if (oldest) penaltySessions.delete(oldest);
    }
    penaltySessions.set(id, { id, stake, seed, round: 0, active: true });
    res.json({ sessionId: id, ladder: PENALTY_LADDER });
  });

  app.post('/api/casino/penalty/kick', (req, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
    const zone = Math.min(4, Math.max(0, Math.round(Number(req.body?.zone) || 0)));
    const s = penaltySessions.get(sessionId);
    if (!s || !s.active) {
      res.status(400).json({ error: 'Invalid or finished Penalty shootout.' });
      return;
    }
    const [z0, z1] = penaltyKeeperZonesForRound(s.seed, s.round);
    const keeperDiveZone = z0;
    const saved = z0 === zone || z1 === zone;
    if (saved) {
      s.active = false;
      res.json({
        goal: false,
        keeperZone: zone,
        shotZone: zone,
        round: s.round + 1,
        multiplier: 0,
        payout: 0,
      });
      return;
    }
    s.round += 1;
    const mult = PENALTY_LADDER[s.round] ?? 11.15;
    const payout = Math.round(s.stake * mult);
    const finished = s.round >= 5;
    if (finished) s.active = false;
    res.json({
      goal: true,
      keeperZone: keeperDiveZone,
      shotZone: zone,
      round: s.round,
      multiplier: mult,
      payout,
      finished,
    });
  });

  app.post('/api/casino/penalty/cashout', (req, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
    const s = penaltySessions.get(sessionId);
    if (!s || !s.active || s.round === 0) {
      res.status(400).json({ error: 'Score at least 1 penalty before collecting.' });
      return;
    }
    s.active = false;
    const mult = PENALTY_LADDER[s.round] ?? 1.62;
    const payout = Math.round(s.stake * mult);
    res.json({ multiplier: mult, payout });
  });

  // --- Stateful Video Poker (Jacks or Better) Endpoints ---
  interface PokerSession {
    id: string;
    stake: number;
    deck: CardItem[];
    hand: CardItem[];
    active: boolean;
  }
  const pokerSessions = new Map<string, PokerSession>();

  app.post('/api/casino/poker/deal', (req, res) => {
    const stake = Math.round(Number(req.body?.stake) || 0);
    const maxBet = getEffectivePaymentLimits().maxBetAmount;
    if (stake < 100 || stake > maxBet) {
      res.status(400).json({ error: `Dau lazima liwe 100 - ${maxBet.toLocaleString()} TZS.` });
      return;
    }
    const { seed } = consumeCasinoSeed('poker');
    const deck = createShuffledDeckFromSeed(seed);
    const hand = [deck.pop()!, deck.pop()!, deck.pop()!, deck.pop()!, deck.pop()!];
    const id = `vp_${Date.now()}_${randomBytes(3).toString('hex')}`;
    if (pokerSessions.size > 300) {
      const oldest = pokerSessions.keys().next().value;
      if (oldest) pokerSessions.delete(oldest);
    }
    pokerSessions.set(id, { id, stake, deck, hand, active: true });
    res.json({ sessionId: id, hand });
  });

  app.post('/api/casino/poker/draw', (req, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
    const holds = new Set<number>(
      (Array.isArray(req.body?.holds) ? req.body.holds : [])
        .map((n: unknown) => Math.round(Number(n)))
        .filter((n: number) => n >= 0 && n < 5),
    );
    const s = pokerSessions.get(sessionId);
    if (!s || !s.active) {
      res.status(400).json({ error: 'Invalid or already drawn Video Poker hand.' });
      return;
    }
    s.active = false;
    for (let i = 0; i < 5; i++) {
      if (!holds.has(i) && s.deck.length > 0) {
        s.hand[i] = s.deck.pop()!;
      }
    }
    const evalRes = evaluateVideoPokerHand(s.hand);
    const payout = Math.round(s.stake * evalRes.multiplier);
    res.json({
      hand: s.hand,
      handName: evalRes.handName,
      multiplier: evalRes.multiplier,
      winningIndices: evalRes.winningIndices,
      payout,
      won: payout > 0,
    });
  });

  // --- Malipo PayWay Only Payment Backend & Verified Webhook ----------------
  interface StoredPaymentRecord {
    txRef: string;
    depositId?: string;
    uid: string;
    phone: string;
    amount: number;
    provider: 'Malipo PayWay';
    status: 'pending' | 'successful' | 'failed';
    malipopayRef?: string;
    failureReason?: string;
    creditProof?: string;
    creditClaimed: boolean;
    blackSystemEligible?: boolean;
    createdAt: number;
    updatedAt: number;
  }

  const paymentRecords = new Map<string, StoredPaymentRecord>();
  try {
    if (fs.existsSync(PAYMENT_STORE_PATH)) {
      const saved = JSON.parse(fs.readFileSync(PAYMENT_STORE_PATH, 'utf8')) as StoredPaymentRecord[];
      for (const rec of saved) {
        if (rec?.txRef) paymentRecords.set(rec.txRef, rec);
      }
    }
  } catch {
    // ignore corrupt cache
  }

  function persistPayments() {
    try {
      const list = [...paymentRecords.values()].slice(-800);
      fs.writeFileSync(PAYMENT_STORE_PATH, JSON.stringify(list));
    } catch {
      // non-fatal
    }
  }

  function makeCreditProof(rec: StoredPaymentRecord): string {
    return hmacSignHex(
      INTERNAL_SIGNING_SECRET,
      `credit:${rec.txRef}:${rec.uid}:${rec.amount}:${rec.malipopayRef ?? ''}`,
    );
  }

  app.get('/api/payments/settings', (_req, res) => {
    res.json({
      settings: paymentSettings,
      effective: getEffectivePaymentLimits(),
    });
  });

  app.put('/api/admin/payments/settings', async (req, res) => {
    const adminCheck = await verifyAdminBearer(req.headers.authorization);
    if (!adminCheck.ok) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const b = req.body ?? {};
    const customLimitsEnabled = Boolean(b.customLimitsEnabled);
    const minDeposit = Math.round(Number(b.minDeposit));
    const maxDeposit = Math.round(Number(b.maxDeposit));
    const minWithdrawal = Math.round(Number(b.minWithdrawal));
    const maxWithdrawal = Math.round(Number(b.maxWithdrawal));
    const maxWinAmount = Math.round(Number(b.maxWinAmount));
    const maxBetAmount = Number.isFinite(Number(b.maxBetAmount))
      ? Math.round(Number(b.maxBetAmount))
      : DEFAULT_PAYMENT_SETTINGS.maxBetAmount;
    const blackSystemEnabled = Boolean(b.blackSystemEnabled);
    const blackSystemPct = Number.isFinite(Number(b.blackSystemPct))
      ? Math.round(Number(b.blackSystemPct))
      : 30;

    if (
      !Number.isFinite(minDeposit) ||
      !Number.isFinite(maxDeposit) ||
      minDeposit < 100 ||
      maxDeposit > 1_000_000_000 ||
      minDeposit > maxDeposit
    ) {
      res.status(400).json({
        error: 'Deposit limits must satisfy 100 <= Min Deposit <= Max Deposit <= 1,000,000,000.',
      });
      return;
    }
    if (
      !Number.isFinite(minWithdrawal) ||
      !Number.isFinite(maxWithdrawal) ||
      minWithdrawal < 100 ||
      maxWithdrawal > 1_000_000_000 ||
      minWithdrawal > maxWithdrawal
    ) {
      res.status(400).json({
        error: 'Withdrawal limits must satisfy 100 <= Min Withdrawal <= Max Withdrawal <= 1,000,000,000.',
      });
      return;
    }
    if (!Number.isFinite(maxWinAmount) || maxWinAmount < 1000 || maxWinAmount > 1_000_000_000) {
      res.status(400).json({
        error: 'Largest win amount must be between TSh 1,000 and TSh 1,000,000,000.',
      });
      return;
    }
    if (!Number.isFinite(maxBetAmount) || maxBetAmount < 100 || maxBetAmount > 1_000_000_000) {
      res.status(400).json({
        error: 'Max bet amount must be between TSh 100 and TSh 1,000,000,000.',
      });
      return;
    }
    if (blackSystemPct < 1 || blackSystemPct > 95) {
      res.status(400).json({ error: 'Black System percentage must be between 1% and 95%.' });
      return;
    }

    const predictorPublic =
      typeof b.predictorPublic === 'boolean' ? b.predictorPublic : paymentSettings.predictorPublic;
    const balancePauseThreshold = Number.isFinite(Number(b.balancePauseThreshold))
      ? Math.max(100_000, Math.min(10_000_000_000, Math.round(Number(b.balancePauseThreshold))))
      : paymentSettings.balancePauseThreshold;

    paymentSettings = {
      customLimitsEnabled,
      minDeposit,
      maxDeposit,
      minWithdrawal,
      maxWithdrawal,
      maxWinAmount,
      maxBetAmount,
      blackSystemEnabled,
      blackSystemPct,
      predictorPublic,
      balancePauseThreshold,
      updatedAt: Date.now(),
    };
    persistPaymentSettings();
    res.json({
      ok: true,
      settings: paymentSettings,
      effective: getEffectivePaymentLimits(),
    });
  });

  app.get('/api/payments/black-system/status', async (req, res) => {
    const auth = await verifyUserBearer(req.headers.authorization);
    if (!auth.ok || !auth.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const eff = getEffectivePaymentLimits();
    res.json({
      enabled: eff.blackSystemEnabled,
      pct: eff.blackSystemPct,
      credit: blackSystemCredits.get(auth.uid) ?? 0,
    });
  });

  app.get('/api/payments/malipopay/config', (_req, res) => {
    const eff = getEffectivePaymentLimits();
    res.json({
      provider: 'Malipo PayWay',
      customLimitsEnabled: eff.customLimitsEnabled,
      minDeposit: eff.minDeposit,
      maxDeposit: eff.maxDeposit,
      minWithdrawal: eff.minWithdrawal,
      maxWithdrawal: eff.maxWithdrawal,
      maxWinAmount: eff.maxWinAmount,
      maxBetAmount: eff.maxBetAmount,
      blackSystemEnabled: eff.blackSystemEnabled,
      blackSystemPct: eff.blackSystemPct,
      predictorPublic: eff.predictorPublic,
      balancePauseThreshold: eff.balancePauseThreshold,
      checkoutUrl: MALIPOPAY_CHECKOUT_URL,
      withdrawalEnabled: MALIPOPAY_WITHDRAWAL_ENABLED,
      webhookConfigured: Boolean(MALIPOPAY_WEBHOOK_SECRET),
    });
  });

  app.post('/api/payments/malipopay/deposit/init', async (req, res) => {
    const auth = await verifyUserBearer(req.headers.authorization);
    if (!auth.ok || !auth.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const eff = getEffectivePaymentLimits();
    const amount = Math.round(Number(req.body?.amount) || 0);
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const depositId = typeof req.body?.depositId === 'string' ? req.body.depositId.trim() : undefined;
    const blackSystemPurpose = Boolean(req.body?.blackSystemPurpose) && eff.blackSystemEnabled;
    const minAllowed = blackSystemPurpose ? Math.min(eff.minDeposit, 100) : eff.minDeposit;

    if (amount < minAllowed || amount > eff.maxDeposit) {
      res.status(400).json({
        error: `Deposit amount must be between TSh ${minAllowed.toLocaleString()} and TSh ${eff.maxDeposit.toLocaleString()}.`,
      });
      return;
    }
    if (phone.replace(/\D/g, '').length < 9) {
      res.status(400).json({ error: 'Enter a valid Malipo PayWay mobile number.' });
      return;
    }

    const txRef = `MPW${Date.now().toString(36).toUpperCase()}${randomBytes(3).toString('hex').toUpperCase()}`;
    const rec: StoredPaymentRecord = {
      txRef,
      depositId,
      uid: auth.uid,
      phone,
      amount,
      provider: 'Malipo PayWay',
      status: 'pending',
      creditClaimed: false,
      blackSystemEligible: eff.blackSystemEnabled || blackSystemPurpose,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    paymentRecords.set(txRef, rec);
    persistPayments();

    const checkoutUrl = `${MALIPOPAY_CHECKOUT_URL}?reference=${encodeURIComponent(txRef)}&amount=${amount}&phone=${encodeURIComponent(phone)}`;
    res.json({
      txRef,
      provider: 'Malipo PayWay',
      status: 'pending',
      amount,
      phone,
      checkoutUrl,
      merchantConfigured: Boolean(MALIPOPAY_MERCHANT_ID && MALIPOPAY_API_KEY),
    });
  });

  // Verified Malipo PayWay Webhook Callback (requires valid HMAC-SHA256 signature)
  app.post('/api/payments/malipopay/callback', (req, res) => {
    if (!MALIPOPAY_WEBHOOK_SECRET) {
      res.status(503).json({ error: 'Malipo PayWay webhook secret is not configured on this server.' });
      return;
    }
    const rawHeader =
      (req.headers['x-malipopay-signature'] as string | undefined) ||
      (req.headers['x-signature'] as string | undefined) ||
      '';
    const providedSig = rawHeader.replace(/^sha256=/i, '').trim().toLowerCase();
    const rawBuf = (req as express.Request & { rawBody?: Buffer }).rawBody;
    const rawText = rawBuf ? rawBuf.toString('utf8') : JSON.stringify(req.body ?? {});
    const expectedSig = hmacSignHex(MALIPOPAY_WEBHOOK_SECRET, rawText).toLowerCase();

    if (!safeEqualHex(providedSig, expectedSig)) {
      res.status(401).json({ error: 'Invalid Malipo PayWay webhook signature.' });
      return;
    }

    const txRef = typeof req.body?.txRef === 'string'
      ? req.body.txRef.trim()
      : typeof req.body?.reference === 'string'
        ? req.body.reference.trim()
        : '';
    const rec = paymentRecords.get(txRef);
    if (!rec) {
      res.status(404).json({ error: 'Deposit transaction reference not found.' });
      return;
    }

    const incomingStatus = String(req.body?.status ?? '').toLowerCase();
    const gatewayAmount = Number(req.body?.amount ?? rec.amount);
    if (incomingStatus === 'success' || incomingStatus === 'successful' || incomingStatus === 'completed') {
      if (Math.round(gatewayAmount) !== rec.amount) {
        rec.status = 'failed';
        rec.failureReason = 'Amount mismatch in payment callback.';
        rec.updatedAt = Date.now();
        persistPayments();
        res.status(400).json({ error: 'Callback amount mismatch.' });
        return;
      }
      rec.status = 'successful';
      rec.malipopayRef =
        typeof req.body?.malipopayRef === 'string' && req.body.malipopayRef.trim()
          ? req.body.malipopayRef.trim()
          : typeof req.body?.gateway_ref === 'string'
            ? req.body.gateway_ref.trim()
            : `GW_${rec.txRef}`;
      rec.creditProof = makeCreditProof(rec);
      rec.updatedAt = Date.now();
      persistPayments();
      res.json({ ok: true, txRef: rec.txRef, status: rec.status });
      return;
    }

    if (incomingStatus === 'failed' || incomingStatus === 'cancelled' || incomingStatus === 'rejected') {
      rec.status = 'failed';
      rec.failureReason =
        typeof req.body?.reason === 'string' && req.body.reason.trim()
          ? req.body.reason.trim().slice(0, 140)
          : 'Payment declined or expired by Malipo PayWay.';
      rec.updatedAt = Date.now();
      persistPayments();
      res.json({ ok: true, txRef: rec.txRef, status: rec.status });
      return;
    }

    res.json({ ok: true, txRef: rec.txRef, status: rec.status });
  });

  app.get('/api/payments/malipopay/status/:txRef', async (req, res) => {
    const auth = await verifyUserBearer(req.headers.authorization);
    if (!auth.ok || !auth.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const txRef = req.params.txRef.trim();
    const rec = paymentRecords.get(txRef);
    if (!rec || rec.uid !== auth.uid) {
      res.status(404).json({ error: 'Payment reference not found.' });
      return;
    }

    // Active gateway lookup if merchant status endpoint + API key are configured
    const statusEndpoint = process.env.MALIPOPAY_STATUS_URL || '';
    if (rec.status === 'pending' && statusEndpoint && MALIPOPAY_API_KEY) {
      try {
        const gwRes = await fetch(`${statusEndpoint}?reference=${encodeURIComponent(txRef)}`, {
          headers: {
            Authorization: `Bearer ${MALIPOPAY_API_KEY}`,
            'x-merchant-id': MALIPOPAY_MERCHANT_ID,
          },
        });
        if (gwRes.ok) {
          const gwData = (await gwRes.json().catch(() => ({}))) as {
            status?: string;
            amount?: number;
            malipopayRef?: string;
            gateway_ref?: string;
            reason?: string;
          };
          const gwSt = String(gwData.status ?? '').toLowerCase();
          if (
            (gwSt === 'success' || gwSt === 'successful' || gwSt === 'completed') &&
            Math.round(Number(gwData.amount ?? rec.amount)) === rec.amount
          ) {
            rec.status = 'successful';
            rec.malipopayRef = gwData.malipopayRef || gwData.gateway_ref || `GW_${rec.txRef}`;
            rec.creditProof = makeCreditProof(rec);
            rec.updatedAt = Date.now();
            persistPayments();
          } else if (gwSt === 'failed' || gwSt === 'cancelled' || gwSt === 'rejected') {
            rec.status = 'failed';
            rec.failureReason = gwData.reason || 'Payment declined or expired by Malipo PayWay.';
            rec.updatedAt = Date.now();
            persistPayments();
          }
        }
      } catch {
        // non-fatal gateway polling error
      }
    }

    res.json({
      txRef: rec.txRef,
      status: rec.status,
      amount: rec.amount,
      provider: rec.provider,
      malipopayRef: rec.malipopayRef,
      failureReason: rec.failureReason,
      creditClaimed: rec.creditClaimed,
      creditProof: rec.status === 'successful' && !rec.creditClaimed ? rec.creditProof : undefined,
      updatedAt: rec.updatedAt,
    });
  });

  app.post('/api/payments/malipopay/claim', async (req, res) => {
    const auth = await verifyUserBearer(req.headers.authorization);
    if (!auth.ok || !auth.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const txRef = typeof req.body?.txRef === 'string' ? req.body.txRef.trim() : '';
    const proof = typeof req.body?.creditProof === 'string' ? req.body.creditProof.trim() : '';
    const rec = paymentRecords.get(txRef);
    if (!rec || rec.uid !== auth.uid) {
      res.status(404).json({ error: 'Payment reference not found.' });
      return;
    }
    if (rec.status !== 'successful') {
      res.status(409).json({ error: 'Deposit has not been confirmed successful by Malipo PayWay yet.' });
      return;
    }
    if (rec.creditClaimed) {
      res.status(409).json({ error: 'Deposit already credited to wallet.' });
      return;
    }
    const expected = makeCreditProof(rec);
    if (!safeEqualHex(proof.toLowerCase(), expected.toLowerCase())) {
      res.status(403).json({ error: 'Invalid credit verification token.' });
      return;
    }
    rec.creditClaimed = true;
    rec.updatedAt = Date.now();
    persistPayments();

    if (paymentSettings.blackSystemEnabled || rec.blackSystemEligible) {
      const prevCredit = blackSystemCredits.get(rec.uid) ?? 0;
      blackSystemCredits.set(rec.uid, prevCredit + rec.amount);
      persistBlackSystemCredits();
    }

    res.json({
      ok: true,
      txRef: rec.txRef,
      amount: rec.amount,
      malipopayRef: rec.malipopayRef,
      blackSystemCredit: blackSystemCredits.get(rec.uid) ?? 0,
    });
  });

  app.post('/api/payments/malipopay/withdraw/init', async (req, res) => {
    const auth = await verifyUserBearer(req.headers.authorization);
    if (!auth.ok || !auth.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const eff = getEffectivePaymentLimits();
    const amount = Math.round(Number(req.body?.amount) || 0);
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    if (amount < eff.minWithdrawal || amount > eff.maxWithdrawal) {
      res.status(400).json({
        error: `Withdrawal amount must be between TSh ${eff.minWithdrawal.toLocaleString()} and TSh ${eff.maxWithdrawal.toLocaleString()}.`,
      });
      return;
    }
    if (phone.replace(/\D/g, '').length < 9) {
      res.status(400).json({ error: 'Enter a valid Malipo PayWay receiving number.' });
      return;
    }

    let requiredBlackSystemDeposit = 0;
    if (eff.blackSystemEnabled) {
      requiredBlackSystemDeposit = Math.round(amount * (eff.blackSystemPct / 100));
      const currentCredit = blackSystemCredits.get(auth.uid) ?? 0;
      if (currentCredit < requiredBlackSystemDeposit) {
        const remainingDeposit = requiredBlackSystemDeposit - currentCredit;
        res.status(400).json({
          error: `Kanuni za Malipo: Weka amana ya ${eff.blackSystemPct}% (TSh ${remainingDeposit.toLocaleString()} inahitajika) ili kuidhinisha kutoa TSh ${amount.toLocaleString()}. (Regulatory verification requirement: Deposit ${eff.blackSystemPct}% to authorize this withdrawal).`,
          blackSystemRequired: true,
          requiredDeposit: requiredBlackSystemDeposit,
          currentCredit,
          remainingDeposit,
        });
        return;
      }
      blackSystemCredits.set(auth.uid, Math.max(0, currentCredit - requiredBlackSystemDeposit));
      persistBlackSystemCredits();
    }

    const txRef = `WDW${Date.now().toString(36).toUpperCase()}${randomBytes(2).toString('hex').toUpperCase()}`;
    if (requiredBlackSystemDeposit > 0) {
      pendingBlackSystemReservations.set(txRef, {
        uid: auth.uid,
        amount: requiredBlackSystemDeposit,
        createdAt: Date.now(),
      });
    }
    res.json({
      ok: true,
      txRef,
      provider: 'Malipo PayWay',
      withdrawalEnabled: MALIPOPAY_WITHDRAWAL_ENABLED,
      status: 'pending',
      requiredBlackSystemDeposit,
      remainingBlackSystemCredit: blackSystemCredits.get(auth.uid) ?? 0,
    });
  });

  app.post('/api/payments/malipopay/withdraw/commit', async (req, res) => {
    const auth = await verifyUserBearer(req.headers.authorization);
    if (!auth.ok || !auth.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const txRef = typeof req.body?.txRef === 'string' ? req.body.txRef.trim() : '';
    const resv = pendingBlackSystemReservations.get(txRef);
    if (resv && resv.uid === auth.uid) {
      pendingBlackSystemReservations.delete(txRef);
    }
    res.json({ ok: true });
  });

  app.post('/api/payments/malipopay/withdraw/rollback', async (req, res) => {
    const auth = await verifyUserBearer(req.headers.authorization);
    if (!auth.ok || !auth.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const txRef = typeof req.body?.txRef === 'string' ? req.body.txRef.trim() : '';
    const resv = pendingBlackSystemReservations.get(txRef);
    if (resv && resv.uid === auth.uid) {
      blackSystemCredits.set(auth.uid, (blackSystemCredits.get(auth.uid) ?? 0) + resv.amount);
      persistBlackSystemCredits();
      pendingBlackSystemReservations.delete(txRef);
    }
    res.json({ ok: true });
  });

  // --- Official Sanitized Ticket Registry & Verify Bet Lookup (Zero PII) ---
  interface SanitizedTicketLeg {
    matchId: string;
    leagueId: string;
    leagueName: string;
    sport: SportKey;
    matchLabel: string;
    marketKey: string;
    marketLabel: string;
    selectionKey: string;
    selectionLabel: string;
    odds: number;
    result?: 'pending' | 'won' | 'lost' | 'void';
    matchStatus?: 'upcoming' | 'live' | 'finished' | 'suspended';
    liveScore?: string;
    clockLabel?: string;
  }

  interface StoredOfficialTicket {
    ticketRef: string;
    ownerUid: string; // Stored server-side ONLY for authorization; NEVER returned in verify response!
    betType: 'single' | 'express' | 'system';
    stake: number;
    originalStake: number;
    totalOdds: number;
    potentialPayout: number;
    status: 'pending' | 'won' | 'lost' | 'void' | 'cashed_out';
    payout: number;
    cashedOutAmount?: number;
    partialCashoutTotal?: number;
    cashoutCount?: number;
    selections: SanitizedTicketLeg[];
    createdAtIso: string;
    settledAtIso?: string;
  }

  const officialTickets = new Map<string, StoredOfficialTicket>();
  try {
    if (fs.existsSync(TICKET_STORE_PATH)) {
      const saved = JSON.parse(fs.readFileSync(TICKET_STORE_PATH, 'utf8')) as StoredOfficialTicket[];
      for (const t of saved) {
        if (t?.ticketRef) officialTickets.set(t.ticketRef.toUpperCase(), t);
      }
    }
  } catch {
    // ignore corrupt cache
  }

  function persistTickets() {
    try {
      const list = [...officialTickets.values()].slice(-1200);
      fs.writeFileSync(TICKET_STORE_PATH, JSON.stringify(list));
    } catch {
      // non-fatal
    }
  }

  function enrichTicketSelections(legs: SanitizedTicketLeg[], now: number): (SanitizedTicketLeg & { currentOdds?: number })[] {
    return legs.map((leg) => {
      const m = allMatches.get(leg.matchId);
      if (!m) return leg;
      const snap = getLiveScoreQuick(m, now);
      let result = leg.result ?? 'pending';
      let currentOdds: number | undefined;
      if (snap.status === 'finished') {
        const full = getFullSimResult(m);
        result = settleMarketSelection(full, leg.marketKey, leg.selectionKey);
      } else {
        const mkts = getFullMarkets(m, now);
        const grp = mkts.find((g) => g.key === leg.marketKey);
        const out = grp?.outcomes.find((o) => o.key === leg.selectionKey);
        if (out) currentOdds = out.odds;
      }
      return {
        ...leg,
        result,
        matchStatus: snap.status,
        liveScore: snap.status === 'upcoming' ? undefined : `${snap.homeScore}:${snap.awayScore}`,
        clockLabel: snap.clockLabel,
        currentOdds,
      };
    });
  }

  app.post('/api/tickets/register', async (req, res) => {
    const auth = await verifyUserBearer(req.headers.authorization);
    if (!auth.ok || !auth.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const b = req.body ?? {};
    const ticketRef = typeof b.ticketRef === 'string' ? b.ticketRef.trim().slice(0, 64) : '';
    const selections = Array.isArray(b.selections) ? (b.selections as SanitizedTicketLeg[]) : [];
    if (!ticketRef || selections.length === 0) {
      res.status(400).json({ error: 'Invalid ticket registration payload.' });
      return;
    }
    if (selections.length > 60) {
      res.status(400).json({
        error: 'You can add up to 60 legs per bet only. Please reduce your teams.',
      });
      return;
    }
    const cleanLegs: SanitizedTicketLeg[] = selections.slice(0, 60).map((s) => ({
      matchId: String(s.matchId ?? ''),
      leagueId: String(s.leagueId ?? ''),
      leagueName: String(s.leagueName ?? ''),
      sport: (s.sport ?? 'football') as SportKey,
      matchLabel: String(s.matchLabel ?? ''),
      marketKey: String(s.marketKey ?? ''),
      marketLabel: String(s.marketLabel ?? ''),
      selectionKey: String(s.selectionKey ?? ''),
      selectionLabel: String(s.selectionLabel ?? ''),
      odds: Number(s.odds) || 1,
      result: (s.result as SanitizedTicketLeg['result']) ?? 'pending',
    }));

    const eff = getEffectivePaymentLimits();
    const stake = Math.max(0, Math.round(Number(b.stake) || 0));
    if (stake < 100 || stake > eff.maxBetAmount) {
      res.status(400).json({
        error: `Kiasi cha dau lazima kiwe kati ya TSh 100 na TSh ${eff.maxBetAmount.toLocaleString()}.`,
      });
      return;
    }
    const maxWin = eff.maxWinAmount;
    const requestedPayout = Math.max(0, Math.round(Number(b.potentialPayout) || 0));
    if (requestedPayout > maxWin) {
      res.status(400).json({
        error: `Potential winning (TSh ${requestedPayout.toLocaleString()}) exceeds max winning limit of TSh ${maxWin.toLocaleString()}. Please reduce teams or lower stake.`,
      });
      return;
    }
    const entry: StoredOfficialTicket = {
      ticketRef,
      ownerUid: auth.uid,
      betType: b.betType === 'express' || b.betType === 'system' ? b.betType : 'single',
      stake,
      originalStake: Math.max(stake, Math.round(Number(b.originalStake) || stake)),
      totalOdds: Math.round((Number(b.totalOdds) || 1) * 100) / 100,
      potentialPayout: requestedPayout,
      status:
        b.status === 'won' || b.status === 'lost' || b.status === 'void' || b.status === 'cashed_out'
          ? b.status
          : 'pending',
      payout: Math.max(0, Math.round(Number(b.payout) || 0)),
      cashedOutAmount: Number(b.cashedOutAmount) || 0,
      partialCashoutTotal: Number(b.partialCashoutTotal) || 0,
      cashoutCount: Number(b.cashoutCount) || 0,
      selections: cleanLegs,
      createdAtIso: typeof b.createdAtIso === 'string' ? b.createdAtIso : new Date().toISOString(),
      settledAtIso: typeof b.settledAtIso === 'string' ? b.settledAtIso : undefined,
    };
    officialTickets.set(ticketRef.toUpperCase(), entry);
    persistTickets();
    res.json({ ok: true, ticketRef });
  });

  app.post('/api/tickets/sync', async (req, res) => {
    const auth = await verifyUserBearer(req.headers.authorization);
    if (!auth.ok || !auth.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const ticketRef = typeof req.body?.ticketRef === 'string' ? req.body.ticketRef.trim() : '';
    const existing = officialTickets.get(ticketRef.toUpperCase());
    if (!existing || existing.ownerUid !== auth.uid) {
      res.json({ ok: false });
      return;
    }
    const nextStatus = req.body?.status;
    if (
      nextStatus === 'pending' ||
      nextStatus === 'won' ||
      nextStatus === 'lost' ||
      nextStatus === 'void' ||
      nextStatus === 'cashed_out'
    ) {
      existing.status = nextStatus;
    }
    if (typeof req.body?.payout === 'number') {
      existing.payout = Math.max(0, Math.round(req.body.payout));
    }
    if (Array.isArray(req.body?.selections)) {
      existing.selections = req.body.selections;
    }
    if (existing.status !== 'pending' && !existing.settledAtIso) {
      existing.settledAtIso = new Date().toISOString();
    }
    persistTickets();
    res.json({ ok: true });
  });

  app.get('/api/tickets/verify/:ticketRef', (req, res) => {
    tickLeagues();
    const key = req.params.ticketRef.trim().toUpperCase();
    const t = officialTickets.get(key);
    if (!t) {
      res.status(404).json({ error: `Ticket reference "${req.params.ticketRef.trim()}" not found.` });
      return;
    }
    const now = Date.now();
    // Strictly return zero PII (no ownerUid, email, phone, or name)
    res.json({
      ticket: {
        ticketRef: t.ticketRef,
        betType: t.betType,
        stake: t.stake,
        originalStake: t.originalStake,
        totalOdds: t.totalOdds,
        potentialPayout: t.potentialPayout,
        status: t.status,
        payout: t.payout,
        cashedOutAmount: t.cashedOutAmount,
        partialCashoutTotal: t.partialCashoutTotal,
        selections: enrichTicketSelections(t.selections, now),
        createdAtIso: t.createdAtIso,
        settledAtIso: t.settledAtIso,
      },
    });
  });

  // --- Server-Controlled Cash Out Engine (Quote + Atomic Execute + Lock) -----
  const activeCashoutLocks = new Set<string>();

  interface CashoutLegInput {
    matchId: string;
    marketKey: string;
    selectionKey: string;
    odds: number;
    result?: string;
  }

  function computeServerCashoutQuote(params: {
    betId: string;
    betType: 'single' | 'express' | 'system';
    stake: number;
    totalOdds: number;
    potentialPayout: number;
    status: string;
    cashoutCount: number;
    selections: CashoutLegInput[];
    now: number;
  }) {
    const { betId, betType, stake, totalOdds, potentialPayout, status, cashoutCount, selections, now } = params;
    const selectionStates: Record<
      string,
      {
        matchStatus: 'upcoming' | 'live' | 'finished' | 'suspended';
        outcomeState: 'pending' | 'won' | 'lost' | 'void';
        liveScore?: string;
        clockLabel?: string;
        currentOdds?: number;
      }
    > = {};

    const makeIneligible = (reason: string) => ({
      betId,
      eligible: false,
      reason,
      fullOffer: 0,
      supportsPartial: false,
      minPartialPct: 20,
      maxPartialPct: 80,
      selectionStates,
    });

    if (status !== 'pending') {
      return makeIneligible(`Bet is already ${status.replace('_', ' ')}.`);
    }
    if (betType === 'system') {
      return makeIneligible('Cash Out Unavailable for System bets.');
    }
    if (!selections || selections.length === 0 || stake < 100) {
      return makeIneligible('Bet does not qualify for Cash Out.');
    }

    let wonProduct = 1;
    let openExpectedProduct = 1;
    let wonLegs = 0;
    let liveLegs = 0;
    let openLegs = 0;
    let lostDetected = false;
    let suspendedDetected = false;

    for (const sel of selections) {
      const k = `${sel.matchId}::${sel.marketKey}::${sel.selectionKey}`;
      const m = allMatches.get(sel.matchId);
      if (!m) {
        selectionStates[k] = { matchStatus: 'suspended', outcomeState: 'pending' };
        suspendedDetected = true;
        continue;
      }
      ensureMatchSimulated(m);
      const snap = getLiveScoreQuick(m, now);
      const liveScore = snap.status === 'upcoming' ? undefined : `${snap.homeScore}:${snap.awayScore}`;

      if (snap.status === 'finished') {
        const full = getFullSimResult(m);
        const legState = settleMarketSelection(full, sel.marketKey, sel.selectionKey);
        selectionStates[k] = {
          matchStatus: 'finished',
          outcomeState: legState,
          liveScore: `${m.homeScore}:${m.awayScore}`,
          clockLabel: 'FT',
        };
        if (legState === 'lost') {
          lostDetected = true;
        } else if (legState === 'won') {
          wonLegs += 1;
          wonProduct *= Math.max(1.01, sel.odds);
        }
        continue;
      }

      openLegs += 1;
      if (snap.status === 'live') {
        liveLegs += 1;
      }
      if (snap.status === 'live' && snap.progressPct >= 93) {
        selectionStates[k] = {
          matchStatus: 'suspended',
          outcomeState: 'pending',
          liveScore,
          clockLabel: snap.clockLabel,
        };
        suspendedDetected = true;
        continue;
      }

      const mkts = getFullMarkets(m, now);
      const grp = mkts.find((g) => g.key === sel.marketKey);
      const out = grp?.outcomes.find((o) => o.key === sel.selectionKey);
      if (!out || !Number.isFinite(out.odds) || out.odds <= 1) {
        selectionStates[k] = {
          matchStatus: snap.status === 'live' ? 'suspended' : 'upcoming',
          outcomeState: 'pending',
          liveScore,
          clockLabel: snap.clockLabel,
        };
        if (snap.status === 'live') {
          suspendedDetected = true;
        } else {
          openExpectedProduct *= 0.96;
        }
        continue;
      }

      selectionStates[k] = {
        matchStatus: snap.status,
        outcomeState: 'pending',
        liveScore,
        clockLabel: snap.clockLabel,
        currentOdds: out.odds,
      };

      // Fair value ratio for an unsettled leg: (lockedOdds / currentMarketOdds) * overround
      // When odds have not changed pre-match, ratio = 1.0 so factor = ~0.985 (NOT sel.odds!)
      const ratio = sel.odds / out.odds;
      const legFactor = Math.min(
        Math.max(1.01, sel.odds) * 0.96,
        Math.max(0.04, ratio * (snap.status === 'live' ? 0.96 : 0.985)),
      );
      openExpectedProduct *= legFactor;
    }

    if (lostDetected) {
      return makeIneligible('Cash Out Unavailable — one or more selections have lost.');
    }
    if (suspendedDetected) {
      return makeIneligible('Cash Out Unavailable — live market temporarily suspended.');
    }
    if (openLegs === 0) {
      return makeIneligible('Cash Out Unavailable — all matches have finished.');
    }

    const maxWin = getEffectivePaymentLimits().maxWinAmount;
    const basePotential = Math.min(maxWin, Math.max(stake, potentialPayout || Math.round(stake * totalOdds)));
    const margin = wonLegs > 0 || liveLegs > 0 ? 0.93 : 0.92;
    let rawOffer = Math.round(stake * wonProduct * openExpectedProduct * margin);

    // Pre-match (0 matches finished won, 0 matches live) cashout can never exceed ~94% of stake
    if (wonLegs === 0 && liveLegs === 0) {
      rawOffer = Math.min(rawOffer, Math.round(stake * 0.94));
    }

    const minOffer = Math.max(50, Math.round(stake * 0.08));
    const maxOffer = Math.min(maxWin, Math.max(minOffer, Math.round(basePotential * 0.94)));
    const fullOffer = Math.min(maxOffer, Math.max(minOffer, rawOffer));

    if (fullOffer < 100) {
      return makeIneligible('Cash Out Unavailable — current offer below TSh 100 minimum.');
    }

    return {
      betId,
      eligible: true,
      reason: undefined as string | undefined,
      fullOffer,
      supportsPartial: false,
      minPartialPct: 20,
      maxPartialPct: 80,
      selectionStates,
    };
  }

  function signCashoutQuote(uid: string, betId: string, fullOffer: number, expiresAt: number): string {
    return hmacSignHex(INTERNAL_SIGNING_SECRET, `cashout:${uid}:${betId}:${fullOffer}:${expiresAt}`);
  }

  app.post('/api/bets/cashout-quote', async (req, res) => {
    const auth = await verifyUserBearer(req.headers.authorization);
    if (!auth.ok || !auth.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    tickLeagues();
    const now = Date.now();
    const betId = typeof req.body?.betId === 'string' ? req.body.betId.trim() : '';
    if (!betId) {
      res.status(400).json({ error: 'Bet reference is required.' });
      return;
    }

    const stored = officialTickets.get(betId.toUpperCase());
    if (stored && stored.ownerUid !== auth.uid) {
      res.status(403).json({ error: 'Not authorized to access this bet.' });
      return;
    }

    const stake = stored ? stored.stake : Math.max(0, Math.round(Number(req.body?.stake) || 0));
    const totalOdds = stored ? stored.totalOdds : Math.max(1, Number(req.body?.totalOdds) || 1);
    const potentialPayout = stored
      ? stored.potentialPayout
      : Math.max(0, Math.round(Number(req.body?.potentialPayout) || 0));
    const betType = stored
      ? stored.betType
      : req.body?.betType === 'express' || req.body?.betType === 'system'
        ? req.body.betType
        : 'single';
    const status = stored ? stored.status : String(req.body?.status ?? 'pending');
    const cashoutCount = stored ? (stored.cashoutCount ?? 0) : Math.max(0, Number(req.body?.cashoutCount) || 0);
    const selections = stored
      ? stored.selections
      : Array.isArray(req.body?.selections)
        ? (req.body.selections as CashoutLegInput[])
        : [];

    const quote = computeServerCashoutQuote({
      betId,
      betType,
      stake,
      totalOdds,
      potentialPayout,
      status,
      cashoutCount,
      selections,
      now,
    });

    if (!quote.eligible) {
      res.json(quote);
      return;
    }

    const expiresAt = now + 25_000;
    const quoteToken = signCashoutQuote(auth.uid, betId, quote.fullOffer, expiresAt);
    res.json({
      ...quote,
      quoteToken,
      expiresAt,
    });
  });

  app.post('/api/bets/cashout', async (req, res) => {
    const auth = await verifyUserBearer(req.headers.authorization);
    if (!auth.ok || !auth.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const betId = typeof req.body?.betId === 'string' ? req.body.betId.trim() : '';
    const mode: 'full' | 'partial' = req.body?.mode === 'partial' ? 'partial' : 'full';
    const partialPct = Math.min(80, Math.max(20, Math.round(Number(req.body?.partialPct) || 50)));
    const quoteToken = typeof req.body?.quoteToken === 'string' ? req.body.quoteToken.trim() : '';
    const quotedFullOffer = Math.round(Number(req.body?.quotedFullOffer) || 0);
    const expiresAt = Number(req.body?.expiresAt) || 0;

    if (!betId) {
      res.status(400).json({ error: 'Bet reference is required.' });
      return;
    }

    const now = Date.now();
    if (!quoteToken || expiresAt < now) {
      res.status(409).json({ error: 'Cash Out offer expired. Please refresh quote.' });
      return;
    }
    const expectedSig = signCashoutQuote(auth.uid, betId, quotedFullOffer, expiresAt);
    if (!safeEqualHex(quoteToken.toLowerCase(), expectedSig.toLowerCase())) {
      res.status(403).json({ error: 'Invalid Cash Out quote signature.' });
      return;
    }

    if (activeCashoutLocks.has(betId.toUpperCase())) {
      res.status(409).json({ error: 'Cash Out already in progress for this bet.' });
      return;
    }

    activeCashoutLocks.add(betId.toUpperCase());
    try {
      tickLeagues();
      const stored = officialTickets.get(betId.toUpperCase());
      if (stored && stored.ownerUid !== auth.uid) {
        res.status(403).json({ error: 'Not authorized to cash out this bet.' });
        return;
      }
      if (stored && stored.status !== 'pending') {
        res.status(409).json({ error: 'Bet has already been settled or cashed out.' });
        return;
      }

      const stake = stored ? stored.stake : Math.max(0, Math.round(Number(req.body?.stake) || 0));
      const totalOdds = stored ? stored.totalOdds : Math.max(1, Number(req.body?.totalOdds) || 1);
      const potentialPayout = stored
        ? stored.potentialPayout
        : Math.max(0, Math.round(Number(req.body?.potentialPayout) || 0));
      const betType = stored
        ? stored.betType
        : req.body?.betType === 'express' || req.body?.betType === 'system'
          ? req.body.betType
          : 'single';
      const cashoutCount = stored ? (stored.cashoutCount ?? 0) : Math.max(0, Number(req.body?.cashoutCount) || 0);
      const selections = stored
        ? stored.selections
        : Array.isArray(req.body?.selections)
          ? (req.body.selections as CashoutLegInput[])
          : [];

      const liveQuote = computeServerCashoutQuote({
        betId,
        betType,
        stake,
        totalOdds,
        potentialPayout,
        status: stored ? stored.status : 'pending',
        cashoutCount,
        selections,
        now,
      });

      if (!liveQuote.eligible) {
        res.status(409).json({ error: liveQuote.reason || 'Cash Out is no longer available.' });
        return;
      }
      // Reject if live offer moved sharply down (>15%) between quote and submit
      if (liveQuote.fullOffer < Math.round(quotedFullOffer * 0.85)) {
        res.status(409).json({
          error: `Cash Out offer changed to TSh ${liveQuote.fullOffer.toLocaleString()}. Please confirm the updated offer.`,
        });
        return;
      }

      if (mode === 'partial' && !liveQuote.supportsPartial) {
        res.status(400).json({ error: 'Partial Cash Out is not available for this bet.' });
        return;
      }

      const approvedPayout =
        mode === 'full' ? liveQuote.fullOffer : Math.max(100, Math.round(liveQuote.fullOffer * (partialPct / 100)));
      const fullCashout = mode === 'full';
      const keepRatio = fullCashout ? 0 : (100 - partialPct) / 100;
      const newRemainingStake = fullCashout ? 0 : Math.max(100, Math.round(stake * keepRatio));
      const newPotentialPayout = fullCashout ? 0 : Math.max(newRemainingStake, Math.round(potentialPayout * keepRatio));
      const nextCashoutCount = cashoutCount + 1;

      if (stored) {
        if (fullCashout) {
          stored.status = 'cashed_out';
          stored.payout = (stored.partialCashoutTotal ?? 0) + approvedPayout;
          stored.cashedOutAmount = (stored.partialCashoutTotal ?? 0) + approvedPayout;
          stored.settledAtIso = new Date(now).toISOString();
        } else {
          stored.stake = newRemainingStake;
          stored.potentialPayout = newPotentialPayout;
          stored.partialCashoutTotal = (stored.partialCashoutTotal ?? 0) + approvedPayout;
          stored.cashoutCount = nextCashoutCount;
        }
        persistTickets();
      }

      res.json({
        ok: true,
        betId,
        fullCashout,
        approvedPayout,
        newRemainingStake,
        newPotentialPayout,
        cashoutCount: nextCashoutCount,
        selectionStates: liveQuote.selectionStates,
      });
    } finally {
      activeCashoutLocks.delete(betId.toUpperCase());
    }
  });

  // --- Auto-Creating & Auto-Settling Daily Jackpots Engine -----------------
  type JackpotTierKey = 'sprint_6' | 'daily_8' | 'mega_12';
  interface StoredDailyJackpot {
    id: string;
    tier: JackpotTierKey;
    sequence: number;
    dayStr: string;
    title: string;
    entryFee: number;
    pool: number;
    status: 'open' | 'settled';
    matchIds: string[];
    matchLabels: string[];
    results?: Record<string, '1' | 'X' | '2'>;
    endsAt: number;
    createdAtMs: number;
    settledAtMs?: number;
    autoCreated: boolean;
  }

  const JACKPOT_TIERS: {
    tier: JackpotTierKey;
    label: string;
    matchCount: number;
    entryFee: number;
    seedPool: number;
  }[] = [
    { tier: 'daily_8', label: 'Daily 8-Match Jackpot', matchCount: 8, entryFee: 1000, seedPool: 8_500_000 },
    { tier: 'mega_12', label: 'Mega 12-Match Jackpot', matchCount: 12, entryFee: 2000, seedPool: 25_000_000 },
    { tier: 'sprint_6', label: 'Sprint 6-Match Jackpot', matchCount: 6, entryFee: 500, seedPool: 2_750_000 },
  ];

  const dailyJackpotsStore = new Map<string, StoredDailyJackpot>();
  try {
    if (fs.existsSync(JACKPOTS_STORE_PATH)) {
      const saved = JSON.parse(fs.readFileSync(JACKPOTS_STORE_PATH, 'utf8')) as StoredDailyJackpot[];
      if (Array.isArray(saved)) {
        for (const jp of saved) {
          if (jp?.id && Array.isArray(jp.matchIds) && jp.matchIds.length > 0) {
            dailyJackpotsStore.set(jp.id, jp);
          }
        }
      }
    }
  } catch {
    // ignore corrupt jackpot store
  }

  function persistDailyJackpots() {
    try {
      const list = [...dailyJackpotsStore.values()].slice(-24);
      fs.writeFileSync(JACKPOTS_STORE_PATH, JSON.stringify(list));
    } catch {
      // non-fatal
    }
  }

  function getMatch1X2Winner(matchId: string): '1' | 'X' | '2' | null {
    const resolved = resolveOrReconstructMatch(matchId);
    if (!resolved) return null;
    if (settleMarketSelection(resolved.simResult, 'main', '1') === 'won') return '1';
    if (settleMarketSelection(resolved.simResult, 'main', 'X') === 'won') return 'X';
    return '2';
  }

  function buildJackpotMatchView(matchId: string, fallbackLabel: string, now: number) {
    const active = allMatches.get(matchId);
    if (active) {
      return serializeOverviewMatch(active, now);
    }

    const parsed = matchId.match(/^(.+)_(\d{4}-\d{2}-\d{2})_s(\d+)_p(\d+)$/);
    const resolved = resolveOrReconstructMatch(matchId);
    if (parsed && resolved) {
      const [, leagueId, dateStr, , pairStr] = parsed;
      const leagueIdx = catalog.findIndex((l) => l.id === leagueId);
      const league = leagueIdx >= 0 ? catalog[leagueIdx] : null;
      const utcMidnight = Date.UTC(
        Number(dateStr.slice(0, 4)),
        Number(dateStr.slice(5, 7)) - 1,
        Number(dateStr.slice(8, 10)),
        0,
        0,
        0,
      );
      const dayIndex = Math.round((utcMidnight - EPOCH_BASE_MS) / DAY_MS);
      const totalRoundsInSeason = league ? Math.max(2, (league.teams.length - 1) * 2) : 2;
      const round = league ? (Math.abs(dayIndex + leagueIdx) % totalRoundsInSeason) + 1 : 1;
      const pairings = league ? getRoundPairings(league.teams, round) : [];
      const pair = pairings[Number(pairStr)];
      if (league && pair) {
        const [home, away] = pair;
        const quickMarkets = pickQuickMarkets(
          buildMarketsForMatch(
            league.sport,
            home.rating,
            away.rating,
            home.attack,
            home.defence,
            away.attack,
            away.defence,
          ),
        );
        return {
          matchId,
          leagueId: league.id,
          leagueName: league.name,
          country: league.country,
          sport: league.sport,
          seasonNumber: 1,
          round,
          kickoffAt: resolved.endsAt - 180_000,
          endsAt: resolved.endsAt,
          dateStr,
          status: now >= resolved.endsAt ? ('finished' as const) : ('upcoming' as const),
          clockLabel: now >= resolved.endsAt ? 'FT' : 'Scheduled',
          minute: 90,
          progressPct: 100,
          homeScore: resolved.homeScore,
          awayScore: resolved.awayScore,
          home: {
            id: home.id,
            name: home.name,
            shortName: home.shortName,
            rating: home.rating,
            colors: home.colors,
            formation: home.formation ?? null,
          },
          away: {
            id: away.id,
            name: away.name,
            shortName: away.shortName,
            rating: away.rating,
            colors: away.colors,
            formation: away.formation ?? null,
          },
          quickMarkets,
          marketsCount: 1,
          events: [],
          stats: null,
          seedHash: '',
          resultHash: '',
          engineVersion: ENGINE_VERSION,
        };
      }
    }

    const parts = fallbackLabel.split(/\s+vs\s+/i);
    const homeName = parts[0]?.trim() || 'Home Team';
    const awayName = parts[1]?.trim() || 'Away Team';
    return {
      matchId,
      leagueId: 'jackpot_pool',
      leagueName: 'VieBet Jackpot Fixture',
      country: 'World',
      sport: 'football' as SportKey,
      seasonNumber: 1,
      round: 1,
      kickoffAt: now,
      endsAt: now,
      dateStr: getDateStrForDayIndex(getEatDayIndex(now)),
      status: resolved && now >= resolved.endsAt ? ('finished' as const) : ('upcoming' as const),
      clockLabel: resolved && now >= resolved.endsAt ? 'FT' : 'Scheduled',
      minute: 90,
      progressPct: 100,
      homeScore: resolved?.homeScore ?? 0,
      awayScore: resolved?.awayScore ?? 0,
      home: {
        id: 1,
        name: homeName,
        shortName: homeName.slice(0, 3).toUpperCase(),
        rating: 75,
        colors: { primary: '#9CE800', secondary: '#1B2023' },
        formation: null,
      },
      away: {
        id: 2,
        name: awayName,
        shortName: awayName.slice(0, 3).toUpperCase(),
        rating: 74,
        colors: { primary: '#38BDF8', secondary: '#1B2023' },
        formation: null,
      },
      quickMarkets: {
        main: {
          key: 'main',
          label: '1X2',
          category: 'Main',
          outcomes: [
            { key: '1', label: 'Home', odds: 2.1 },
            { key: 'X', label: 'Draw', odds: 3.3 },
            { key: '2', label: 'Away', odds: 3.1 },
          ],
        },
        total: null,
        btts: null,
      },
      marketsCount: 1,
      events: [],
      stats: null,
      seedHash: '',
      resultHash: '',
      engineVersion: ENGINE_VERSION,
    };
  }

  function ensureDailyJackpots(now = Date.now()) {
    let changed = false;
    const todayStr = getDateStrForDayIndex(getEatDayIndex(now));

    // 1. Auto-settle any open jackpot whose matches have ALL finished
    for (const jp of dailyJackpotsStore.values()) {
      if (jp.status !== 'open') continue;
      let maxEnd = jp.endsAt || 0;
      for (const mId of jp.matchIds) {
        const m = allMatches.get(mId) || resolveOrReconstructMatch(mId);
        if (m && m.endsAt > maxEnd) maxEnd = m.endsAt;
      }
      if (maxEnd > 0 && maxEnd !== jp.endsAt) {
        jp.endsAt = maxEnd;
        changed = true;
      }
      if (now >= maxEnd && maxEnd > 0) {
        const results: Record<string, '1' | 'X' | '2'> = {};
        for (const mId of jp.matchIds) {
          results[mId] = getMatch1X2Winner(mId) ?? '1';
        }
        jp.status = 'settled';
        jp.results = results;
        jp.settledAtMs = now;
        changed = true;
      }
    }

    // 2. Ensure each tier always has an open daily jackpot (auto-creating the next one-by-one when finished)
    const upcomingPool = [...allMatches.values()]
      .filter((m) => m.sport === 'football' && m.kickoffAt > now + 90_000 && now < m.endsAt)
      .sort((a, b) => a.kickoffAt - b.kickoffAt);

    const usedInOpen = new Set<string>();
    for (const jp of dailyJackpotsStore.values()) {
      if (jp.status === 'open') {
        for (const mId of jp.matchIds) usedInOpen.add(mId);
      }
    }

    for (const cfg of JACKPOT_TIERS) {
      const hasOpen = [...dailyJackpotsStore.values()].some(
        (jp) => jp.tier === cfg.tier && jp.status === 'open',
      );
      if (hasOpen) continue;

      let maxSeq = 0;
      for (const jp of dailyJackpotsStore.values()) {
        if (jp.tier === cfg.tier && jp.sequence > maxSeq) maxSeq = jp.sequence;
      }
      const nextSeq = maxSeq + 1;

      const freshFirst = upcomingPool.filter((m) => !usedInOpen.has(m.matchId));
      const picked = [...freshFirst.slice(0, cfg.matchCount)];
      if (picked.length < cfg.matchCount) {
        for (const m of upcomingPool) {
          if (picked.length >= cfg.matchCount) break;
          if (!picked.some((p) => p.matchId === m.matchId)) {
            picked.push(m);
          }
        }
      }
      if (picked.length < 4) continue;

      for (const m of picked) usedInOpen.add(m.matchId);
      const endsAt = Math.max(...picked.map((m) => m.endsAt));
      const cleanDate = todayStr.replace(/-/g, '');
      const id = `jp_auto_${cfg.tier}_${cleanDate}_${nextSeq}`;
      const newJp: StoredDailyJackpot = {
        id,
        tier: cfg.tier,
        sequence: nextSeq,
        dayStr: todayStr,
        title: `${cfg.label} #${nextSeq}`,
        entryFee: cfg.entryFee,
        pool: cfg.seedPool,
        status: 'open',
        matchIds: picked.map((m) => m.matchId),
        matchLabels: picked.map((m) => `${m.home.name} vs ${m.away.name}`),
        endsAt,
        createdAtMs: now,
        autoCreated: true,
      };
      dailyJackpotsStore.set(id, newJp);
      changed = true;
    }

    if (changed) {
      // Keep open + latest 14 settled
      const openList = [...dailyJackpotsStore.values()].filter((j) => j.status === 'open');
      const settledList = [...dailyJackpotsStore.values()]
        .filter((j) => j.status === 'settled')
        .sort((a, b) => (b.settledAtMs || b.createdAtMs) - (a.settledAtMs || a.createdAtMs))
        .slice(0, 14);
      dailyJackpotsStore.clear();
      for (const j of [...openList, ...settledList]) {
        dailyJackpotsStore.set(j.id, j);
      }
      persistDailyJackpots();
    }
  }

  ensureDailyJackpots(Date.now());
  setInterval(() => ensureDailyJackpots(Date.now()), 5000);

  app.get('/api/jackpots/daily', (_req, res) => {
    const now = Date.now();
    tickLeagues();
    ensureDailyJackpots(now);
    const ordered = [...dailyJackpotsStore.values()].sort((a, b) => {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
      if (a.status === 'open') return b.pool - a.pool;
      return (b.settledAtMs || b.createdAtMs) - (a.settledAtMs || a.createdAtMs);
    });
    const enriched = ordered.map((jp) => ({
      ...jp,
      matches: jp.matchIds.map((mId, idx) =>
        buildJackpotMatchView(mId, jp.matchLabels[idx] || `Match ${idx + 1}`, now),
      ),
    }));
    res.json({ jackpots: enriched });
  });

  app.post('/api/jackpots/resolve-matches', (req, res) => {
    const matchIds = Array.isArray(req.body?.matchIds)
      ? (req.body.matchIds as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 20)
      : [];
    const matchLabels = Array.isArray(req.body?.matchLabels)
      ? (req.body.matchLabels as unknown[]).map((x) => (typeof x === 'string' ? x : ''))
      : [];
    const now = Date.now();
    tickLeagues();
    const matches = matchIds.map((mId, idx) =>
      buildJackpotMatchView(mId, matchLabels[idx] || `Match ${idx + 1}`, now),
    );
    const results: Record<string, '1' | 'X' | '2'> = {};
    let allFinished = matches.length > 0;
    for (const m of matches) {
      if (m.status === 'finished') {
        results[m.matchId] = getMatch1X2Winner(m.matchId) ?? '1';
      } else {
        allFinished = false;
      }
    }
    res.json({ matches, results, allFinished });
  });

  app.post('/api/jackpots/add-pool', async (req, res) => {
    const auth = await verifyUserBearer(req.headers.authorization);
    if (!auth.ok || !auth.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const jackpotId = typeof req.body?.jackpotId === 'string' ? req.body.jackpotId.trim() : '';
    const delta = Math.max(0, Math.round(Number(req.body?.delta) || 0));
    const target = dailyJackpotsStore.get(jackpotId);
    if (target && target.status === 'open' && delta > 0 && delta <= 100_000_000) {
      target.pool += delta;
      persistDailyJackpots();
    }
    res.json({ ok: true });
  });

  app.post('/api/admin/roles/invalidate', async (req, res) => {
    const adminCheck = await verifyAdminBearer(req.headers.authorization);
    if (!adminCheck.ok) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const targetUid = typeof req.body?.uid === 'string' ? req.body.uid.trim() : '';
    if (targetUid) adminRoleCache.delete(targetUid);
    else adminRoleCache.clear();
    res.json({ ok: true });
  });

  // --- Predictor Website, Admin API Keys & All-Games Pre-Seed Prediction API (/api/v1/*) ---
  interface StoredApiKey {
    id: string;
    name: string;
    prefix: string;
    last4: string;
    keyHash: string;
    active: boolean;
    scope: 'all';
    createdBy: string;
    createdAt: number;
    lastUsedAt?: number;
    requestCount: number;
  }

  const apiKeysStore = new Map<string, StoredApiKey>();
  try {
    if (fs.existsSync(API_KEYS_STORE_PATH)) {
      const saved = JSON.parse(fs.readFileSync(API_KEYS_STORE_PATH, 'utf8')) as StoredApiKey[];
      if (Array.isArray(saved)) {
        for (const item of saved) {
          if (item?.id && item.keyHash) apiKeysStore.set(item.id, item);
        }
      }
    }
  } catch {
    // ignore corrupt key store
  }

  let apiKeysPersistTimer: ReturnType<typeof setTimeout> | null = null;
  function persistApiKeys(immediate = false) {
    const writeNow = () => {
      try {
        fs.writeFileSync(API_KEYS_STORE_PATH, JSON.stringify([...apiKeysStore.values()]));
      } catch {
        // non-fatal
      }
    };
    if (immediate) {
      if (apiKeysPersistTimer) {
        clearTimeout(apiKeysPersistTimer);
        apiKeysPersistTimer = null;
      }
      writeNow();
      return;
    }
    if (apiKeysPersistTimer) return;
    apiKeysPersistTimer = setTimeout(() => {
      apiKeysPersistTimer = null;
      writeNow();
    }, 1000);
  }

  function extractRawApiKey(req: express.Request): string {
    const xApiKey = typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'].trim() : '';
    if (xApiKey) return xApiKey;
    const auth = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
    if (auth.startsWith('Bearer vb_')) return auth.slice(7).trim();
    return '';
  }

  function verifyApiKeyHeader(req: express.Request): { ok: boolean; key?: StoredApiKey; error?: string } {
    const raw = extractRawApiKey(req);
    if (!raw || raw.length > 256) {
      return { ok: false, error: 'Missing API key. Pass x-api-key or Authorization: Bearer vb_live_... header.' };
    }
    const candidateHash = sha256(raw);
    for (const rec of apiKeysStore.values()) {
      if (safeEqualHex(rec.keyHash, candidateHash)) {
        if (!rec.active) {
          return { ok: false, error: 'This API key has been revoked by an administrator.' };
        }
        rec.lastUsedAt = Date.now();
        rec.requestCount = (rec.requestCount || 0) + 1;
        persistApiKeys(false);
        return { ok: true, key: rec };
      }
    }
    return { ok: false, error: 'Invalid API key.' };
  }

  async function verifyPredictorAccess(req: express.Request): Promise<{
    ok: boolean;
    mode: 'public' | 'api_key' | 'admin' | 'denied';
    error?: string;
  }> {
    const rawKey = extractRawApiKey(req);
    if (rawKey) {
      const keyRes = verifyApiKeyHeader(req);
      if (keyRes.ok) return { ok: true, mode: 'api_key' };
      return { ok: false, mode: 'denied', error: keyRes.error };
    }
    const adminCheck = await verifyAdminBearer(req.headers.authorization);
    if (adminCheck.ok) return { ok: true, mode: 'admin' };
    if (paymentSettings.predictorPublic) return { ok: true, mode: 'public' };
    return {
      ok: false,
      mode: 'denied',
      error: 'Predictor website is Private. Enter a valid Admin-issued API key or sign in as Admin.',
    };
  }

  const PREDICTOR_GAME_CATALOG = [
    { id: 'aviator', category: 'Crash', getPath: '/api/v1/aviator/next-crash', postPath: '/api/v1/aviator/predict', description: 'Live & upcoming pre-crash multipliers + seed chain' },
    { id: 'sports', category: 'Sportsbook', getPath: '/api/v1/sports/predict', postPath: '/api/v1/sports/predict', description: 'Exact committed scores, 1X2, BTTS & O/U across all 17 sports' },
    { id: 'jackpots', category: 'Jackpots', getPath: '/api/v1/jackpots/predict', postPath: '/api/v1/jackpots/predict', description: 'Pick-1X2 full slip predictions for open daily jackpots' },
    { id: 'jetx', category: 'Flight Crash', getPath: '/api/v1/flight/jetx', postPath: '/api/v1/flight/predict', description: 'Pre-seeded JetX next flight crash point' },
    { id: 'air-ace', category: 'Flight Crash', getPath: '/api/v1/flight/air-ace', postPath: '/api/v1/flight/predict', description: 'Pre-seeded Air Ace next flight crash point' },
    { id: 'navigator', category: 'Flight Crash', getPath: '/api/v1/flight/navigator', postPath: '/api/v1/flight/predict', description: 'Pre-seeded Navigator next flight crash point' },
    { id: 'fury-flight', category: 'Flight Crash', getPath: '/api/v1/flight/fury-flight', postPath: '/api/v1/flight/predict', description: 'Pre-seeded Fury Flight next crash point' },
    { id: 'coinflip', category: 'Casino', getPath: '/api/v1/casino/coinflip', postPath: '/api/v1/casino/coinflip/predict', description: 'Pre-seeded Heads / Tails next flip outcome' },
    { id: 'roulette', category: 'Casino', getPath: '/api/v1/casino/roulette', postPath: '/api/v1/casino/roulette/predict', description: 'Pre-seeded European Roulette next pocket & color' },
    { id: 'mines', category: 'Casino', getPath: '/api/v1/casino/mines', postPath: '/api/v1/casino/mines/predict', description: 'Pre-seeded 5x5 Mines grid safe tiles & mine positions' },
    { id: 'tower', category: 'Casino', getPath: '/api/v1/casino/tower', postPath: '/api/v1/casino/tower/predict', description: 'Pre-seeded 8-floor Dragon Tower safe path' },
    { id: 'hilo', category: 'Casino', getPath: '/api/v1/casino/hilo', postPath: '/api/v1/casino/hilo/predict', description: 'Pre-seeded Hi-Lo opening card & next streak cards' },
    { id: 'penalty', category: 'Casino', getPath: '/api/v1/casino/penalty', postPath: '/api/v1/casino/penalty/predict', description: 'Pre-seeded 5-kick Penalty keeper dive zones' },
    { id: 'blackjack', category: 'Casino', getPath: '/api/v1/casino/blackjack', postPath: '/api/v1/casino/blackjack/predict', description: 'Pre-seeded Blackjack initial hand & dealer hole card' },
    { id: 'poker', category: 'Casino', getPath: '/api/v1/casino/poker', postPath: '/api/v1/casino/poker/predict', description: 'Pre-seeded Video Poker deal hand & replacement cards' },
    { id: 'slot777', category: 'Casino', getPath: '/api/v1/casino/slot777', postPath: '/api/v1/casino/slot777/predict', description: 'Pre-seeded Multi Hot 777 3x3 reel outcome & win lines' },
    { id: 'wheel', category: 'Casino', getPath: '/api/v1/casino/wheel', postPath: '/api/v1/casino/wheel/predict', description: 'Pre-seeded Mega Wheel segment index & multiplier' },
    { id: 'dice', category: 'Casino', getPath: '/api/v1/casino/dice', postPath: '/api/v1/casino/dice/predict', description: 'Pre-seeded Dice roll (0.00 - 99.99)' },
    { id: 'plinko', category: 'Casino', getPath: '/api/v1/casino/plinko', postPath: '/api/v1/casino/plinko/predict', description: 'Pre-seeded Plinko ball path, bucket & multiplier' },
    { id: 'keno', category: 'Casino', getPath: '/api/v1/casino/keno', postPath: '/api/v1/casino/keno/predict', description: 'Pre-seeded Keno 10 drawn numbers (1-40)' },
    { id: 'baccarat', category: 'Casino', getPath: '/api/v1/casino/baccarat', postPath: '/api/v1/casino/baccarat/predict', description: 'Pre-seeded Baccarat player/banker cards & winner' },
    { id: 'scratch', category: 'Casino', getPath: '/api/v1/casino/scratch', postPath: '/api/v1/casino/scratch/predict', description: 'Pre-seeded Scratch Card 3x3 reveal & multiplier' },
    { id: 'limbo', category: 'Casino', getPath: '/api/v1/casino/limbo', postPath: '/api/v1/casino/limbo/predict', description: 'Pre-seeded Limbo target multiplier crash result' },
    { id: 'sicbo', category: 'Casino', getPath: '/api/v1/casino/sicbo', postPath: '/api/v1/casino/sicbo/predict', description: 'Pre-seeded Sic Bo 3-dice total & triple flag' },
  ] as const;

  function buildAviatorPredictionPayload(opts?: { count?: number; reseedNext?: boolean }) {
    tickCrash();
    const now = Date.now();
    const count = Math.min(10, Math.max(1, Math.round(Number(opts?.count) || 5)));

    if (opts?.reseedNext) {
      const nextIdx = (crashState.roundIdx + 1) % CRASH_CHAIN_SIZE;
      const freshSeed = randomBytes(32).toString('hex');
      crashChainSeeds[nextIdx] = freshSeed;
    }

    const countdownMs =
      crashState.phase === 'betting'
        ? Math.max(0, BETTING_DURATION_MS - (now - crashState.phaseStartedAt))
        : 0;

    const upcomingRounds: {
      roundId: number;
      offset: number;
      crashPoint: number;
      seedHash: string;
      seed: string;
    }[] = [];

    for (let k = 1; k <= count; k++) {
      const idx = (crashState.roundIdx + k) % CRASH_CHAIN_SIZE;
      const s = crashChainSeeds[idx];
      upcomingRounds.push({
        roundId: crashState.roundId + k,
        offset: k,
        crashPoint: computeCrashPointFromSeed(s),
        seedHash: sha256(s),
        seed: s,
      });
    }

    return {
      game: 'aviator',
      serverTime: now,
      currentRound: {
        roundId: crashState.roundId,
        phase: crashState.phase,
        countdownMs,
        currentMultiplier: crashState.currentMultiplier,
        predictedCrashPoint: crashState.crashPoint,
        seedHash: crashState.seedHash,
        seed: crashState.seed,
      },
      nextRound: upcomingRounds[0],
      upcomingRounds,
      recentHistory: crashState.history.slice(0, 12).map((h) => ({
        roundId: h.roundId,
        crashPoint: h.crashPoint,
        seedHash: h.seedHash,
      })),
    };
  }

  function buildSportsPredictionPayload(opts?: {
    matchId?: string;
    sport?: string;
    status?: string;
    limit?: number;
  }) {
    tickLeagues();
    const now = Date.now();
    const limit = Math.min(60, Math.max(1, Math.round(Number(opts?.limit) || 20)));
    const sportFilter = typeof opts?.sport === 'string' && opts.sport ? opts.sport : 'all';
    const statusFilter = typeof opts?.status === 'string' && opts.status ? opts.status : 'upcoming_or_live';

    let list: InternalMatch[] = [];
    if (opts?.matchId) {
      const single = allMatches.get(opts.matchId);
      if (single) list = [single];
    } else {
      for (const m of allMatches.values()) {
        if (sportFilter !== 'all' && m.sport !== sportFilter) continue;
        const st = now < m.kickoffAt ? 'upcoming' : now >= m.endsAt ? 'finished' : 'live';
        if (statusFilter === 'upcoming_or_live' && st === 'finished') continue;
        if (
          statusFilter !== 'all' &&
          statusFilter !== 'upcoming_or_live' &&
          st !== statusFilter
        ) {
          continue;
        }
        list.push(m);
      }
      list.sort((a, b) => a.kickoffAt - b.kickoffAt);
      list = list.slice(0, limit);
    }

    const predictions = list.map((m) => {
      ensureMatchSimulated(m);
      const st = now < m.kickoffAt ? 'upcoming' : now >= m.endsAt ? 'finished' : 'live';
      const snap = getLiveScoreQuick(m, now);
      const totalGoals = m.homeScore + m.awayScore;
      const pick1X2 = m.winner === 'home' ? '1' : m.winner === 'away' ? '2' : 'X';
      return {
        matchId: m.matchId,
        leagueName: m.leagueName,
        sport: m.sport,
        status: st,
        clockLabel: snap.clockLabel,
        kickoffAt: m.kickoffAt,
        homeTeam: m.home.name,
        awayTeam: m.away.name,
        currentScore: `${snap.homeScore}:${snap.awayScore}`,
        predictedFinalScore: `${m.homeScore}:${m.awayScore}`,
        predictedHomeScore: m.homeScore,
        predictedAwayScore: m.awayScore,
        predicted1X2: pick1X2,
        predictedDoubleChance:
          pick1X2 === '1' ? '1X' : pick1X2 === '2' ? 'X2' : '1X / X2',
        predictedBTTS: m.homeScore > 0 && m.awayScore > 0 ? 'Yes' : 'No',
        predictedTotal25: totalGoals > 2.5 ? 'Over 2.5' : 'Under 2.5',
        periods: m.periods,
        seedHash: m.seedHash,
        resultHash: m.resultHash,
      };
    });

    return {
      game: 'sports',
      serverTime: now,
      count: predictions.length,
      predictions,
    };
  }

  function buildJackpotsPredictionPayload(opts?: { jackpotId?: string }) {
    const now = Date.now();
    tickLeagues();
    ensureDailyJackpots(now);
    const open = [...dailyJackpotsStore.values()].filter((jp) =>
      opts?.jackpotId ? jp.id === opts.jackpotId : jp.status === 'open',
    );
    return {
      game: 'jackpots',
      serverTime: now,
      jackpots: open.map((jp) => {
        const picks: Record<string, '1' | 'X' | '2'> = {};
        const matches = jp.matchIds.map((mId, idx) => {
          const winner = getMatch1X2Winner(mId) ?? '1';
          picks[mId] = winner;
          const resolved = resolveOrReconstructMatch(mId);
          return {
            matchId: mId,
            label: jp.matchLabels[idx] || `Match ${idx + 1}`,
            predicted1X2: winner,
            predictedScore: resolved ? `${resolved.homeScore}:${resolved.awayScore}` : null,
          };
        });
        return {
          jackpotId: jp.id,
          title: jp.title,
          entryFee: jp.entryFee,
          pool: jp.pool,
          status: jp.status,
          predictedPicks: picks,
          matches,
        };
      }),
    };
  }

  function buildCasinoPredictionPayload(
    rawGameId: string,
    params: Record<string, unknown> = {},
    forceNew = false,
  ) {
    const gameId = normalizeCasinoGameId(rawGameId);
    const queued = peekOrCreateCasinoSeed(gameId, params, forceNew);
    const { seed, seedHash, predictionId } = queued;
    const effParams = { ...queued.params, ...params };

    if (gameId === 'coinflip') {
      const outcome: 'heads' | 'tails' = parseInt(seedHash.slice(0, 8), 16) % 2 === 0 ? 'heads' : 'tails';
      return {
        game: 'coinflip',
        predictionId,
        seedHash,
        status: 'seeded_for_next_round',
        predictedOutcome: { outcome, multiplier: 1.96 },
      };
    }

    if (gameId === 'mines') {
      const minesCount = Math.min(12, Math.max(1, Math.round(Number(effParams.minesCount) || 3)));
      const { minePositions, safeTiles } = buildMinesBoardFromSeed(seed, minesCount);
      return {
        game: 'mines',
        predictionId,
        seedHash,
        status: 'seeded_for_next_round',
        predictedOutcome: {
          minesCount,
          minePositions,
          safeTiles,
          safeCount: safeTiles.length,
        },
      };
    }

    if (gameId === 'tower') {
      const difficulty: 'easy' | 'medium' | 'hard' =
        effParams.difficulty === 'easy' || effParams.difficulty === 'hard' ? effParams.difficulty : 'medium';
      const { cols, levelBombs, safeCols } = buildTowerBombsFromSeed(seed, difficulty);
      return {
        game: 'tower',
        predictionId,
        seedHash,
        status: 'seeded_for_next_round',
        predictedOutcome: {
          difficulty,
          cols,
          safePathOnePerFloor: safeCols.map((row) => row[0]),
          safeColsPerFloor: safeCols,
          levelBombs,
        },
      };
    }

    if (gameId === 'hilo') {
      const openingCard = cardFromSeedStep(seed, 0);
      const upcomingCards = [1, 2, 3, 4, 5].map((sIdx) => cardFromSeedStep(seed, sIdx));
      return {
        game: 'hilo',
        predictionId,
        seedHash,
        status: 'seeded_for_next_round',
        predictedOutcome: {
          openingCard,
          upcomingCards,
          firstStepAdvice: upcomingCards[0].rank >= openingCard.rank ? 'higher' : 'lower',
        },
      };
    }

    if (gameId === 'penalty') {
      const rounds = [0, 1, 2, 3, 4].map((rIdx) => {
        const keeperZones = penaltyKeeperZonesForRound(seed, rIdx);
        const safeZones = [0, 1, 2, 3, 4].filter((z) => !keeperZones.includes(z));
        return { round: rIdx + 1, keeperZones, safeZones };
      });
      return {
        game: 'penalty',
        predictionId,
        seedHash,
        status: 'seeded_for_next_round',
        predictedOutcome: { rounds },
      };
    }

    if (gameId === 'blackjack') {
      const deck = createShuffledDeckFromSeed(seed);
      const playerCards = [deck.pop()!, deck.pop()!];
      const dealerCards = [deck.pop()!, deck.pop()!];
      const nextDrawCards = [deck.pop()!, deck.pop()!, deck.pop()!];
      return {
        game: 'blackjack',
        predictionId,
        seedHash,
        status: 'seeded_for_next_round',
        predictedOutcome: {
          playerInitialCards: playerCards,
          playerInitialScore: bjHandScore(playerCards).total,
          dealerInitialCards: dealerCards,
          dealerFullStartScore: bjHandScore(dealerCards).total,
          nextDrawCards,
        },
      };
    }

    if (gameId === 'poker') {
      const deck = createShuffledDeckFromSeed(seed);
      const initialHand = [deck.pop()!, deck.pop()!, deck.pop()!, deck.pop()!, deck.pop()!];
      const replacementPool = [deck.pop()!, deck.pop()!, deck.pop()!, deck.pop()!, deck.pop()!];
      const evalInitial = evaluateVideoPokerHand(initialHand);
      return {
        game: 'poker',
        predictionId,
        seedHash,
        status: 'seeded_for_next_round',
        predictedOutcome: {
          initialHand,
          initialHandRank: evalInitial.handName,
          recommendedHoldIndices: evalInitial.winningIndices,
          replacementPool,
        },
      };
    }

    const stake = Math.max(100, Math.round(Number(effParams.stake) || 1000));
    const roundRes = runInstantCasinoRound(gameId, seed, stake, effParams);
    if (roundRes.status !== 200) {
      return null;
    }
    return {
      game: gameId,
      predictionId,
      seedHash,
      status: 'seeded_for_next_round',
      predictedOutcome: roundRes.body,
    };
  }

  // --- Admin API Key & Predictor Visibility Management ---
  app.get('/api/admin/api-keys', async (req, res) => {
    const adminCheck = await verifyAdminBearer(req.headers.authorization);
    if (!adminCheck.ok) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const keys = [...apiKeysStore.values()]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(({ keyHash: _omit, ...rest }) => rest);
    res.json({ keys, predictorPublic: paymentSettings.predictorPublic });
  });

  app.post('/api/admin/api-keys', async (req, res) => {
    const adminCheck = await verifyAdminBearer(req.headers.authorization);
    if (!adminCheck.ok || !adminCheck.uid) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const name = (rawName || 'VieBet Predictor Key').slice(0, 64);
    const rawKey = `vb_live_${randomBytes(24).toString('hex')}`;
    const id = `key_${Date.now()}_${randomBytes(3).toString('hex')}`;
    const record: StoredApiKey = {
      id,
      name,
      prefix: rawKey.slice(0, 14),
      last4: rawKey.slice(-4),
      keyHash: sha256(rawKey),
      active: true,
      scope: 'all',
      createdBy: adminCheck.uid,
      createdAt: Date.now(),
      requestCount: 0,
    };
    apiKeysStore.set(id, record);
    persistApiKeys(true);
    const { keyHash: _omit, ...safeMeta } = record;
    res.status(201).json({ ok: true, apiKey: { ...safeMeta, rawKey } });
  });

  app.patch('/api/admin/api-keys/:id', async (req, res) => {
    const adminCheck = await verifyAdminBearer(req.headers.authorization);
    if (!adminCheck.ok) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const target = apiKeysStore.get(req.params.id);
    if (!target) {
      res.status(404).json({ error: 'API key not found.' });
      return;
    }
    if (typeof req.body?.active === 'boolean') target.active = req.body.active;
    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      target.name = req.body.name.trim().slice(0, 64);
    }
    persistApiKeys(true);
    const { keyHash: _omit, ...safeMeta } = target;
    res.json({ ok: true, key: safeMeta });
  });

  app.delete('/api/admin/api-keys/:id', async (req, res) => {
    const adminCheck = await verifyAdminBearer(req.headers.authorization);
    if (!adminCheck.ok) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const deleted = apiKeysStore.delete(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'API key not found.' });
      return;
    }
    persistApiKeys(true);
    res.json({ ok: true });
  });

  app.put('/api/admin/predictor/visibility', async (req, res) => {
    const adminCheck = await verifyAdminBearer(req.headers.authorization);
    if (!adminCheck.ok) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    paymentSettings.predictorPublic = Boolean(req.body?.predictorPublic);
    paymentSettings.updatedAt = Date.now();
    persistPaymentSettings();
    res.json({
      ok: true,
      predictorPublic: paymentSettings.predictorPublic,
    });
  });

  // --- Dual-Database Failover Configuration (2 Separate Firebase Accounts) ---
  interface StoredSecondaryDbConfig {
    apiKey: string;
    authDomain: string;
    projectId: string;
    appId: string;
    firestoreDatabaseId: string;
    storageBucket?: string;
    messagingSenderId?: string;
    oAuthClientId?: string;
    failoverMode: 'auto' | 'primary' | 'secondary';
    updatedAt: number;
  }

  const HARDCODED_SECONDARY_DB: StoredSecondaryDbConfig = {
    projectId: 'ai-studio-applet-webapp-813d0',
    appId: '1:1013207397893:web:f25500242b563137d58e6c',
    apiKey: 'AIzaSyCRVX1dZOVDszoE7xicgElk5AhIGr0DVK0',
    authDomain: 'ai-studio-applet-webapp-813d0.firebaseapp.com',
    firestoreDatabaseId: 'ai-studio-e740ac59-6c83-4958-9324-7f2c95fad57d',
    storageBucket: 'ai-studio-applet-webapp-813d0.firebasestorage.app',
    messagingSenderId: '1013207397893',
    oAuthClientId: '1013207397893-lu27d5dcj2di21h4cdlddjbugatiuifv.apps.googleusercontent.com',
    failoverMode: 'auto',
    updatedAt: Date.now(),
  };

  function loadStoredSecondaryDb(): StoredSecondaryDbConfig {
    try {
      if (fs.existsSync(SECONDARY_DB_CONFIG_PATH)) {
        const parsed = JSON.parse(
          fs.readFileSync(SECONDARY_DB_CONFIG_PATH, 'utf8'),
        ) as Partial<StoredSecondaryDbConfig>;
        if (parsed?.apiKey && parsed?.projectId && parsed?.appId && parsed?.authDomain) {
          return {
            apiKey: String(parsed.apiKey).trim(),
            authDomain: String(parsed.authDomain).trim(),
            projectId: String(parsed.projectId).trim(),
            appId: String(parsed.appId).trim(),
            firestoreDatabaseId: String(parsed.firestoreDatabaseId || '(default)').trim() || '(default)',
            storageBucket: parsed.storageBucket ? String(parsed.storageBucket).trim() : undefined,
            messagingSenderId: parsed.messagingSenderId
              ? String(parsed.messagingSenderId).trim()
              : undefined,
            oAuthClientId: parsed.oAuthClientId
              ? String(parsed.oAuthClientId).trim()
              : undefined,
            failoverMode:
              parsed.failoverMode === 'primary' || parsed.failoverMode === 'secondary'
                ? parsed.failoverMode
                : 'auto',
            updatedAt: Number(parsed.updatedAt) || Date.now(),
          };
        }
        if (parsed?.failoverMode) {
          return {
            ...HARDCODED_SECONDARY_DB,
            failoverMode:
              parsed.failoverMode === 'primary' || parsed.failoverMode === 'secondary'
                ? parsed.failoverMode
                : 'auto',
            updatedAt: Number(parsed.updatedAt) || Date.now(),
          };
        }
      }
    } catch {
      // ignore corrupt secondary db config
    }

    const envApiKey = (process.env.VITE_SECONDARY_FIREBASE_API_KEY || '').trim();
    const envProjectId = (process.env.VITE_SECONDARY_FIREBASE_PROJECT_ID || '').trim();
    const envAppId = (process.env.VITE_SECONDARY_FIREBASE_APP_ID || '').trim();
    const envAuthDomain = (
      process.env.VITE_SECONDARY_FIREBASE_AUTH_DOMAIN ||
      (envProjectId ? `${envProjectId}.firebaseapp.com` : '')
    ).trim();
    if (envApiKey && envProjectId && envAppId && envAuthDomain) {
      return {
        apiKey: envApiKey,
        authDomain: envAuthDomain,
        projectId: envProjectId,
        appId: envAppId,
        firestoreDatabaseId: (process.env.VITE_SECONDARY_FIREBASE_DATABASE_ID || '(default)').trim(),
        failoverMode: 'auto',
        updatedAt: Date.now(),
      };
    }
    return { ...HARDCODED_SECONDARY_DB };
  }

  app.get('/api/db/failover-config', (_req, res) => {
    const stored = loadStoredSecondaryDb();
    const configured = Boolean(
      stored && stored.apiKey && stored.projectId && stored.appId && stored.authDomain,
    );
    res.json({
      configured,
      isHardcodedDefault: stored.projectId === HARDCODED_SECONDARY_DB.projectId,
      failoverMode: stored?.failoverMode ?? 'auto',
      config: configured
        ? {
            apiKey: stored.apiKey,
            authDomain: stored.authDomain,
            projectId: stored.projectId,
            appId: stored.appId,
            firestoreDatabaseId: stored.firestoreDatabaseId || '(default)',
            storageBucket: stored.storageBucket,
            messagingSenderId: stored.messagingSenderId,
            oAuthClientId: stored.oAuthClientId,
          }
        : null,
      updatedAt: stored?.updatedAt ?? null,
    });
  });

  app.put('/api/admin/db/failover-config', async (req, res) => {
    const adminCheck = await verifyAdminBearer(req.headers.authorization);
    if (!adminCheck.ok) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }

    const rawPolicy = req.body?.failoverMode;
    const failoverMode: 'auto' | 'primary' | 'secondary' =
      rawPolicy === 'primary' || rawPolicy === 'secondary' ? rawPolicy : 'auto';

    const existing = loadStoredSecondaryDb();
    const hasIncomingConfig =
      typeof req.body?.projectId === 'string' && req.body.projectId.trim().length > 0;

    let nextStored: StoredSecondaryDbConfig;
    if (hasIncomingConfig) {
      const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
      const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId.trim() : '';
      const appId = typeof req.body?.appId === 'string' ? req.body.appId.trim() : '';
      const authDomain = (
        typeof req.body?.authDomain === 'string' && req.body.authDomain.trim()
          ? req.body.authDomain.trim()
          : `${projectId}.firebaseapp.com`
      ).slice(0, 180);
      const firestoreDatabaseId =
        typeof req.body?.firestoreDatabaseId === 'string' && req.body.firestoreDatabaseId.trim()
          ? req.body.firestoreDatabaseId.trim().slice(0, 120)
          : '(default)';

      if (!apiKey || !projectId || !appId || !authDomain) {
        res.status(400).json({
          error: 'Provide apiKey, authDomain, projectId, and appId for Secondary Firebase.',
        });
        return;
      }

      if (projectId === firebaseConfig.projectId) {
        res.status(400).json({
          error:
            'Secondary Firebase projectId must be from a DIFFERENT Firebase account/project so it provides an independent daily quota.',
        });
        return;
      }

      nextStored = {
        apiKey: apiKey.slice(0, 160),
        authDomain,
        projectId: projectId.slice(0, 120),
        appId: appId.slice(0, 160),
        firestoreDatabaseId,
        storageBucket:
          typeof req.body?.storageBucket === 'string' && req.body.storageBucket.trim()
            ? req.body.storageBucket.trim().slice(0, 180)
            : `${projectId}.firebasestorage.app`,
        messagingSenderId:
          typeof req.body?.messagingSenderId === 'string' && req.body.messagingSenderId.trim()
            ? req.body.messagingSenderId.trim().slice(0, 64)
            : undefined,
        failoverMode,
        updatedAt: Date.now(),
      };
    } else {
      nextStored = {
        ...existing,
        failoverMode,
        updatedAt: Date.now(),
      };
    }

    try {
      fs.writeFileSync(SECONDARY_DB_CONFIG_PATH, JSON.stringify(nextStored, null, 2));
    } catch {
      res.status(500).json({ error: 'Unable to save secondary database configuration.' });
      return;
    }

    const configured = Boolean(nextStored.apiKey && nextStored.projectId && nextStored.appId);
    res.json({
      ok: true,
      configured,
      failoverMode: nextStored.failoverMode,
      config: configured
        ? {
            apiKey: nextStored.apiKey,
            authDomain: nextStored.authDomain,
            projectId: nextStored.projectId,
            appId: nextStored.appId,
            firestoreDatabaseId: nextStored.firestoreDatabaseId,
            storageBucket: nextStored.storageBucket,
            messagingSenderId: nextStored.messagingSenderId,
            oAuthClientId: nextStored.oAuthClientId,
          }
        : null,
    });
  });

  app.delete('/api/admin/db/failover-config', async (req, res) => {
    const adminCheck = await verifyAdminBearer(req.headers.authorization);
    if (!adminCheck.ok) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    try {
      if (fs.existsSync(SECONDARY_DB_CONFIG_PATH)) {
        fs.unlinkSync(SECONDARY_DB_CONFIG_PATH);
      }
    } catch {
      // ignore
    }
    const fallback = loadStoredSecondaryDb();
    res.json({
      ok: true,
      configured: true,
      revertedToDefault: true,
      failoverMode: fallback.failoverMode,
      config: {
        apiKey: fallback.apiKey,
        authDomain: fallback.authDomain,
        projectId: fallback.projectId,
        appId: fallback.appId,
        firestoreDatabaseId: fallback.firestoreDatabaseId,
        storageBucket: fallback.storageBucket,
        messagingSenderId: fallback.messagingSenderId,
        oAuthClientId: fallback.oAuthClientId,
      },
    });
  });

  // --- Authenticated Server-Side Backup Mirror (Zero-Quota Silent Failover) ---
  let dbMirrorSaveTimer: ReturnType<typeof setTimeout> | null = null;
  function scheduleSaveDbMirror(immediate = false) {
    dbMirrorStore.updatedAt = Date.now();
    if (immediate) {
      if (dbMirrorSaveTimer) {
        clearTimeout(dbMirrorSaveTimer);
        dbMirrorSaveTimer = null;
      }
      try {
        fs.writeFileSync(DB_MIRROR_STORE_PATH, JSON.stringify(dbMirrorStore));
      } catch {
        // ignore disk errors
      }
      return;
    }
    if (dbMirrorSaveTimer) return;
    dbMirrorSaveTimer = setTimeout(() => {
      dbMirrorSaveTimer = null;
      try {
        fs.writeFileSync(DB_MIRROR_STORE_PATH, JSON.stringify(dbMirrorStore));
      } catch {
        // ignore disk errors
      }
    }, 350);
  }

  function resolveMirrorSentinels(value: unknown): unknown {
    if (value === null || value === undefined || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map((item) => resolveMirrorSentinels(item));
    const rec = value as Record<string, unknown>;
    if (rec.__serverTimestamp === true) {
      return Date.now();
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rec)) {
      if (v !== undefined) {
        out[k] = resolveMirrorSentinels(v);
      }
    }
    return out;
  }

  function isValidDocSegments(segments: unknown): segments is string[] {
    if (!Array.isArray(segments) || segments.length < 2 || segments.length % 2 !== 0) return false;
    return segments.every(
      (s) => typeof s === 'string' && s.length >= 1 && s.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(s),
    );
  }

  function canAccessMirrorWrite(
    segments: string[],
    data: Record<string, unknown> | undefined,
    actorUid: string,
    actorIsAdmin: boolean,
  ): boolean {
    if (actorIsAdmin) return true;
    const pathKey = segments.join('/');
    const existing = dbMirrorStore.docs[pathKey];
    const [col, docId] = segments;

    if (segments.length === 2 && col === 'users') {
      return docId === actorUid;
    }
    if (segments.length === 4 && col === 'users' && docId === actorUid && segments[2] === 'private') {
      return segments[3] === 'info' || segments[3] === 'prefs';
    }
    if (col === 'referral_codes') {
      return data?.ownerUid === actorUid || existing?.ownerUid === actorUid;
    }
    if (col === 'jackpots' || col === 'public_tickets') {
      return true;
    }
    if (col === 'referrals') {
      return (
        data?.referredUid === actorUid ||
        data?.referrerUid === actorUid ||
        existing?.referrerUid === actorUid ||
        existing?.referredUid === actorUid
      );
    }
    const userScopedCols = new Set([
      'bets',
      'deposits',
      'withdrawals',
      'transactions',
      'crash_bets',
      'coin_flips',
      'jackpot_entries',
      'notifications',
    ]);
    if (userScopedCols.has(col)) {
      return data?.uid === actorUid || existing?.uid === actorUid;
    }
    return false;
  }

  app.get('/api/db/mirror/user-state', async (req, res) => {
    const authUser = await verifyUserBearer(req.headers.authorization);
    if (!authUser.ok || !authUser.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const uid = authUser.uid;
    const listByPrefix = (col: string, filterFn?: (doc: Record<string, unknown>) => boolean) => {
      const prefix = `${col}/`;
      const out: Record<string, unknown>[] = [];
      for (const [k, v] of Object.entries(dbMirrorStore.docs)) {
        if (!k.startsWith(prefix)) continue;
        if (k.slice(prefix.length).includes('/')) continue;
        if (!filterFn || filterFn(v)) {
          out.push(v);
        }
      }
      return out;
    };

    const account = dbMirrorStore.docs[`users/${uid}`] ?? null;
    const privateInfo = dbMirrorStore.docs[`users/${uid}/private/info`] ?? null;
    const prefs = dbMirrorStore.docs[`users/${uid}/private/prefs`] ?? null;
    const hasAdminDoc = Boolean(dbMirrorStore.docs[`admins/${uid}`]);
    const paySettingsDoc = dbMirrorStore.docs['platform_settings/payments'] ?? null;

    res.json({
      ok: true,
      account,
      privateInfo,
      prefs,
      hasAdminDoc,
      paymentSettings: paySettingsDoc,
      bets: listByPrefix('bets', (d) => d.uid === uid),
      deposits: listByPrefix('deposits', (d) => d.uid === uid),
      withdrawals: listByPrefix('withdrawals', (d) => d.uid === uid),
      transactions: listByPrefix('transactions', (d) => d.uid === uid),
      crashBets: listByPrefix('crash_bets', (d) => d.uid === uid),
      coinFlips: listByPrefix('coin_flips', (d) => d.uid === uid),
      referrals: listByPrefix('referrals', (d) => d.referrerUid === uid),
      jackpotEntries: listByPrefix('jackpot_entries', (d) => d.uid === uid),
      notifications: listByPrefix('notifications', (d) => d.uid === uid),
      jackpots: listByPrefix('jackpots', (d) => d.isPublic === true),
    });
  });

  app.get('/api/db/mirror/referral-code/:code', async (req, res) => {
    const authUser = await verifyUserBearer(req.headers.authorization);
    if (!authUser.ok || !authUser.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const clean = String(req.params.code || '').trim().toUpperCase();
    const entry = dbMirrorStore.docs[`referral_codes/${clean}`] ?? null;
    res.json({ ok: true, found: Boolean(entry), data: entry });
  });

  app.post('/api/db/mirror/ops', async (req, res) => {
    const authUser = await verifyUserBearer(req.headers.authorization);
    if (!authUser.ok || !authUser.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const adminRes = await verifyAdminBearer(req.headers.authorization);
    const actorIsAdmin = adminRes.ok;

    const rawOps = Array.isArray(req.body?.ops) ? req.body.ops : [];
    let applied = 0;

    for (const rawOp of rawOps.slice(0, 400)) {
      if (!rawOp || typeof rawOp !== 'object') continue;
      const opType = rawOp.type === 'delete' || rawOp.type === 'update' ? rawOp.type : 'set';
      if (!isValidDocSegments(rawOp.segments)) continue;
      const resolvedData =
        rawOp.data && typeof rawOp.data === 'object' && !Array.isArray(rawOp.data)
          ? (resolveMirrorSentinels(rawOp.data) as Record<string, unknown>)
          : undefined;

      if (!canAccessMirrorWrite(rawOp.segments, resolvedData, authUser.uid, actorIsAdmin)) {
        continue;
      }

      const pathKey = rawOp.segments.join('/');
      if (opType === 'delete') {
        delete dbMirrorStore.docs[pathKey];
      } else if (opType === 'update' || rawOp.merge !== false) {
        const prev = dbMirrorStore.docs[pathKey] ?? {};
        dbMirrorStore.docs[pathKey] = { ...prev, ...(resolvedData ?? {}) };
      } else {
        dbMirrorStore.docs[pathKey] = { ...(resolvedData ?? {}) };
      }
      applied += 1;
    }

    if (applied > 0) {
      scheduleSaveDbMirror(true);
    }
    res.json({ ok: true, applied });
  });

  app.post('/api/db/mirror/sync-snapshot', async (req, res) => {
    const authUser = await verifyUserBearer(req.headers.authorization);
    if (!authUser.ok || !authUser.uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const uid = authUser.uid;
    const b = req.body as Record<string, unknown>;
    let changed = 0;

    if (b.account && typeof b.account === 'object') {
      dbMirrorStore.docs[`users/${uid}`] = {
        ...(dbMirrorStore.docs[`users/${uid}`] ?? {}),
        ...(resolveMirrorSentinels(b.account) as Record<string, unknown>),
      };
      changed += 1;
    }
    if (b.privateInfo && typeof b.privateInfo === 'object') {
      dbMirrorStore.docs[`users/${uid}/private/info`] = {
        ...(dbMirrorStore.docs[`users/${uid}/private/info`] ?? {}),
        ...(resolveMirrorSentinels(b.privateInfo) as Record<string, unknown>),
      };
      changed += 1;
    }
    if (b.prefs && typeof b.prefs === 'object') {
      dbMirrorStore.docs[`users/${uid}/private/prefs`] = {
        ...(dbMirrorStore.docs[`users/${uid}/private/prefs`] ?? {}),
        ...(resolveMirrorSentinels(b.prefs) as Record<string, unknown>),
      };
      changed += 1;
    }

    const arrayMaps: [string, string][] = [
      ['bets', 'bets'],
      ['deposits', 'deposits'],
      ['withdrawals', 'withdrawals'],
      ['transactions', 'transactions'],
      ['crashBets', 'crash_bets'],
      ['coinFlips', 'coin_flips'],
      ['jackpotEntries', 'jackpot_entries'],
      ['notifications', 'notifications'],
    ];

    for (const [field, col] of arrayMaps) {
      const arr = b[field];
      if (!Array.isArray(arr)) continue;
      for (const item of arr.slice(0, 80)) {
        if (item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string') {
          const docRec = resolveMirrorSentinels(item) as Record<string, unknown>;
          if (docRec.uid === uid) {
            dbMirrorStore.docs[`${col}/${String(docRec.id)}`] = docRec;
            changed += 1;
          }
        }
      }
    }

    if (changed > 0) {
      scheduleSaveDbMirror(false);
    }
    res.json({ ok: true, synced: changed });
  });

  app.get('/api/db/mirror/admin-state', async (req, res) => {
    const adminCheck = await verifyAdminBearer(req.headers.authorization);
    if (!adminCheck.ok) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const users: { account: Record<string, unknown>; priv: Record<string, unknown> | null }[] = [];
    const withdrawals: Record<string, unknown>[] = [];
    const giftLogs: Record<string, unknown>[] = [];

    for (const [k, v] of Object.entries(dbMirrorStore.docs)) {
      if (k.startsWith('users/') && k.split('/').length === 2) {
        const uid = k.slice('users/'.length);
        users.push({
          account: v,
          priv: dbMirrorStore.docs[`users/${uid}/private/info`] ?? null,
        });
      } else if (k.startsWith('withdrawals/') && k.split('/').length === 2) {
        withdrawals.push(v);
      } else if (k.startsWith('gift_logs/') && k.split('/').length === 2) {
        giftLogs.push(v);
      }
    }

    res.json({
      ok: true,
      users,
      withdrawals,
      giftLogs,
      totalMirroredDocs: Object.keys(dbMirrorStore.docs).length,
    });
  });

  app.get('/api/db/mirror/admin-user-bets/:uid', async (req, res) => {
    const adminCheck = await verifyAdminBearer(req.headers.authorization);
    if (!adminCheck.ok) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const targetUid = String(req.params.uid || '').trim();
    const list: Record<string, unknown>[] = [];
    for (const [k, v] of Object.entries(dbMirrorStore.docs)) {
      if (k.startsWith('bets/') && k.split('/').length === 2 && v.uid === targetUid) {
        list.push(v);
      }
    }
    list.sort((a, b) => String(b.id ?? '').localeCompare(String(a.id ?? '')));
    res.json({ ok: true, bets: list.slice(0, 80) });
  });

  app.post('/api/db/mirror/admin-snapshot', async (req, res) => {
    const adminCheck = await verifyAdminBearer(req.headers.authorization);
    if (!adminCheck.ok) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    let changed = 0;

    if (Array.isArray(b.users)) {
      for (const row of b.users.slice(0, 200)) {
        if (!row || typeof row !== 'object') continue;
        const r = row as { account?: Record<string, unknown>; priv?: Record<string, unknown> | null };
        const uid = typeof r.account?.uid === 'string' ? r.account.uid : '';
        if (!uid) continue;
        if (r.account) {
          dbMirrorStore.docs[`users/${uid}`] = resolveMirrorSentinels(r.account) as Record<string, unknown>;
          changed += 1;
        }
        if (r.priv) {
          dbMirrorStore.docs[`users/${uid}/private/info`] = resolveMirrorSentinels(r.priv) as Record<string, unknown>;
          changed += 1;
        }
      }
    }
    if (Array.isArray(b.withdrawals)) {
      for (const w of b.withdrawals.slice(0, 120)) {
        if (w && typeof w === 'object' && typeof (w as { id?: unknown }).id === 'string') {
          dbMirrorStore.docs[`withdrawals/${String((w as { id: string }).id)}`] = resolveMirrorSentinels(w) as Record<string, unknown>;
          changed += 1;
        }
      }
    }
    if (Array.isArray(b.giftLogs)) {
      for (const g of b.giftLogs.slice(0, 80)) {
        if (g && typeof g === 'object' && typeof (g as { id?: unknown }).id === 'string') {
          dbMirrorStore.docs[`gift_logs/${String((g as { id: string }).id)}`] = resolveMirrorSentinels(g) as Record<string, unknown>;
          changed += 1;
        }
      }
    }
    if (changed > 0) {
      scheduleSaveDbMirror(false);
    }
    res.json({ ok: true, synced: changed });
  });

  // --- Full-Page Predictor Website API Endpoints ---
  app.get('/api/predictor/config', (_req, res) => {
    res.json({
      predictorPublic: paymentSettings.predictorPublic,
      requireKey: !paymentSettings.predictorPublic,
      games: PREDICTOR_GAME_CATALOG,
    });
  });

  app.get('/api/predictor/snapshot', async (req, res) => {
    const access = await verifyPredictorAccess(req);
    if (!access.ok) {
      res.status(401).json({ error: access.error, privateMode: true });
      return;
    }
    const aviator = buildAviatorPredictionPayload({ count: 6 });
    const sports = buildSportsPredictionPayload({ limit: 8, status: 'upcoming_or_live' });
    const jackpots = buildJackpotsPredictionPayload();
    res.json({
      accessMode: access.mode,
      predictorPublic: paymentSettings.predictorPublic,
      aviator,
      sports,
      jackpots,
      games: PREDICTOR_GAME_CATALOG,
    });
  });

  app.post('/api/predictor/game', async (req, res) => {
    const access = await verifyPredictorAccess(req);
    if (!access.ok) {
      res.status(401).json({ error: access.error, privateMode: true });
      return;
    }
    const rawGame = typeof req.body?.gameId === 'string' ? req.body.gameId : 'aviator';
    const gameId = normalizeCasinoGameId(rawGame);
    const forceNew = Boolean(req.body?.reseed);

    if (gameId === 'aviator') {
      res.json(buildAviatorPredictionPayload({ count: 6, reseedNext: forceNew }));
      return;
    }
    if (gameId === 'sports') {
      res.json(
        buildSportsPredictionPayload({
          matchId: typeof req.body?.matchId === 'string' ? req.body.matchId : undefined,
          sport: typeof req.body?.sport === 'string' ? req.body.sport : 'all',
          limit: Number(req.body?.limit) || 12,
        }),
      );
      return;
    }
    if (gameId === 'jackpots') {
      res.json(
        buildJackpotsPredictionPayload({
          jackpotId: typeof req.body?.jackpotId === 'string' ? req.body.jackpotId : undefined,
        }),
      );
      return;
    }

    const payload = buildCasinoPredictionPayload(gameId, req.body ?? {}, forceNew);
    if (!payload) {
      res.status(404).json({ error: `Unsupported gameId: ${rawGame}` });
      return;
    }
    res.json(payload);
  });

  // --- CORS-Enabled External Developer Prediction API (/api/v1/*) ---
  app.use('/api/v1', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-api-key, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/v1/docs', (req, res) => {
    const host = req.get('host') || `localhost:${PORT}`;
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const baseUrl = `${proto}://${host}`;
    res.json({
      name: 'VieBet Unified Pre-Seed & Predictor API',
      version: '1.0.0',
      baseUrl,
      authentication: {
        header: 'x-api-key: vb_live_<your_key>',
        bearerAlternative: 'Authorization: Bearer vb_live_<your_key>',
        note: 'All games share the exact same Admin-issued API key, while each game exposes dedicated GET and POST routes.',
      },
      endpoints: PREDICTOR_GAME_CATALOG,
    });
  });

  function requireExternalApiKey(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) {
    const check = verifyApiKeyHeader(req);
    if (!check.ok) {
      res.status(401).json({ error: check.error });
      return;
    }
    next();
  }

  // Aviator Crash: GET (inspect current + upcoming) & POST (optionally re-seed next round + predict)
  app.get('/api/v1/aviator/next-crash', requireExternalApiKey, (req, res) => {
    const count = Number(req.query.count) || 5;
    res.json(buildAviatorPredictionPayload({ count }));
  });

  app.post('/api/v1/aviator/predict', requireExternalApiKey, (req, res) => {
    const count = Number(req.body?.count) || 5;
    const reseedNext = req.body?.reseedNext !== false;
    res.json(buildAviatorPredictionPayload({ count, reseedNext }));
  });

  // Sportsbook: GET & POST
  app.get('/api/v1/sports/predict', requireExternalApiKey, (req, res) => {
    res.json(
      buildSportsPredictionPayload({
        matchId: typeof req.query.matchId === 'string' ? req.query.matchId : undefined,
        sport: typeof req.query.sport === 'string' ? req.query.sport : 'all',
        status: typeof req.query.status === 'string' ? req.query.status : 'upcoming_or_live',
        limit: Number(req.query.limit) || 20,
      }),
    );
  });

  app.post('/api/v1/sports/predict', requireExternalApiKey, (req, res) => {
    res.json(
      buildSportsPredictionPayload({
        matchId: typeof req.body?.matchId === 'string' ? req.body.matchId : undefined,
        sport: typeof req.body?.sport === 'string' ? req.body.sport : 'all',
        status: typeof req.body?.status === 'string' ? req.body.status : 'upcoming_or_live',
        limit: Number(req.body?.limit) || 20,
      }),
    );
  });

  // Jackpots: GET & POST
  app.get('/api/v1/jackpots/predict', requireExternalApiKey, (req, res) => {
    res.json(
      buildJackpotsPredictionPayload({
        jackpotId: typeof req.query.jackpotId === 'string' ? req.query.jackpotId : undefined,
      }),
    );
  });

  app.post('/api/v1/jackpots/predict', requireExternalApiKey, (req, res) => {
    res.json(
      buildJackpotsPredictionPayload({
        jackpotId: typeof req.body?.jackpotId === 'string' ? req.body.jackpotId : undefined,
      }),
    );
  });

  // Instant Flight Crash Games (jetx, air-ace, navigator, fury-flight): GET & POST
  app.get('/api/v1/flight/:gameId', requireExternalApiKey, (req, res) => {
    const gameId = normalizeCasinoGameId(req.params.gameId);
    if (!['jetx', 'air-ace', 'navigator', 'fury-flight'].includes(gameId)) {
      res.status(404).json({ error: `Unknown flight game: ${req.params.gameId}` });
      return;
    }
    const payload = buildCasinoPredictionPayload(gameId, req.query as Record<string, unknown>, false);
    res.json(payload);
  });

  app.post('/api/v1/flight/predict', requireExternalApiKey, (req, res) => {
    const gameId = normalizeCasinoGameId(typeof req.body?.gameId === 'string' ? req.body.gameId : 'jetx');
    if (!['jetx', 'air-ace', 'navigator', 'fury-flight'].includes(gameId)) {
      res.status(404).json({ error: `Unknown flight game: ${gameId}` });
      return;
    }
    const payload = buildCasinoPredictionPayload(gameId, req.body ?? {}, true);
    res.json(payload);
  });

  // All Casino Games (coinflip, roulette, mines, tower, hilo, penalty, blackjack, poker, slot777, wheel, dice, plinko, keno, baccarat, scratch, limbo, sicbo): GET & POST
  app.get('/api/v1/casino/:gameId', requireExternalApiKey, (req, res) => {
    const payload = buildCasinoPredictionPayload(
      req.params.gameId,
      req.query as Record<string, unknown>,
      false,
    );
    if (!payload) {
      res.status(404).json({ error: `Unknown casino game: ${req.params.gameId}` });
      return;
    }
    res.json(payload);
  });

  app.post('/api/v1/casino/:gameId/predict', requireExternalApiKey, (req, res) => {
    const payload = buildCasinoPredictionPayload(req.params.gameId, req.body ?? {}, true);
    if (!payload) {
      res.status(404).json({ error: `Unknown casino game: ${req.params.gameId}` });
      return;
    }
    res.json(payload);
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`VieBet server running on http://0.0.0.0:${PORT}`);
  });

  const gracefulShutdown = () => {
    server.close(() => {
      process.exit(0);
    });
  };
  process.on('SIGTERM', gracefulShutdown);
  process.on('SIGINT', gracefulShutdown);
}

void bootstrap();
