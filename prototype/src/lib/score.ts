// score.ts: the MOVE show-up score, ported 1:1 from ../score.js (the tested playground).
// Same constants, same formulas. Only types were added.

export type ScoreEvent = {
  daysAgo: number;
  showedUp: boolean;
  cancelledLate: boolean;
  rating: number | null; // 1-5, null when nobody could rate (no-show, late cancel)
};

export type ScoreSettings = { halfLife: number; reliabilityWeight: number; priorConfidence: number };

// ---- Approach B: Bayesian average ----
export const PRIOR_MEAN = 3.5;
export const PRIOR_CONFIDENCE = 5;

// ---- Approach C: MOVE show-up score ----
export const HALF_LIFE_DAYS = 30;
export const PRIOR_SHOWS = 2;
export const PRIOR_NO_SHOWS = 1;
export const RELIABILITY_WEIGHT = 0.7;

export const ATTENDANCE_SHOWED = 1;
export const ATTENDANCE_LATE_CANCEL = 0.5;
export const ATTENDANCE_NO_SHOW = 0;

export const TRUSTED_MIN = 75;
export const BUILDING_MIN = 50;

export const DEFAULT_SETTINGS: ScoreSettings = {
  halfLife: HALF_LIFE_DAYS,
  reliabilityWeight: RELIABILITY_WEIGHT,
  priorConfidence: PRIOR_CONFIDENCE,
};

const sum = (numbers: number[]) => numbers.reduce((total, n) => total + n, 0);

export function ratingsOf(events: ScoreEvent[]): number[] {
  return events.filter((e) => e.rating !== null).map((e) => e.rating as number);
}

export function bayesianAverage(events: ScoreEvent[], priorConfidence = PRIOR_CONFIDENCE): number {
  const ratings = ratingsOf(events);
  return (priorConfidence * PRIOR_MEAN + sum(ratings)) / (priorConfidence + ratings.length);
}

export function recencyWeight(daysAgo: number, halfLife = HALF_LIFE_DAYS): number {
  return 0.5 ** (daysAgo / halfLife);
}

export function attendanceValue(event: ScoreEvent): number {
  if (event.showedUp) return ATTENDANCE_SHOWED;
  if (event.cancelledLate) return ATTENDANCE_LATE_CANCEL;
  return ATTENDANCE_NO_SHOW;
}

export type TrustLabel = "Trusted" | "Building trust" | "Low show-up";

export function trustLabel(score: number): TrustLabel {
  if (score >= TRUSTED_MIN) return "Trusted";
  if (score >= BUILDING_MIN) return "Building trust";
  return "Low show-up";
}

export function showUpBreakdown(events: ScoreEvent[], settings: ScoreSettings = DEFAULT_SETTINGS) {
  const rows = events.map((event) => {
    const weight = recencyWeight(event.daysAgo, settings.halfLife);
    const attendance = attendanceValue(event);
    return { daysAgo: event.daysAgo, weight, attendance, weighted: weight * attendance };
  });
  const weightedAttendance = sum(rows.map((r) => r.weighted));
  const totalWeight = sum(rows.map((r) => r.weight));
  const reliability = (weightedAttendance + PRIOR_SHOWS) / (totalWeight + PRIOR_SHOWS + PRIOR_NO_SHOWS);
  const bayes = bayesianAverage(events, settings.priorConfidence);
  const ratingPart = (bayes - 1) / 4;
  const ratingWeight = 1 - settings.reliabilityWeight;
  const score = Math.round(100 * (settings.reliabilityWeight * reliability + ratingWeight * ratingPart));
  return { rows, weightedAttendance, totalWeight, reliability, bayes, ratingPart, ratingWeight, score, label: trustLabel(score) };
}

export function showUpScore(events: ScoreEvent[], settings: ScoreSettings = DEFAULT_SETTINGS): number {
  return showUpBreakdown(events, settings).score;
}
