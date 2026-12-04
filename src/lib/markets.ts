import type { SimResult, SportKey } from './sim/types';

export interface MarketOutcome {
  key: string;
  label: string;
  odds: number;
}

export interface MarketGroup {
  key: string;
  label: string;
  category:
    | 'Main'
    | 'Goals & Totals'
    | 'Halves & Periods'
    | 'Correct Score'
    | 'Handicaps'
    | 'Combos'
    | 'Corners & Cards'
    | 'Specials';
  outcomes: MarketOutcome[];
}

export type MarketSelectionState = 'won' | 'lost' | 'void';

const clampOdds = (raw: number) => Math.round(Math.min(125, Math.max(1.03, raw)) * 100) / 100;

function probToOdds(prob: number, margin = 0.055): number {
  const p = Math.min(0.96, Math.max(0.008, prob));
  return clampOdds((1 - margin) / p);
}

/** Poisson PMF */
function poisson(lambda: number, k: number): number {
  let num = Math.exp(-lambda);
  for (let i = 1; i <= k; i++) num *= lambda / i;
  return num;
}

export interface LiveOddsContext {
  status: 'upcoming' | 'live' | 'finished';
  homeScore: number;
  awayScore: number;
  progressPct: number;
  homeRed?: number;
  awayRed?: number;
  maxHomeLead?: number;
  maxAwayLead?: number;
}

export function pickQuickMarkets(mkts: MarketGroup[]) {
  return {
    main: mkts.find((g) => g.key === '1x2' || g.key === 'winner') ?? null,
    oneUp: mkts.find((g) => g.key === '1x2_1up') ?? null,
    twoUp: mkts.find((g) => g.key === '1x2_2up') ?? null,
    dc: mkts.find((g) => g.key === 'dc') ?? null,
    total: mkts.find((g) => g.key === 'ou_2.5' || g.key.startsWith('ou_')) ?? null,
    total15: mkts.find((g) => g.key === 'ou_1.5') ?? null,
    btts: mkts.find((g) => g.key === 'btts') ?? null,
  };
}

/**
 * Computes 110+ markets for football (and deep sport-specific markets for all other 16 sports)
 * using team strength ratings + analytical distributions, dynamically adjusted during live play.
 */
export function buildMarketsForMatch(
  sport: SportKey,
  homeRating: number,
  awayRating: number,
  homeAttack = 75,
  homeDefence = 75,
  awayAttack = 75,
  awayDefence = 75,
  live?: LiveOddsContext,
): MarketGroup[] {
  if (sport === 'football') {
    return buildFootballMarkets(homeRating, awayRating, homeAttack, homeDefence, awayAttack, awayDefence, live);
  }
  if (sport === 'basketball') {
    return buildBasketballMarkets(homeRating, awayRating, homeAttack, homeDefence, awayAttack, awayDefence, live);
  }
  if (sport === 'tennis') {
    return buildTennisMarkets(homeRating, awayRating, live);
  }
  return buildGenericSportMarkets(sport, homeRating, awayRating, live);
}

