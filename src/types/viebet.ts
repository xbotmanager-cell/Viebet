import type { MarketGroup } from '../lib/markets';
import type { SimEvent, SimInput, SportKey } from '../lib/sim/types';

export type ThemePreference = 'light' | 'dark' | 'system';

export interface UserPreferences {
  theme: ThemePreference;
  soundEnabled: boolean;
  notifBets: boolean;
  notifPayments: boolean;
  notifPromos: boolean;
}

export interface UserAccount {
  uid: string;
  displayName: string;
  referralCode: string;
  referredBy?: string;
  termsAccepted: boolean;
  termsVersion: string;
  role: 'user' | 'admin';
  verified?: boolean;
  photoURL?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  phone: string;
  cashBalance: number;
  bonusBalance: number;
  giftBalance: number;
  wageringRequired: number;
  wageringProgress: number;
  firstDepositClaimed: boolean;
  totalDeposited: number;
  totalWon: number;
  referralEarnings: number;
  blackSystemCredit?: number;
  bettingPaused?: boolean;
  highBalanceExempted?: boolean;
  lastDepositUnpausedAt?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlatformPaymentSettings {
  id: string;
  customLimitsEnabled: boolean;
  minDeposit: number;
  maxDeposit: number;
  minWithdrawal: number;
  maxWithdrawal: number;
  maxWinAmount: number;
  maxBetAmount: number;
  blackSystemEnabled: boolean;
  blackSystemPct: number;
  predictorPublic?: boolean;
  balancePauseThreshold?: number;
  updatedBy?: string;
  updatedAt?: unknown;
}

export interface DepositRecord {
  id: string;
  uid: string;
  amount: number;
  method: string;
  phone: string;
  promoCode?: string;
  malipopayRef?: string;
  txRef?: string;
  bonusGranted: number;
  status: 'pending' | 'successful' | 'failed' | 'completed';
  failureReason?: string;
  creditClaimed?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WithdrawalRecord {
  id: string;
  uid: string;
  displayName: string;
  amount: number;
  method: string;
  phone: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote?: string;
  malipopayRef?: string;
  createdAt?: unknown;
  processedAt?: unknown;
}

export interface TransactionRecord {
  id: string;
  uid: string;
  type: 'deposit' | 'withdrawal' | 'winning' | 'cashout' | 'bonus' | 'gift' | 'adjustment';
  amount: number;
  status: 'pending' | 'successful' | 'failed' | 'approved' | 'rejected';
  reference: string;
  provider: string;
  title: string;
  detail?: string;
  createdAt?: unknown;
  timestampMs?: number;
}

export interface CoinFlipBetRecord {
  id: string;
  uid: string;
  choice: 'heads' | 'tails';
  outcome: 'heads' | 'tails';
  stake: number;
  balanceType: 'cash' | 'bonus' | 'gift';
  multiplier: number;
  won: boolean;
  payout: number;
  seedHash: string;
  seed: string;
  createdAt?: unknown;
}

export interface WeekDateSlot {
  date: string;
  label: string;
  shortLabel: string;
  labelSw?: string;
  shortLabelSw?: string;
  matchCount: number;
  liveCount: number;
}

export interface BetSelectionItem {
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

export interface BetRecord {
  id: string;
  uid: string;
  betType: 'single' | 'express' | 'system';
  stake: number;
  originalStake?: number;
  balanceType: 'cash' | 'bonus' | 'gift';
  totalOdds: number;
  potentialPayout: number;
  status: 'pending' | 'won' | 'lost' | 'void' | 'cashed_out';
  payout: number;
  cashedOutAmount?: number;
  partialCashoutTotal?: number;
  cashoutCount?: number;
  selections: BetSelectionItem[];
  previousStatus?: 'pending' | 'won' | 'lost' | 'void' | 'cashed_out';
  previousPayout?: number;
  reauditedAt?: unknown;
  createdAt?: unknown;
  settledAt?: unknown;
}

export interface CashOutQuote {
  betId: string;
  eligible: boolean;
  reason?: string;
  fullOffer: number;
  supportsPartial: boolean;
  minPartialPct: number;
  maxPartialPct: number;
  quoteToken?: string;
  expiresAt?: number;
  selectionStates: Record<
    string,
    {
      matchStatus: 'upcoming' | 'live' | 'finished' | 'suspended';
      outcomeState: 'pending' | 'won' | 'lost' | 'void';
      liveScore?: string;
      clockLabel?: string;
      currentOdds?: number;
    }
  >;
}

export interface VerifiedTicketView {
  ticketRef: string;
  betType: 'single' | 'express' | 'system';
  stake: number;
  originalStake?: number;
  totalOdds: number;
  potentialPayout: number;
  status: 'pending' | 'won' | 'lost' | 'void' | 'cashed_out';
  payout: number;
  cashedOutAmount?: number;
  partialCashoutTotal?: number;
  selections: BetSelectionItem[];
  createdAtIso?: string;
  settledAtIso?: string;
}

export interface CrashBetRecord {
  id: string;
  uid: string;
  roundId: number;
  seedHash: string;
  stake: number;
  balanceType: 'cash' | 'bonus' | 'gift';
  autoCashout?: number;
  cashoutMultiplier?: number;
  crashPoint?: number;
  payout: number;
  status: 'active' | 'cashed_out' | 'crashed';
  createdAt?: unknown;
  settledAt?: unknown;
}

export interface ReferralRecord {
  id: string;
  referrerUid: string;
  referrerCode: string;
  referredUid: string;
  referredName: string;
  status: 'pending' | 'rewarded';
  rewardAmount: number;
  createdAt?: unknown;
}

export interface JackpotPool {
  id: string;
  title: string;
  entryFee: number;
  pool: number;
  status: 'open' | 'settled';
  matchIds: string[];
  matchLabels: string[];
  results?: Record<string, '1' | 'X' | '2'>;
  dayStr?: string;
  sequence?: number;
  autoCreated?: boolean;
  endsAt?: number;
  matches?: PublicMatch[];
  isPublic: boolean;
  createdAt?: unknown;
}

export interface JackpotEntryRecord {
  id: string;
  jackpotId: string;
  uid: string;
  displayName: string;
  picks: Record<string, '1' | 'X' | '2'>;
  entryFee: number;
  correct: number;
  payout: number;
  status: 'pending' | 'settled';
  createdAt?: unknown;
}

export interface GiftLogRecord {
  id: string;
  targetType: 'single' | 'all';
  targetUid?: string;
  targetLabel: string;
  amount: number;
  note?: string;
  adminUid: string;
  createdAt?: unknown;
}

export interface NotificationRecord {
  id: string;
  uid: string;
  title: string;
  body: string;
  kind:
    | 'gift'
    | 'bet'
    | 'deposit'
    | 'withdrawal'
    | 'referral'
    | 'jackpot'
    | 'casino'
    | 'announcement'
    | 'account'
    | 'system';
  read: boolean;
  createdAt?: unknown;
}

export interface LeagueSummary {
  id: string;
  sport: SportKey;
  name: string;
  shortName: string;
  country: string;
  tier: number;
  knockout: boolean;
  teamCount: number;
  seasonNumber: number;
  currentRound: number;
  liveCount: number;
  upcomingCount: number;
}

export interface StandingRow {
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

export interface RecentMatchSummary {
  matchId: string;
  dateLabel: string;
  opponentName: string;
  opponentShort: string;
  isHome: boolean;
  goalsFor: number;
  goalsAgainst: number;
  result: 'W' | 'D' | 'L';
  leagueName: string;
}

export interface H2HMatchSummary {
  dateLabel: string;
  homeName: string;
  awayName: string;
  homeScore: number;
  awayScore: number;
  leagueName: string;
}

export interface MatchInsights {
  winProbability: {
    homePct: number;
    drawPct: number;
    awayPct: number;
  };
  h2hSummary: {
    homeWins: number;
    draws: number;
    awayWins: number;
  };
  h2hMatches: H2HMatchSummary[];
  homeForm: ('W' | 'D' | 'L')[];
  awayForm: ('W' | 'D' | 'L')[];
  homeRecentMatches: RecentMatchSummary[];
  awayRecentMatches: RecentMatchSummary[];
}

export interface PublicMatch {
  matchId: string;
  leagueId: string;
  leagueName: string;
  country: string;
  sport: SportKey;
  seasonNumber: number;
  round: number;
  kickoffAt: number;
  endsAt: number;
  dateStr?: string;
  status: 'upcoming' | 'live' | 'finished';
  clockLabel: string;
  minute: number;
  progressPct: number;
  homeScore: number;
  awayScore: number;
  home: {
    id: number;
    name: string;
    shortName: string;
    rating: number;
    colors: { primary: string; secondary: string };
    formation: string | null;
  };
  away: {
    id: number;
    name: string;
    shortName: string;
    rating: number;
    colors: { primary: string; secondary: string };
    formation: string | null;
  };
  quickMarkets: {
    main: MarketGroup | null;
    oneUp?: MarketGroup | null;
    twoUp?: MarketGroup | null;
    dc?: MarketGroup | null;
    total: MarketGroup | null;
    total15?: MarketGroup | null;
    btts: MarketGroup | null;
  };
  marketsCount: number;
  markets?: MarketGroup[];
  events: SimEvent[];
  stats: Record<string, [number, number]> | null;
  insights?: MatchInsights;
  seedHash: string;
  resultHash: string;
  engineVersion: string;
  seed?: string;
  winner?: 'home' | 'away' | 'draw';
  periods?: { label: string; home: number; away: number }[];
  extra?: Record<string, unknown>;
  simInput?: SimInput;
}

export type AppTab =
  | 'sports'
  | 'live'
  | 'crash'
  | 'jackpots'
  | 'promos'
  | 'mybets'
  | 'transactions'
  | 'account'
  | 'terms'
  | 'privacy'
  | 'admin'
  | 'predictor';
