import { Rng, clamp } from '../rng'
import { Timeline, addLine, bump, newStats, round, sideIndex, winnerOf } from '../builder'
import type { Pair, PlayerLine, Side, SimPlayer, SimResult, Simulator } from '../types'

export const simulateBasketball: Simulator = (input, seed, opts = {}) => {
  const rng = new Rng(seed)
  const tl = new Timeline(!!opts.lite)
  const spm = input.secondsPerMinute
  const qMin = Number(input.config.quarterMinutes ?? 10)
  const sides: Record<Side, typeof input.home> = { home: input.home, away: input.away }
  const players: Record<string, PlayerLine> = {}
  const rotation: Record<Side, { p: SimPlayer; w: number }[]> = { home: [], away: [] }
  for (const side of ['home', 'away'] as Side[]) {
    const sorted = [...sides[side].players].sort((a, b) => b.rating - a.rating)
    rotation[side] = sorted.map((p, i) => ({ p, w: (i < 5 ? 3 : i < 9 ? 1.2 : 0.3) * Math.pow(p.rating / 60, 3) }))
    for (const { p } of rotation[side].slice(0, 10)) addLine(players, p.id, side, { points: 0 })
  }
  const stats = newStats(['threes', 'free_throws', 'rebounds', 'assists', 'turnovers', 'fouls'])
  const score: Pair = [0, 0]
  const periods: { label: string; home: number; away: number }[] = []
  const form = { home: rng.normal(0, 0.03) + 0.02, away: rng.normal(0, 0.03) }
  const pace = clamp(19 + (input.home.rating + input.away.rating) / 40 + rng.normal(0, 1), 18, 26) * (qMin / 10)
  let r = 0
  let lastSnap = 0

  const shoot = (side: Side, opp: Side) => {
    const att = sides[side].attack + sides[side].midfield * 0.3
    const def = sides[opp].defence + sides[opp].midfield * 0.3
    const d = (att - def) / 130 + form[side]
    if (rng.chance(clamp(0.135 - d * 0.1, 0.08, 0.2))) return bump(stats, 'turnovers', side)
    const shooter = rng.weighted(rotation[side], (x) => x.w).p
    const roll = rng.next()
    let pts = 0
    if (roll < 0.37) {
      if (rng.chance(clamp(0.355 + d * 0.25, 0.27, 0.46))) {
        pts = 3
        bump(stats, 'threes', side)
      }
    } else if (roll < 0.87) {
      if (rng.chance(clamp(0.52 + d * 0.25, 0.42, 0.62))) pts = 2
      if (rng.chance(0.08)) {
        bump(stats, 'fouls', opp)
        if (rng.chance(0.75)) {
          pts += 1
          bump(stats, 'free_throws', side)
        }
      }
    } else {
      bump(stats, 'fouls', opp)
      for (let i = 0; i < 2; i++)
        if (rng.chance(clamp(0.76 + d * 0.1, 0.65, 0.88))) {
          pts++
          bump(stats, 'free_throws', side)
        }
    }
    if (pts === 0) {
      bump(stats, 'rebounds', rng.chance(0.27) ? side : opp)
      return
    }
    score[sideIndex(side)] += pts
    addLine(players, shooter.id, side, { points: pts })
    if (pts >= 2 && rng.chance(0.6)) {
      bump(stats, 'assists', side)
      const helper = rng.weighted(
        rotation[side].filter((x) => x.p.id !== shooter.id),
        (x) => x.w * (x.p.pos === 'PG' ? 3 : 1),
      ).p
      addLine(players, helper.id, side, { assists: 1 })
    }
    return pts
  }

  const playPeriod = (label: string, minutes: number, clockStart: number) => {
    const startScore: Pair = [score[0], score[1]]
    const poss = Math.round((pace * minutes) / qMin)
    const startR = r
    const step = (minutes * spm) / (poss * 2)
    for (let i = 0; i < poss; i++) {
      for (const side of ['home', 'away'] as Side[]) {
        const opp = side === 'home' ? 'away' : 'home'
        r += step
        const pts = shoot(side, opp)
        const rem = Math.max(0, minutes - (r - startR) / spm)
        const c = `${label} ${Math.floor(rem)}:${String(Math.floor((rem % 1) * 60)).padStart(2, '0')}`
        if (pts === 3) tl.event({ r: round(r), c, t: 'three', side, s: [score[0], score[1]] })
        if (r - lastSnap >= 2 * spm) {
          lastSnap = r
          tl.snap(r, score, stats)
        }
      }
    }
    periods.push({ label, home: score[0] - startScore[0], away: score[1] - startScore[1] })
    tl.segment(startR, r, clockStart, clockStart + minutes, label)
    tl.event({ r: round(r), c: `End ${label}`, t: 'period_end', s: [score[0], score[1]] })
    tl.snap(r, score, stats)
  }

  for (let q = 1; q <= 4; q++) {
    playPeriod(`Q${q}`, qMin, (q - 1) * qMin)
    if (q < 4) {
      const brk = q === 2 ? 10 : 2
      tl.segment(r, r + brk * spm, q * qMin, q * qMin, q === 2 ? 'Half-time' : `Break`, false)
      r += brk * spm
    }
  }
  let ot = 0
  while (score[0] === score[1] && ot < 6) {
    ot++
    tl.segment(r, r + 2 * spm, 4 * qMin, 4 * qMin, 'Break', false)
    r += 2 * spm
    playPeriod(`OT${ot}`, 5, 4 * qMin + (ot - 1) * 5)
  }
  if (score[0] === score[1]) score[rng.chance(0.5) ? 0 : 1]++
  stats.rebounds = [stats.rebounds[0] + 30, stats.rebounds[1] + 30]

  const result: SimResult = {
    sport: input.sport,
    home: score[0],
    away: score[1],
    winner: winnerOf(score[0], score[1]),
    periods,
    stats,
    events: tl.events,
    snapshots: tl.snapshots,
    clock: tl.clock,
    players,
    extra: {
      ot,
      h1: [periods[0].home + periods[1].home, periods[0].away + periods[1].away],
      quarters: periods.slice(0, 4).map((p) => [p.home, p.away]),
    },
    duration: round(r),
  }
  return result
}