function buildFootballMarkets(
  homeR: number,
  awayR: number,
  hAtt: number,
  hDef: number,
  aAtt: number,
  aDef: number,
  live?: LiveOddsContext,
): MarketGroup[] {
  const isLive = live?.status === 'live';
  const curH = isLive ? Math.max(0, live.homeScore) : 0;
  const curA = isLive ? Math.max(0, live.awayScore) : 0;
  const remFrac = isLive ? Math.max(0.035, (100 - Math.min(99, live.progressPct)) / 100) : 1;
  const hRedMult = isLive && (live.homeRed ?? 0) > 0 ? 0.72 : 1;
  const aRedMult = isLive && (live.awayRed ?? 0) > 0 ? 0.72 : 1;
  const hOppRedBoost = isLive && (live.awayRed ?? 0) > 0 ? 1.16 : 1;
  const aOppRedBoost = isLive && (live.homeRed ?? 0) > 0 ? 1.16 : 1;

  const baseHLambda = Math.min(3.4, Math.max(0.45, 1.38 * ((hAtt + 10) / (aDef + 10)) * (1 + (homeR - awayR) * 0.005) * 1.08));
  const baseALambda = Math.min(3.2, Math.max(0.4, 1.18 * ((aAtt + 10) / (hDef + 10)) * (1 + (awayR - homeR) * 0.005)));

  const hLambda = baseHLambda * remFrac * hRedMult * hOppRedBoost;
  const aLambda = baseALambda * remFrac * aRedMult * aOppRedBoost;

  // Conditional full-time scoreline probability matrix up to 7+ current goals
  const MAX_G = 10;
  const matrix: number[][] = Array.from({ length: MAX_G + 1 }, () => Array(MAX_G + 1).fill(0));
  let pHome = 0;
  let pDraw = 0;
  let pAway = 0;
  for (let dh = 0; dh <= 7; dh++) {
    const ph = poisson(hLambda, dh);
    const fh = Math.min(MAX_G, curH + dh);
    for (let da = 0; da <= 7; da++) {
      const p = ph * poisson(aLambda, da);
      const fa = Math.min(MAX_G, curA + da);
      matrix[fh][fa] += p;
      if (fh > fa) pHome += p;
      else if (fh === fa) pDraw += p;
      else pAway += p;
    }
  }
  const sum = pHome + pDraw + pAway || 1;
  pHome /= sum;
  pDraw /= sum;
  pAway /= sum;

  const pGG = (() => {
    let g = 0;
    for (let h = 1; h <= MAX_G; h++) for (let a = 1; a <= MAX_G; a++) g += matrix[h][a];
    return g / sum;
  })();

  const totalOver = (line: number) => {
    let p = 0;
    for (let h = 0; h <= MAX_G; h++) for (let a = 0; a <= MAX_G; a++) if (h + a > line) p += matrix[h][a];
    return p / sum;
  };

  const teamOver = (curScore: number, lambda: number, line: number) => {
    let p = 0;
    for (let dg = 0; dg <= 7; dg++) if (curScore + dg > line) p += poisson(lambda, dg);
    return p;
  };

  const h1H = baseHLambda * 0.44 * (isLive && live.progressPct < 48 ? Math.max(0.05, 1 - live.progressPct / 48) : isLive ? 0.01 : 1);
  const h1A = baseALambda * 0.44 * (isLive && live.progressPct < 48 ? Math.max(0.05, 1 - live.progressPct / 48) : isLive ? 0.01 : 1);
  const h2H = baseHLambda * 0.56 * (isLive ? Math.min(1, remFrac * 1.75) : 1);
  const h2A = baseALambda * 0.56 * (isLive ? Math.min(1, remFrac * 1.75) : 1);

  const half1X2 = (lH: number, lA: number) => {
    let w = 0, d = 0, l = 0;
    for (let h = 0; h <= 5; h++) {
      for (let a = 0; a <= 5; a++) {
        const p = poisson(lH, h) * poisson(lA, a);
        if (h > a) w += p;
        else if (h === a) d += p;
        else l += p;
      }
    }
    const t = w + d + l || 1;
    return { w: w / t, d: d / t, l: l / t };
  };

  const f1 = half1X2(h1H, h1A);
  const f2 = half1X2(h2H, h2A);

  const maxHLead = isLive ? Math.max(curH - curA, live.maxHomeLead ?? 0) : 0;
  const maxALead = isLive ? Math.max(curA - curH, live.maxAwayLead ?? 0) : 0;
  const p00 = matrix[0][0] / sum;
  const p1UpHome = maxHLead >= 1 ? 0.96 : clampProb(pHome + pDraw * 0.42 + pAway * 0.22);
  const p1UpAway = maxALead >= 1 ? 0.96 : clampProb(pAway + pDraw * 0.42 + pHome * 0.22);
  const p1UpDraw = maxHLead >= 1 || maxALead >= 1 ? 0.009 : clampProb(p00);

  const p2UpHome = maxHLead >= 2 ? 0.96 : clampProb(pHome + (curH - curA >= 1 ? 0.08 : 0.035));
  const p2UpAway = maxALead >= 2 ? 0.96 : clampProb(pAway + (curA - curH >= 1 ? 0.08 : 0.035));
  const p2UpDraw = maxHLead >= 2 || maxALead >= 2 ? clampProb(pDraw * 0.65) : clampProb(pDraw * 0.95);

  const groups: MarketGroup[] = [];

  // 1. Main
  groups.push({
    key: '1x2',
    label: '1X2 (Full Time)',
    category: 'Main',
    outcomes: [
      { key: '1', label: 'Home (1)', odds: probToOdds(pHome) },
      { key: 'X', label: 'Draw (X)', odds: probToOdds(pDraw) },
      { key: '2', label: 'Away (2)', odds: probToOdds(pAway) },
    ],
  });

  groups.push({
    key: '1x2_1up',
    label: '1UP (1-Goal Early Payout)',
    category: 'Main',
    outcomes: [
      { key: '1', label: '1 (1UP)', odds: probToOdds(p1UpHome) },
      { key: 'X', label: 'X (0:0)', odds: probToOdds(p1UpDraw) },
      { key: '2', label: '2 (1UP)', odds: probToOdds(p1UpAway) },
    ],
  });

  groups.push({
    key: '1x2_2up',
    label: '2UP (2-Goal Early Payout)',
    category: 'Main',
    outcomes: [
      { key: '1', label: '1 (2UP)', odds: probToOdds(p2UpHome) },
      { key: 'X', label: 'X (2UP)', odds: probToOdds(p2UpDraw) },
      { key: '2', label: '2 (2UP)', odds: probToOdds(p2UpAway) },
    ],
  });

  groups.push({
    key: 'dc',
    label: 'Double Chance',
    category: 'Main',
    outcomes: [
      { key: '1X', label: '1X', odds: probToOdds(pHome + pDraw) },
      { key: '12', label: '12', odds: probToOdds(pHome + pAway) },
      { key: 'X2', label: 'X2', odds: probToOdds(pDraw + pAway) },
    ],
  });

  groups.push({
    key: 'dnb',
    label: 'Draw No Bet',
    category: 'Main',
    outcomes: [
      { key: '1', label: 'Home DNB', odds: probToOdds(pHome / Math.max(0.01, pHome + pAway)) },
      { key: '2', label: 'Away DNB', odds: probToOdds(pAway / Math.max(0.01, pHome + pAway)) },
    ],
  });

  groups.push({
    key: 'btts',
    label: 'Both Teams To Score (GG / NG)',
    category: 'Main',
    outcomes: [
      { key: 'yes', label: 'GG (Yes)', odds: probToOdds(pGG) },
      { key: 'no', label: 'NG (No)', odds: probToOdds(1 - pGG) },
    ],
  });

  // 2. Halves & Periods
  groups.push({
    key: '1h_1x2',
    label: '1st Half 1X2',
    category: 'Halves & Periods',
    outcomes: [
      { key: '1', label: '1st Half 1', odds: probToOdds(f1.w) },
      { key: 'X', label: '1st Half X', odds: probToOdds(f1.d) },
      { key: '2', label: '1st Half 2', odds: probToOdds(f1.l) },
    ],
  });

  groups.push({
    key: '1h_dc',
    label: '1st Half Double Chance',
    category: 'Halves & Periods',
    outcomes: [
      { key: '1X', label: '1H 1X', odds: probToOdds(f1.w + f1.d) },
      { key: '12', label: '1H 12', odds: probToOdds(f1.w + f1.l) },
      { key: 'X2', label: '1H X2', odds: probToOdds(f1.d + f1.l) },
    ],
  });

  const p1hGG = (1 - Math.exp(-h1H)) * (1 - Math.exp(-h1A));
  groups.push({
    key: '1h_btts',
    label: '1st Half Both Teams to Score',
    category: 'Halves & Periods',
    outcomes: [
      { key: 'yes', label: '1H GG', odds: probToOdds(p1hGG) },
      { key: 'no', label: '1H NG', odds: probToOdds(1 - p1hGG) },
    ],
  });

  groups.push({
    key: '2h_1x2',
    label: '2nd Half 1X2',
    category: 'Halves & Periods',
    outcomes: [
      { key: '1', label: '2nd Half 1', odds: probToOdds(f2.w) },
      { key: 'X', label: '2nd Half X', odds: probToOdds(f2.d) },
      { key: '2', label: '2nd Half 2', odds: probToOdds(f2.l) },
    ],
  });

  groups.push({
    key: '2h_dc',
    label: '2nd Half Double Chance',
    category: 'Halves & Periods',
    outcomes: [
      { key: '1X', label: '2H 1X', odds: probToOdds(f2.w + f2.d) },
      { key: '12', label: '2H 12', odds: probToOdds(f2.w + f2.l) },
      { key: 'X2', label: '2H X2', odds: probToOdds(f2.d + f2.l) },
    ],
  });

  const p2hGG = (1 - Math.exp(-h2H)) * (1 - Math.exp(-h2A));
  groups.push({
    key: '2h_btts',
    label: '2nd Half Both Teams to Score',
    category: 'Halves & Periods',
    outcomes: [
      { key: 'yes', label: '2H GG', odds: probToOdds(p2hGG) },
      { key: 'no', label: '2H NG', odds: probToOdds(1 - p2hGG) },
    ],
  });

  groups.push({
    key: 'ht_ft',
    label: 'Half Time / Full Time',
    category: 'Halves & Periods',
    outcomes: [
      { key: '1/1', label: '1 / 1', odds: probToOdds(f1.w * pHome * 1.45) },
      { key: '1/X', label: '1 / X', odds: probToOdds(f1.w * pDraw * 0.9) },
      { key: '1/2', label: '1 / 2', odds: probToOdds(f1.w * pAway * 0.45) },
      { key: 'X/1', label: 'X / 1', odds: probToOdds(f1.d * pHome * 1.05) },
      { key: 'X/X', label: 'X / X', odds: probToOdds(f1.d * pDraw * 1.35) },
      { key: 'X/2', label: 'X / 2', odds: probToOdds(f1.d * pAway * 1.05) },
      { key: '2/1', label: '2 / 1', odds: probToOdds(f1.l * pHome * 0.45) },
      { key: '2/X', label: '2 / X', odds: probToOdds(f1.l * pDraw * 0.9) },
      { key: '2/2', label: '2 / 2', odds: probToOdds(f1.l * pAway * 1.45) },
    ],
  });

  // 3. Total Goals O/U (0.5 to 6.5)
  for (const line of [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5]) {
    const pOv = totalOver(line);
    groups.push({
      key: `ou_${line}`,
      label: `Total Goals Over/Under ${line}`,
      category: 'Goals & Totals',
      outcomes: [
        { key: 'over', label: `Over ${line}`, odds: probToOdds(pOv) },
        { key: 'under', label: `Under ${line}`, odds: probToOdds(1 - pOv) },
      ],
    });
  }

  // 1H & 2H O/U (0.5 to 3.5)
  for (const line of [0.5, 1.5, 2.5, 3.5]) {
    const p1 = 1 - Array.from({ length: Math.floor(line) + 1 }, (_, k) => poisson(h1H + h1A, k)).reduce((a, b) => a + b, 0);
    groups.push({
      key: `1h_ou_${line}`,
      label: `1st Half Goals O/U ${line}`,
      category: 'Halves & Periods',
      outcomes: [
        { key: 'over', label: `1H Over ${line}`, odds: probToOdds(p1) },
        { key: 'under', label: `1H Under ${line}`, odds: probToOdds(1 - p1) },
      ],
    });

    const p2 = 1 - Array.from({ length: Math.floor(line) + 1 }, (_, k) => poisson(h2H + h2A, k)).reduce((a, b) => a + b, 0);
    groups.push({
      key: `2h_ou_${line}`,
      label: `2nd Half Goals O/U ${line}`,
      category: 'Halves & Periods',
      outcomes: [
        { key: 'over', label: `2H Over ${line}`, odds: probToOdds(p2) },
        { key: 'under', label: `2H Under ${line}`, odds: probToOdds(1 - p2) },
      ],
    });
  }

  // Home & Away Team Goals O/U (0.5 to 4.5)
  for (const line of [0.5, 1.5, 2.5, 3.5, 4.5]) {
    const pH = teamOver(curH, hLambda, line);
    groups.push({
      key: `home_ou_${line}`,
      label: `Home Team Goals O/U ${line}`,
      category: 'Goals & Totals',
      outcomes: [
        { key: 'over', label: `Home Over ${line}`, odds: probToOdds(pH) },
        { key: 'under', label: `Home Under ${line}`, odds: probToOdds(1 - pH) },
      ],
    });

    const pA = teamOver(curA, aLambda, line);
    groups.push({
      key: `away_ou_${line}`,
      label: `Away Team Goals O/U ${line}`,
      category: 'Goals & Totals',
      outcomes: [
        { key: 'over', label: `Away Over ${line}`, odds: probToOdds(pA) },
        { key: 'under', label: `Away Under ${line}`, odds: probToOdds(1 - pA) },
      ],
    });
  }

  // Exact Goals & Bands & Odd/Even
  const totL = hLambda + aLambda;
  groups.push({
    key: 'exact_goals',
    label: 'Exact Total Goals',
    category: 'Goals & Totals',
    outcomes: [
      ...[0, 1, 2, 3, 4, 5].map((g) => ({
        key: String(g),
        label: `${g} Goals`,
        odds: probToOdds(poisson(totL, g)),
      })),
      {
        key: '6+',
        label: '6+ Goals',
        odds: probToOdds(1 - [0, 1, 2, 3, 4, 5].reduce((acc, g) => acc + poisson(totL, g), 0)),
      },
    ],
  });

  groups.push({
    key: 'home_exact_goals',
    label: 'Home Exact Goals',
    category: 'Goals & Totals',
    outcomes: [
      ...[0, 1, 2].map((g) => ({ key: String(g), label: `Home ${g}`, odds: probToOdds(poisson(hLambda, g)) })),
      { key: '3+', label: 'Home 3+', odds: probToOdds(1 - [0, 1, 2].reduce((a, g) => a + poisson(hLambda, g), 0)) },
    ],
  });

  groups.push({
    key: 'away_exact_goals',
    label: 'Away Exact Goals',
    category: 'Goals & Totals',
    outcomes: [
      ...[0, 1, 2].map((g) => ({ key: String(g), label: `Away ${g}`, odds: probToOdds(poisson(aLambda, g)) })),
      { key: '3+', label: 'Away 3+', odds: probToOdds(1 - [0, 1, 2].reduce((a, g) => a + poisson(aLambda, g), 0)) },
    ],
  });

  const bandProb = (min: number, max: number) => {
    let p = 0;
    for (let g = min; g <= max; g++) p += poisson(totL, g);
    return p;
  };
  groups.push({
    key: 'goal_bands',
    label: 'Multi-Goal Ranges',
    category: 'Goals & Totals',
    outcomes: [
      { key: '0-1', label: '0-1 Goals', odds: probToOdds(bandProb(0, 1)) },
      { key: '1-2', label: '1-2 Goals', odds: probToOdds(bandProb(1, 2)) },
      { key: '1-3', label: '1-3 Goals', odds: probToOdds(bandProb(1, 3)) },
      { key: '2-3', label: '2-3 Goals', odds: probToOdds(bandProb(2, 3)) },
      { key: '2-4', label: '2-4 Goals', odds: probToOdds(bandProb(2, 4)) },
      { key: '3-5', label: '3-5 Goals', odds: probToOdds(bandProb(3, 5)) },
      { key: '4+', label: '4+ Goals', odds: probToOdds(totalOver(3.5)) },
    ],
  });

  groups.push({
    key: 'odd_even',
    label: 'Total Goals Odd / Even',
    category: 'Goals & Totals',
    outcomes: [
      { key: 'odd', label: 'Odd', odds: 1.91 },
      { key: 'even', label: 'Even', odds: 1.89 },
    ],
  });

  groups.push({
    key: '1h_odd_even',
    label: '1st Half Goals Odd / Even',
    category: 'Halves & Periods',
    outcomes: [
      { key: 'odd', label: '1H Odd', odds: 2.02 },
      { key: 'even', label: '1H Even', odds: 1.78 },
    ],
  });

  groups.push({
    key: '2h_odd_even',
    label: '2nd Half Goals Odd / Even',
    category: 'Halves & Periods',
    outcomes: [
      { key: 'odd', label: '2H Odd', odds: 1.96 },
      { key: 'even', label: '2H Even', odds: 1.84 },
    ],
  });

  // 4. Correct Score (FT + 1H)
  const csList: [number, number][] = [
    [0, 0], [1, 0], [0, 1], [1, 1], [2, 0], [0, 2], [2, 1], [1, 2], [2, 2],
    [3, 0], [0, 3], [3, 1], [1, 3], [3, 2], [2, 3], [3, 3], [4, 0], [0, 4], [4, 1], [1, 4],
  ];
  let csSum = 0;
  const csOutcomes: MarketOutcome[] = csList.map(([h, a]) => {
    const p = matrix[h][a] / sum;
    csSum += p;
    return { key: `${h}-${a}`, label: `${h}:${a}`, odds: probToOdds(p, 0.08) };
  });
  csOutcomes.push({ key: 'other', label: 'Any Other Score', odds: probToOdds(Math.max(0.02, 1 - csSum), 0.08) });

  groups.push({
    key: 'correct_score',
    label: 'Correct Score (Full Time)',
    category: 'Correct Score',
    outcomes: csOutcomes,
  });

  const cs1hList: [number, number][] = [[0, 0], [1, 0], [0, 1], [1, 1], [2, 0], [0, 2], [2, 1], [1, 2]];
  let cs1hSum = 0;
  const cs1hOutcomes: MarketOutcome[] = cs1hList.map(([h, a]) => {
    const p = poisson(h1H, h) * poisson(h1A, a);
    cs1hSum += p;
    return { key: `${h}-${a}`, label: `1H ${h}:${a}`, odds: probToOdds(p, 0.08) };
  });
  cs1hOutcomes.push({ key: 'other', label: '1H Other', odds: probToOdds(Math.max(0.03, 1 - cs1hSum), 0.08) });

  groups.push({
    key: '1h_correct_score',
    label: '1st Half Correct Score',
    category: 'Correct Score',
    outcomes: cs1hOutcomes,
  });

  // 5. Handicaps (European & Asian)
  for (const hcp of [-2, -1, 1, 2]) {
    let w = 0, d = 0, l = 0;
    for (let h = 0; h <= 7; h++) {
      for (let a = 0; a <= 7; a++) {
        const diff = h + hcp - a;
        if (diff > 0) w += matrix[h][a];
        else if (diff === 0) d += matrix[h][a];
        else l += matrix[h][a];
      }
    }
    const label = hcp > 0 ? `+${hcp}` : String(hcp);
    groups.push({
      key: `eh_${hcp}`,
      label: `European Handicap (${label}:0)`,
      category: 'Handicaps',
      outcomes: [
        { key: '1', label: `Home (${label})`, odds: probToOdds(w / sum) },
        { key: 'X', label: `Handicap Draw (${label})`, odds: probToOdds(d / sum) },
        { key: '2', label: `Away (${-hcp > 0 ? `+${-hcp}` : -hcp})`, odds: probToOdds(l / sum) },
      ],
    });
  }

  for (const ah of [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5]) {
    let w = 0;
    for (let h = 0; h <= 7; h++) for (let a = 0; a <= 7; a++) if (h + ah > a) w += matrix[h][a];
    const pW = w / sum;
    const label = ah > 0 ? `+${ah}` : String(ah);
    const oppLabel = -ah > 0 ? `+${-ah}` : String(-ah);
    groups.push({
      key: `ah_${ah}`,
      label: `Asian Handicap (${label})`,
      category: 'Handicaps',
      outcomes: [
        { key: '1', label: `Home ${label}`, odds: probToOdds(pW) },
        { key: '2', label: `Away ${oppLabel}`, odds: probToOdds(1 - pW) },
      ],
    });
  }

  // 6. Combos (1X2 & O/U, 1X2 & GG, DC & O/U, DC & GG)
  for (const line of [1.5, 2.5, 3.5, 4.5]) {
    const combo = (cond: (h: number, a: number) => boolean) => {
      let p = 0;
      for (let h = 0; h <= 7; h++) for (let a = 0; a <= 7; a++) if (cond(h, a)) p += matrix[h][a];
      return p / sum;
    };
    groups.push({
      key: `1x2_ou_${line}`,
      label: `1X2 & Over/Under ${line}`,
      category: 'Combos',
      outcomes: [
        { key: '1_over', label: `1 & Over ${line}`, odds: probToOdds(combo((h, a) => h > a && h + a > line)) },
        { key: 'X_over', label: `X & Over ${line}`, odds: probToOdds(combo((h, a) => h === a && h + a > line)) },
        { key: '2_over', label: `2 & Over ${line}`, odds: probToOdds(combo((h, a) => a > h && h + a > line)) },
        { key: '1_under', label: `1 & Under ${line}`, odds: probToOdds(combo((h, a) => h > a && h + a < line)) },
        { key: 'X_under', label: `X & Under ${line}`, odds: probToOdds(combo((h, a) => h === a && h + a < line)) },
        { key: '2_under', label: `2 & Under ${line}`, odds: probToOdds(combo((h, a) => a > h && h + a < line)) },
      ],
    });
  }

  groups.push({
    key: '1x2_btts',
    label: '1X2 & Both Teams to Score',
    category: 'Combos',
    outcomes: [
      { key: '1_yes', label: '1 & GG', odds: probToOdds(pHome * pGG * 1.1) },
      { key: 'X_yes', label: 'X & GG', odds: probToOdds(pDraw * 0.72) },
      { key: '2_yes', label: '2 & GG', odds: probToOdds(pAway * pGG * 1.1) },
      { key: '1_no', label: '1 & NG', odds: probToOdds(pHome * (1 - pGG) * 1.1) },
      { key: 'X_no', label: 'X & NG (0:0)', odds: probToOdds(matrix[0][0] / sum) },
      { key: '2_no', label: '2 & NG', odds: probToOdds(pAway * (1 - pGG) * 1.1) },
    ],
  });

  for (const line of [1.5, 2.5, 3.5]) {
    const pOv = totalOver(line);
    groups.push({
      key: `dc_ou_${line}`,
      label: `Double Chance & O/U ${line}`,
      category: 'Combos',
      outcomes: [
        { key: '1X_over', label: `1X & Over ${line}`, odds: probToOdds((pHome + pDraw) * pOv) },
        { key: '1X_under', label: `1X & Under ${line}`, odds: probToOdds((pHome + pDraw) * (1 - pOv)) },
        { key: 'X2_over', label: `X2 & Over ${line}`, odds: probToOdds((pDraw + pAway) * pOv) },
        { key: 'X2_under', label: `X2 & Under ${line}`, odds: probToOdds((pDraw + pAway) * (1 - pOv)) },
        { key: '12_over', label: `12 & Over ${line}`, odds: probToOdds((pHome + pAway) * pOv) },
        { key: '12_under', label: `12 & Under ${line}`, odds: probToOdds((pHome + pAway) * (1 - pOv)) },
      ],
    });
  }

  groups.push({
    key: 'dc_btts',
    label: 'Double Chance & GG/NG',
    category: 'Combos',
    outcomes: [
      { key: '1X_yes', label: '1X & GG', odds: probToOdds((pHome + pDraw) * pGG) },
      { key: '1X_no', label: '1X & NG', odds: probToOdds((pHome + pDraw) * (1 - pGG)) },
      { key: 'X2_yes', label: 'X2 & GG', odds: probToOdds((pDraw + pAway) * pGG) },
      { key: 'X2_no', label: 'X2 & NG', odds: probToOdds((pDraw + pAway) * (1 - pGG)) },
      { key: '12_yes', label: '12 & GG', odds: probToOdds((pHome + pAway) * pGG) },
      { key: '12_no', label: '12 & NG', odds: probToOdds((pHome + pAway) * (1 - pGG)) },
    ],
  });

  // 7. Corners & Cards
  const expCorners = 4.8 + 2.2 * (hLambda + aLambda);
  for (const line of [6.5, 7.5, 8.5, 9.5, 10.5, 11.5]) {
    const pUnder = Array.from({ length: Math.floor(line) + 1 }, (_, k) => poisson(expCorners, k)).reduce((a, b) => a + b, 0);
    groups.push({
      key: `corners_ou_${line}`,
      label: `Total Corners O/U ${line}`,
      category: 'Corners & Cards',
      outcomes: [
        { key: 'over', label: `Over ${line} Corners`, odds: probToOdds(1 - pUnder) },
        { key: 'under', label: `Under ${line} Corners`, odds: probToOdds(pUnder) },
      ],
    });
  }

  groups.push({
    key: 'corners_1x2',
    label: 'Most Corners (1X2)',
    category: 'Corners & Cards',
    outcomes: [
      { key: '1', label: 'Home Most Corners', odds: probToOdds(0.45 + (pHome - pAway) * 0.25) },
      { key: 'X', label: 'Equal Corners', odds: probToOdds(0.14) },
      { key: '2', label: 'Away Most Corners', odds: probToOdds(0.41 - (pHome - pAway) * 0.25) },
    ],
  });

  for (const half of ['1h', '2h']) {
    const pU = Array.from({ length: 5 }, (_, k) => poisson(expCorners * 0.5, k)).reduce((a, b) => a + b, 0);
    groups.push({
      key: `${half}_corners_ou_4.5`,
      label: `${half === '1h' ? '1st' : '2nd'} Half Corners O/U 4.5`,
      category: 'Corners & Cards',
      outcomes: [
        { key: 'over', label: 'Over 4.5', odds: probToOdds(1 - pU) },
        { key: 'under', label: 'Under 4.5', odds: probToOdds(pU) },
      ],
    });
  }

  const expCards = 3.65;
  for (const line of [1.5, 2.5, 3.5, 4.5, 5.5]) {
    const pU = Array.from({ length: Math.floor(line) + 1 }, (_, k) => poisson(expCards, k)).reduce((a, b) => a + b, 0);
    groups.push({
      key: `cards_ou_${line}`,
      label: `Total Cards O/U ${line}`,
      category: 'Corners & Cards',
      outcomes: [
        { key: 'over', label: `Over ${line} Cards`, odds: probToOdds(1 - pU) },
        { key: 'under', label: `Under ${line} Cards`, odds: probToOdds(pU) },
      ],
    });
  }

  groups.push({
    key: 'cards_1x2',
    label: 'Most Booking Cards',
    category: 'Corners & Cards',
    outcomes: [
      { key: '1', label: 'Home Most Cards', odds: probToOdds(0.39) },
      { key: 'X', label: 'Equal Cards', odds: probToOdds(0.21) },
      { key: '2', label: 'Away Most Cards', odds: probToOdds(0.40) },
    ],
  });

  groups.push({
    key: 'red_card',
    label: 'Red Card in Match',
    category: 'Corners & Cards',
    outcomes: [
      { key: 'yes', label: 'Red Card Yes', odds: probToOdds(0.16) },
      { key: 'no', label: 'Red Card No', odds: probToOdds(0.84) },
    ],
  });

  // 8. Specials & Half/Team Scoring Specials
  groups.push({
    key: 'penalty_awarded',
    label: 'Penalty Awarded in Match',
    category: 'Specials',
    outcomes: [
      { key: 'yes', label: 'Penalty Yes', odds: probToOdds(0.24) },
      { key: 'no', label: 'Penalty No', odds: probToOdds(0.76) },
    ],
  });

  groups.push({
    key: 'own_goal',
    label: 'Own Goal Scored',
    category: 'Specials',
    outcomes: [
      { key: 'yes', label: 'Own Goal Yes', odds: probToOdds(0.06) },
      { key: 'no', label: 'Own Goal No', odds: probToOdds(0.94) },
    ],
  });

  groups.push({
    key: 'highest_half',
    label: 'Highest Scoring Half',
    category: 'Specials',
    outcomes: [
      { key: '1h', label: '1st Half', odds: probToOdds(0.32) },
      { key: 'equal', label: 'Equal', odds: probToOdds(0.24) },
      { key: '2h', label: '2nd Half', odds: probToOdds(0.44) },
    ],
  });

  groups.push({
    key: 'home_highest_half',
    label: 'Home Highest Scoring Half',
    category: 'Specials',
    outcomes: [
      { key: '1h', label: 'Home 1st Half', odds: probToOdds(0.31) },
      { key: 'equal', label: 'Home Equal', odds: probToOdds(0.29) },
      { key: '2h', label: 'Home 2nd Half', odds: probToOdds(0.40) },
    ],
  });

  groups.push({
    key: 'away_highest_half',
    label: 'Away Highest Scoring Half',
    category: 'Specials',
    outcomes: [
      { key: '1h', label: 'Away 1st Half', odds: probToOdds(0.30) },
      { key: 'equal', label: 'Away Equal', odds: probToOdds(0.31) },
      { key: '2h', label: 'Away 2nd Half', odds: probToOdds(0.39) },
    ],
  });

  const pGoalBoth = (1 - Math.exp(-(h1H + h1A))) * (1 - Math.exp(-(h2H + h2A)));
  groups.push({
    key: 'goal_both_halves',
    label: 'Goal in Both Halves',
    category: 'Specials',
    outcomes: [
      { key: 'yes', label: 'Yes', odds: probToOdds(pGoalBoth) },
      { key: 'no', label: 'No', odds: probToOdds(1 - pGoalBoth) },
    ],
  });

  const pHBoth = (1 - Math.exp(-h1H)) * (1 - Math.exp(-h2H));
  groups.push({
    key: 'home_both_halves',
    label: 'Home to Score in Both Halves',
    category: 'Specials',
    outcomes: [
      { key: 'yes', label: 'Yes', odds: probToOdds(pHBoth) },
      { key: 'no', label: 'No', odds: probToOdds(1 - pHBoth) },
    ],
  });

  const pABoth = (1 - Math.exp(-h1A)) * (1 - Math.exp(-h2A));
  groups.push({
    key: 'away_both_halves',
    label: 'Away to Score in Both Halves',
    category: 'Specials',
    outcomes: [
      { key: 'yes', label: 'Yes', odds: probToOdds(pABoth) },
      { key: 'no', label: 'No', odds: probToOdds(1 - pABoth) },
    ],
  });

  groups.push({
    key: 'gg_both_halves',
    label: 'Both Teams to Score in Both Halves',
    category: 'Specials',
    outcomes: [
      { key: 'yes', label: 'Yes', odds: probToOdds(p1hGG * p2hGG) },
      { key: 'no', label: 'No', odds: probToOdds(1 - p1hGG * p2hGG) },
    ],
  });

  const pCleanH = curA > 0 ? 0.008 : Math.exp(-aLambda);
  const pCleanA = curH > 0 ? 0.008 : Math.exp(-hLambda);
  groups.push({
    key: 'clean_sheet_home',
    label: 'Clean Sheet — Home',
    category: 'Specials',
    outcomes: [
      { key: 'yes', label: 'Home Clean Sheet Yes', odds: probToOdds(pCleanH) },
      { key: 'no', label: 'Home Clean Sheet No', odds: probToOdds(1 - pCleanH) },
    ],
  });

  groups.push({
    key: 'clean_sheet_away',
    label: 'Clean Sheet — Away',
    category: 'Specials',
    outcomes: [
      { key: 'yes', label: 'Away Clean Sheet Yes', odds: probToOdds(pCleanA) },
      { key: 'no', label: 'Away Clean Sheet No', odds: probToOdds(1 - pCleanA) },
    ],
  });

  const pWinNilH = curA > 0 ? 0.008 : (curH > 0 ? 1 : 1 - Math.exp(-hLambda)) * Math.exp(-aLambda);
  const pWinNilA = curH > 0 ? 0.008 : (curA > 0 ? 1 : 1 - Math.exp(-aLambda)) * Math.exp(-hLambda);
  groups.push({
    key: 'win_to_nil_home',
    label: 'Home Win to Nil',
    category: 'Specials',
    outcomes: [
      { key: 'yes', label: 'Yes', odds: probToOdds(pWinNilH) },
      { key: 'no', label: 'No', odds: probToOdds(1 - pWinNilH) },
    ],
  });

  groups.push({
    key: 'win_to_nil_away',
    label: 'Away Win to Nil',
    category: 'Specials',
    outcomes: [
      { key: 'yes', label: 'Yes', odds: probToOdds(pWinNilA) },
      { key: 'no', label: 'No', odds: probToOdds(1 - pWinNilA) },
    ],
  });

  const p00Final = matrix[0][0] / sum;
  const pFirstH = (1 - p00Final) * (hLambda / Math.max(0.01, totL));
  const pFirstA = (1 - p00Final) * (aLambda / Math.max(0.01, totL));
  groups.push({
    key: 'first_to_score',
    label: 'First Team to Score',
    category: 'Specials',
    outcomes: [
      { key: 'home', label: 'Home First', odds: probToOdds(pFirstH) },
      { key: 'none', label: 'No Goal', odds: probToOdds(p00Final) },
      { key: 'away', label: 'Away First', odds: probToOdds(pFirstA) },
    ],
  });

  groups.push({
    key: 'last_to_score',
    label: 'Last Team to Score',
    category: 'Specials',
    outcomes: [
      { key: 'home', label: 'Home Last', odds: probToOdds(pFirstH) },
      { key: 'none', label: 'No Goal', odds: probToOdds(p00Final) },
      { key: 'away', label: 'Away Last', odds: probToOdds(pFirstA) },
    ],
  });

  const marginProb = (fn: (h: number, a: number) => boolean) => {
    let p = 0;
    for (let h = 0; h <= MAX_G; h++) for (let a = 0; a <= MAX_G; a++) if (fn(h, a)) p += matrix[h][a];
    return p / sum;
  };
  groups.push({
    key: 'winning_margin',
    label: 'Winning Margin',
    category: 'Specials',
    outcomes: [
      { key: 'h1', label: 'Home by 1', odds: probToOdds(marginProb((h, a) => h - a === 1)) },
      { key: 'h2', label: 'Home by 2', odds: probToOdds(marginProb((h, a) => h - a === 2)) },
      { key: 'h3+', label: 'Home by 3+', odds: probToOdds(marginProb((h, a) => h - a >= 3)) },
      { key: 'd0', label: 'Goalless Draw', odds: probToOdds(p00Final) },
      { key: 'd_score', label: 'Score Draw', odds: probToOdds(Math.max(0.015, pDraw - p00Final)) },
      { key: 'a1', label: 'Away by 1', odds: probToOdds(marginProb((h, a) => a - h === 1)) },
      { key: 'a2', label: 'Away by 2', odds: probToOdds(marginProb((h, a) => a - h === 2)) },
      { key: 'a3+', label: 'Away by 3+', odds: probToOdds(marginProb((h, a) => a - h >= 3)) },
    ],
  });

  for (const sLine of [7.5, 9.5]) {
    const pO = sLine === 7.5 ? 0.56 : 0.34;
    groups.push({
      key: `sot_ou_${sLine}`,
      label: `Total Shots on Target O/U ${sLine}`,
      category: 'Specials',
      outcomes: [
        { key: 'over', label: `Over ${sLine}`, odds: probToOdds(pO) },
        { key: 'under', label: `Under ${sLine}`, odds: probToOdds(1 - pO) },
      ],
    });
  }

  for (const [k, lbl] of [
    ['home_1h_score', 'Home to Score in 1st Half'],
    ['away_1h_score', 'Away to Score in 1st Half'],
    ['home_2h_score', 'Home to Score in 2nd Half'],
    ['away_2h_score', 'Away to Score in 2nd Half'],
  ] as const) {
    const l = k.startsWith('home') ? (k.includes('1h') ? h1H : h2H) : k.includes('1h') ? h1A : h2A;
    const py = 1 - Math.exp(-l);
    groups.push({
      key: k,
      label: lbl,
      category: 'Halves & Periods',
      outcomes: [
        { key: 'yes', label: 'Yes', odds: probToOdds(py) },
        { key: 'no', label: 'No', odds: probToOdds(1 - py) },
      ],
    });
  }

  for (const [key, label, p] of [
    ['both_halves_o05', 'Both Halves Over 0.5 Goals', pGoalBoth],
    ['both_halves_o15', 'Both Halves Over 1.5 Goals', 0.24],
    ['home_win_either_half', 'Home to Win Either Half', clampProb(f1.w + f2.w - f1.w * f2.w)],
    ['away_win_either_half', 'Away to Win Either Half', clampProb(f1.l + f2.l - f1.l * f2.l)],
    ['home_win_both_halves', 'Home to Win Both Halves', clampProb(f1.w * f2.w)],
    ['away_win_both_halves', 'Away to Win Both Halves', clampProb(f1.l * f2.l)],
    ['home_score_1plus', 'Home Over 0.5 & Win', clampProb(pHome)],
    ['away_score_1plus', 'Away Over 0.5 & Win', clampProb(pAway)],
    ['any_half_draw', 'Draw in At Least One Half', clampProb(f1.d + f2.d - f1.d * f2.d)],
    ['home_shots_o45', 'Home Shots on Target O/U 4.5', 0.48],
    ['away_shots_o35', 'Away Shots on Target O/U 3.5', 0.51],
  ] as const) {
    groups.push({
      key,
      label,
      category: 'Specials',
      outcomes: key.includes('shots')
        ? [
            { key: 'over', label: 'Over', odds: probToOdds(p) },
            { key: 'under', label: 'Under', odds: probToOdds(1 - p) },
          ]
        : [
            { key: 'yes', label: 'Yes', odds: probToOdds(p) },
            { key: 'no', label: 'No', odds: probToOdds(1 - p) },
          ],
    });
  }

  return groups;
}

