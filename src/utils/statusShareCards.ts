import type { GoalAlertItem } from '../context/GoalAlertContext';
import type { FootballMatch } from '../types/football';

const W = 1080;
const H = 1920;

export interface StatusCardBundle {
  canvas: HTMLCanvasElement;
  filename: string;
  title: string;
  caption: string;
}

function roundRect(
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

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  const clean = String(text || '').trim();
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  let out = clean;
  while (out.length > 3 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function drawStatusFrame(
  ctx: CanvasRenderingContext2D,
  accentColor: string,
  badgeText: string,
  subtitle: string,
) {
  // Deep pitch-black gradient backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0a0a0a');
  bg.addColorStop(0.5, '#070707');
  bg.addColorStop(1, '#100e06');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle ambient glow
  const glow = ctx.createRadialGradient(W / 2, 420, 60, W / 2, 420, 680);
  glow.addColorStop(0, accentColor === '#42B874' ? 'rgba(66,184,116,0.22)' : 'rgba(221,170,24,0.20)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Outer gold frame
  ctx.strokeStyle = '#DDAA18';
  ctx.lineWidth = 6;
  roundRect(ctx, 42, 42, W - 84, H - 84, 48);
  ctx.stroke();

  // Inner thin accent rule
  ctx.strokeStyle = 'rgba(221,170,24,0.28)';
  ctx.lineWidth = 2;
  roundRect(ctx, 62, 62, W - 124, H - 124, 36);
  ctx.stroke();

  // Brand lockup at top
  ctx.textAlign = 'center';
  ctx.fillStyle = '#DDAA18';
  ctx.font = '900 44px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('OVOBRIAN TECH FOOTBALL', W / 2, 175);

  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(fitText(ctx, subtitle.toUpperCase(), W - 200), W / 2, 224);

  // Accent pill
  ctx.font = '900 30px "Plus Jakarta Sans", system-ui, sans-serif';
  const pillW = Math.min(W - 180, Math.max(320, ctx.measureText(badgeText).width + 96));
  const pillX = (W - pillW) / 2;
  ctx.fillStyle = accentColor;
  roundRect(ctx, pillX, 274, pillW, 74, 37);
  ctx.fill();
  ctx.fillStyle = '#080808';
  ctx.fillText(badgeText, W / 2, 322);

  // Brand footer
  ctx.strokeStyle = 'rgba(221,170,24,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(120, H - 190);
  ctx.lineTo(W - 120, H - 190);
  ctx.stroke();

  ctx.fillStyle = '#DDAA18';
  ctx.font = '800 30px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('OVOBRIAN TECH FOOTBALL', W / 2, H - 134);

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '600 23px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Live Scores · Real-Time Goal Alerts · Daily Tips', W / 2, H - 92);

  ctx.textAlign = 'left';
}

function getOriginText(): string {
  return typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
}

function boldWa(raw: string | number): string {
  const clean = String(raw || '').replace(/\*/g, '').trim();
  return clean ? `*${clean}*` : '';
}

export function generateGoalAlertStatusCard(goal: GoalAlertItem): StatusCardBundle {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const isVar = goal.isVarUpdate || goal.kind === 'var_cancelled';
  const accent = isVar ? '#FFA81D' : '#42B874';
  const badge = isVar ? 'GOAL CANCELLED (VAR)' : 'GOAL! ⚽';

  drawStatusFrame(ctx, accent, badge, goal.leagueName || 'Live Football Alert');

  // Center scoreboard card
  ctx.fillStyle = '#141414';
  roundRect(ctx, 90, 520, W - 180, 560, 40);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '700 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`MATCH MINUTE · ${goal.minute}`, W / 2, 608);

  // Home team
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 54px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(fitText(ctx, goal.homeShort.toUpperCase(), W - 260), W / 2, 712);

  // Scorebox
  ctx.fillStyle = '#080808';
  roundRect(ctx, W / 2 - 190, 756, 380, 148, 28);
  ctx.fill();
  ctx.strokeStyle = '#DDAA18';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#DDAA18';
  ctx.font = '900 94px "JetBrains Mono", monospace';
  ctx.fillText(`${goal.homeScore} – ${goal.awayScore}`, W / 2, 862);

  // Away team
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 54px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(fitText(ctx, goal.awayShort.toUpperCase(), W - 260), W / 2, 1002);

  // Details block
  ctx.fillStyle = '#1b1b1b';
  roundRect(ctx, 110, 1160, W - 220, 290, 32);
  ctx.fill();
  ctx.strokeStyle = 'rgba(221,170,24,0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.font = '700 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(isVar ? 'VAR DECISION' : 'CONFIRMED SCORER', W / 2, 1244);

  ctx.fillStyle = isVar ? '#FFA81D' : '#42B874';
  ctx.font = '900 44px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    fitText(
      ctx,
      isVar ? 'Previous goal overturned by VAR' : goal.scorer,
      W - 280,
    ),
    W / 2,
    1322,
  );

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 30px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`Match minute: ${goal.minute}`, W / 2, 1396);
  ctx.textAlign = 'left';

  const origin = getOriginText();
  const caption = [
    isVar ? '*GOAL CANCELLED (VAR)*' : '*GOAL! ⚽*',
    '',
    boldWa(`${goal.homeShort.toUpperCase()} ${goal.homeScore}–${goal.awayScore} ${goal.awayShort.toUpperCase()}`),
    isVar ? 'Previous goal overturned by VAR' : `Scorer: ${boldWa(goal.scorer)}`,
    `Match minute: ${boldWa(goal.minute)}`,
    goal.leagueName ? `🏆 ${goal.leagueName}` : '',
    origin ? `\n📲 Live on OVOBRIAN TECH FOOTBALL: ${origin}` : '',
  ]
    .filter((line) => line !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const safeId = String(goal.id || 'goal').replace(/[^a-zA-Z0-9_-]/g, '');
  return {
    canvas,
    filename: `ovobrian-goal-${safeId}.png`,
    title: `${goal.title} — ${goal.homeShort} ${goal.homeScore}–${goal.awayScore} ${goal.awayShort}`,
    caption,
  };
}

