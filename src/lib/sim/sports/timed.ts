import { Rng, clamp } from '../rng'
import { Timeline, addLine, bump, choosePlayer, newStats, round, sideIndex, winnerOf } from '../builder'
import type { Pair, PlayerLine, Side, SimInput, SimResult, Simulator } from '../types'

const SIDES: Side[] = ['home', 'away']
const ratio = (input: SimInput, side: Side) => {
  const s = side === 'home' ? input.home : input.away
  const o = side === 'home' ? input.away : input.home
  return (s.attack + s.midfield * 0.3) / (o.defence + o.midfield * 0.3)
}

function finish(input: SimInput, tl: Timeline, score: Pair, periods: SimResult['periods'], stats: SimResult['stats'], players: Record<string, PlayerLine>, extra: Record<string, unknown>, r: number, winner?: Side | 'draw'): SimResult {
  return {
    sport: input.sport,
    home: score[0],
    away: score[1],
    winner: winner ?? winnerOf(score[0], score[1]),
    periods,
    stats,
    events: tl.events,
    snapshots: tl.snapshots,
    clock: tl.clock,
    players,
    extra,
    duration: round(r),
  }
}

/** Rugby union: 2 x 40 minutes. Try 5, conversion 2, penalty goal 3, drop goal 3. */
export const simulateRugby: Simulator = (input, seed, opts = {}) => {
  const rng = new Rng(seed)
  const tl = new Timeline(!!opts.lite)
  const spm = input.secondsPerMinute
  const players: Record<string, PlayerLine> = {}
  const stats = newStats(['tries', 'conversions', 'penalty_goals', 'drop_goals', 'yellow', 'possession'])
  const score: Pair = [0, 0]
  const tryRate = { home: clamp(2.9 * Math.pow(ratio(input, 'home'), 1.8) * 1.08, 0.4, 7) / 80, away: clamp(2.9 * Math.pow(ratio(input, 'away'), 1.8) * 0.94, 0.4, 7) / 80 }
  const sin: Record<Side, number> = { home: 0, away: 0 }
  let firstScore: string | null = null
  let ht: Pair = [0, 0]
  const st = [rng.int(1, 3), rng.int(2, 5)]
  let r = 0
  const sideOf = (s: Side) => (s === 'home' ? input.home : input.away)
  const kicker = (s: Side) => sideOf(s).players.find((p) => p.pos === 'Fly-half') ?? sideOf(s).players[0]
  const add = (side: Side, pts: number, t: string, p: number | undefined, c: string) => {
    score[sideIndex(side)] += pts
    firstScore ??= t
    if (p) addLine(players, p, side, { points: pts })
    tl.event({ r: round(r), c, t, side, p, s: [score[0], score[1]] })
  }
  for (const half of [1, 2]) {
    const start = r
    const len = 40 + st[half - 1]
    for (let i = 1; i <= len; i++) {
      r += spm
      const m = (half - 1) * 40 + i
      const c = i > 40 ? `${half * 40}+${i - 40}'` : `${m}'`
      for (const side of SIDES) {
        const opp: Side = side === 'home' ? 'away' : 'home'
        if (sin[side] > 0) sin[side]--
        const factor = (sin[side] > 0 ? 0.6 : 1) * (sin[opp] > 0 ? 1.5 : 1)
        if (rng.chance(tryRate[side] * factor)) {
          const scorer = choosePlayer(rng, sideOf(side).players, { Wing: 4, Centre: 3, Fullback: 2.5, 'Number 8': 1.6, Flanker: 1.4, Hooker: 1.2, 'Scrum-half': 1.5 }, 0.6)
          bump(stats, 'tries', side)
          add(side, 5, 'try', scorer.id, c)
          if (rng.chance(0.72)) {
            bump(stats, 'conversions', side)
            add(side, 2, 'conversion', kicker(side).id, c)
          }
        } else if (rng.chance((2.3 / 80) * Math.sqrt(ratio(input, side)))) {
          if (rng.chance(0.8)) {
            bump(stats, 'penalty_goals', side)
            add(side, 3, 'penalty_goal', kicker(side).id, c)
          }
        } else if (rng.chance(0.08 / 80)) {
          bump(stats, 'drop_goals', side)
          add(side, 3, 'drop_goal', kicker(side).id, c)
        }
        if (rng.chance(0.9 / 80)) {
          sin[side] = 10
          bump(stats, 'yellow', side)
          tl.event({ r: round(r), c, t: 'yellow', side, p: rng.pick(sideOf(side).players).id })
        }
      }
      if (i % 5 === 0) tl.snap(r, score, stats)
    }
    tl.segment(start, r, (half - 1) * 40, half * 40 + st[half - 1], half === 1 ? '1st half' : '2nd half')
    if (half === 1) {
      ht = [score[0], score[1]]
      tl.event({ r: round(r), c: 'HT', t: 'halftime', s: [...ht] as Pair })
      tl.segment(r, r + 12 * spm, 40, 40, 'Half-time', false)
      r += 12 * spm
    }
  }
  const p = clamp(50 + (input.home.midfield - input.away.midfield) * 0.5 + rng.normal(0, 4), 30, 70)
  stats.possession = [Math.round(p), 100 - Math.round(p)]
  tl.snap(r, score, stats)
  return finish(input, tl, score, [{ label: '1st half', home: ht[0], away: ht[1] }, { label: '2nd half', home: score[0] - ht[0], away: score[1] - ht[1] }], stats, players, { ht, firstScore }, r)
}

