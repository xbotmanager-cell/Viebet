import { Rng, clamp } from '../rng'
import { Timeline, addLine, bump, newStats, round, sideIndex, winnerOf } from '../builder'
import type { Pair, PlayerLine, Side, SimPlayer, SimResult, Simulator } from '../types'

/** Twenty20 cricket simulated ball by ball, with a super over if scores are level. */
export const simulateCricket: Simulator = (input, seed, opts = {}) => {
  const rng = new Rng(seed)
  const tl = new Timeline(!!opts.lite)
  const spm = input.secondsPerMinute
  const overs = Number(input.config.overs ?? 20)
  const players: Record<string, PlayerLine> = {}
  const stats = newStats(['wickets', 'fours', 'sixes', 'extras', 'balls'])
  const runs: Pair = [0, 0]
  const sideOf = (s: Side) => (s === 'home' ? input.home : input.away)
  const order = (s: Side) => {
    const rank = { Batter: 0, Wicketkeeper: 1, 'All-rounder': 2, Bowler: 3 } as Record<string, number>
    return [...sideOf(s).players].sort((a, b) => rank[a.pos] - rank[b.pos] || b.rating - a.rating).slice(0, 11)
  }
  const bowlers = (s: Side) => sideOf(s).players.filter((p) => p.pos === 'Bowler' || p.pos === 'All-rounder').sort((a, b) => b.rating - a.rating).slice(0, 5)
  const toss: Side = rng.chance(0.5) ? 'home' : 'away'
  const battingFirst: Side = rng.chance(0.55) ? toss : toss === 'home' ? 'away' : 'home'
  let r = 0
  const ballSec = 0.35 * spm

  const innings = (bat: Side, target: number | null, maxOvers: number, maxWickets: number, label: string) => {
    const bowl: Side = bat === 'home' ? 'away' : 'home'
    const idx = sideIndex(bat)
    const lineup = order(bat)
    const attack = bowlers(bowl)
    const oversBowled: Record<number, number> = {}
    let striker = 0
    let nonStriker = 1
    let next = 2
    let wickets = 0
    let total = 0
    let legal = 0
    const start = r
    for (let over = 0; over < maxOvers && wickets < maxWickets; over++) {
      const bowler = attack.filter((b) => (oversBowled[b.id] ?? 0) < Math.ceil(maxOvers / 5)).sort((a, b) => (oversBowled[a.id] ?? 0) - (oversBowled[b.id] ?? 0) || b.rating - a.rating)[over % 2]
        ?? attack[over % attack.length]
      oversBowled[bowler.id] = (oversBowled[bowler.id] ?? 0) + 1
      let balls = 0
      while (balls < 6 && wickets < maxWickets) {
        r += ballSec
        const batter: SimPlayer = lineup[striker]
        const d = (batter.rating - bowler.rating) / 100 + (sideOf(bat).attack - sideOf(bowl).defence) / 200
        const death = over >= maxOvers - 4 ? 1 : 0
        const chase = target !== null && over > 10 ? clamp((target - total) / Math.max(1, (maxOvers - over) * 6 - balls) - 1.3, -0.5, 1) : 0
        if (rng.chance(0.03)) {
          total++
          bump(stats, 'extras', bat)
          continue
        }
        balls++
        legal++
        bump(stats, 'balls', bat)
        const pW = clamp(0.047 - d * 0.04 + death * 0.012 + chase * 0.02, 0.018, 0.1)
        const p6 = clamp(0.045 + d * 0.03 + death * 0.03 + chase * 0.02, 0.015, 0.13)
        const p4 = clamp(0.11 + d * 0.05 + death * 0.03, 0.05, 0.2)
        const roll = rng.next()
        let scored = 0
        if (roll < pW) {
          wickets++
          bump(stats, 'wickets', bowl)
          addLine(players, bowler.id, bowl, { wickets: 1 })
          tl.event({ r: round(r), c: `${over}.${balls}`, t: 'wicket', side: bat, p: batter.id, a: bowler.id, s: [runs[0] + (idx === 0 ? total : 0), runs[1] + (idx === 1 ? total : 0)] })
          striker = next++
          if (next > 11) break
        } else if (roll < pW + p6) scored = 6
        else if (roll < pW + p6 + p4) scored = 4
        else {
          const x = rng.next()
          scored = x < 0.42 ? 0 : x < 0.86 ? 1 : x < 0.98 ? 2 : 3
        }
        if (scored) {
          total += scored
          addLine(players, batter.id, bat, { runs: scored })
          if (scored === 6) {
            bump(stats, 'sixes', bat)
            tl.event({ r: round(r), c: `${over}.${balls}`, t: 'six', side: bat, p: batter.id })
          }
          if (scored === 4) bump(stats, 'fours', bat)
          if (scored % 2 === 1) [striker, nonStriker] = [nonStriker, striker]
        }
        if (target !== null && total >= target) break
      }
      ;[striker, nonStriker] = [nonStriker, striker]
      tl.snap(r, [idx === 0 ? total : runs[0], idx === 1 ? total : runs[1]], stats)
      if (target !== null && total >= target) break
    }
    tl.segment(start, r, 0, 0, label, false)
    const oversText = `${Math.floor(legal / 6)}.${legal % 6}`
    tl.event({ r: round(r), c: label, t: 'innings_end', side: bat, v: `${total}/${wickets} (${oversText})` })
    return { total, wickets, oversText }
  }

  const second: Side = battingFirst === 'home' ? 'away' : 'home'
  const i1 = innings(battingFirst, null, overs, 10, '1st innings')
  runs[sideIndex(battingFirst)] = i1.total
  tl.segment(r, r + 10 * spm, 0, 0, 'Innings break', false)
  r += 10 * spm
  const i2 = innings(second, i1.total + 1, overs, 10, '2nd innings')
  runs[sideIndex(second)] = i2.total
  let winner = winnerOf(runs[0], runs[1])
  let superOver: Pair | null = null
  if (winner === 'draw') {
    r += 5 * spm
    const s1 = innings(second, null, 1, 2, 'Super over')
    const s2 = innings(battingFirst, s1.total + 1, 1, 2, 'Super over')
    superOver = second === 'home' ? [s1.total, s2.total] : [s2.total, s1.total]
    winner = winnerOf(superOver[0], superOver[1])
    if (winner === 'draw') {
      const boundaries = [stats.fours[0] + stats.sixes[0], stats.fours[1] + stats.sixes[1]]
      winner = boundaries[0] >= boundaries[1] ? 'home' : 'away'
    }
  }
  const top = (key: 'runs' | 'wickets') =>
    Object.entries(players).sort((a, b) => (b[1][key] ?? 0) - (a[1][key] ?? 0))[0]?.[0]
  const wickets: Pair = battingFirst === 'home' ? [i1.wickets, i2.wickets] : [i2.wickets, i1.wickets]
  const result: SimResult = {
    sport: 'cricket',
    home: runs[0],
    away: runs[1],
    winner,
    periods: [
      { label: `1st innings`, home: battingFirst === 'home' ? i1.total : 0, away: battingFirst === 'away' ? i1.total : 0 },
      { label: `2nd innings`, home: second === 'home' ? i2.total : 0, away: second === 'away' ? i2.total : 0 },
    ],
    stats,
    events: tl.events,
    snapshots: tl.snapshots,
    clock: tl.clock,
    players,
    extra: {
      toss,
      battingFirst,
      wickets,
      overs: battingFirst === 'home' ? [i1.oversText, i2.oversText] : [i2.oversText, i1.oversText],
      topBatter: Number(top('runs')),
      topBowler: Number(top('wickets')),
      superOver,
    },
    duration: round(r),
  }
  return result
}

