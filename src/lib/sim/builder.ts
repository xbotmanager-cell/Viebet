import type { ClockSegment, Pair, PlayerLine, Side, SimEvent, SimPlayer, SimSide, StatSnapshot } from './types'
import type { Rng } from './rng'

export class Timeline {
  events: SimEvent[] = []
  snapshots: StatSnapshot[] = []
  clock: ClockSegment[] = []

  constructor(readonly lite: boolean) {}

  event(e: SimEvent) {
    if (!this.lite) this.events.push(e)
  }

  snap(r: number, score: Pair, stats: Record<string, Pair>) {
    if (this.lite) return
    const copy: Record<string, Pair> = {}
    for (const k in stats) copy[k] = [stats[k][0], stats[k][1]]
    this.snapshots.push({ r: round(r), s: [score[0], score[1]], stats: copy })
  }

  segment(r0: number, r1: number, c0: number, c1: number, label: string, timed = true) {
    this.clock.push({ r0: round(r0), r1: round(r1), c0, c1, label, timed })
  }
}

export const round = (n: number, dp = 1) => {
  const f = 10 ** dp
  return Math.round(n * f) / f
}

export const sideIndex = (side: Side) => (side === 'home' ? 0 : 1)
export const other = (side: Side): Side => (side === 'home' ? 'away' : 'home')

export function newStats(keys: string[]): Record<string, Pair> {
  const s: Record<string, Pair> = {}
  for (const k of keys) s[k] = [0, 0]
  return s
}

export function bump(stats: Record<string, Pair>, key: string, side: Side, by = 1) {
  stats[key][sideIndex(side)] += by
}

export function winnerOf(h: number, a: number): Side | 'draw' {
  return h > a ? 'home' : a > h ? 'away' : 'draw'
}

/** Strength-based probability that `a` beats `b` on a single contest. */
export function edge(a: number, b: number, scale = 0.006, base = 0.5) {
  return Math.min(0.92, Math.max(0.08, base + (a - b) * scale))
}

export function choosePlayer(rng: Rng, players: SimPlayer[], weights: Record<string, number>, fallback = 1) {
  return rng.weighted(players, (p) => (weights[p.pos] ?? fallback) * Math.pow(p.rating / 60, 3))
}

export function topPlayers(side: SimSide, count: number) {
  return [...side.players].sort((a, b) => b.rating - a.rating).slice(0, count)
}

export function addLine(lines: Record<string, PlayerLine>, id: number, side: Side, patch: Partial<PlayerLine>) {
  const line = (lines[id] ??= { side })
  for (const [k, v] of Object.entries(patch) as [keyof PlayerLine, number][]) {
    if (k === 'side') continue
    ;(line as unknown as Record<string, number>)[k] = ((line as unknown as Record<string, number>)[k] ?? 0) + v
  }
  return line
}