/** Ice hockey: 3 x 20 minutes, power plays, 5-minute 3-on-3 overtime, then a shootout. */
export const simulateIceHockey: Simulator = (input, seed, opts = {}) => {
  const rng = new Rng(seed)
  const tl = new Timeline(!!opts.lite)
  const spm = input.secondsPerMinute
  const players: Record<string, PlayerLine> = {}
  const stats = newStats(['shots', 'saves', 'power_plays', 'penalty_minutes', 'hits'])
  const score: Pair = [0, 0]
  const periods: SimResult['periods'] = []
  const goalsPer60 = { home: clamp(3.05 * Math.pow(ratio(input, 'home'), 1.5) * 1.05, 1, 6), away: clamp(3.05 * Math.pow(ratio(input, 'away'), 1.5) * 0.95, 1, 6) }
  const shotsPer60 = { home: 30 * Math.pow(ratio(input, 'home'), 0.3), away: 30 * Math.pow(ratio(input, 'away'), 0.3) }
  const pp: Record<Side, number> = { home: 0, away: 0 }
  let r = 0
  const sideOf = (s: Side) => (s === 'home' ? input.home : input.away)
  const W = { F: 4, D: 1.4, G: 0 }
  const minute = (m: number, ot = false) => {
    r += spm
    const c = `${m}'`
    for (const side of SIDES) {
      const opp: Side = side === 'home' ? 'away' : 'home'
      if (pp[side] > 0) pp[side]--
      const boost = (pp[side] > 0 ? 1.8 : 1) * (pp[opp] > 0 ? 0.5 : 1) * (ot ? 1.35 : 1)
      const pShot = Math.min(0.9, (shotsPer60[side] / 60) * boost)
      if (rng.chance(pShot)) {
        bump(stats, 'shots', side)
        if (rng.chance((goalsPer60[side] / shotsPer60[side]) * (pp[side] > 0 ? 1.3 : 1))) {
          score[sideIndex(side)]++
          const scorer = choosePlayer(rng, sideOf(side).players, W)
          addLine(players, scorer.id, side, { goals: 1 })
          let assist: number | undefined
          if (rng.chance(0.85)) {
            assist = choosePlayer(rng, sideOf(side).players.filter((p) => p.id !== scorer.id), W).id
            addLine(players, assist, side, { assists: 1 })
          }
          tl.event({ r: round(r), c, t: 'goal', side, p: scorer.id, a: assist, s: [score[0], score[1]], v: pp[side] > 0 ? 'pp' : undefined })
          if (ot) return true
        } else bump(stats, 'saves', opp)
      }
      if (rng.chance(3.6 / 60)) {
        pp[opp] = 2
        bump(stats, 'power_plays', opp)
        bump(stats, 'penalty_minutes', side, 2)
        tl.event({ r: round(r), c, t: 'penalty', side, p: rng.pick(sideOf(side).players).id })
      }
      if (rng.chance(0.4)) bump(stats, 'hits', side)
    }
    if (m % 4 === 0) tl.snap(r, score, stats)
    return false
  }
  for (let p = 1; p <= 3; p++) {
    const start = r
    const before: Pair = [score[0], score[1]]
    for (let m = (p - 1) * 20 + 1; m <= p * 20; m++) minute(m)
    periods.push({ label: `P${p}`, home: score[0] - before[0], away: score[1] - before[1] })
    tl.segment(start, r, (p - 1) * 20, p * 20, `Period ${p}`)
    tl.event({ r: round(r), c: `End P${p}`, t: 'period_end', s: [score[0], score[1]] })
    if (p < 3) {
      tl.segment(r, r + 17 * spm, p * 20, p * 20, 'Intermission', false)
      r += 17 * spm
    }
  }
  const regulation: Pair = [score[0], score[1]]
  let overtime = false
  let shootout: Pair | null = null
  if (score[0] === score[1]) {
    overtime = true
    tl.segment(r, r + 2 * spm, 60, 60, 'Break', false)
    r += 2 * spm
    const start = r
    for (let m = 61; m <= 65; m++) if (minute(m, true)) break
    tl.segment(start, r, 60, 65, 'Overtime')
    periods.push({ label: 'OT', home: score[0] - regulation[0], away: score[1] - regulation[1] })
    if (score[0] === score[1]) {
      shootout = [0, 0]
      const start2 = r
      for (let k = 0; k < 40; k++) {
        const side: Side = k % 2 === 0 ? 'home' : 'away'
        const scored = rng.chance(clamp(0.32 + (sideOf(side).attack - sideOf(side === 'home' ? 'away' : 'home').defence) * 0.004, 0.18, 0.5))
        if (scored) shootout[sideIndex(side)]++
        r += spm
        tl.event({ r: round(r), c: 'SO', t: 'shootout', side, v: scored ? 'scored' : 'missed', s: [shootout[0], shootout[1]] })
        const taken = Math.floor(k / 2) + 1
        if (k % 2 === 1 && taken >= 3 && shootout[0] !== shootout[1]) break
      }
      tl.segment(start2, r, 65, 65, 'Shootout', false)
      score[shootout[0] > shootout[1] ? 0 : 1]++
    }
  }
  tl.snap(r, score, stats)
  return finish(input, tl, score, periods, stats, players, { regulation, overtime, shootout, p1: [periods[0].home, periods[0].away] }, r)
}