function clampProb(p: number) {
  return Math.min(0.95, Math.max(0.02, p));
}

function liveAdjustedWinProb(baseProb: number, live?: LiveOddsContext, scalePerPoint = 0.14): number {
  if (!live || live.status !== 'live') return baseProb;
  const remFrac = Math.max(0.04, (100 - Math.min(99, live.progressPct)) / 100);
  const diff = live.homeScore - live.awayScore;
  const baseLogit = Math.log(baseProb / Math.max(0.01, 1 - baseProb));
  const liveShift = (diff * scalePerPoint) / Math.sqrt(remFrac);
  const shifted = 1 / (1 + Math.exp(-(baseLogit * remFrac + liveShift)));
  return Math.min(0.96, Math.max(0.03, shifted));
}

function buildBasketballMarkets(
  homeR: number,
  awayR: number,
  hAtt: number,
  hDef: number,
  aAtt: number,
  aDef: number,
  live?: LiveOddsContext,
): MarketGroup[] {
  const isLive = live?.status === 'live';
  const curH = isLive ? live.homeScore : 0;
  const curA = isLive ? live.awayScore : 0;
  const remFrac = isLive ? Math.max(0.04, (100 - Math.min(99, live.progressPct)) / 100) : 1;
  const diff = (homeR - awayR) * 0.015 + 0.04;
  const basePH = clampProb(0.5 + diff);
  const pH = liveAdjustedWinProb(basePH, live, 0.11);

  const preTotal = Math.round(162 + ((hAtt + aAtt) - (hDef + aDef)) * 0.25);
  const curTotal = curH + curA;
  const projectedFinal = isLive ? Math.round(curTotal + preTotal * remFrac) : preTotal;

  const groups: MarketGroup[] = [
    {
      key: 'winner',
      label: 'Match Winner (Incl. OT)',
      category: 'Main',
      outcomes: [
        { key: 'home', label: 'Home Win', odds: probToOdds(pH) },
        { key: 'away', label: 'Away Win', odds: probToOdds(1 - pH) },
      ],
    },
    {
      key: 'reg_1x2',
      label: 'Regulation Time 1X2',
      category: 'Main',
      outcomes: [
        { key: '1', label: 'Home (1)', odds: probToOdds(pH * 0.94) },
        { key: 'X', label: 'Draw (X)', odds: probToOdds(Math.max(0.02, 0.06 * remFrac)) },
        { key: '2', label: 'Away (2)', odds: probToOdds((1 - pH) * 0.94) },
      ],
    },
  ];

  for (const spread of [-9.5, -5.5, -2.5, 2.5, 5.5, 9.5]) {
    const scoreGap = isLive ? curH + spread - curA : 0;
    const pSpread = isLive
      ? clampProb(pH + scoreGap * 0.022 / Math.sqrt(remFrac))
      : clampProb(pH + spread * 0.025);
    const lbl = spread > 0 ? `+${spread}` : String(spread);
    const opp = -spread > 0 ? `+${-spread}` : String(-spread);
    groups.push({
      key: `ah_${spread}`,
      label: `Point Spread (${lbl})`,
      category: 'Handicaps',
      outcomes: [
        { key: '1', label: `Home ${lbl}`, odds: probToOdds(pSpread) },
        { key: '2', label: `Away ${opp}`, odds: probToOdds(1 - pSpread) },
      ],
    });
  }

  for (const offset of [-14, -8, -4, 0, 4, 8, 14]) {
    const line = Math.max(curTotal + 1.5, projectedFinal + offset + 0.5);
    const pOv = clampProb(0.5 - ((line - projectedFinal) / Math.max(4, 14 * Math.sqrt(remFrac))) * 0.35);
    groups.push({
      key: `ou_${line}`,
      label: `Total Points O/U ${line}`,
      category: 'Goals & Totals',
      outcomes: [
        { key: 'over', label: `Over ${line}`, odds: probToOdds(pOv) },
        { key: 'under', label: `Under ${line}`, odds: probToOdds(1 - pOv) },
      ],
    });
  }

  for (let q = 1; q <= 4; q++) {
    groups.push({
      key: `q${q}_1x2`,
      label: `Quarter ${q} Winner`,
      category: 'Halves & Periods',
      outcomes: [
        { key: '1', label: `Q${q} Home`, odds: probToOdds(basePH * 0.92) },
        { key: 'X', label: `Q${q} Tie`, odds: probToOdds(0.08) },
        { key: '2', label: `Q${q} Away`, odds: probToOdds((1 - basePH) * 0.92) },
      ],
    });
  }

  groups.push({
    key: 'odd_even',
    label: 'Total Points Odd / Even',
    category: 'Specials',
    outcomes: [
      { key: 'odd', label: 'Odd', odds: 1.90 },
      { key: 'even', label: 'Even', odds: 1.90 },
    ],
  });

  groups.push({
    key: 'threes_ou_18.5',
    label: 'Total 3-Pointers O/U 18.5',
    category: 'Specials',
    outcomes: [
      { key: 'over', label: 'Over 18.5', odds: 1.88 },
      { key: 'under', label: 'Under 18.5', odds: 1.92 },
    ],
  });

  return groups;
}

