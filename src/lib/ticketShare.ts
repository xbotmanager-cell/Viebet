import type { BetRecord } from '../types/viebet';

/**
 * Formats a clean, PII-free shareable bet summary for WhatsApp or Web Share API.
 */
export function formatShareBetText(bet: BetRecord): string {
  const header =
    bet.status === 'won'
      ? '🏆 vieBet WINNING TICKET 🏆'
      : '🎫 vieBet Bet Ticket';

  const typeLabel =
    bet.betType === 'express'
      ? `Multiple (${bet.selections.length} legs)`
      : bet.betType === 'system'
        ? `System (${bet.selections.length} legs)`
        : 'Single Bet';

  const lines = bet.selections.slice(0, 12).map((s, idx) => {
    const legMark =
      s.result === 'won'
        ? '✅'
        : s.result === 'lost'
          ? '❌'
          : s.result === 'void'
            ? '⚪'
            : '⏳';
    return `${idx + 1}. ${legMark} ${s.matchLabel}\n   ${s.marketLabel}: ${s.selectionLabel} @ ${s.odds.toFixed(2)}`;
  });

  if (bet.selections.length > 12) {
    lines.push(`... +${bet.selections.length - 12} more selections`);
  }

  const returnLine =
    bet.status === 'won'
      ? `Winnings: TSh ${Math.round(bet.payout).toLocaleString()}`
      : bet.status === 'cashed_out'
        ? `Cashed Out: TSh ${Math.round(bet.cashedOutAmount ?? bet.payout).toLocaleString()}`
        : `Potential Return: TSh ${Math.round(bet.potentialPayout).toLocaleString()}`;

  return [
    header,
    `Ref: ${bet.id}`,
    `Type: ${typeLabel}`,
    '',
    ...lines,
    '',
    `Total Odds: ${bet.totalOdds.toFixed(2)}`,
    `Stake: TSh ${Math.round(bet.originalStake ?? bet.stake).toLocaleString()}`,
    returnLine,
    '',
    `Load & bet on @viebet: ${typeof window !== 'undefined' ? window.location.origin : 'https://viebet.app'}`,
  ].join('\n');
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 3 && ctx.measureText(`${s}...`).width > maxWidth) {
    s = s.slice(0, -1);
  }
  return `${s}...`;
}

/**
 * Generates a high-resolution green-and-gold Winning Ticket PNG Data URL.
 * STRICTLY gated: throws if bet.status !== 'won'. Never embeds customer PII.
 */