/** Baseball: nine innings of plate appearances with base running, walk-offs and extra innings. */
export const simulateBaseball: Simulator = (input, seed, opts = {}) => {
  const rng = new Rng(seed)
  const tl = new Timeline(!!opts.lite)
  const spm = input.secondsPerMinute
  const players: Record<string, PlayerLine> = {}
  const stats = newStats(['hits', 'home_runs', 'walks', 'strikeouts', 'errors'])
  const score: Pair = [0, 0]
  const line: Pair[] = []
  const sideOf = (s: Side) => (s === 'home' ? input.home : input.away)
  const lineup = (s: Side) => sideOf(s).players.filter((p) => p.pos !== 'P').sort((a, b) => b.rating - a.rating).slice(0, 9)
  const pitchers = (s: Side) => sideOf(s).players.filter((p) => p.pos === 'P').sort((a, b) => b.rating - a.rating)
  const battingIdx: Record<Side, number> = { home: 0, away: 0 }
  let r = 0
  let f5: Pair | null = null

  const half = (bat: Side, inning: number, extras: boolean) => {
    const field: Side = bat === 'home' ? 'away' : 'home'
    const idx = sideIndex(bat)
    const pitcher = inning <= 6 ? pitchers(field)[0] : pitchers(field)[1 + (inning % Math.max(1, pitchers(field).length - 1))] ?? pitchers(field)[0]
    let outs = 0
    let bases: [boolean, boolean, boolean] = [false, extras, false]
    let runs = 0
    const order = lineup(bat)
    const start = r
    while (outs < 3) {
      r += 1.2 * spm
      const batter = order[battingIdx[bat]++ % order.length]
      const d = (batter.rating - (pitcher?.rating ?? 65)) / 100 + (sideOf(bat).attack - sideOf(field).defence) / 250
      const pHR = clamp(0.03 + d * 0.03, 0.008, 0.07)
      const p3 = 0.004
      const p2 = clamp(0.045 + d * 0.02, 0.02, 0.08)
      const p1 = clamp(0.15 + d * 0.06, 0.09, 0.22)
      const pBB = clamp(0.085 + d * 0.02, 0.05, 0.12)
      const roll = rng.next()
      let scored = 0
      const advance = (n: number, batterTo: number) => {
        const next: [boolean, boolean, boolean] = [false, false, false]
        for (let b = 2; b >= 0; b--) {
          if (!bases[b]) continue
          const to = b + n + (n === 1 && b === 1 && rng.chance(0.6) ? 1 : 0) + (n === 2 && b === 0 && rng.chance(0.4) ? 1 : 0)
          if (to >= 3) scored++
          else next[to] = true
        }
        if (batterTo >= 3) scored++
        else next[batterTo] = true
        bases = next
      }
      if (roll < pHR) {
        advance(4, 3)
        bump(stats, 'home_runs', bat)
        bump(stats, 'hits', bat)
        tl.event({ r: round(r), c: `${bat === 'away' ? 'Top' : 'Bot'} ${inning}`, t: 'home_run', side: bat, p: batter.id, v: scored })
      } else if (roll < pHR + p3) {
        advance(3, 2)
        bump(stats, 'hits', bat)
      } else if (roll < pHR + p3 + p2) {
        advance(2, 1)
        bump(stats, 'hits', bat)
      } else if (roll < pHR + p3 + p2 + p1) {
        advance(1, 0)
        bump(stats, 'hits', bat)
      } else if (roll < pHR + p3 + p2 + p1 + pBB) {
        const forced: [boolean, boolean, boolean] = [true, bases[1] || bases[0], bases[2] || (bases[1] && bases[0])]
        if (bases[0] && bases[1] && bases[2]) scored++
        bases = forced
        bump(stats, 'walks', bat)
      } else {
        outs++
        if (rng.chance(0.24)) bump(stats, 'strikeouts', field)
        else if (outs < 3 && bases[2] && rng.chance(0.18)) {
          bases[2] = false
          scored++
        }
      }
      if (rng.chance(0.006)) bump(stats, 'errors', field)
      if (scored) {
        runs += scored
        score[idx] += scored
        addLine(players, batter.id, bat, { runs: scored })
        tl.event({ r: round(r), c: `${bat === 'away' ? 'Top' : 'Bot'} ${inning}`, t: 'run', side: bat, p: batter.id, v: scored, s: [score[0], score[1]] })
      }
      if (bat === 'home' && inning >= 9 && score[1] > score[0]) break
    }
    tl.segment(start, r, inning, inning, `${bat === 'away' ? 'Top' : 'Bottom'} ${inning}`, false)
    tl.snap(r, score, stats)
    return runs
  }

  for (let inning = 1; inning <= 30; inning++) {
    const extras = inning > 9
    const away = half('away', inning, extras)
    let home = 0
    if (!(inning >= 9 && score[1] > score[0])) home = half('home', inning, extras)
    line.push([home, away])
    if (inning === 5) f5 = [score[0], score[1]]
    r += 0.5 * spm
    if (inning >= 9 && score[0] !== score[1]) break
  }
  if (score[0] === score[1]) score[rng.chance(0.5) ? 0 : 1]++
  const result: SimResult = {
    sport: 'baseball',
    home: score[0],
    away: score[1],
    winner: winnerOf(score[0], score[1]),
    periods: line.map(([h, a], i) => ({ label: `${i + 1}`, home: h, away: a })),
    stats,
    events: tl.events,
    snapshots: tl.snapshots,
    clock: tl.clock,
    players,
    extra: { f5, extraInnings: line.length > 9, innings: line.length },
    duration: round(r),
  }
  return result
}