function buildTennisMarkets(homeR: number, awayR: number, live?: LiveOddsContext): MarketGroup[] {
  const basePH = clampProb(0.5 + (homeR - awayR) * 0.018);
  const pH = liveAdjustedWinProb(basePH, live, 0.85);
  const p20 = clampProb(pH * pH * 1.15);
  const p21 = clampProb(Math.max(0.06, pH - p20));
  const p02 = clampProb((1 - pH) * (1 - pH) * 1.15);
  const p12 = clampProb(Math.max(0.06, 1 - pH - p02));

  return [
    {
      key: 'winner',
      label: 'Match Winner',
      category: 'Main',
      outcomes: [
        { key: 'home', label: 'Player 1', odds: probToOdds(pH) },
        { key: 'away', label: 'Player 2', odds: probToOdds(1 - pH) },
      ],
    },
    {
      key: 'set_betting',
      label: 'Correct Set Score',
      category: 'Correct Score',
      outcomes: [
        { key: '2-0', label: '2:0', odds: probToOdds(p20) },
        { key: '2-1', label: '2:1', odds: probToOdds(p21) },
        { key: '0-2', label: '0:2', odds: probToOdds(p02) },
        { key: '1-2', label: '1:2', odds: probToOdds(p12) },
      ],
    },
    {
      key: 'set1_winner',
      label: '1st Set Winner',
      category: 'Halves & Periods',
      outcomes: [
        { key: 'home', label: 'P1 Set 1', odds: probToOdds(clampProb(0.5 + (pH - 0.5) * 0.78)) },
        { key: 'away', label: 'P2 Set 1', odds: probToOdds(clampProb(0.5 - (pH - 0.5) * 0.78)) },
      ],
    },
    {
      key: 'total_sets_2.5',
      label: 'Total Sets O/U 2.5',
      category: 'Goals & Totals',
      outcomes: [
        { key: 'over', label: 'Over 2.5 (3 Sets)', odds: probToOdds(p21 + p12) },
        { key: 'under', label: 'Under 2.5 (2 Sets)', odds: probToOdds(p20 + p02) },
      ],
    },
    ...[19.5, 21.5, 23.5].map((line) => ({
      key: `games_ou_${line}`,
      label: `Total Games O/U ${line}`,
      category: 'Goals & Totals' as const,
      outcomes: [
        { key: 'over', label: `Over ${line}`, odds: probToOdds(line === 19.5 ? 0.68 : line === 21.5 ? 0.5 : 0.34) },
        { key: 'under', label: `Under ${line}`, odds: probToOdds(line === 19.5 ? 0.32 : line === 21.5 ? 0.5 : 0.66) },
      ],
    })),
    {
      key: 'tiebreak',
      label: 'Tiebreak in Match',
      category: 'Specials',
      outcomes: [
        { key: 'yes', label: 'Tiebreak Yes', odds: probToOdds(0.32) },
        { key: 'no', label: 'Tiebreak No', odds: probToOdds(0.68) },
      ],
    },
    {
      key: 'aces_ou_8.5',
      label: 'Total Aces O/U 8.5',
      category: 'Specials',
      outcomes: [
        { key: 'over', label: 'Over 8.5 Aces', odds: probToOdds(0.52) },
        { key: 'under', label: 'Under 8.5 Aces', odds: probToOdds(0.48) },
      ],
    },
  ];
}

