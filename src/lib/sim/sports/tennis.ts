import { Rng, clamp } from '../rng'
import { Timeline, bump, newStats, round, sideIndex } from '../builder'
import type { Pair, Side, SimResult, Simulator } from '../types'

/** Point-by-point tennis: games, deuce, 7-point tiebreaks at 6-6, best of 3 or 5 sets. Supports singles and doubles. */
export const simulateTennis: Simulator = (input, seed, opts = {}) => {
  const rng = new Rng(seed)
  const tl = new Timeline(!!opts.lite)
  const spm = input.secondsPerMinute
  const bestOf = Number(input.config.bestOf ?? 3)
  const setsToWin = Math.ceil(bestOf / 2)
  const strength = (side: Side) => {
    const s = side === 'home' ? input.home : input.away
    return s.rating + rng.normal(0, 1.5)
  }
  const str: Record<Side, number> = { home: strength('home'), away: strength('away') }
  const pServe = (server: Side) => {
    const ret: Side = server === 'home' ? 'away' : 'home'
    return clamp(0.62 + (str[server] - str[ret]) * 0.0045, 0.5, 0.8)
  }
  const stats = newStats(['aces', 'double_faults', 'breaks', 'points', 'games'])
  const sets: Pair = [0, 0]
  const setScores: Pair[] = []
  let tiebreaks = 0
  let server: Side = rng.chance(0.5) ? 'home' : 'away'
  let r = 0
  const pointSec = 0.6 * spm

  const playPoint = (srv: Side): Side => {
    r += pointSec
    const ret: Side = srv === 'home' ? 'away' : 'home'
    if (rng.chance(0.035)) {
      bump(stats, 'double_faults', srv)
      bump(stats, 'points', ret)
      return ret
    }
    const won = rng.chance(pServe(srv))
    if (won && rng.chance(0.11)) bump(stats, 'aces', srv)
    const winner = won ? srv : ret
    bump(stats, 'points', winner)
    return winner
  }

  for (let setNo = 1; sets[0] < setsToWin && sets[1] < setsToWin; setNo++) {
    const games: Pair = [0, 0]
    const setStart = r
    while (true) {
      if (games[0] === 6 && games[1] === 6) {
        tiebreaks++
        const tb: Pair = [0, 0]
        let srv = server
        let n = 0
        while (!((tb[0] >= 7 || tb[1] >= 7) && Math.abs(tb[0] - tb[1]) >= 2)) {
          tb[sideIndex(playPoint(srv))]++
          n++
          if (n % 2 === 1) srv = srv === 'home' ? 'away' : 'home'
        }
        const w: Side = tb[0] > tb[1] ? 'home' : 'away'
        games[sideIndex(w)]++
        bump(stats, 'games', w)
        tl.event({ r: round(r), c: `Set ${setNo}`, t: 'tiebreak', side: w, v: `${tb[0]}-${tb[1]}`, s: [sets[0], sets[1]] })
        server = server === 'home' ? 'away' : 'home'
        break
      }
      const pts: Pair = [0, 0]
      while (!((pts[0] >= 4 || pts[1] >= 4) && Math.abs(pts[0] - pts[1]) >= 2)) pts[sideIndex(playPoint(server))]++
      const w: Side = pts[0] > pts[1] ? 'home' : 'away'
      games[sideIndex(w)]++
      bump(stats, 'games', w)
      const isBreak = w !== server
      if (isBreak) bump(stats, 'breaks', w)
      tl.event({ r: round(r), c: `Set ${setNo}`, t: isBreak ? 'break' : 'game', side: w, v: `${games[0]}-${games[1]}`, s: [sets[0], sets[1]] })
      tl.snap(r, sets, { ...stats, set_games: [games[0], games[1]] })
      server = server === 'home' ? 'away' : 'home'
      if ((games[0] + games[1]) % 2 === 1) r += 1.5 * spm
      if ((games[0] >= 6 || games[1] >= 6) && Math.abs(games[0] - games[1]) >= 2) break
    }
    const w: Side = games[0] > games[1] ? 'home' : 'away'
    sets[sideIndex(w)]++
    setScores.push([games[0], games[1]])
    tl.segment(setStart, r, 0, 0, `Set ${setNo}`, false)
    tl.event({ r: round(r), c: `Set ${setNo}`, t: 'set', side: w, v: `${games[0]}-${games[1]}`, s: [sets[0], sets[1]] })
    tl.snap(r, sets, { ...stats, set_games: [games[0], games[1]] })
    r += 2 * spm
  }
  const totalGames = setScores.reduce((t, [a, b]) => t + a + b, 0)
  const result: SimResult = {
    sport: input.sport,
    home: sets[0],
    away: sets[1],
    winner: sets[0] > sets[1] ? 'home' : 'away',
    periods: setScores.map(([h, a], i) => ({ label: `Set ${i + 1}`, home: h, away: a })),
    stats,
    events: tl.events,
    snapshots: tl.snapshots,
    clock: tl.clock,
    players: {},
    extra: { setScores, totalGames, tiebreaks, bestOf, doubles: Boolean(input.config.doubles) },
    duration: round(r),
  }
  return result
}