export function generateDailyBestPicksStatusCard(params: {
  title: string;
  matches: FootballMatch[];
}): StatusCardBundle {
  const picks = params.matches.slice(0, 6);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const today = new Date().toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  drawStatusFrame(ctx, '#DDAA18', 'DAILY BEST PICKS', `${params.title} · ${today}`);

  let y = 410;
  const cardH = 192;
  const gap = 22;

  picks.forEach((m, idx) => {
    ctx.fillStyle = '#151515';
    roundRect(ctx, 86, y, W - 172, cardH, 28);
    ctx.fill();
    ctx.strokeStyle = 'rgba(221,170,24,0.45)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Index badge
    ctx.fillStyle = '#DDAA18';
    roundRect(ctx, 114, y + 26, 46, 46, 14);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#080808';
    ctx.font = '900 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(String(idx + 1), 137, y + 58);

    // League
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(fitText(ctx, m.leagueName.toUpperCase(), W - 400), 178, y + 56);

    // Fixture
    const home = m.home.team.shortName || m.home.team.name;
    const away = m.away.team.shortName || m.away.team.name;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 34px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(fitText(ctx, `${home} vs ${away}`, W - 380), 118, y + 114);

    // Tip
    const tip = (m.prediction?.tip || 'Top Value Pick').replace(/^TIP:\s*/i, '');
    ctx.fillStyle = '#42B874';
    ctx.font = '800 26px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(fitText(ctx, `🎯 ${tip}`, W - 390), 118, y + 160);

    // Odd pill
    if (m.prediction?.odd) {
      ctx.fillStyle = '#FFA81D';
      roundRect(ctx, W - 266, y + 108, 146, 62, 18);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#080808';
      ctx.font = '900 30px "JetBrains Mono", monospace';
      ctx.fillText(`@${m.prediction.odd}`, W - 193, y + 150);
      ctx.textAlign = 'left';
    }

    y += cardH + gap;
  });

  if (picks.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Check back soon for today’s picks', W / 2, 920);
    ctx.textAlign = 'left';
  }

  const origin = getOriginText();
  const pickLines = picks.map((m, idx) => {
    const home = m.home.team.shortName || m.home.team.name;
    const away = m.away.team.shortName || m.away.team.name;
    const tip = (m.prediction?.tip || 'Pick').replace(/^TIP:\s*/i, '');
    return `${idx + 1}. ${boldWa(`${home} vs ${away}`)}\n   🎯 ${boldWa(tip)}${m.prediction?.odd ? `  |  Odd: ${boldWa(m.prediction.odd)}` : ''}`;
  });

  const caption = [
    `⚽ ${boldWa('OVOBRIAN TECH FOOTBALL')}`,
    `🔥 ${boldWa(params.title.toUpperCase())} · ${today}`,
    '━━━━━━━━━━━━━━━━',
    '',
    pickLines.join('\n\n'),
    '',
    '━━━━━━━━━━━━━━━━',
    '_Free picks, live scores & instant goal alerts._',
    origin ? `📲 Open App: ${origin}` : '',
  ]
    .filter((line) => line !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const slug = params.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'picks';
  return {
    canvas,
    filename: `ovobrian-${slug}-status.png`,
    title: `${params.title} — Daily Best Picks`,
    caption,
  };
}

export function generateSingleWinStatusCard(
  match: FootballMatch,
  categoryLabel: string,
): StatusCardBundle {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const won = match.prediction?.outcome === 'won';
  const accent = won ? '#42B874' : '#DDAA18';
  const badge = won ? 'BIG WIN · WOON ✅' : 'FULL-TIME RESULT';
  const home = match.home.team.shortName || match.home.team.name;
  const away = match.away.team.shortName || match.away.team.name;
  const tip = (match.prediction?.tip || '').replace(/^TIP:\s*/i, '').trim();

  drawStatusFrame(ctx, accent, badge, `${categoryLabel} · ${match.leagueName}`);

  // Match block
  ctx.fillStyle = '#151515';
  roundRect(ctx, 90, 500, W - 180, 590, 40);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '700 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('FULL-TIME SCORE', W / 2, 588);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 54px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(fitText(ctx, home.toUpperCase(), W - 260), W / 2, 696);

  ctx.fillStyle = '#080808';
  roundRect(ctx, W / 2 - 190, 742, 380, 148, 28);
  ctx.fill();
  ctx.strokeStyle = '#DDAA18';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#DDAA18';
  ctx.font = '900 94px "JetBrains Mono", monospace';
  ctx.fillText(`${match.home.score} – ${match.away.score}`, W / 2, 848);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 54px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(fitText(ctx, away.toUpperCase(), W - 260), W / 2, 990);

  // Pick card
  ctx.fillStyle = '#1d1d1d';
  roundRect(ctx, 110, 1166, W - 220, 290, 32);
  ctx.fill();
  ctx.strokeStyle = 'rgba(221,170,24,0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '700 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('VERIFIED PREDICTION', W / 2, 1244);

  ctx.fillStyle = won ? '#42B874' : '#DDAA18';
  ctx.font = '900 44px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(fitText(ctx, tip || 'Match Pick', W - 280), W / 2, 1322);

  if (match.prediction?.odd) {
    ctx.fillStyle = '#FFA81D';
    ctx.font = '900 38px "JetBrains Mono", monospace';
    ctx.fillText(`ODD @ ${match.prediction.odd}`, W / 2, 1398);
  }
  ctx.textAlign = 'left';

  const origin = getOriginText();
  const caption = [
    `⚽ ${boldWa('OVOBRIAN TECH FOOTBALL')}`,
    `🏆 ${boldWa(categoryLabel.toUpperCase())} ${won ? '— *WOON!* ✅' : ''}`,
    '━━━━━━━━━━━━━━━━',
    '',
    boldWa(`${home} ${match.home.score}–${match.away.score} ${away} (FT)`),
    tip ? `🎯 Pick: ${boldWa(tip)}${match.prediction?.odd ? `  |  Odd: ${boldWa(match.prediction.odd)}` : ''}` : '',
    `📌 Status: ${won ? '✅ *WOON*' : '❌ *Missed*'}`,
    origin ? `\n📲 Open App: ${origin}` : '',
  ]
    .filter((line) => line !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const safeId = String(match.id || 'win').replace(/[^a-zA-Z0-9_-]/g, '');
  return {
    canvas,
    filename: `ovobrian-win-${safeId}-status.png`,
    title: `${home} ${match.home.score}–${match.away.score} ${away}`,
    caption,
  };
}

export function generateRecapWinStatusCard(params: {
  tierLabel: string;
  matches: FootballMatch[];
  wonCount: number;
  lostCount: number;
  winRate: number;
  avgWinOdd: string;
}): StatusCardBundle {
  const list = params.matches.slice(0, 6);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  drawStatusFrame(ctx, '#42B874', 'BIG WINS RECAP', params.tierLabel);

  // KPI strip
  ctx.fillStyle = '#151515';
  roundRect(ctx, 86, 398, W - 172, 168, 30);
  ctx.fill();
  ctx.strokeStyle = 'rgba(221,170,24,0.5)';
  ctx.lineWidth = 3;
  ctx.stroke();

  const colW = (W - 172) / 3;
  const drawKpi = (label: string, val: string, color: string, i: number) => {
    const cx = 86 + colW * i + colW / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '700 21px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(label, cx, 456);
    ctx.fillStyle = color;
    ctx.font = '900 48px "JetBrains Mono", monospace';
    ctx.fillText(val, cx, 524);
  };
  drawKpi('WOON / MISSED', `${params.wonCount}/${params.lostCount}`, '#42B874', 0);
  drawKpi('WIN RATE', `${params.winRate}%`, '#DDAA18', 1);
  drawKpi('AVG WIN ODD', params.avgWinOdd, '#FFFFFF', 2);
  ctx.textAlign = 'left';

  let y = 602;
  const rowH = 162;
  const gap = 18;
  list.forEach((m) => {
    const isWon = m.prediction?.outcome === 'won';
    ctx.fillStyle = '#141414';
    roundRect(ctx, 86, y, W - 172, rowH, 24);
    ctx.fill();
    ctx.strokeStyle = isWon ? 'rgba(66,184,116,0.5)' : 'rgba(220,38,38,0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const home = m.home.team.shortName || m.home.team.name;
    const away = m.away.team.shortName || m.away.team.name;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 32px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      fitText(ctx, `${home} ${m.home.score}–${m.away.score} ${away}`, W - 400),
      118,
      y + 68,
    );

    const tip = (m.prediction?.tip || '').replace(/^TIP:\s*/i, '');
    ctx.fillStyle = '#DDAA18';
    ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      fitText(ctx, `${tip}${m.prediction?.odd ? ` @${m.prediction.odd}` : ''}`, W - 400),
      118,
      y + 118,
    );

    ctx.fillStyle = isWon ? '#42B874' : '#DC2626';
    roundRect(ctx, W - 266, y + 52, 148, 58, 29);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = isWon ? '#080808' : '#FFFFFF';
    ctx.font = '900 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(isWon ? 'WOON ✓' : 'MISSED', W - 192, y + 90);
    ctx.textAlign = 'left';

    y += rowH + gap;
  });

  const origin = getOriginText();
  const caption = [
    `⚽ ${boldWa('OVOBRIAN TECH FOOTBALL')}`,
    `🏆 ${boldWa(`${params.tierLabel.toUpperCase()} — VERIFIED RECAP`)}`,
    `📊 Record: ${boldWa(`${params.wonCount} WOON / ${params.lostCount} Missed`)} (${boldWa(`${params.winRate}%`)} · Avg Odd ${boldWa(params.avgWinOdd)})`,
    '━━━━━━━━━━━━━━━━',
    origin ? `📲 Open App: ${origin}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const slug = params.tierLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return {
    canvas,
    filename: `ovobrian-${slug}-status-recap.png`,
    title: `${params.tierLabel} — Verified Wins Recap`,
    caption,
  };
}

export async function canvasToPngFile(
  canvas: HTMLCanvasElement,
  filename: string,
): Promise<File | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve(null);
        return;
      }
      try {
        resolve(new File([blob], filename, { type: 'image/png' }));
      } catch {
        resolve(null);
      }
    }, 'image/png');
  });
}

export function downloadCanvasPng(canvas: HTMLCanvasElement, filename: string): void {
  const link = document.createElement('a');
  link.download = filename;
  link.href = canvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function shareStatusCardNative(
  bundle: StatusCardBundle,
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  try {
    const file = await canvasToPngFile(bundle.canvas, bundle.filename);
    if (
      file &&
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({
        title: bundle.title,
        text: bundle.caption,
        files: [file],
      });
      return 'shared';
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') return 'cancelled';
  }

  downloadCanvasPng(bundle.canvas, bundle.filename);
  try {
    await navigator.clipboard.writeText(bundle.caption);
  } catch {
    // Ignore clipboard failure
  }
  return 'downloaded';
}
