export const VAT_RATE = 0.12; // 12% VAT on winning amount

export function computeVatBreakdown(
  stake: number,
  grossReturn: number,
): {
  grossReturn: number;
  winningAmount: number;
  vatRate: number;
  vatAmount: number;
  netPayout: number;
} {
  const cleanStake = Math.max(0, Math.round(stake));
  const cleanGross = Math.max(0, Math.round(grossReturn));
  const winningAmount = Math.max(0, cleanGross - cleanStake);
  const vatAmount = Math.round(winningAmount * VAT_RATE);
  const netPayout = Math.max(0, cleanGross - vatAmount);
  return {
    grossReturn: cleanGross,
    winningAmount,
    vatRate: VAT_RATE,
    vatAmount,
    netPayout,
  };
}

export function getFirstDepositBonus(
  depositAmount: number,
  firstDepositClaimed: boolean,
): number {
  if (firstDepositClaimed) return 0;
  const cleanAmount = Math.max(0, Math.round(depositAmount));
  if (cleanAmount < 1000) return 0;
  return Math.min(500_000, cleanAmount);
}

// Multi-Bet Win Bonus Scale (3 legs up to 20+ legs / 1250% ceiling)
export function getWinBonusPercent(legCount: number): number {
  if (legCount < 3) return 0;
  const table: Record<number, number> = {
    3: 3,
    4: 5,
    5: 10,
    6: 15,
    7: 20,
    8: 25,
    9: 30,
    10: 35,
    11: 45,
    12: 50,
    13: 65,
    14: 80,
    15: 100,
    16: 130,
    17: 160,
    18: 200,
    19: 250,
    20: 350,
  };
  if (legCount <= 20) return table[legCount] ?? 0;
  return Math.min(1250, 350 + (legCount - 20) * 45);
}

export function buildCombinations<T>(items: T[], k: number): T[][] {
  if (k <= 0 || k > items.length) return [];
  if (k === items.length) return [items];
  if (k === 1) return items.map((x) => [x]);
  const result: T[][] = [];
  const walk = (start: number, acc: T[]) => {
    if (acc.length === k) {
      result.push([...acc]);
      return;
    }
    for (let i = start; i <= items.length - (k - acc.length); i++) {
      acc.push(items[i]);
      walk(i + 1, acc);
      acc.pop();
    }
  };
  walk(0, []);
  return result;
}

export function computeBetMetrics(
  betType: 'single' | 'express' | 'system',
  stake: number,
  oddsList: number[],
  maxWinAmount?: number,
): {
  totalOdds: number;
  winBonusPct: number;
  winBonusAmount: number;
  baseReturn: number;
  grossReturn: number;
  winningAmount: number;
  vatRate: number;
  vatAmount: number;
  potentialPayout: number;
  uncappedPotentialPayout: number;
  cappedByMaxWin: boolean;
  combinationsCount: number;
  systemK: number;
} {
  const cleanStake = Math.max(0, Math.round(stake));
  const capPayout = (rawNet: number) => {
    const capped = Boolean(maxWinAmount && maxWinAmount > 0 && rawNet > maxWinAmount);
    return {
      potentialPayout: capped ? Math.round(maxWinAmount!) : rawNet,
      uncappedPotentialPayout: rawNet,
      cappedByMaxWin: capped,
    };
  };

  if (oddsList.length === 0) {
    return {
      totalOdds: 1,
      winBonusPct: 0,
      winBonusAmount: 0,
      baseReturn: 0,
      grossReturn: 0,
      winningAmount: 0,
      vatRate: VAT_RATE,
      vatAmount: 0,
      potentialPayout: 0,
      uncappedPotentialPayout: 0,
      cappedByMaxWin: false,
      combinationsCount: 0,
      systemK: 2,
    };
  }

  if (betType === 'single') {
    const odds = Math.round(oddsList[0] * 100) / 100;
    const baseReturn = Math.round(cleanStake * odds);
    const vat = computeVatBreakdown(cleanStake, baseReturn);
    const capped = capPayout(vat.netPayout);
    return {
      totalOdds: odds,
      winBonusPct: 0,
      winBonusAmount: 0,
      baseReturn,
      grossReturn: vat.grossReturn,
      winningAmount: vat.winningAmount,
      vatRate: vat.vatRate,
      vatAmount: vat.vatAmount,
      ...capped,
      combinationsCount: 1,
      systemK: 1,
    };
  }

  if (betType === 'system' && oddsList.length >= 3) {
    const systemK = Math.max(2, oddsList.length - 1);
    const combos = buildCombinations(oddsList, systemK);
    const comboStake = cleanStake / Math.max(1, combos.length);
    const totalMax = combos.reduce(
      (sum, c) => sum + comboStake * c.reduce((acc, o) => acc * o, 1),
      0,
    );
    const grossReturn = Math.round(totalMax);
    const vat = computeVatBreakdown(cleanStake, grossReturn);
    const totalOdds =
      cleanStake > 0
        ? Math.max(1.01, Math.round((totalMax / cleanStake) * 100) / 100)
        : Math.max(
            1.01,
            Math.round(
              (combos.reduce((s, c) => s + c.reduce((a, o) => a * o, 1), 0) /
                Math.max(1, combos.length)) *
                100,
            ) / 100,
          );
    const capped = capPayout(vat.netPayout);
    return {
      totalOdds,
      winBonusPct: 0,
      winBonusAmount: 0,
      baseReturn: grossReturn,
      grossReturn: vat.grossReturn,
      winningAmount: vat.winningAmount,
      vatRate: vat.vatRate,
      vatAmount: vat.vatAmount,
      ...capped,
      combinationsCount: combos.length,
      systemK,
    };
  }

  const totalOdds = Math.round(oddsList.reduce((acc, o) => acc * o, 1) * 100) / 100;
  const winBonusPct = getWinBonusPercent(oddsList.length);
  const baseReturn = Math.round(cleanStake * totalOdds);
  const grossReturn = Math.round(cleanStake * totalOdds * (1 + winBonusPct / 100));
  const winBonusAmount = Math.max(0, grossReturn - baseReturn);
  const vat = computeVatBreakdown(cleanStake, grossReturn);
  const capped = capPayout(vat.netPayout);
  return {
    totalOdds,
    winBonusPct,
    winBonusAmount,
    baseReturn,
    grossReturn: vat.grossReturn,
    winningAmount: vat.winningAmount,
    vatRate: vat.vatRate,
    vatAmount: vat.vatAmount,
    ...capped,
    combinationsCount: 1,
    systemK: oddsList.length,
  };
}
