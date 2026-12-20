import { trainChronologicalSoftmaxModel, type MlTrainingSample } from './mlCalibration.ts';
import type { BacktestBreakdownItem, BacktestCalibrationBin, BacktestPerformanceSummary } from './types.ts';

function getMarketGroup(tip: string): string {
  const t = String(tip || '').toLowerCase();
  if (t.includes('score ') || t.includes('cs ')) return 'Exact Score';
  if (t.includes('half ')) return 'HT / FT';
  if (t.includes('draw &') || t === 'tip: draw') return 'Draws';
  if (t.includes('over ') || t.includes('under ')) return 'Goals Over / Under';
  if (t.includes('both score') || t.includes('btts')) return 'BTTS / Combo';
  if (t.includes('or draw') || t.includes('or away')) return 'Double Chance';
  if (t.includes('home win') || t.includes('away win')) return '1X2 Result';
  return 'Other Markets';
}

function getConfidenceBucket(conf?: number): string {
  if (typeof conf !== 'number') return 'Unrated';
  if (conf >= 72) return 'High confidence (72%+)';
  if (conf >= 55) return 'Moderate confidence (55–71%)';
  return 'Low confidence (<55%)';
}

function estimatePreMatchTipProb(match: any): number {
  const odd = parseFloat(String(match?.prediction?.odd || '1.80'));
  const probs = match?.prediction?.probabilities;
  const tip = String(match?.prediction?.tip || '').toLowerCase();

  if (probs) {
    if (tip === 'tip: home win') return Math.max(0.05, Math.min(0.95, probs.home / 100));
    if (tip === 'tip: away win') return Math.max(0.05, Math.min(0.95, probs.away / 100));
    if (tip === 'tip: draw') return Math.max(0.05, Math.min(0.95, probs.draw / 100));
    if (tip === 'tip: home or draw') return Math.max(0.05, Math.min(0.95, (probs.home + probs.draw) / 100));
    if (tip === 'tip: away or draw') return Math.max(0.05, Math.min(0.95, (probs.away + probs.draw) / 100));
    if (tip === 'tip: over 2.5 goals') return Math.max(0.05, Math.min(0.95, probs.over25 / 100));
    if (tip === 'tip: under 2.5 goals') return Math.max(0.05, Math.min(0.95, 1 - probs.over25 / 100));
    if (tip === 'tip: both teams score' || tip === 'tip: both score') {
      return Math.max(0.05, Math.min(0.95, probs.btts / 100));
    }
  }

  if (Number.isFinite(odd) && odd > 1.02) {
    return Math.max(0.05, Math.min(0.92, (1 / odd) * 0.94));
  }
  const conf = Number(match?.prediction?.confidence ?? 60);
  return Math.max(0.1, Math.min(0.9, conf / 100));
}

