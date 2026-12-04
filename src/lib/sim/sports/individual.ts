import { Rng, clamp } from '../rng'
import { Timeline, bump, newStats, round, sideIndex } from '../builder'
import type { Pair, Side, SimInput, SimResult, Simulator, Winner } from '../types'

const attr = (input: SimInput, side: Side, key: string, fallback?: number) => {
  const s = side === 'home' ? input.home : input.away
  return s.attributes[key] ?? fallback ?? s.rating
}

function base(input: SimInput, tl: Timeline, score: Pair, winner: Winner, periods: SimResult['periods'], stats: SimResult['stats'], extra: Record<string, unknown>, r: number): SimResult {
  return { sport: input.sport, home: score[0], away: score[1], winner, periods, stats, events: tl.events, snapshots: tl.snapshots, clock: tl.clock, players: {}, extra, duration: round(r) }
}

/** Boxing (10-point must system, 3 judges) and MMA (KO/TKO, submission or decision). */
export const simulateCombat: Simulator = (input, seed, opts = {}) => {
  const rng = new Rng(seed)
  const tl = new Timeline(!!opts.lite)
  const spm = input.secondsPerMinute
  const mma = input.sport === 'mma'
  const rounds = Number(input.config.rounds ?? (mma ? 3 : 10))
  const roundMin = mma ? 5 : 3
  const stats = newStats(mma ? ['strikes', 'takedowns', 'knockdowns', 'sub_attempts'] : ['punches', 'power_punches', 'knockdowns', 'jabs'])
  const cards: Pair[] = [[0, 0], [0, 0], [0, 0]]
  const damage: Pair = [0, 0]
  const periods: SimResult['periods'] = []
  let method = 'Decision'
  let finisher: Side | null = null
  let endRound = rounds
  let endTime = roundMin * 60
  let r = 0
  const sides: Side[] = ['home', 'away']
  for (let rd = 1; rd <= rounds && !finisher; rd++) {
    const start = r
    const landed: Pair = [0, 0]
    let kd: Pair = [0, 0]
    for (let minute = 0; minute < roundMin && !finisher; minute++) {
      r += spm
      for (const side of sides) {
        const opp: Side = side === 'home' ? 'away' : 'home'
        const i = sideIndex(side)
        const strike = attr(input, side, 'striking') - attr(input, opp, 'defence', (opp === 'home' ? input.home : input.away).defence) * 0.5
        const n = Math.max(0, Math.round(rng.normal(mma ? 9 : 14, 4) + strike * 0.08))
        landed[i] += n
        bump(stats, mma ? 'strikes' : 'punches', side, n)
        if (!mma) bump(stats, 'power_punches', side, Math.round(n * 0.35))
        else if (rng.chance(clamp(0.08 + (attr(input, side, 'grappling') - attr(input, opp, 'grappling')) * 0.004, 0.02, 0.25))) bump(stats, 'takedowns', side)
        damage[1 - i] += n * (attr(input, side, 'power') / 80) * 0.1
        const pKd = clamp(0.012 + (attr(input, side, 'power') - attr(input, opp, 'chin')) * 0.0009 + damage[1 - i] * 0.0008, 0.002, 0.08)
        if (rng.chance(pKd)) {
          kd[i]++
          bump(stats, 'knockdowns', side)
          tl.event({ r: round(r), c: `R${rd} ${minute + 1}:00`, t: 'knockdown', side })
          if (rng.chance(clamp(0.3 + damage[1 - i] * 0.004, 0.25, 0.7))) {
            finisher = side
            method = mma ? 'KO/TKO' : rng.chance(0.55) ? 'KO' : 'TKO'
          }
        }
        if (!finisher && mma) {
          const pSub = clamp(0.004 + (attr(input, side, 'grappling') - attr(input, opp, 'grappling')) * 0.0006, 0.0005, 0.03)
          if (rng.chance(pSub * 3)) bump(stats, 'sub_attempts', side)
          if (rng.chance(pSub)) {
            finisher = side
            method = 'Submission'
          }
        }
        if (!finisher && !mma && damage[1 - i] > 70 && rng.chance(0.06)) {
          finisher = side
          method = 'TKO'
        }
        if (finisher) {
          endRound = rd
          endTime = (minute + 1) * 60 - rng.int(1, 59)
          tl.event({ r: round(r), c: `R${rd} ${Math.floor(endTime / 60)}:${String(endTime % 60).padStart(2, '0')}`, t: 'finish', side, v: method })
          break
        }
      }
      tl.snap(r, [periods.filter((p) => p.home > p.away).length, periods.filter((p) => p.away > p.home).length], stats)
    }
    if (!finisher) {
      const diff = landed[0] - landed[1] + (kd[0] - kd[1]) * 12
      cards.forEach((card, j) => {
        const view = diff + rng.normal(0, 6) + (j - 1)
        const w = view >= 0 ? 0 : 1
        card[w] += 10
        card[1 - w] += 10 - 1 - Math.max(kd[w] - kd[1 - w], 0)
      })
      const roundWinner: Side = diff >= 0 ? 'home' : 'away'
      periods.push({ label: `R${rd}`, home: roundWinner === 'home' ? 10 : 9 - kd[1], away: roundWinner === 'away' ? 10 : 9 - kd[0] })
      tl.event({ r: round(r), c: `End R${rd}`, t: 'round', side: roundWinner, v: `${landed[0]}-${landed[1]}` })
    }
    kd = [0, 0]
    tl.segment(start, r, 0, 0, `Round ${rd}`, false)
    if (!finisher && rd < rounds) {
      tl.segment(r, r + spm, 0, 0, 'Rest', false)
      r += spm
    }
  }
  let winner: Winner
  if (finisher) winner = finisher
  else {
    const votes = cards.map(([h, a]) => (h > a ? 'home' : a > h ? 'away' : 'draw'))
    const home = votes.filter((v) => v === 'home').length
    const away = votes.filter((v) => v === 'away').length
    winner = home >= 2 ? 'home' : away >= 2 ? 'away' : 'draw'
    method = winner === 'draw' ? 'Draw' : home === 3 || away === 3 ? 'Unanimous decision' : votes.includes('draw') ? 'Majority decision' : 'Split decision'
    tl.event({ r: round(r), c: 'Decision', t: 'decision', side: winner === 'draw' ? undefined : winner, v: method })
  }
  const score: Pair = winner === 'home' ? [1, 0] : winner === 'away' ? [0, 1] : [0, 0]
  return base(input, tl, score, winner, periods, stats, { method, endRound, endTime, scheduledRounds: rounds, cards, finished: Boolean(finisher), roundsCompleted: finisher ? endRound - 1 + endTime / (roundMin * 60) : rounds }, r)
}