export function renderWinningTicketPngDataUrl(bet: BetRecord): string {
  if (bet.status !== 'won') {
    throw new Error('Winning ticket images can only be generated for settled winning bets.');
  }

  const W = 1080;
  const visibleLegs = bet.selections.slice(0, 8);
  const extraCount = Math.max(0, bet.selections.length - visibleLegs.length);
  const legHeight = 112;
  const H = 640 + visibleLegs.length * legHeight + (extraCount > 0 ? 54 : 0);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  // Deep charcoal background with subtle top green/gold radial glow
  ctx.fillStyle = '#0D1012';
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W / 2, 120, 40, W / 2, 120, 620);
  glow.addColorStop(0, 'rgba(156, 232, 0, 0.22)');
  glow.addColorStop(0.55, 'rgba(245, 197, 66, 0.08)');
  glow.addColorStop(1, 'rgba(13, 16, 18, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 600);

  // Outer card frame
  drawRoundedRect(ctx, 40, 40, W - 80, H - 80, 32);
  ctx.fillStyle = '#15191C';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#9CE800';
  ctx.stroke();

  // Top Header Strip
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 54px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('vie', 90, 128);
  const vieW = ctx.measureText('vie').width;
  ctx.fillStyle = '#9CE800';
  ctx.fillText('Bet', 90 + vieW, 128);

  // Gold WIN Badge
  drawRoundedRect(ctx, W - 295, 78, 205, 66, 16);
  const goldGrad = ctx.createLinearGradient(W - 295, 78, W - 90, 144);
  goldGrad.addColorStop(0, '#9CE800');
  goldGrad.addColorStop(1, '#F5C542');
  ctx.fillStyle = goldGrad;
  ctx.fill();

  ctx.fillStyle = '#0D1012';
  ctx.font = '900 32px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('WIN', W - 192, 122);
  ctx.textAlign = 'left';

  // Ticket reference & Bet type
  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 24px monospace';
  ctx.fillText(`REF: ${bet.id}`, 90, 182);
  ctx.textAlign = 'right';
  ctx.fillText(
    bet.betType === 'express'
      ? `MULTIPLE · ${bet.selections.length} LEGS`
      : bet.betType === 'system'
        ? `SYSTEM · ${bet.selections.length} LEGS`
        : 'SINGLE BET',
    W - 90,
    182,
  );
  ctx.textAlign = 'left';

  // Winning Payout Hero Box
  drawRoundedRect(ctx, 84, 214, W - 168, 174, 24);
  ctx.fillStyle = '#0D1012';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(245, 197, 66, 0.55)';
  ctx.stroke();

  ctx.fillStyle = '#F5C542';
  ctx.font = '800 22px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TOTAL WINNINGS PAID', W / 2, 266);

  ctx.fillStyle = '#9CE800';
  ctx.font = '900 68px Inter, system-ui, sans-serif';
  ctx.fillText(`TSh ${Math.round(bet.payout).toLocaleString()}`, W / 2, 344);
  ctx.textAlign = 'left';

  // Stake & Total Odds strip
  drawRoundedRect(ctx, 84, 410, (W - 188) / 2, 92, 18);
  ctx.fillStyle = '#1E2428';
  ctx.fill();
  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 20px Inter, system-ui, sans-serif';
  ctx.fillText('STAKE', 114, 444);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 30px monospace';
  ctx.fillText(`TSh ${Math.round(bet.originalStake ?? bet.stake).toLocaleString()}`, 114, 484);

  const rightX = 84 + (W - 188) / 2 + 20;
  drawRoundedRect(ctx, rightX, 410, (W - 188) / 2, 92, 18);
  ctx.fillStyle = '#1E2428';
  ctx.fill();
  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 20px Inter, system-ui, sans-serif';
  ctx.fillText('TOTAL ODDS', rightX + 30, 444);
  ctx.fillStyle = '#F5C542';
  ctx.font = '900 30px monospace';
  ctx.fillText(bet.totalOdds.toFixed(2), rightX + 30, 484);

  // Selections list
  let y = 532;
  visibleLegs.forEach((leg) => {
    drawRoundedRect(ctx, 84, y, W - 168, 96, 16);
    ctx.fillStyle = '#1B2024';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = leg.result === 'void' ? '#64748B' : 'rgba(156, 232, 0, 0.35)';
    ctx.stroke();

    // Checkmark pill
    drawRoundedRect(ctx, 106, y + 26, 44, 44, 12);
    ctx.fillStyle = leg.result === 'void' ? '#475569' : '#9CE800';
    ctx.fill();
    ctx.fillStyle = '#0D1012';
    ctx.font = '900 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(leg.result === 'void' ? '–' : '✓', 128, y + 57);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 24px Inter, system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, leg.matchLabel, 560), 170, y + 42);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 20px Inter, system-ui, sans-serif';
    ctx.fillText(
      truncateText(ctx, `${leg.marketLabel} · ${leg.selectionLabel}`, 560),
      170,
      y + 74,
    );

    ctx.fillStyle = '#9CE800';
    ctx.font = '900 28px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(leg.odds.toFixed(2), W - 114, y + 58);
    ctx.textAlign = 'left';

    y += legHeight;
  });

  if (extraCount > 0) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 22px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`+ ${extraCount} more winning selections on ticket ${bet.id}`, W / 2, y + 28);
    y += 54;
  }

  // Footer verification line
  ctx.fillStyle = '#64748B';
  ctx.font = '600 20px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Official @viebet Settled Winning Ticket · SBI00013049677294 & DCI02764892664', W / 2, H - 64);

  return canvas.toDataURL('image/png');
}
