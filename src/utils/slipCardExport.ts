import type { FootballMatch, SlipSelection } from '../types/football';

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
  let out = text;
  while (out.length > 3 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function triggerCanvasDownload(canvas: HTMLCanvasElement, filename: string): void {
  const link = document.createElement('a');
  link.download = filename;
  link.href = canvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function downloadBetSlipCardPng(params: {
  title: string;
  bookmakerName: string;
  totalOdds: string;
  stakeUgx?: number;
  estReturnUgx?: number;
  appCode?: string | null;
  legs: SlipSelection[];
}): void {
  const legs = params.legs.slice(0, 12);
  const width = 900;
  const rowH = 92;
  const headerH = 190;
  const summaryH = 130;
  const footerH = 88;
  const height = headerH + legs.length * rowH + summaryH + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background
  ctx.fillStyle = '#080808';
  ctx.fillRect(0, 0, width, height);

  // Outer gold frame
  ctx.strokeStyle = '#DDAA18';
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, 22, 22, width - 44, height - 44, 24);
  ctx.stroke();

  // Header
  ctx.fillStyle = '#DDAA18';
  ctx.font = '800 30px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('OVOBRIAN TECH FOOTBALL', 56, 84);

  ctx.fillStyle = '#9ca3af';
  ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(truncateText(ctx, `${params.title} · ${params.bookmakerName}`, 600), 56, 122);

  if (params.appCode) {
    ctx.fillStyle = '#181818';
    drawRoundedRect(ctx, width - 270, 56, 214, 52, 12);
    ctx.fill();
    ctx.strokeStyle = '#DDAA18';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#DDAA18';
    ctx.font = '800 20px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(params.appCode, width - 163, 90);
    ctx.textAlign = 'left';
  }

  ctx.fillStyle = '#42B874';
  ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${legs.length} Selection${legs.length === 1 ? '' : 's'} · Matchday Slip`, 56, 158);

  // Divider
  ctx.strokeStyle = 'rgba(221, 170, 24, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(56, 176);
  ctx.lineTo(width - 56, 176);
  ctx.stroke();

  // Legs
  let y = headerH + 14;
  legs.forEach((leg, idx) => {
    ctx.fillStyle = '#181818';
    drawRoundedRect(ctx, 52, y, width - 104, 76, 14);
    ctx.fill();

    ctx.fillStyle = '#9ca3af';
    ctx.font = '700 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, leg.leagueName.toUpperCase(), 540), 74, y + 26);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      truncateText(ctx, `${idx + 1}. ${leg.homeName} vs ${leg.awayName}`, 520),
      74,
      y + 56,
    );

    const pickText = truncateText(ctx, leg.tip.replace(/^TIP:\s*/i, ''), 220);
    ctx.fillStyle = '#42B874';
    ctx.font = '800 17px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(pickText, width - 160, y + 46);

    ctx.fillStyle = '#FFA81D';
    drawRoundedRect(ctx, width - 144, y + 18, 78, 40, 10);
    ctx.fill();
    ctx.fillStyle = '#080808';
    ctx.font = '800 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(leg.odd), width - 105, y + 45);
    ctx.textAlign = 'left';

    y += rowH;
  });

  // Summary block
  const sumY = headerH + legs.length * rowH + 22;
  ctx.fillStyle = '#292929';
  drawRoundedRect(ctx, 52, sumY, width - 104, 92, 16);
  ctx.fill();

  const colW = (width - 104) / 3;
  const drawStat = (label: string, value: string, color: string, colIdx: number) => {
    const cx = 52 + colW * colIdx + colW / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#a3a3a3';
    ctx.font = '700 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(label, cx, sumY + 32);
    ctx.fillStyle = color;
    ctx.font = '800 28px "JetBrains Mono", monospace';
    ctx.fillText(value, cx, sumY + 70);
  };

  drawStat('TOTAL ODDS', `${params.totalOdds}x`, '#FFA81D', 0);
  drawStat(
    'STAKE (UGX)',
    params.stakeUgx ? Math.round(params.stakeUgx).toLocaleString() : '—',
    '#ffffff',
    1,
  );
  drawStat(
    'EST. RETURN',
    params.estReturnUgx ? `${Math.round(params.estReturnUgx).toLocaleString()}` : '—',
    '#42B874',
    2,
  );
  ctx.textAlign = 'left';

  // Footer
  ctx.fillStyle = '#9ca3af';
  ctx.font = '600 16px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `Generated ${new Date().toLocaleDateString()} · Analytical sports insights only`,
    56,
    height - 46,
  );
  ctx.fillStyle = '#DDAA18';
  ctx.font = '800 16px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('ovobriantechfootball', width - 56, height - 46);
  ctx.textAlign = 'left';

  const safeCode = (params.appCode || 'slip').replace(/[^a-zA-Z0-9_-]/g, '');
  triggerCanvasDownload(canvas, `ovobrian-${safeCode}.png`);
}

export function formatWinningPickWhatsAppText(
  match: FootballMatch,
  categoryLabel: string,
): string {
  const won = match.prediction?.outcome === 'won';
  const divider = '━━━━━━━━━━━━━━━━';
  const bold = (val: string | number) => {
    const clean = String(val).replace(/\*/g, '').trim();
    return clean ? `*${clean}*` : '';
  };
  const home = match.home.team.shortName || match.home.team.name;
  const away = match.away.team.shortName || match.away.team.name;
  const tip = (match.prediction?.tip || '').replace(/^TIP:\s*/i, '').trim();
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '';

  return [
    `⚽ ${bold('OVOBRIAN TECH FOOTBALL')}`,
    `🏆 ${bold(`${categoryLabel.toUpperCase()} RESULT`)}`,
    match.leagueName ? `🌍 ${match.leagueName}` : '',
    divider,
    '',
    bold(`${home} ${match.home.score} - ${match.away.score} ${away} (FT)`),
    match.prediction
      ? `🎯 Pick: ${bold(tip)}  |  Odd: ${bold(match.prediction.odd)}`
      : '',
    `📌 Result: ${won ? '✅ *WOON*' : '❌ *Missed*'}`,
    '',
    divider,
    '_Track daily tips & VIP passes on OVOBRIAN TECH FOOTBALL._',
    origin ? `📲 Open App: ${origin}` : '',
  ]
    .filter((line) => line !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function downloadWinningPickCardPng(
  match: FootballMatch,
  categoryLabel: string,
): void {
  const width = 900;
  const height = 470;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isWon = match.prediction?.outcome === 'won';

  ctx.fillStyle = '#080808';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = isWon ? '#42B874' : '#DDAA18';
  ctx.lineWidth = 5;
  drawRoundedRect(ctx, 22, 22, width - 44, height - 44, 26);
  ctx.stroke();

  // Header
  ctx.fillStyle = '#DDAA18';
  ctx.font = '800 28px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('OVOBRIAN TECH FOOTBALL', 56, 82);

  ctx.fillStyle = isWon ? '#42B874' : '#DC2626';
  drawRoundedRect(ctx, width - 210, 48, 154, 48, 24);
  ctx.fill();
  ctx.fillStyle = isWon ? '#080808' : '#ffffff';
  ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(isWon ? 'WOON ✓' : 'MISSED', width - 133, 80);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#9ca3af';
  ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(truncateText(ctx, `${categoryLabel} · ${match.leagueName}`, 780), 56, 124);

  // Score box
  ctx.fillStyle = '#181818';
  drawRoundedRect(ctx, 56, 156, width - 112, 134, 20);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 30px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(truncateText(ctx, match.home.team.shortName, 250), 340, 232);
  ctx.textAlign = 'left';
  ctx.fillText(truncateText(ctx, match.away.team.shortName, 250), 560, 232);

  ctx.fillStyle = '#080808';
  drawRoundedRect(ctx, 370, 186, 160, 74, 16);
  ctx.fill();
  ctx.strokeStyle = '#DDAA18';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#DDAA18';
  ctx.font = '800 38px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${match.home.score} - ${match.away.score}`, 450, 236);
  ctx.textAlign = 'left';

  // Pick row
  if (match.prediction) {
    ctx.fillStyle = '#292929';
    drawRoundedRect(ctx, 56, 314, width - 112, 74, 16);
    ctx.fill();
    ctx.fillStyle = '#DDAA18';
    ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, match.prediction.tip, 560), 82, 359);
    ctx.fillStyle = '#FFA81D';
    ctx.font = '800 24px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`@${match.prediction.odd}`, width - 82, 359);
    ctx.textAlign = 'left';
  }

  ctx.fillStyle = '#9ca3af';
  ctx.font = '600 16px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Full-Time Result Card · OVOBRIAN TECH FOOTBALL', 56, height - 42);

  const safeId = String(match.id || 'pick').replace(/[^a-zA-Z0-9_-]/g, '');
  triggerCanvasDownload(canvas, `ovobrian-result-${safeId}.png`);
}