/** Darts: legs of 501 with three-dart visits, 180s and checkouts, first to N legs. */
export const simulateDarts: Simulator = (input, seed, opts = {}) => {
  const rng = new Rng(seed)
  const tl = new Timeline(!!opts.lite)
  const spm = input.secondsPerMinute
  const legsToWin = Number(input.config.legsToWin ?? 6)
  const avg: Record<Side, number> = { home: attr(input, 'home', 'average', 90) + rng.normal(0, 2), away: attr(input, 'away', 'average', 90) + rng.normal(0, 2) }
  const stats = newStats(['180s', 'checkouts_100', 'highest_checkout', 'darts'])
  const legs: Pair = [0, 0]
  const thrown: Pair = [0, 0]
  const scored: Pair = [0, 0]
  let starter: Side = rng.chance(0.5) ? 'home' : 'away'
  let r = 0
  while (legs[0] < legsToWin && legs[1] < legsToWin) {
    const left: Pair = [501, 501]
    let thrower = starter
    const start = r
    while (true) {
      r += 0.4 * spm
      const i = sideIndex(thrower)
      const a = avg[thrower]
      thrown[i] += 3
      if (left[i] <= 170 && left[i] > 1) {
        const pCheck = clamp(0.33 + (a - 90) * 0.012 - (left[i] > 100 ? 0.18 : 0) - (left[i] > 60 ? 0.05 : 0), 0.06, 0.65)
        if (rng.chance(pCheck)) {
          scored[i] += left[i]
          if (left[i] >= 100) bump(stats, 'checkouts_100', thrower)
          stats.highest_checkout[i] = Math.max(stats.highest_checkout[i], left[i])
          legs[i]++
          tl.event({ r: round(r), c: `Leg ${legs[0] + legs[1]}`, t: 'leg', side: thrower, v: left[i], s: [legs[0], legs[1]] })
          break
        }
        const partial = Math.min(left[i] - 2, Math.max(0, Math.round(rng.normal(a * 0.35, 15))))
        left[i] -= partial
        scored[i] += partial
      } else {
        let visit = rng.chance(clamp((a - 70) * 0.004, 0.01, 0.14)) ? 180 : Math.round(clamp(rng.normal(a, 24), 0, 177))
        if (visit === 180) {
          bump(stats, '180s', thrower)
          tl.event({ r: round(r), c: `Leg ${legs[0] + legs[1] + 1}`, t: '180', side: thrower })
        }
        if (left[i] - visit < 2) visit = 0
        left[i] -= visit
        scored[i] += visit
      }
      thrower = thrower === 'home' ? 'away' : 'home'
    }
    stats.darts = [thrown[0], thrown[1]]
    tl.segment(start, r, 0, 0, `Leg ${legs[0] + legs[1]}`, false)
    tl.snap(r, legs, stats)
    starter = starter === 'home' ? 'away' : 'home'
    r += 0.5 * spm
  }
  const averages = [round((scored[0] / Math.max(1, thrown[0])) * 3, 2), round((scored[1] / Math.max(1, thrown[1])) * 3, 2)]
  return base(input, tl, [legs[0], legs[1]], legs[0] > legs[1] ? 'home' : 'away', [{ label: 'Legs', home: legs[0], away: legs[1] }], stats, { averages, legsToWin, totalLegs: legs[0] + legs[1] }, r)
}