export function buildBacktestPerformanceSummary(
  trackedItems: any[],
): BacktestPerformanceSummary {
  const totalTracked = trackedItems.length;
  const settled = trackedItems
    .filter(
      (m) =>
        m?.status?.state === 'post' &&
        (m?.prediction?.outcome === 'won' || m?.prediction?.outcome === 'lost'),
    )
    .sort((a, b) => Date.parse(a.date || '') - Date.parse(b.date || ''));

  const pendingCount = trackedItems.filter((m) => m?.status?.state !== 'post').length;

  let correctPredictions = 0;
  let brierSum = 0;
  let logLossSum = 0;

  const marketAgg = new Map<string, { total: number; correct: number; brierSum: number }>();
  const compAgg = new Map<string, { label: string; total: number; correct: number; brierSum: number }>();
  const confAgg = new Map<string, { total: number; correct: number; brierSum: number }>();

  const binDefs = [
    { label: '0–40%', minPct: 0, maxPct: 40 },
    { label: '40–55%', minPct: 40, maxPct: 55 },
    { label: '55–70%', minPct: 55, maxPct: 70 },
    { label: '70–100%', minPct: 70, maxPct: 100 },
  ];
  const binStats = binDefs.map((b) => ({ ...b, count: 0, sumProbPct: 0, wins: 0 }));

  const mlSamples: MlTrainingSample[] = [];
  let model1X2EvalCount = 0;
  let poisson1X2Correct = 0;
  let poisson1X2Brier = 0;
  let poisson1X2LogLoss = 0;

  for (const m of settled) {
    const won = m.prediction.outcome === 'won';
    if (won) correctPredictions += 1;

    const y = won ? 1 : 0;
    const p = estimatePreMatchTipProb(m);
    const brier = Math.pow(p - y, 2);
    const ll = -(y * Math.log(Math.max(1e-5, p)) + (1 - y) * Math.log(Math.max(1e-5, 1 - p)));
    brierSum += brier;
    logLossSum += ll;

    const pPct = p * 100;
    for (const b of binStats) {
      if (pPct >= b.minPct && (pPct < b.maxPct || (b.maxPct === 100 && pPct <= 100))) {
        b.count += 1;
        b.sumProbPct += pPct;
        if (won) b.wins += 1;
        break;
      }
    }

    const marketKey = getMarketGroup(m.prediction?.tip || '');
    const mEntry = marketAgg.get(marketKey) ?? { total: 0, correct: 0, brierSum: 0 };
    mEntry.total += 1;
    if (won) mEntry.correct += 1;
    mEntry.brierSum += brier;
    marketAgg.set(marketKey, mEntry);

    const compKey = String(m.leagueCode || 'other');
    const compLabel = String(m.leagueName || compKey);
    const cEntry = compAgg.get(compKey) ?? { label: compLabel, total: 0, correct: 0, brierSum: 0 };
    cEntry.total += 1;
    if (won) cEntry.correct += 1;
    cEntry.brierSum += brier;
    compAgg.set(compKey, cEntry);

    const confKey = getConfidenceBucket(m.prediction?.confidence);
    const cfEntry = confAgg.get(confKey) ?? { total: 0, correct: 0, brierSum: 0 };
    cfEntry.total += 1;
    if (won) cfEntry.correct += 1;
    cfEntry.brierSum += brier;
    confAgg.set(confKey, cfEntry);

    const hScore = Number(m?.home?.score);
    const aScore = Number(m?.away?.score);
    const probs = m?.prediction?.probabilities;
    if (
      !Number.isNaN(hScore) &&
      !Number.isNaN(aScore) &&
      probs &&
      typeof probs.home === 'number' &&
      typeof probs.draw === 'number' &&
      typeof probs.away === 'number'
    ) {
      const actualClass: 0 | 1 | 2 = hScore > aScore ? 0 : hScore === aScore ? 1 : 2;
      const ph = Math.max(0.02, probs.home / 100);
      const pd = Math.max(0.02, probs.draw / 100);
      const pa = Math.max(0.02, probs.away / 100);
      const predClass = ph >= pd && ph >= pa ? 0 : pd >= pa ? 1 : 2;

      model1X2EvalCount += 1;
      if (predClass === actualClass) poisson1X2Correct += 1;
      const yVec = [actualClass === 0 ? 1 : 0, actualClass === 1 ? 1 : 0, actualClass === 2 ? 1 : 0];
      poisson1X2Brier += (Math.pow(ph - yVec[0], 2) + Math.pow(pd - yVec[1], 2) + Math.pow(pa - yVec[2], 2)) / 3;
      const actualProb = actualClass === 0 ? ph : actualClass === 1 ? pd : pa;
      poisson1X2LogLoss += -Math.log(Math.max(0.02, actualProb));

      const dateMs = Date.parse(m.date || '');
      if (!Number.isNaN(dateMs)) {
        const xgDiff = Number(m?.prediction?.expectedGoals ?? 2.5) - 2.5;
        mlSamples.push({
          dateMs,
          features: [
            (ph - pa) * 2.0,
            (ph - 0.33) * 1.5,
            (pa - 0.33) * 1.5,
            xgDiff * 0.5,
            1.0,
          ],
          outcomeClass: actualClass,
        });
      }
    }
  }

  const settledCount = settled.length;
  const incorrectPredictions = settledCount - correctPredictions;
  const toBreakdown = (
    entries: Array<[string, { label?: string; total: number; correct: number; brierSum: number }]>,
  ): BacktestBreakdownItem[] =>
    entries
      .map(([key, v]) => ({
        key,
        label: v.label ?? key,
        total: v.total,
        correct: v.correct,
        incorrect: v.total - v.correct,
        accuracyPct: v.total > 0 ? Math.round((v.correct / v.total) * 100) : 0,
        brierScore: v.total > 0 ? Number((v.brierSum / v.total).toFixed(4)) : null,
      }))
      .sort((a, b) => b.total - a.total);

  const calibrationBins: BacktestCalibrationBin[] = binStats.map((b) => ({
    label: b.label,
    minPct: b.minPct,
    maxPct: b.maxPct,
    count: b.count,
    avgPredictedPct: b.count > 0 ? Math.round(b.sumProbPct / b.count) : 0,
    actualWinRatePct: b.count > 0 ? Math.round((b.wins / b.count) * 100) : 0,
  }));

  const mlModel = trainChronologicalSoftmaxModel(mlSamples);

  return {
    totalTracked,
    settledPredictions: settledCount,
    pendingPredictions: pendingCount,
    correctPredictions,
    incorrectPredictions,
    accuracyPct: settledCount > 0 ? Math.round((correctPredictions / settledCount) * 100) : 0,
    brierScore: settledCount > 0 ? Number((brierSum / settledCount).toFixed(4)) : null,
    logLoss: settledCount > 0 ? Number((logLossSum / settledCount).toFixed(4)) : null,
    calibrationBins,
    byMarket: toBreakdown(Array.from(marketAgg.entries())),
    byCompetition: toBreakdown(Array.from(compAgg.entries())),
    byConfidence: toBreakdown(Array.from(confAgg.entries())),
    byModel: [
      {
        model: 'Dixon-Coles Poisson Matrix',
        evaluatedCount: model1X2EvalCount,
        accuracyPct:
          model1X2EvalCount > 0
            ? Math.round((poisson1X2Correct / model1X2EvalCount) * 100)
            : 0,
        brierScore:
          model1X2EvalCount > 0
            ? Number((poisson1X2Brier / model1X2EvalCount).toFixed(4))
            : null,
        logLoss:
          model1X2EvalCount > 0
            ? Number((poisson1X2LogLoss / model1X2EvalCount).toFixed(4))
            : null,
        note:
          model1X2EvalCount > 0
            ? 'Evaluated strictly on pre-kickoff locked 1X2 snapshots.'
            : 'Awaiting completed matches with pre-kickoff probability snapshots.',
      },
      {
        model: 'Multinomial Logistic Regression (Chronological)',
        evaluatedCount: mlModel.valCount,
        accuracyPct: mlModel.validationAccuracyPct ?? 0,
        brierScore: null,
        logLoss: mlModel.validationLogLoss,
        note: mlModel.reason,
      },
      {
        model: 'Calibrated Active Ensemble',
        evaluatedCount: settledCount,
        accuracyPct: settledCount > 0 ? Math.round((correctPredictions / settledCount) * 100) : 0,
        brierScore: settledCount > 0 ? Number((brierSum / settledCount).toFixed(4)) : null,
        logLoss: settledCount > 0 ? Number((logLossSum / settledCount).toFixed(4)) : null,
        note: 'Combines Dixon-Coles Poisson, Chronological Elo, Form, and active ML/xG weights.',
      },
    ],
    mlStatus: {
      trained: mlModel.trained,
      sampleSize: mlModel.sampleSize,
      validationAccuracyPct: mlModel.validationAccuracyPct,
      validationLogLoss: mlModel.validationLogLoss,
      reason: mlModel.reason,
    },
    leakagePreventionNote:
      'All tracked predictions are locked before kickoff using only pre-match standings, schedules, and Elo history; locked tips are never altered post-kickoff to inflate historical accuracy.',
    lastEvaluatedAt: new Date().toISOString(),
  };
}
