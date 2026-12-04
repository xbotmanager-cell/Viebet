import { Rng, clamp } from '../rng'
import { Timeline, addLine, bump, choosePlayer, newStats, other, round, sideIndex, winnerOf } from '../builder'
import type { Pair, PlayerLine, Side, SimPlayer, SimResult, SimSide, Simulator } from '../types'

const STAT_KEYS = ['possession', 'shots', 'on_target', 'corners', 'fouls', 'yellow', 'red', 'saves', 'xg']

interface Lineup {
  onPitch: SimPlayer[]
  bench: SimPlayer[]
}

export function footballLineup(side: SimSide): Lineup {
  const parts = (side.formation ?? '4-4-2').split('-').map(Number)
  const df = parts[0]
  const fw = parts[parts.length - 1]
  const mf = parts.slice(1, -1).reduce((a, b) => a + b, 0)
  const byPos = (pos: string) => side.players.filter((p) => p.pos === pos).sort((a, b) => b.rating - a.rating)
  const gk = byPos('GK')
  const defs = byPos('DF')
  const mids = byPos('MF')
  const fwds = byPos('FW')
  const starters = [...gk.slice(0, 1), ...defs.slice(0, df), ...mids.slice(0, mf), ...fwds.slice(0, fw)]
  const used = new Set(starters.map((p) => p.id))
  const rest = side.players.filter((p) => !used.has(p.id)).sort((a, b) => b.rating - a.rating)
  while (starters.length < 11 && rest.length) starters.push(rest.shift()!)
  return { onPitch: starters, bench: rest.slice(0, 7) }
}

const SCORER_W = { FW: 5, MF: 2.2, DF: 0.7, GK: 0.01 }
const ASSIST_W = { MF: 4, FW: 2.4, DF: 1.2, GK: 0.05 }