/** Snooker: frames with breaks and centuries, first to N frames. */
export const simulateSnooker: Simulator = (input, seed, opts = {}) => {
  const rng = new Rng(seed)
  const tl = new Timeline(!!opts.lite)
  const spm = input.secondsPerMinute
  const framesToWin = Number(input.config.framesToWin ?? 5)
  const stats = newStats(['centuries', 'breaks_50', 'highest_break', 'points'])
  const frames: Pair = [0, 0]
  const periods: SimResult['periods'] = []
  const sideOf = (s: Side) => (s === 'home' ? input.home : input.away)
  let r = 0
  while (frames[0] < framesToWin && frames[1] < framesToWin) {
    const start = r
    const p = clamp(0.5 + (sideOf('home').rating - sideOf('away').rating) * 0.0085 + rng.normal(0, 0.04), 0.1, 0.9)
    const w: Side = rng.chance(p) ? 'home' : 'away'
    const l: Side = w === 'home' ? 'away' : 'home'
    const wi = sideIndex(w)
    const centuryP = clamp(0.06 + (sideOf(w).rating - 70) * 0.007, 0.02, 0.32)
    let best = 0
    let wp: number
    if (rng.chance(centuryP)) {
      best = rng.int(100, rng.chance(0.03) ? 147 : 140)
      wp = best + rng.int(0, 25)
      bump(stats, 'centuries', w)
      tl.event({ r: round(r + 8 * spm), c: `Frame ${frames[0] + frames[1] + 1}`, t: 'century', side: w, v: best })
    } else {
      best = rng.int(20, 95)
      wp = clamp(best + rng.int(5, 50), 55, 125)
    }
    if (best >= 50) bump(stats, 'breaks_50', w)
    stats.highest_break[wi] = Math.max(stats.highest_break[wi], best)
    const lp = rng.int(0, Math.min(70, wp - 1))
    bump(stats, 'points', w, wp)
    bump(stats, 'points', l, lp)
    frames[wi]++
    r += rng.int(9, 16) * spm
    periods.push({ label: `F${frames[0] + frames[1]}`, home: w === 'home' ? wp : lp, away: w === 'away' ? wp : lp })
    tl.segment(start, r, 0, 0, `Frame ${frames[0] + frames[1]}`, false)
    tl.event({ r: round(r), c: `Frame ${frames[0] + frames[1]}`, t: 'frame', side: w, v: `${w === 'home' ? wp : lp}-${w === 'away' ? wp : lp}`, s: [frames[0], frames[1]] })
    tl.snap(r, frames, stats)
    if ((frames[0] + frames[1]) % 4 === 0) r += 3 * spm
  }
  return base(input, tl, [frames[0], frames[1]], frames[0] > frames[1] ? 'home' : 'away', periods, stats, { framesToWin, totalFrames: frames[0] + frames[1] }, r)
}