export function formatTierWinningSummaryText(params: {
  tierLabel: string;
  matches: FootballMatch[];
  wonCount: number;
  lostCount: number;
  winRate: number;
  avgWinOdd: string;
}): string {
  const divider = '━━━━━━━━━━━━━━━━';
  const bold = (val: string | number) => {
    const clean = String(val).replace(/\*/g, '').trim();
    return clean ? `*${clean}*` : '';
  };
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '';

  const rows = params.matches.slice(0, 12).map((m, idx) => {
    const won = m.prediction?.outcome === 'won';
    const icon = won ? '✅' : '❌';
    const statusWord = won ? bold('WOON') : bold('Missed');
    const home = m.home.team.shortName || m.home.team.name;
    const away = m.away.team.shortName || m.away.team.name;
    const score = `${m.home.score} - ${m.away.score}`;
    const tip = (m.prediction?.tip || '').replace(/^TIP:\s*/i, '').trim();
    const odd = m.prediction?.odd ? `  |  Odd: ${bold(m.prediction.odd)}` : '';
    return [
      `${icon} ${bold(`${idx + 1}. ${home} ${score} ${away}`)}`,
      `🎯 ${bold(tip)}${odd}  •  ${statusWord}`,
    ].join('\n');
  });

  return [
    `⚽ ${bold('OVOBRIAN TECH FOOTBALL')}`,
    `🏆 ${bold(`${params.tierLabel.toUpperCase()} — VERIFIED RESULTS`)}`,
    `📊 Record: ${bold(`${params.wonCount} WOON / ${params.lostCount} Missed`)} (${bold(`${params.winRate}%`)} • Avg Odd ${bold(params.avgWinOdd)})`,
    divider,
    '',
    rows.join('\n\n'),
    '',
    divider,
    '_Track live tips & join on OVOBRIAN TECH FOOTBALL._',
    origin ? `📲 Open App: ${origin}` : '',
  ]
    .filter((line) => line !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function downloadTierWinningPosterPng(params: {
  tierLabel: string;
  matches: FootballMatch[];
  wonCount: number;
  lostCount: number;
  winRate: number;
  avgWinOdd: string;
}): void {
  const list = params.matches.slice(0, 8);
  const width = 960;
  const headerH = 260;
  const rowH = 74;
  const footerH = 78;
  const height = headerH + Math.max(1, list.length) * rowH + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#080808';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = '#DDAA18';
  ctx.lineWidth = 5;
  drawRoundedRect(ctx, 20, 20, width - 40, height - 40, 26);
  ctx.stroke();

  // Brand + tier badge
  ctx.fillStyle = '#DDAA18';
  ctx.font = '800 32px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('OVOBRIAN TECH FOOTBALL', 54, 78);

  ctx.fillStyle = '#42B874';
  drawRoundedRect(ctx, width - 310, 44, 256, 46, 23);
  ctx.fill();
  ctx.fillStyle = '#080808';
  ctx.font = '800 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(truncateText(ctx, params.tierLabel.toUpperCase(), 224), width - 182, 74);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#9ca3af';
  ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `Verified Matchday Recap · ${new Date().toLocaleDateString()}`,
    54,
    114,
  );

  // KPI strip
  ctx.fillStyle = '#1b1b1b';
  drawRoundedRect(ctx, 52, 138, width - 104, 96, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(221, 170, 24, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const colW = (width - 104) / 3;
  const drawKpi = (label: string, val: string, color: string, idx: number) => {
    const cx = 52 + colW * idx + colW / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#a3a3a3';
    ctx.font = '700 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(label, cx, 170);
    ctx.fillStyle = color;
    ctx.font = '800 32px "JetBrains Mono", monospace';
    ctx.fillText(val, cx, 212);
  };
  drawKpi('WOON / MISSED', `${params.wonCount} / ${params.lostCount}`, '#42B874', 0);
  drawKpi('WIN RATE', `${params.winRate}%`, '#DDAA18', 1);
  drawKpi('AVG WIN ODD', params.avgWinOdd, '#ffffff', 2);
  ctx.textAlign = 'left';

  // Match rows
  let y = headerH;
  list.forEach((m) => {
    const isWon = m.prediction?.outcome === 'won';
    ctx.fillStyle = '#151515';
    drawRoundedRect(ctx, 52, y, width - 104, 60, 12);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      truncateText(
        ctx,
        `${m.home.team.shortName} ${m.home.score}-${m.away.score} ${m.away.team.shortName}`,
        410,
      ),
      72,
      y + 37,
    );

    const tipText = m.prediction
      ? `${m.prediction.tip.replace(/^TIP:\s*/i, '')} @${m.prediction.odd}`
      : '—';
    ctx.fillStyle = '#DDAA18';
    ctx.font = '700 17px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(truncateText(ctx, tipText, 270), width - 196, y + 36);

    ctx.fillStyle = isWon ? '#43A842' : '#DC2626';
    drawRoundedRect(ctx, width - 180, y + 13, 110, 34, 17);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isWon ? 'WOON ✓' : 'MISSED', width - 125, y + 35);
    ctx.textAlign = 'left';

    y += rowH;
  });

  ctx.fillStyle = '#9ca3af';
  ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Separate Tier Results · Analytical sports insights only', 54, height - 38);
  ctx.fillStyle = '#DDAA18';
  ctx.font = '800 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('ovobriantechfootball', width - 54, height - 38);
  ctx.textAlign = 'left';

  const slug = params.tierLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  triggerCanvasDownload(canvas, `ovobrian-${slug}-recap.png`);
}

