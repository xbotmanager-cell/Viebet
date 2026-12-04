import { Rng, clamp } from '../rng'
import { Timeline, bump, newStats, round, sideIndex } from '../builder'
import type { Pair, Side, SimResult, Simulator } from '../types'

interface RallyRules {
  unit: string
  setsToWin: number
  points: number
  finalPoints: number
  cap: number | null
  rallySeconds: number
  breakMinutes: number
  scale: number
}

const RULES: Record<string, RallyRules> = {
  volleyball: { unit: 'Set', setsToWin: 3, points: 25, finalPoints: 15, cap: null, rallySeconds: 0.5, breakMinutes: 3, scale: 0.0045 },
  'table-tennis': { unit: 'Game', setsToWin: 3, points: 11, finalPoints: 11, cap: null, rallySeconds: 0.35, breakMinutes: 1, scale: 0.006 },
  badminton: { unit: 'Game', setsToWin: 2, points: 21, finalPoints: 21, cap: 30, rallySeconds: 0.45, breakMinutes: 2, scale: 0.005 },
}

/** Rally-point scoring: every rally scores a point, sets/games need a two-point margin (badminton capped at 30). */
export const simulateRally: Simulator = (input, seed, opts = {}) => {
  const rules = { ...RULES[input.sport] }
  if (input.config.setsToWin) rules.setsToWin = Number(input.config.setsToWin)
  const rng = new Rng(seed)
  const tl = new Timeline(!!opts.lite)
  const spm = input.secondsPerMinute
  const strength = { home: input.home.rating + rng.normal(0, 2), away: input.away.rating + rng.normal(0, 2) }
  const stats = newStats(['points', 'aces', 'service_errors', 'longest_run'])
  const sets: Pair = [0, 0]
  const periods: { label: string; home: number; away: number }[] = []
  let r = 0
  let momentum = 0

  for (let n = 1; sets[0] < rules.setsToWin && sets[1] < rules.setsToWin; n++) {
    const decider = sets[0] === rules.setsToWin - 1 && sets[1] === rules.setsToWin - 1
    const target = decider ? rules.finalPoints : rules.points
    const pts: Pair = [0, 0]
    const start = r
    let run: [Side | null, number] = [null, 0]
    while (true) {
      r += rules.rallySeconds * spm
      const p = clamp(0.5 + (strength.home - strength.away) * rules.scale + momentum, 0.15, 0.85)
      const w: Side = rng.chance(p) ? 'home' : 'away'
      pts[sideIndex(w)]++
      bump(stats, 'points', w)
      if (rng.chance(0.06)) bump(stats, 'aces', w)
      if (rng.chance(0.05)) bump(stats, 'service_errors', w === 'home' ? 'away' : 'home')
      run = run[0] === w ? [w, run[1] + 1] : [w, 1]
      const idx = sideIndex(w)
      stats.longest_run[idx] = Math.max(stats.longest_run[idx], run[1])
      momentum = clamp(momentum * 0.8 + (w === 'home' ? 0.006 : -0.006), -0.04, 0.04)
      if ((pts[0] + pts[1]) % 5 === 0) tl.snap(r, sets, { ...stats, current: [pts[0], pts[1]] })
      const lead = Math.abs(pts[0] - pts[1])
      const top = Math.max(pts[0], pts[1])
      if ((top >= target && lead >= 2) || (rules.cap && top >= rules.cap)) break
    }
    const w: Side = pts[0] > pts[1] ? 'home' : 'away'
    sets[sideIndex(w)]++
    periods.push({ label: `${rules.unit} ${n}`, home: pts[0], away: pts[1] })
    tl.segment(start, r, 0, 0, `${rules.unit} ${n}`, false)
    tl.event({ r: round(r), c: `${rules.unit} ${n}`, t: 'set', side: w, v: `${pts[0]}-${pts[1]}`, s: [sets[0], sets[1]] })
    tl.snap(r, sets, { ...stats, current: [pts[0], pts[1]] })
    r += rules.breakMinutes * spm
  }
  const totalPoints = periods.reduce((t, p) => t + p.home + p.away, 0)
  const result: SimResult = {
    sport: input.sport,
    home: sets[0],
    away: sets[1],
    winner: sets[0] > sets[1] ? 'home' : 'away',
    periods,
    stats,
    events: tl.events,
    snapshots: tl.snapshots,
    clock: tl.clock,
    players: {},
    extra: { totalPoints, unit: rules.unit, setsToWin: rules.setsToWin },
    duration: round(r),
  }
  return result
}