/** Handball: 2 x 30 minutes, 7-metre throws and 2-minute suspensions. */
export const simulateHandball: Simulator = (input, seed, opts = {}) => {
  const rng = new Rng(seed)
  const tl = new Timeline(!!opts.lite)
  const spm = input.secondsPerMinute
  const players: Record<string, PlayerLine> = {}
  const stats = newStats(['goals_7m', 'saves', 'suspensions', 'shots'])
  const score: Pair = [0, 0]
  const rate = { home: clamp(28 * Math.pow(ratio(input, 'home'), 1.2) * 1.03, 16, 42) / 60, away: clamp(28 * Math.pow(ratio(input, 'away'), 1.2) * 0.97, 16, 42) / 60 }
  const susp: Record<Side, number> = { home: 0, away: 0 }
  let ht: Pair = [0, 0]
  let r = 0
  const sideOf = (s: Side) => (s === 'home' ? input.home : input.away)
  for (const half of [1, 2]) {
    const start = r
    for (let i = 1; i <= 30; i++) {
      r += spm
      const m = (half - 1) * 30 + i
      for (const side of SIDES) {
        const opp: Side = side === 'home' ? 'away' : 'home'
        if (susp[side] > 0) susp[side]--
        const f = (susp[side] > 0 ? 0.8 : 1) * (susp[opp] > 0 ? 1.25 : 1)
        const shots = Math.min(1.6, rate[side] * 1.65 * f)
        const attempts = rng.poisson(shots)
        for (let k = 0; k < attempts; k++) {
          bump(stats, 'shots', side)
          if (rng.chance(0.6)) {
            score[sideIndex(side)]++
            const seven = rng.chance(0.12)
            if (seven) bump(stats, 'goals_7m', side)
            const scorer = choosePlayer(rng, sideOf(side).players, { Wing: 2.5, Back: 3, Pivot: 2, GK: 0 })
            addLine(players, scorer.id, side, { goals: 1 })
            tl.event({ r: round(r), c: `${m}'`, t: 'goal', side, p: scorer.id, s: [score[0], score[1]], v: seven ? '7m' : undefined })
          } else bump(stats, 'saves', opp)
        }
        if (rng.chance(3 / 60)) {
          susp[side] = 2
          bump(stats, 'suspensions', side)
          tl.event({ r: round(r), c: `${m}'`, t: 'suspension', side, p: rng.pick(sideOf(side).players).id })
        }
      }
      if (i % 3 === 0) tl.snap(r, score, stats)
    }
    tl.segment(start, r, (half - 1) * 30, half * 30, half === 1 ? '1st half' : '2nd half')
    if (half === 1) {
      ht = [score[0], score[1]]
      tl.event({ r: round(r), c: 'HT', t: 'halftime', s: [...ht] as Pair })
      tl.segment(r, r + 10 * spm, 30, 30, 'Half-time', false)
      r += 10 * spm
    }
  }
  tl.snap(r, score, stats)
  return finish(input, tl, score, [{ label: '1st half', home: ht[0], away: ht[1] }, { label: '2nd half', home: score[0] - ht[0], away: score[1] - ht[1] }], stats, players, { ht }, r)
}