function buildGenericSportMarkets(sport: SportKey, homeR: number, awayR: number, live?: LiveOddsContext): MarketGroup[] {
  const basePH = clampProb(0.5 + (homeR - awayR) * 0.015 + 0.02);
  const scale = sport === 'cricket' || sport === 'american-football' || sport === 'rugby' || sport === 'handball' ? 0.14 : 0.65;
  const pH = liveAdjustedWinProb(basePH, live, scale);
  const remFrac = live?.status === 'live' ? Math.max(0.05, (100 - Math.min(99, live.progressPct)) / 100) : 1;
  const drawsAllowed = ['rugby', 'ice-hockey', 'handball', 'boxing'].includes(sport);
  const groups: MarketGroup[] = [];

  if (drawsAllowed) {
    const basePD = sport === 'ice-hockey' ? 0.21 : sport === 'handball' ? 0.11 : 0.06;
    const pD = Math.max(0.02, basePD * (live?.status === 'live' && live.homeScore === live.awayScore ? 1.35 : remFrac));
    groups.push({
      key: '1x2',
      label: '1X2 (Regulation)',
      category: 'Main',
      outcomes: [
        { key: '1', label: 'Home (1)', odds: probToOdds(pH * (1 - pD)) },
        { key: 'X', label: 'Draw (X)', odds: probToOdds(pD) },
        { key: '2', label: 'Away (2)', odds: probToOdds((1 - pH) * (1 - pD)) },
      ],
    });
  }

  groups.push({
    key: 'winner',
    label: 'Match Winner',
    category: 'Main',
    outcomes: [
      { key: 'home', label: 'Home / P1', odds: probToOdds(pH) },
      { key: 'away', label: 'Away / P2', odds: probToOdds(1 - pH) },
    ],
  });

  const baseTotal =
    sport === 'cricket'
      ? 315.5
      : sport === 'baseball'
        ? 8.5
        : sport === 'american-football'
          ? 44.5
          : sport === 'rugby'
            ? 42.5
            : sport === 'handball'
              ? 54.5
              : sport === 'ice-hockey'
                ? 5.5
                : sport === 'volleyball' || sport === 'table-tennis' || sport === 'badminton'
                  ? 3.5
                  : sport === 'esports'
                    ? 2.5
                    : 6.5;

  const curTot = live?.status === 'live' ? live.homeScore + live.awayScore : 0;
  const projTot = live?.status === 'live' ? Math.max(curTot + 0.5, curTot + baseTotal * remFrac) : baseTotal;

  for (const offset of [-1, 0, 1]) {
    const line = Math.max(1.5, Math.round(projTot) - 0.5 + offset * (baseTotal > 20 ? 6 : 1));
    const pOv = clampProb(0.5 - ((line - projTot) / Math.max(2, baseTotal * 0.15 * Math.sqrt(remFrac))) * 0.25);
    groups.push({
      key: `ou_${line}`,
      label: `Total O/U ${line}`,
      category: 'Goals & Totals',
      outcomes: [
        { key: 'over', label: `Over ${line}`, odds: probToOdds(pOv) },
        { key: 'under', label: `Under ${line}`, odds: probToOdds(1 - pOv) },
      ],
    });
  }

  groups.push({
    key: 'odd_even',
    label: 'Total Score Odd / Even',
    category: 'Specials',
    outcomes: [
      { key: 'odd', label: 'Odd', odds: 1.9 },
      { key: 'even', label: 'Even', odds: 1.9 },
    ],
  });

  return groups;
}