const MAPS = ['Ironworks', 'Citadel', 'Monsoon', 'Lighthouse', 'Quarry', 'Harbor', 'Canopy', 'Foundry'] as const

/** Esports (tactical shooter format): best-of-N maps, first to 13 rounds with overtime blocks at 12-12. */
export const simulateEsports: Simulator = (input, seed, opts = {}) => {
  const rng = new Rng(seed)
  const tl = new Timeline(!!opts.lite)
  const spm = input.secondsPerMinute
  const bestOf = Number(input.config.bestOf ?? 3)
  const toWin = Math.ceil(bestOf / 2)
  const pool = rng.shuffle([...MAPS])
  const stats = newStats(['rounds', 'pistol_rounds', 'clutches', 'aces'])
  const maps: Pair = [0, 0]
  const played: { name: string; home: number; away: number }[] = []
  let r = 0
  while (maps[0] < toWin && maps[1] < toWin) {
    const name = pool[played.length]
    const start = r
    const rounds: Pair = [0, 0]
    let momentum = 0
    const mapEdge = rng.normal(0, 0.04)
    const play = () => {
      r += 1.8 * spm
      const n = rounds[0] + rounds[1]
      const pistol = n === 0 || n === 12
      const p = clamp(0.5 + (input.home.rating - input.away.rating) * 0.006 + mapEdge + (pistol ? 0 : momentum), 0.15, 0.85)
      const w: Side = rng.chance(p) ? 'home' : 'away'
      rounds[sideIndex(w)]++
      bump(stats, 'rounds', w)
      if (pistol) bump(stats, 'pistol_rounds', w)
      if (rng.chance(0.06)) bump(stats, 'clutches', w)
      if (rng.chance(0.015)) bump(stats, 'aces', w)
      momentum = clamp(momentum * 0.5 + (w === 'home' ? 0.05 : -0.05), -0.08, 0.08)
      if (n % 3 === 2) tl.snap(r, maps, { ...stats, map_rounds: [rounds[0], rounds[1]] })
    }
    while (rounds[0] < 13 && rounds[1] < 13) {
      play()
      if (rounds[0] === 12 && rounds[1] === 12) break
    }
    while (rounds[0] === rounds[1] || (Math.max(...rounds) < 13)) {
      const block: Pair = [rounds[0], rounds[1]]
      for (let k = 0; k < 6; k++) {
        play()
        if (rounds[0] - block[0] === 4 || rounds[1] - block[1] === 4) break
      }
      if (rounds[0] !== rounds[1]) break
    }
    const w: Side = rounds[0] > rounds[1] ? 'home' : 'away'
    maps[sideIndex(w)]++
    played.push({ name, home: rounds[0], away: rounds[1] })
    tl.segment(start, r, 0, 0, `Map ${played.length}: ${name}`, false)
    tl.event({ r: round(r), c: `Map ${played.length}`, t: 'map', side: w, v: `${name} ${rounds[0]}-${rounds[1]}`, s: [maps[0], maps[1]] })
    tl.snap(r, maps, { ...stats, map_rounds: [rounds[0], rounds[1]] })
    r += 4 * spm
  }
  return base(
    input,
    tl,
    [maps[0], maps[1]],
    maps[0] > maps[1] ? 'home' : 'away',
    played.map((m, i) => ({ label: `Map ${i + 1} ${m.name}`, home: m.home, away: m.away })),
    stats,
    { maps: played, bestOf, map1Total: played[0].home + played[0].away, totalMaps: played.length },
    r,
  )
}
