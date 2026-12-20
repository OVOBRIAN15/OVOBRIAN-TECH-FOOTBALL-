import type { LogisticRegressionAssessment } from './types.ts';

export interface MlTrainingSample {
  dateMs: number;
  /** Feature vector computed strictly pre-kickoff: [eloDiffNorm, formDiffNorm, attackDiffNorm, defenseDiffNorm, bias] */
  features: [number, number, number, number, number];
  /** 0 = Home Win, 1 = Draw, 2 = Away Win */
  outcomeClass: 0 | 1 | 2;
}

export interface TrainedSoftmaxModel {
  trained: boolean;
  sampleSize: number;
  trainCount: number;
  valCount: number;
  validationAccuracyPct: number | null;
  validationLogLoss: number | null;
  weights: [number[], number[], number[]];
  reason: string;
}

function softmax(logits: [number, number, number]): [number, number, number] {
  const maxL = Math.max(logits[0], logits[1], logits[2]);
  const e0 = Math.exp(logits[0] - maxL);
  const e1 = Math.exp(logits[1] - maxL);
  const e2 = Math.exp(logits[2] - maxL);
  const sum = e0 + e1 + e2;
  return [e0 / sum, e1 / sum, e2 / sum];
}

function dot(w: number[], x: number[]): number {
  let s = 0;
  for (let i = 0; i < w.length; i += 1) {
    s += w[i] * x[i];
  }
  return s;
}

/**
 * Trains a genuine 3-class Multinomial Logistic Regression with L2 regularization
 * using a strict chronological 70% train / 30% validation split to eliminate future leakage.
 */
export function trainChronologicalSoftmaxModel(
  samples: MlTrainingSample[],
): TrainedSoftmaxModel {
  const sorted = [...samples].sort((a, b) => a.dateMs - b.dateMs);
  const n = sorted.length;

  if (n < 30) {
    return {
      trained: false,
      sampleSize: n,
      trainCount: 0,
      valCount: 0,
      validationAccuracyPct: null,
      validationLogLoss: null,
      weights: [
        [0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0],
      ],
      reason: `Insufficient chronological historical training matches (${n}/30 minimum pre-match rows).`,
    };
  }

  const splitIdx = Math.floor(n * 0.7);
  const trainSet = sorted.slice(0, splitIdx);
  const valSet = sorted.slice(splitIdx);

  const numFeatures = 5;
  const W: [number[], number[], number[]] = [
    new Array(numFeatures).fill(0),
    new Array(numFeatures).fill(0),
    new Array(numFeatures).fill(0),
  ];

  const lr = 0.08;
  const l2 = 0.015;
  const epochs = 260;

  for (let epoch = 0; epoch < epochs; epoch += 1) {
    const grad: [number[], number[], number[]] = [
      new Array(numFeatures).fill(0),
      new Array(numFeatures).fill(0),
      new Array(numFeatures).fill(0),
    ];

    for (const s of trainSet) {
      const logits: [number, number, number] = [
        dot(W[0], s.features),
        dot(W[1], s.features),
        dot(W[2], s.features),
      ];
      const probs = softmax(logits);
      for (let c = 0; c < 3; c += 1) {
        const y = s.outcomeClass === c ? 1 : 0;
        const err = probs[c] - y;
        for (let j = 0; j < numFeatures; j += 1) {
          grad[c][j] += err * s.features[j];
        }
      }
    }

    const invN = 1 / trainSet.length;
    for (let c = 0; c < 3; c += 1) {
      for (let j = 0; j < numFeatures; j += 1) {
        // Do not L2-penalize intercept bias term (index 4)
        const reg = j < 4 ? l2 * W[c][j] : 0;
        W[c][j] -= lr * (grad[c][j] * invN + reg);
      }
    }
  }

  // Evaluate out-of-sample on the strictly newer chronological validation slice
  let correct = 0;
  let totalLoss = 0;
  for (const s of valSet) {
    const probs = softmax([
      dot(W[0], s.features),
      dot(W[1], s.features),
      dot(W[2], s.features),
    ]);
    const predictedClass =
      probs[0] >= probs[1] && probs[0] >= probs[2]
        ? 0
        : probs[1] >= probs[2]
          ? 1
          : 2;
    if (predictedClass === s.outcomeClass) correct += 1;
    totalLoss += -Math.log(Math.max(1e-6, probs[s.outcomeClass]));
  }

  const valAcc = Number(((correct / valSet.length) * 100).toFixed(1));
  const valLogLoss = Number((totalLoss / valSet.length).toFixed(4));

  return {
    trained: true,
    sampleSize: n,
    trainCount: trainSet.length,
    valCount: valSet.length,
    validationAccuracyPct: valAcc,
    validationLogLoss: valLogLoss,
    weights: W,
    reason: `Chronologically trained on ${trainSet.length} matches and validated on ${valSet.length} held-out future matches (Log Loss: ${valLogLoss}).`,
  };
}

export function predictWithSoftmaxModel(
  model: TrainedSoftmaxModel,
  features: [number, number, number, number, number],
): LogisticRegressionAssessment {
  if (!model.trained) {
    return {
      trained: false,
      sampleSize: model.sampleSize,
      validationAccuracyPct: null,
      validationLogLoss: null,
      pHome: null,
      pDraw: null,
      pAway: null,
      reason: model.reason,
    };
  }

  const probs = softmax([
    dot(model.weights[0], features),
    dot(model.weights[1], features),
    dot(model.weights[2], features),
  ]);

  return {
    trained: true,
    sampleSize: model.sampleSize,
    validationAccuracyPct: model.validationAccuracyPct,
    validationLogLoss: model.validationLogLoss,
    pHome: probs[0],
    pDraw: probs[1],
    pAway: probs[2],
    reason: model.reason,
  };
}