/**
 * Deterministic settlement of ANY market selection against the exact SimResult.
 */
export function settleMarketSelection(
  result: SimResult,
  marketKey: string,
  selectionKey: string,
): MarketSelectionState {
  if (result.sport === 'football') {
    return settleFootballSelection(result, marketKey, selectionKey);
  }
  const h = result.home;
  const a = result.away;
  const tot = h + a;

  if (marketKey === 'winner') {
    if (result.winner === 'draw') return 'void';
    return selectionKey === result.winner ? 'won' : 'lost';
  }
  if (marketKey === '1x2') {
    const code = h > a ? '1' : a > h ? '2' : 'X';
    return selectionKey === code ? 'won' : 'lost';
  }
  if (marketKey === 'reg_1x2') {
    const pSumH = result.periods.slice(0, 4).reduce((s, p) => s + p.home, 0);
    const pSumA = result.periods.slice(0, 4).reduce((s, p) => s + p.away, 0);
    const code = pSumH > pSumA ? '1' : pSumA > pSumH ? '2' : 'X';
    return selectionKey === code ? 'won' : 'lost';
  }
  if (marketKey.startsWith('ah_')) {
    const hcp = Number(marketKey.slice(3));
    const winSide = h + hcp > a ? '1' : '2';
    return selectionKey === winSide ? 'won' : 'lost';
  }
  if (marketKey.startsWith('ou_') || marketKey.startsWith('games_ou_')) {
    const line = Number(marketKey.split('_').pop());
    const val = marketKey.startsWith('games_ou_') ? Number(result.stats?.games?.[0] ?? 0) + Number(result.stats?.games?.[1] ?? 0) : tot;
    if (selectionKey === 'over') return val > line ? 'won' : 'lost';
    return val < line ? 'won' : 'lost';
  }
  if (marketKey.startsWith('q') && marketKey.endsWith('_1x2')) {
    const qIdx = Number(marketKey[1]) - 1;
    const qp = result.periods[qIdx];
    if (!qp) return 'void';
    const code = qp.home > qp.away ? '1' : qp.away > qp.home ? '2' : 'X';
    return selectionKey === code ? 'won' : 'lost';
  }
  if (marketKey === 'odd_even') {
    const isOdd = tot % 2 === 1;
    return (selectionKey === 'odd' && isOdd) || (selectionKey === 'even' && !isOdd) ? 'won' : 'lost';
  }
  if (marketKey === 'threes_ou_18.5') {
    const t3 = Number(result.stats?.threes?.[0] ?? 0) + Number(result.stats?.threes?.[1] ?? 0);
    return (selectionKey === 'over' && t3 > 18.5) || (selectionKey === 'under' && t3 < 18.5) ? 'won' : 'lost';
  }
  if (marketKey === 'set_betting') {
    return selectionKey === `${h}-${a}` ? 'won' : 'lost';
  }
  if (marketKey === 'set1_winner') {
    const p1 = result.periods[0];
    if (!p1) return 'void';
    const w = p1.home > p1.away ? 'home' : 'away';
    return selectionKey === w ? 'won' : 'lost';
  }
  if (marketKey === 'total_sets_2.5') {
    return (selectionKey === 'over' && tot > 2.5) || (selectionKey === 'under' && tot < 2.5) ? 'won' : 'lost';
  }
  if (marketKey === 'tiebreak') {
    const tb = Number(result.extra?.tiebreaks ?? 0) > 0;
    return (selectionKey === 'yes' && tb) || (selectionKey === 'no' && !tb) ? 'won' : 'lost';
  }
  if (marketKey === 'aces_ou_8.5') {
    const aces = Number(result.stats?.aces?.[0] ?? 0) + Number(result.stats?.aces?.[1] ?? 0);
    return (selectionKey === 'over' && aces > 8.5) || (selectionKey === 'under' && aces < 8.5) ? 'won' : 'lost';
  }

  return 'void';
}

