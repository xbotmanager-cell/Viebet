export const SPORT_KEYS = [
  'football',
  'basketball',
  'tennis',
  'volleyball',
  'rugby',
  'cricket',
  'baseball',
  'ice-hockey',
  'handball',
  'table-tennis',
  'badminton',
  'boxing',
  'mma',
  'darts',
  'snooker',
  'american-football',
  'esports',
] as const

export type SportKey = (typeof SPORT_KEYS)[number]
export type Side = 'home' | 'away'
export type Winner = Side | 'draw'
export type Pair = [number, number]

export interface SimPlayer {
  id: number
  pos: string
  rating: number
}

export interface SimSide {
  id: number
  rating: number
  attack: number
  midfield: number
  defence: number
  formation: string | null
  attributes: Record<string, number>
  players: SimPlayer[]
}

/** Everything a simulation depends on. Stored with the commitment so a revealed seed can be re-verified forever. */
export interface SimInput {
  sport: SportKey
  knockout: boolean
  secondsPerMinute: number
  config: Record<string, number | string | boolean>
  home: SimSide
  away: SimSide
}

/** r = real-time offset (seconds from kickoff), c = sport clock label, s = score after the event. */
export interface SimEvent {
  r: number
  c: string
  t: string
  side?: Side
  p?: number
  a?: number
  s?: Pair
  v?: number | string
}

export interface ClockSegment {
  r0: number
  r1: number
  c0: number
  c1: number
  label: string
  timed: boolean
}

export interface StatSnapshot {
  r: number
  s: Pair
  stats: Record<string, Pair>
}

export interface PlayerLine {
  side: Side
  rating?: number
  goals?: number
  assists?: number
  points?: number
  runs?: number
  wickets?: number
  yellow?: number
  red?: number
  saves?: number
  minutes?: number
}

export interface SimResult {
  sport: SportKey
  home: number
  away: number
  winner: Winner
  periods: { label: string; home: number; away: number }[]
  stats: Record<string, Pair>
  events: SimEvent[]
  snapshots: StatSnapshot[]
  clock: ClockSegment[]
  players: Record<string, PlayerLine>
  extra: Record<string, unknown>
  duration: number
}

export interface SimOptions {
  /** Pricing mode skips events/snapshots to keep Monte Carlo fast. */
  lite?: boolean
}

export type Simulator = (input: SimInput, seed: string, opts?: SimOptions) => SimResult