export const simulateFootball: Simulator = (input, seed, opts = {}) => {
  const rng = new Rng(seed)
  const tl = new Timeline(!!opts.lite)
  const spm = input.secondsPerMinute
  const H = input.home
  const A = input.away
  const lineups: Record<Side, Lineup> = { home: footballLineup(H), away: footballLineup(A) }
  const players: Record<string, PlayerLine> = {}
  const subsLeft: Record<Side, number> = { home: rng.int(3, 5), away: rng.int(3, 5) }
  const subTimes: Record<Side, number[]> = {
    home: Array.from({ length: subsLeft.home }, () => rng.int(52, 86)).sort((a, b) => a - b),
    away: Array.from({ length: subsLeft.away }, () => rng.int(52, 86)).sort((a, b) => a - b),
  }
  const entered: Record<number, number> = {}
  for (const side of ['home', 'away'] as Side[])
    for (const p of lineups[side].onPitch) {
      entered[p.id] = 0
      addLine(players, p.id, side, { minutes: 0 })
    }

  const form = () => Math.exp(rng.normal(0, 0.12))
  const xgBase = (att: SimSide, def: SimSide, adv: number) =>
    clamp(1.3 * Math.pow(att.attack / def.defence, 1.6) * Math.pow(att.midfield / def.midfield, 0.5) * adv * form(), 0.2, 4)
  const xg: Record<Side, number> = { home: xgBase(H, A, 1.12), away: xgBase(A, H, 0.92) }
  let possession = clamp(50 + (H.midfield - A.midfield) * 0.6 + rng.normal(0, 3), 30, 70)
  const reds: Record<Side, number> = { home: 0, away: 0 }
  const yellowed = new Set<number>()
  const sentOff = new Set<number>()

  const stats = newStats(STAT_KEYS)
  const score: Pair = [0, 0]
  const goals: { m: number; side: Side; p: number; a?: number; pen?: boolean; og?: boolean; et?: boolean }[] = []
  const cornersByHalf = { h1: [0, 0] as Pair, h2: [0, 0] as Pair }
  const cardsByHalf = { h1: [0, 0] as Pair, h2: [0, 0] as Pair }
  let penaltyAwarded = false
  let ht: Pair = [0, 0]

  const st1 = rng.int(1, 4)
  const st2 = rng.int(2, 7)
  const half2Start = 45 + st1 + 15

  const realFor = (m: number, phase: 1 | 2 | 3 | 4): number => {
    if (phase === 1) return m * spm
    if (phase === 2) return (half2Start + (m - 45)) * spm
    const etBase = half2Start + 45 + st2 + 5
    if (phase === 3) return (etBase + (m - 90)) * spm
    return (etBase + 30 + 1 + (m - 90)) * spm
  }
  const clockFor = (m: number, phase: 1 | 2 | 3 | 4) => {
    if (phase === 1 && m > 45) return `45+${m - 45}'`
    if (phase === 2 && m > 90) return `90+${m - 90}'`
    return `${m}'`
  }

  const onPitch = (side: Side) => lineups[side].onPitch.filter((p) => !sentOff.has(p.id))

  const minute = (m: number, phase: 1 | 2 | 3 | 4) => {
    const r = realFor(m, phase)
    const c = clockFor(m, phase)
    const halfKey = phase === 1 ? 'h1' : 'h2'
    possession = clamp(possession + rng.normal(0, 0.6), 28, 72)

    for (const side of ['home', 'away'] as Side[]) {
      const idx = sideIndex(side)
      const opp = other(side)
      const redFactor = Math.pow(0.72, reds[side]) * Math.pow(1.15, reds[opp])
      const possFactor = (side === 'home' ? possession : 100 - possession) / 50
      const teamXg = xg[side] * redFactor * Math.sqrt(possFactor)
      const shotsPer90 = 5 + 6.5 * teamXg
      const pShot = Math.min(0.4, shotsPer90 / 90)
      const pGoalGivenShot = teamXg / shotsPer90

      if (rng.chance(pShot)) {
        bump(stats, 'shots', side)
        stats.xg[idx] = round(stats.xg[idx] + pGoalGivenShot * (0.6 + rng.next() * 0.8), 2)
        const shooter = choosePlayer(rng, onPitch(side), SCORER_W)
        if (rng.chance(pGoalGivenShot)) {
          bump(stats, 'on_target', side)
          scoreGoal(side, m, phase, r, c, shooter, false)
        } else if (rng.chance(0.3)) {
          bump(stats, 'on_target', side)
          bump(stats, 'saves', opp)
          const keeper = onPitch(opp).find((p) => p.pos === 'GK')
          if (keeper) addLine(players, keeper.id, opp, { saves: 1 })
          tl.event({ r, c, t: 'save', side, p: shooter.id })
        }
      }

      const cornerRate = (2.4 + 2.2 * teamXg) / 90
      if (rng.chance(cornerRate)) {
        bump(stats, 'corners', side)
        cornersByHalf[halfKey][idx]++
      }

      if (rng.chance(0.0016 * (teamXg / 1.3))) {
        penaltyAwarded = true
        const taker = [...onPitch(side)].sort((a, b) => b.rating - a.rating).find((p) => p.pos !== 'GK')!
        tl.event({ r, c, t: 'penalty', side, p: taker.id })
        bump(stats, 'shots', side)
        stats.xg[idx] = round(stats.xg[idx] + 0.76, 2)
        if (rng.chance(0.77)) {
          bump(stats, 'on_target', side)
          scoreGoal(side, m, phase, r, c, taker, true)
        } else tl.event({ r, c, t: 'pen_miss', side, p: taker.id })
      }

      if (rng.chance(11.5 / 90)) {
        bump(stats, 'fouls', side)
        const offender = rng.pick(onPitch(side))
        if (rng.chance(0.006)) sendOff(side, offender, r, c, halfKey)
        else if (rng.chance(0.15)) {
          bump(stats, 'yellow', side)
          cardsByHalf[halfKey][idx]++
          addLine(players, offender.id, side, { yellow: 1 })
          if (yellowed.has(offender.id)) sendOff(side, offender, r, c, halfKey, true)
          else {
            yellowed.add(offender.id)
            tl.event({ r, c, t: 'yellow', side, p: offender.id })
          }
        }
      }

      if (phase === 2 && subTimes[side][0] === m && subsLeft[side] > 0) {
        while (subTimes[side][0] === m) {
          subTimes[side].shift()
          makeSub(side, m, r, c)
        }
      }
    }

    if (m % 5 === 0 || (phase === 1 && m === 45 + st1) || (phase === 2 && m === 90 + st2)) {
      stats.possession = [Math.round(possession), 100 - Math.round(possession)]
      tl.snap(r, score, stats)
    }
  }

  function scoreGoal(side: Side, m: number, phase: number, r: number, c: string, shooter: SimPlayer, pen: boolean) {
    const idx = sideIndex(side)
    const ownGoal = !pen && rng.chance(0.03)
    score[idx]++
    let assist: SimPlayer | undefined
    if (ownGoal) {
      const defender = rng.pick(onPitch(other(side)).filter((p) => p.pos === 'DF').concat(onPitch(other(side))))
      goals.push({ m, side, p: defender.id, og: true, et: phase > 2 })
      tl.event({ r, c, t: 'goal', side, p: defender.id, s: [score[0], score[1]], v: 'og' })
      return
    }
    if (!pen && rng.chance(0.75)) {
      const candidates = onPitch(side).filter((p) => p.id !== shooter.id)
      assist = choosePlayer(rng, candidates, ASSIST_W)
      addLine(players, assist.id, side, { assists: 1 })
    }
    addLine(players, shooter.id, side, { goals: 1 })
    goals.push({ m, side, p: shooter.id, a: assist?.id, pen, et: phase > 2 })
    tl.event({ r, c, t: 'goal', side, p: shooter.id, a: assist?.id, s: [score[0], score[1]], v: pen ? 'pen' : undefined })
  }

  function sendOff(side: Side, p: SimPlayer, r: number, c: string, halfKey: 'h1' | 'h2', second = false) {
    if (sentOff.has(p.id)) return
    sentOff.add(p.id)
    reds[side]++
    bump(stats, 'red', side)
    cardsByHalf[halfKey][sideIndex(side)]++
    addLine(players, p.id, side, { red: 1 })
    tl.event({ r, c, t: 'red', side, p: p.id, v: second ? 'second_yellow' : undefined })
  }

  function makeSub(side: Side, m: number, r: number, c: string) {
    const lineup = lineups[side]
    if (!lineup.bench.length) return
    const outfield = lineup.onPitch.filter((p) => !sentOff.has(p.id) && p.pos !== 'GK')
    if (!outfield.length) return
    const out = rng.weighted(outfield, (p) => 1 + (p.pos === 'FW' ? 1.4 : 1) * (yellowed.has(p.id) ? 2 : 1))
    const replacement = lineup.bench.find((p) => p.pos === out.pos) ?? lineup.bench[0]
    lineup.bench = lineup.bench.filter((p) => p.id !== replacement.id)
    lineup.onPitch = lineup.onPitch.map((p) => (p.id === out.id ? replacement : p))
    addLine(players, out.id, side, { minutes: m - entered[out.id] })
    entered[replacement.id] = m
    addLine(players, replacement.id, side, { minutes: 0 })
    subsLeft[side]--
    tl.event({ r, c, t: 'sub', side, p: replacement.id, a: out.id })
  }

  tl.event({ r: 0, c: "0'", t: 'kickoff' })
  for (let m = 1; m <= 45 + st1; m++) minute(m, 1)
  ht = [score[0], score[1]]
  tl.segment(0, (45 + st1) * spm, 0, 45 + st1, '1st half')
  tl.event({ r: (45 + st1) * spm, c: 'HT', t: 'halftime', s: [...ht] as Pair })
  tl.segment((45 + st1) * spm, half2Start * spm, 45, 45, 'Half-time', false)
  for (let m = 46; m <= 90 + st2; m++) minute(m, 2)
  tl.segment(half2Start * spm, realFor(90 + st2, 2), 45, 90 + st2, '2nd half')
  const regulation: Pair = [score[0], score[1]]
  let end = realFor(90 + st2, 2)
  let et: Pair | null = null
  let pens: Pair | null = null

  if (input.knockout && regulation[0] === regulation[1]) {
    tl.event({ r: end, c: 'FT', t: 'fulltime', s: [...regulation] as Pair })
    tl.segment(end, realFor(91, 3) - spm, 90, 90, 'Break before extra time', false)
    xg.home *= 0.9
    xg.away *= 0.9
    for (let m = 91; m <= 105; m++) minute(m, 3)
    for (let m = 106; m <= 120; m++) minute(m, 4)
    tl.segment(realFor(91, 3) - spm, realFor(120, 4), 90, 120, 'Extra time')
    end = realFor(120, 4)
    et = [score[0], score[1]]
    if (score[0] === score[1]) {
      pens = [0, 0]
      const takers: Record<Side, SimPlayer[]> = {
        home: [...onPitch('home')].sort((a, b) => b.rating - a.rating),
        away: [...onPitch('away')].sort((a, b) => b.rating - a.rating),
      }
      const taken: Pair = [0, 0]
      let r = end + 2 * spm
      const startR = r
      for (let kick = 0; kick < 80; kick++) {
        const side: Side = kick % 2 === 0 ? 'home' : 'away'
        const idx = sideIndex(side)
        const taker = takers[side][taken[idx] % takers[side].length]
        const scored = rng.chance(clamp(0.74 + (taker.rating - 70) * 0.003, 0.6, 0.88))
        taken[idx]++
        if (scored) pens[idx]++
        tl.event({ r, c: 'PEN', t: 'shootout', side, p: taker.id, v: scored ? 'scored' : 'missed', s: [pens[0], pens[1]] })
        r += spm
        if (taken[0] <= 5 && taken[1] <= 5) {
          const leftHome = 5 - taken[0]
          const leftAway = 5 - taken[1]
          if (pens[0] > pens[1] + leftAway || pens[1] > pens[0] + leftHome) break
        } else if (taken[0] === taken[1] && pens[0] !== pens[1]) break
      }
      tl.segment(startR, r, 0, 0, 'Penalties', false)
      end = r
    }
  }

  const finalMinute = et ? 120 : 90 + st2
  for (const side of ['home', 'away'] as Side[])
    for (const p of lineups[side].onPitch) addLine(players, p.id, side, { minutes: finalMinute - (entered[p.id] ?? 0) })

  const winner = pens ? (pens[0] > pens[1] ? 'home' : 'away') : winnerOf(score[0], score[1])
  stats.possession = [Math.round(possession), 100 - Math.round(possession)]
  tl.event({ r: end, c: 'FT', t: 'end', s: [score[0], score[1]] })
  tl.snap(end, score, stats)

  for (const [id, line] of Object.entries(players)) {
    const conceded = line.side === 'home' ? score[1] : score[0]
    const won = winner === line.side
    const lost = winner !== 'draw' && !won
    const player = [...H.players, ...A.players].find((p) => p.id === Number(id))
    let rating = 6 + (line.goals ?? 0) * 1.1 + (line.assists ?? 0) * 0.7 - (line.yellow ?? 0) * 0.4 - (line.red ?? 0) * 1.6
    if (player?.pos === 'GK') rating += (line.saves ?? 0) * 0.2 - conceded * 0.3
    if ((player?.pos === 'DF' || player?.pos === 'GK') && conceded === 0) rating += 0.7
    rating += won ? 0.3 : lost ? -0.3 : 0
    rating += ((player?.rating ?? 65) - 65) * 0.02 + rng.normal(0, 0.3)
    line.rating = round(clamp(rating, 3, 10), 1)
  }

  const result: SimResult = {
    sport: 'football',
    home: score[0],
    away: score[1],
    winner,
    periods: [
      { label: '1st half', home: ht[0], away: ht[1] },
      { label: '2nd half', home: regulation[0] - ht[0], away: regulation[1] - ht[1] },
      ...(et ? [{ label: 'Extra time', home: et[0] - regulation[0], away: et[1] - regulation[1] }] : []),
    ],
    stats,
    events: tl.events,
    snapshots: tl.snapshots,
    clock: tl.clock,
    players,
    extra: {
      ht,
      regulation,
      et,
      pens,
      goals,
      cornersByHalf,
      cardsByHalf,
      penaltyAwarded,
      stoppage: [st1, st2],
      formations: [H.formation, A.formation],
      lineups: { home: lineups.home.onPitch.map((p) => p.id), away: lineups.away.onPitch.map((p) => p.id) },
    },
    duration: round(end),
  }
  return result
}