/** American football: 4 x 15 minute quarters simulated drive by drive, 10-minute sudden-death overtime. */
export const simulateAmericanFootball: Simulator = (input, seed, opts = {}) => {
  const rng = new Rng(seed)
  const tl = new Timeline(!!opts.lite)
  const spm = input.secondsPerMinute
  const players: Record<string, PlayerLine> = {}
  const stats = newStats(['touchdowns', 'field_goals', 'turnovers', 'yards', 'first_downs'])
  const score: Pair = [0, 0]
  const quarters: Pair[] = [[0, 0], [0, 0], [0, 0], [0, 0]]
  let firstScore: Side | null = null
  let possession: Side = rng.chance(0.5) ? 'home' : 'away'
  let gameClock = 0
  let r = 0
  const sideOf = (s: Side) => (s === 'home' ? input.home : input.away)
  const drive = (side: Side, quarter: number, ot = false): boolean => {
    const d = Math.log(ratio(input, side))
    const len = clamp(rng.normal(2.7, 1.1), 0.5, 7)
    gameClock += len
    r += len * spm
    const yards = Math.round(clamp(rng.normal(32 + d * 60, 18), 0, 99))
    bump(stats, 'yards', side, yards)
    bump(stats, 'first_downs', side, Math.floor(yards / 12))
    const c = `Q${Math.min(4, quarter)} ${Math.max(0, Math.floor(15 - (gameClock % 15)))}:00`
    const roll = rng.next()
    const pTd = clamp(0.21 + d * 0.5, 0.07, 0.42)
    const pFg = 0.17
    const pTo = clamp(0.12 - d * 0.2, 0.05, 0.22)
    let pts = 0
    if (roll < pTd) {
      pts = 6
      bump(stats, 'touchdowns', side)
      const scorer = choosePlayer(rng, sideOf(side).players, { RB: 3, WR: 3.5, TE: 1.8, QB: 0.6 }, 0)
      addLine(players, scorer.id, side, { points: 6 })
      if (rng.chance(0.94)) pts += 1
      score[sideIndex(side)] += pts
      tl.event({ r: round(r), c, t: 'touchdown', side, p: scorer.id, s: [score[0], score[1]] })
    } else if (roll < pTd + pFg) {
      if (rng.chance(0.85)) {
        pts = 3
        bump(stats, 'field_goals', side)
        const k = sideOf(side).players.find((p) => p.pos === 'K')
        if (k) addLine(players, k.id, side, { points: 3 })
        score[sideIndex(side)] += pts
        tl.event({ r: round(r), c, t: 'field_goal', side, p: k?.id, s: [score[0], score[1]] })
      }
    } else if (roll < pTd + pFg + pTo) {
      bump(stats, 'turnovers', side)
      tl.event({ r: round(r), c, t: rng.chance(0.6) ? 'interception' : 'fumble', side })
    } else if (rng.chance(0.006)) {
      const opp: Side = side === 'home' ? 'away' : 'home'
      score[sideIndex(opp)] += 2
      pts = -2
      tl.event({ r: round(r), c, t: 'safety', side: opp, s: [score[0], score[1]] })
    }
    if (pts > 0) {
      firstScore ??= side
      if (quarter <= 4) quarters[quarter - 1][sideIndex(side)] += pts
    }
    tl.snap(r, score, stats)
    return ot && pts >= 6
  }
  for (let q = 1; q <= 4; q++) {
    const start = r
    while (gameClock < q * 15) {
      drive(possession, q)
      possession = possession === 'home' ? 'away' : 'home'
    }
    gameClock = q * 15
    tl.segment(start, r, (q - 1) * 15, q * 15, `Q${q}`)
    tl.event({ r: round(r), c: `End Q${q}`, t: 'period_end', s: [score[0], score[1]] })
    if (q < 4) {
      const brk = q === 2 ? 13 : 2
      tl.segment(r, r + brk * spm, q * 15, q * 15, q === 2 ? 'Half-time' : 'Break', false)
      r += brk * spm
    }
  }
  let overtime = false
  if (score[0] === score[1]) {
    overtime = true
    const start = r
    let drives = 0
    while (gameClock < 70) {
      const before: Pair = [score[0], score[1]]
      const td = drive(possession, 5, true)
      drives++
      possession = possession === 'home' ? 'away' : 'home'
      if (td) break
      if (drives >= 2 && score[0] !== score[1]) break
      if (drives === 1 && score[0] === before[0] && score[1] === before[1]) continue
    }
    tl.segment(start, r, 60, Math.min(70, gameClock), 'Overtime')
  }
  return finish(
    input,
    tl,
    score,
    quarters.map(([h, a], i) => ({ label: `Q${i + 1}`, home: h, away: a })),
    stats,
    players,
    { h1: [quarters[0][0] + quarters[1][0], quarters[0][1] + quarters[1][1]], firstScore, overtime },
    r,
  )
}