function settleFootballSelection(result: SimResult, marketKey: string, selectionKey: string): MarketSelectionState {
  const extra = (result.extra ?? {}) as Record<string, any>;
  const reg: [number, number] = extra.regulation ?? [result.home, result.away];
  const ht: [number, number] = extra.ht ?? [result.periods[0]?.home ?? 0, result.periods[0]?.away ?? 0];
  const h = reg[0];
  const a = reg[1];
  const h1 = ht[0];
  const a1 = ht[1];
  const h2 = h - h1;
  const a2 = a - a1;
  const tot = h + a;

  const ftCode = h > a ? '1' : a > h ? '2' : 'X';
  const htCode = h1 > a1 ? '1' : a1 > h1 ? '2' : 'X';
  const h2Code = h2 > a2 ? '1' : a2 > h2 ? '2' : 'X';

  const corners = result.stats?.corners ?? [0, 0];
  const totCorners = corners[0] + corners[1];
  const cornersByHalf = extra.cornersByHalf ?? { h1: [0, 0], h2: [0, 0] };
  const yellow = result.stats?.yellow ?? [0, 0];
  const red = result.stats?.red ?? [0, 0];
  const totCards = yellow[0] + yellow[1] + red[0] + red[1];
  const sot = result.stats?.on_target ?? [0, 0];
  const goals: { m: number; side: 'home' | 'away'; og?: boolean }[] = extra.goals ?? [];

  if (marketKey === '1x2') return selectionKey === ftCode ? 'won' : 'lost';
  if (marketKey === '1x2_1up' || marketKey === '1x2_2up') {
    let runH = 0;
    let runA = 0;
    let maxHLead = 0;
    let maxALead = 0;
    for (const g of goals) {
      if (g.side === 'home') runH += 1;
      else runA += 1;
      maxHLead = Math.max(maxHLead, runH - runA);
      maxALead = Math.max(maxALead, runA - runH);
    }
    if (marketKey === '1x2_1up') {
      if (selectionKey === '1') return maxHLead >= 1 || h > a ? 'won' : 'lost';
      if (selectionKey === '2') return maxALead >= 1 || a > h ? 'won' : 'lost';
      return h === 0 && a === 0 ? 'won' : 'lost';
    }
    if (selectionKey === '1') return maxHLead >= 2 || h > a ? 'won' : 'lost';
    if (selectionKey === '2') return maxALead >= 2 || a > h ? 'won' : 'lost';
    return h === a && maxHLead < 2 && maxALead < 2 ? 'won' : 'lost';
  }
  if (marketKey === 'dc') {
    const ok =
      (selectionKey === '1X' && (ftCode === '1' || ftCode === 'X')) ||
      (selectionKey === '12' && (ftCode === '1' || ftCode === '2')) ||
      (selectionKey === 'X2' && (ftCode === 'X' || ftCode === '2'));
    return ok ? 'won' : 'lost';
  }
  if (marketKey === 'dnb') {
    if (ftCode === 'X') return 'void';
    return selectionKey === ftCode ? 'won' : 'lost';
  }
  if (marketKey === 'btts') return (selectionKey === 'yes') === (h > 0 && a > 0) ? 'won' : 'lost';
  if (marketKey === '1h_1x2') return selectionKey === htCode ? 'won' : 'lost';
  if (marketKey === '1h_dc') {
    const ok =
      (selectionKey === '1X' && (htCode === '1' || htCode === 'X')) ||
      (selectionKey === '12' && (htCode === '1' || htCode === '2')) ||
      (selectionKey === 'X2' && (htCode === 'X' || htCode === '2'));
    return ok ? 'won' : 'lost';
  }
  if (marketKey === '1h_btts') return (selectionKey === 'yes') === (h1 > 0 && a1 > 0) ? 'won' : 'lost';
  if (marketKey === '2h_1x2') return selectionKey === h2Code ? 'won' : 'lost';
  if (marketKey === '2h_dc') {
    const ok =
      (selectionKey === '1X' && (h2Code === '1' || h2Code === 'X')) ||
      (selectionKey === '12' && (h2Code === '1' || h2Code === '2')) ||
      (selectionKey === 'X2' && (h2Code === 'X' || h2Code === '2'));
    return ok ? 'won' : 'lost';
  }
  if (marketKey === '2h_btts') return (selectionKey === 'yes') === (h2 > 0 && a2 > 0) ? 'won' : 'lost';
  if (marketKey === 'ht_ft') return selectionKey === `${htCode}/${ftCode}` ? 'won' : 'lost';

  if (marketKey.startsWith('ou_')) {
    const line = Number(marketKey.slice(3));
    return (selectionKey === 'over' && tot > line) || (selectionKey === 'under' && tot < line) ? 'won' : 'lost';
  }
  if (marketKey.startsWith('1h_ou_')) {
    const line = Number(marketKey.slice(6));
    const v = h1 + a1;
    return (selectionKey === 'over' && v > line) || (selectionKey === 'under' && v < line) ? 'won' : 'lost';
  }
  if (marketKey.startsWith('2h_ou_')) {
    const line = Number(marketKey.slice(6));
    const v = h2 + a2;
    return (selectionKey === 'over' && v > line) || (selectionKey === 'under' && v < line) ? 'won' : 'lost';
  }
  if (marketKey.startsWith('home_ou_')) {
    const line = Number(marketKey.slice(8));
    return (selectionKey === 'over' && h > line) || (selectionKey === 'under' && h < line) ? 'won' : 'lost';
  }
  if (marketKey.startsWith('away_ou_')) {
    const line = Number(marketKey.slice(8));
    return (selectionKey === 'over' && a > line) || (selectionKey === 'under' && a < line) ? 'won' : 'lost';
  }
  if (marketKey === 'exact_goals') {
    if (selectionKey === '6+') return tot >= 6 ? 'won' : 'lost';
    return tot === Number(selectionKey) ? 'won' : 'lost';
  }
  if (marketKey === 'home_exact_goals') {
    if (selectionKey === '3+') return h >= 3 ? 'won' : 'lost';
    return h === Number(selectionKey) ? 'won' : 'lost';
  }
  if (marketKey === 'away_exact_goals') {
    if (selectionKey === '3+') return a >= 3 ? 'won' : 'lost';
    return a === Number(selectionKey) ? 'won' : 'lost';
  }
  if (marketKey === 'goal_bands') {
    if (selectionKey === '4+') return tot >= 4 ? 'won' : 'lost';
    const [mn, mx] = selectionKey.split('-').map(Number);
    return tot >= mn && tot <= mx ? 'won' : 'lost';
  }
  if (marketKey === 'odd_even') return (selectionKey === 'odd') === (tot % 2 === 1) ? 'won' : 'lost';
  if (marketKey === '1h_odd_even') return (selectionKey === 'odd') === ((h1 + a1) % 2 === 1) ? 'won' : 'lost';
  if (marketKey === '2h_odd_even') return (selectionKey === 'odd') === ((h2 + a2) % 2 === 1) ? 'won' : 'lost';

  if (marketKey === 'correct_score') {
    const standard = new Set([
      '0-0', '1-0', '0-1', '1-1', '2-0', '0-2', '2-1', '1-2', '2-2',
      '3-0', '0-3', '3-1', '1-3', '3-2', '2-3', '3-3', '4-0', '0-4', '4-1', '1-4',
    ]);
    const key = `${h}-${a}`;
    if (selectionKey === 'other') return !standard.has(key) ? 'won' : 'lost';
    return selectionKey === key ? 'won' : 'lost';
  }
  if (marketKey === '1h_correct_score') {
    const standard = new Set(['0-0', '1-0', '0-1', '1-1', '2-0', '0-2', '2-1', '1-2']);
    const key = `${h1}-${a1}`;
    if (selectionKey === 'other') return !standard.has(key) ? 'won' : 'lost';
    return selectionKey === key ? 'won' : 'lost';
  }

  if (marketKey.startsWith('eh_')) {
    const hcp = Number(marketKey.slice(3));
    const diff = h + hcp - a;
    const res = diff > 0 ? '1' : diff === 0 ? 'X' : '2';
    return selectionKey === res ? 'won' : 'lost';
  }
  if (marketKey.startsWith('ah_')) {
    const hcp = Number(marketKey.slice(3));
    const res = h + hcp > a ? '1' : '2';
    return selectionKey === res ? 'won' : 'lost';
  }

  if (marketKey.startsWith('1x2_ou_')) {
    const line = Number(marketKey.slice(7));
    const [resPart, ouPart] = selectionKey.split('_');
    const ouOk = ouPart === 'over' ? tot > line : tot < line;
    return resPart === ftCode && ouOk ? 'won' : 'lost';
  }
  if (marketKey === '1x2_btts') {
    const [resPart, ggPart] = selectionKey.split('_');
    const ggOk = (ggPart === 'yes') === (h > 0 && a > 0);
    return resPart === ftCode && ggOk ? 'won' : 'lost';
  }
  if (marketKey.startsWith('dc_ou_')) {
    const line = Number(marketKey.slice(6));
    const [dcPart, ouPart] = selectionKey.split('_');
    const dcOk =
      (dcPart === '1X' && (ftCode === '1' || ftCode === 'X')) ||
      (dcPart === '12' && (ftCode === '1' || ftCode === '2')) ||
      (dcPart === 'X2' && (ftCode === 'X' || ftCode === '2'));
    const ouOk = ouPart === 'over' ? tot > line : tot < line;
    return dcOk && ouOk ? 'won' : 'lost';
  }
  if (marketKey === 'dc_btts') {
    const [dcPart, ggPart] = selectionKey.split('_');
    const dcOk =
      (dcPart === '1X' && (ftCode === '1' || ftCode === 'X')) ||
      (dcPart === '12' && (ftCode === '1' || ftCode === '2')) ||
      (dcPart === 'X2' && (ftCode === 'X' || ftCode === '2'));
    const ggOk = (ggPart === 'yes') === (h > 0 && a > 0);
    return dcOk && ggOk ? 'won' : 'lost';
  }

  if (marketKey.startsWith('corners_ou_')) {
    const line = Number(marketKey.slice(11));
    return (selectionKey === 'over' && totCorners > line) || (selectionKey === 'under' && totCorners < line) ? 'won' : 'lost';
  }
  if (marketKey === 'corners_1x2') {
    const code = corners[0] > corners[1] ? '1' : corners[1] > corners[0] ? '2' : 'X';
    return selectionKey === code ? 'won' : 'lost';
  }
  if (marketKey === '1h_corners_ou_4.5') {
    const c1 = (cornersByHalf.h1?.[0] ?? 0) + (cornersByHalf.h1?.[1] ?? 0);
    return (selectionKey === 'over' && c1 > 4.5) || (selectionKey === 'under' && c1 < 4.5) ? 'won' : 'lost';
  }
  if (marketKey === '2h_corners_ou_4.5') {
    const c2 = (cornersByHalf.h2?.[0] ?? 0) + (cornersByHalf.h2?.[1] ?? 0);
    return (selectionKey === 'over' && c2 > 4.5) || (selectionKey === 'under' && c2 < 4.5) ? 'won' : 'lost';
  }
  if (marketKey.startsWith('cards_ou_')) {
    const line = Number(marketKey.slice(9));
    return (selectionKey === 'over' && totCards > line) || (selectionKey === 'under' && totCards < line) ? 'won' : 'lost';
  }
  if (marketKey === 'cards_1x2') {
    const hc = yellow[0] + red[0];
    const ac = yellow[1] + red[1];
    const code = hc > ac ? '1' : ac > hc ? '2' : 'X';
    return selectionKey === code ? 'won' : 'lost';
  }
  if (marketKey === 'red_card') return (selectionKey === 'yes') === (red[0] + red[1] > 0) ? 'won' : 'lost';
  if (marketKey === 'penalty_awarded') return (selectionKey === 'yes') === Boolean(extra.penaltyAwarded) ? 'won' : 'lost';
  if (marketKey === 'own_goal') return (selectionKey === 'yes') === goals.some((g) => g.og) ? 'won' : 'lost';

  if (marketKey === 'highest_half') {
    const c = h1 + a1 > h2 + a2 ? '1h' : h2 + a2 > h1 + a1 ? '2h' : 'equal';
    return selectionKey === c ? 'won' : 'lost';
  }
  if (marketKey === 'home_highest_half') {
    const c = h1 > h2 ? '1h' : h2 > h1 ? '2h' : 'equal';
    return selectionKey === c ? 'won' : 'lost';
  }
  if (marketKey === 'away_highest_half') {
    const c = a1 > a2 ? '1h' : a2 > a1 ? '2h' : 'equal';
    return selectionKey === c ? 'won' : 'lost';
  }

  if (marketKey === 'goal_both_halves') return (selectionKey === 'yes') === (h1 + a1 > 0 && h2 + a2 > 0) ? 'won' : 'lost';
  if (marketKey === 'home_both_halves') return (selectionKey === 'yes') === (h1 > 0 && h2 > 0) ? 'won' : 'lost';
  if (marketKey === 'away_both_halves') return (selectionKey === 'yes') === (a1 > 0 && a2 > 0) ? 'won' : 'lost';
  if (marketKey === 'gg_both_halves') return (selectionKey === 'yes') === (h1 > 0 && a1 > 0 && h2 > 0 && a2 > 0) ? 'won' : 'lost';
  if (marketKey === 'clean_sheet_home') return (selectionKey === 'yes') === (a === 0) ? 'won' : 'lost';
  if (marketKey === 'clean_sheet_away') return (selectionKey === 'yes') === (h === 0) ? 'won' : 'lost';
  if (marketKey === 'win_to_nil_home') return (selectionKey === 'yes') === (h > a && a === 0) ? 'won' : 'lost';
  if (marketKey === 'win_to_nil_away') return (selectionKey === 'yes') === (a > h && h === 0) ? 'won' : 'lost';

  if (marketKey === 'first_to_score') {
    const f = goals.length === 0 ? 'none' : goals[0].side;
    return selectionKey === f ? 'won' : 'lost';
  }
  if (marketKey === 'last_to_score') {
    const l = goals.length === 0 ? 'none' : goals[goals.length - 1].side;
    return selectionKey === l ? 'won' : 'lost';
  }
  if (marketKey === 'winning_margin') {
    const diff = h - a;
    const code =
      diff === 1 ? 'h1' : diff === 2 ? 'h2' : diff >= 3 ? 'h3+' : diff === -1 ? 'a1' : diff === -2 ? 'a2' : diff <= -3 ? 'a3+' : h === 0 ? 'd0' : 'd_score';
    return selectionKey === code ? 'won' : 'lost';
  }
  if (marketKey === 'sot_ou_7.5') return (selectionKey === 'over') === (sot[0] + sot[1] > 7.5) ? 'won' : 'lost';
  if (marketKey === 'sot_ou_9.5') return (selectionKey === 'over') === (sot[0] + sot[1] > 9.5) ? 'won' : 'lost';
  if (marketKey === 'home_1h_score') return (selectionKey === 'yes') === (h1 > 0) ? 'won' : 'lost';
  if (marketKey === 'away_1h_score') return (selectionKey === 'yes') === (a1 > 0) ? 'won' : 'lost';
  if (marketKey === 'home_2h_score') return (selectionKey === 'yes') === (h2 > 0) ? 'won' : 'lost';
  if (marketKey === 'away_2h_score') return (selectionKey === 'yes') === (a2 > 0) ? 'won' : 'lost';
  if (marketKey === 'both_halves_o05') return (selectionKey === 'yes') === (h1 + a1 >= 1 && h2 + a2 >= 1) ? 'won' : 'lost';
  if (marketKey === 'both_halves_o15') return (selectionKey === 'yes') === (h1 + a1 >= 2 && h2 + a2 >= 2) ? 'won' : 'lost';
  if (marketKey === 'home_win_either_half') return (selectionKey === 'yes') === (h1 > a1 || h2 > a2) ? 'won' : 'lost';
  if (marketKey === 'away_win_either_half') return (selectionKey === 'yes') === (a1 > h1 || a2 > h2) ? 'won' : 'lost';
  if (marketKey === 'home_win_both_halves') return (selectionKey === 'yes') === (h1 > a1 && h2 > a2) ? 'won' : 'lost';
  if (marketKey === 'away_win_both_halves') return (selectionKey === 'yes') === (a1 > h1 && a2 > h2) ? 'won' : 'lost';
  if (marketKey === 'home_score_1plus') return (selectionKey === 'yes') === (h > a && h >= 1) ? 'won' : 'lost';
  if (marketKey === 'away_score_1plus') return (selectionKey === 'yes') === (a > h && a >= 1) ? 'won' : 'lost';
  if (marketKey === 'any_half_draw') return (selectionKey === 'yes') === (h1 === a1 || h2 === a2) ? 'won' : 'lost';
  if (marketKey === 'home_shots_o45') return (selectionKey === 'over') === (sot[0] > 4.5) ? 'won' : 'lost';
  if (marketKey === 'away_shots_o35') return (selectionKey === 'over') === (sot[1] > 3.5) ? 'won' : 'lost';

  return 'void';
}
