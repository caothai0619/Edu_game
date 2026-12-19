import type {
  Fraction,
  OrderAttemptStats,
  OrderSpec,
  ShiftNumber,
  ShiftSummaryStats,
} from './types';
import { ORDERS, SHIFT_INFO } from './orders';

export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function lcm(a: number, b: number): number {
  const x = Math.abs(Math.round(a));
  const y = Math.abs(Math.round(b));
  if (x === 0 || y === 0) return 0;
  return (x / gcd(x, y)) * y;
}

export function simplifyFraction(f: Fraction): Fraction {
  if (f.den === 0) return { num: 0, den: 1 };
  if (f.num === 0) return { num: 0, den: 1 };
  const sign = f.den < 0 ? -1 : 1;
  const num = f.num * sign;
  const den = Math.abs(f.den);
  const d = gcd(num, den);
  return { num: num / d, den: den / d };
}

export function addFractions(a: Fraction, b: Fraction): Fraction {
  if (a.num === 0) return simplifyFraction(b);
  if (b.num === 0) return simplifyFraction(a);
  const den = lcm(a.den, b.den);
  const num = a.num * (den / a.den) + b.num * (den / b.den);
  return simplifyFraction({ num, den });
}

export function subtractFractions(a: Fraction, b: Fraction): Fraction {
  const den = lcm(a.den, b.den);
  const num = a.num * (den / a.den) - b.num * (den / b.den);
  return simplifyFraction({ num, den });
}

export function sumFractions(items: Fraction[]): Fraction {
  return items.reduce<Fraction>((acc, item) => addFractions(acc, item), { num: 0, den: 1 });
}

export function equalFractions(a: Fraction, b: Fraction): boolean {
  return a.num * b.den === b.num * a.den;
}

export function compareFractions(a: Fraction, b: Fraction): -1 | 0 | 1 {
  const diff = a.num * b.den - b.num * a.den;
  if (diff < 0) return -1;
  if (diff > 0) return 1;
  return 0;
}

export function scaleFractionToDenominator(f: Fraction, targetDen: number): Fraction | null {
  const simple = simplifyFraction(f);
  if (targetDen % simple.den !== 0) return null;
  const factor = targetDen / simple.den;
  return { num: simple.num * factor, den: targetDen };
}

export function toMixedNumber(f: Fraction): { whole: number; rem: Fraction } {
  const simple = simplifyFraction(f);
  if (simple.num <= 0) return { whole: 0, rem: { num: 0, den: 1 } };
  const whole = Math.floor(simple.num / simple.den);
  const remNum = simple.num % simple.den;
  return {
    whole,
    rem: remNum === 0 ? { num: 0, den: 1 } : { num: remNum, den: simple.den },
  };
}

export interface ServeEvaluation {
  isCorrect: boolean;
  served: Fraction;
  target: Fraction;
  /** Positive means too much (dư), negative means too little (thiếu), 0 means exact */
  diff: Fraction;
  comparison: -1 | 0 | 1;
  /** Detailed feedback code for visual thought bubble */
  reason:
    | 'exact'
    | 'too_little'
    | 'too_much'
    | 'incomplete_trays'
    | 'wrong_drain'
    | 'wrong_bill'
    | 'wrong_cuts'
    | 'wrong_flavor';
}

/**
 * Splits plate slices into dynamically expanding circular plates of `slicesPerPlate` slices each.
 * Always returns at least 1 plate (empty array when 0 slices) and shrinks automatically when slices return.
 */
export function chunkSlicesIntoPlates<T>(slices: T[], slicesPerPlate: number): T[][] {
  const perPlate = Math.max(1, Math.floor(slicesPerPlate));
  if (slices.length === 0) return [[]];
  const plates: T[][] = [];
  for (let i = 0; i < slices.length; i += perPlate) {
    plates.push(slices.slice(i, i + perPlate));
  }
  return plates;
}

export function evaluatePizzaServe(
  order: OrderSpec,
  plateSlices: Fraction[],
  multiTrays?: {
    dineIn: Fraction[];
    takeout: Fraction[];
    remaining: Fraction[];
  },
  billAnswer?: {
    num: number | null;
    den: number | null;
  },
  currentBoardCuts?: number
): ServeEvaluation {
  // Order 2: Student reads 5 slices out of 6 equal parts and fills numerator/denominator bill
  if (order.pizzaMechanic === 'read_write_fraction') {
    const num = billAnswer?.num ?? null;
    const den = billAnswer?.den ?? null;
    const target = order.targetFraction;
    const isExact = num === target.num && den === target.den;
    const served: Fraction = { num: num ?? 0, den: den && den > 0 ? den : 1 };

    return {
      isCorrect: isExact,
      served,
      target,
      diff: isExact ? { num: 0, den: 1 } : subtractFractions(served, target),
      comparison: isExact ? 0 : compareFractions(served, target),
      reason: isExact ? 'exact' : 'wrong_bill',
    };
  }

  // Order 1 (Shift 1 conceptual): Must specifically cut into 4 equal parts and pick 3 slices
  if (order.id === 1 && order.pizzaMechanic === 'single_cut' && typeof currentBoardCuts === 'number') {
    const target = order.targetFraction;
    const cutsExact = currentBoardCuts === target.den;
    const slicesExact = plateSlices.length === target.num && plateSlices.every((s) => s.den === target.den);
    const served = sumFractions(plateSlices);
    if (cutsExact && slicesExact) {
      return {
        isCorrect: true,
        served,
        target,
        diff: { num: 0, den: 1 },
        comparison: 0,
        reason: 'exact',
      };
    }
    const cmp = compareFractions(served, target);
    return {
      isCorrect: false,
      served,
      target,
      diff: subtractFractions(served, target),
      comparison: cmp,
      reason: !cutsExact ? 'wrong_cuts' : cmp < 0 ? 'too_little' : 'too_much',
    };
  }

  if (order.pizzaMechanic === 'multi_step_left' && multiTrays) {
    const dineInSum = sumFractions(multiTrays.dineIn);
    const takeoutSum = sumFractions(multiTrays.takeout);
    const remainingSum = sumFractions(multiTrays.remaining);
    const targetDineIn = order.dineInTarget ?? { num: 3, den: 4 };
    const targetTakeout = order.takeoutTarget ?? { num: 5, den: 8 };
    const targetRem = order.targetFraction;

    const dineOk = equalFractions(dineInSum, targetDineIn);
    const takeOk = equalFractions(takeoutSum, targetTakeout);
    const remOk = equalFractions(remainingSum, targetRem);

    if (dineOk && takeOk && remOk) {
      return {
        isCorrect: true,
        served: remainingSum,
        target: targetRem,
        diff: { num: 0, den: 1 },
        comparison: 0,
        reason: 'exact',
      };
    }

    const cmp = compareFractions(remainingSum, targetRem);
    const diff = subtractFractions(remainingSum, targetRem);
    return {
      isCorrect: false,
      served: remainingSum,
      target: targetRem,
      diff,
      comparison: cmp,
      reason: !dineOk || !takeOk ? 'incomplete_trays' : cmp < 0 ? 'too_little' : 'too_much',
    };
  }

  const served = sumFractions(plateSlices);
  const target = order.targetFraction;
  const cmp = compareFractions(served, target);
  const diff = subtractFractions(served, target);

  return {
    isCorrect: cmp === 0,
    served,
    target,
    diff,
    comparison: cmp,
    reason: cmp === 0 ? 'exact' : cmp < 0 ? 'too_little' : 'too_much',
  };
}

/**
 * Checks whether a jug with `jugDen` ticks can pour into a pitcher
 * whose current tick grid is `pitcherDen` (or empty: `pitcherNum === 0`).
 * Special associative rule: if the pitcher is currently an EXACT whole integer
 * (e.g., 4/4 = 1 whole liter after combining 1/4 + 3/4 in Order 8!),
 * any new jug can pour cleanly into the second whole unit (auto-snapping the grid!).
 */
export function canPourJugIntoPitcher(
  pitcherAmount: Fraction,
  pitcherGridDen: number | null,
  jugDen: number
): boolean {
  if (pitcherAmount.num === 0 || pitcherGridDen === null) {
    return true;
  }
  // Exact whole number (e.g., 1 whole liter = 4/4) smoothly transitions to the next jug's ticks!
  if (pitcherAmount.num % pitcherAmount.den === 0) {
    return true;
  }
  return pitcherGridDen === jugDen;
}

/**
 * Checks if a jug with `remaining` liquid can be rescaled cleanly to `targetDen` ticks
 * without losing fractional precision (e.g. 1/2 -> 2/4 is valid, 3/4 -> ?/2 is invalid).
 */
export function canSyncJugToDenominator(remaining: Fraction, targetDen: number): boolean {
  if (remaining.num === 0) return true;
  return scaleFractionToDenominator(remaining, targetDen) !== null;
}

/**
 * Validates pouring a single 1/jugDen unit from a full-start jug into the mixing pitcher.
 */
export function canPourOneUnit(
  jugRemaining: Fraction,
  jugDen: number,
  pitcherAmount: Fraction,
  pitcherGridDen: number | null,
  pitcherCapacity: number
): { ok: true } | { ok: false; reason: 'empty' | 'mismatch' | 'overflow' } {
  const unit: Fraction = { num: 1, den: jugDen };
  if (compareFractions(jugRemaining, unit) < 0) {
    return { ok: false, reason: 'empty' };
  }
  if (!canPourJugIntoPitcher(pitcherAmount, pitcherGridDen, jugDen)) {
    return { ok: false, reason: 'mismatch' };
  }
  const nextTotal = addFractions(pitcherAmount, unit);
  if (compareFractions(nextTotal, { num: pitcherCapacity, den: 1 }) > 0) {
    return { ok: false, reason: 'overflow' };
  }
  return { ok: true };
}

/**
 * Legacy helper: Detects the Order 8 associative shortcut by jug ID list.
 */
export function isAssociativeShortcutTriggered(pouredJugIds: string[]): boolean {
  if (pouredJugIds.length !== 2) return false;
  const set = new Set(pouredJugIds);
  return set.has('cam-1-4') && set.has('dau-3-4');
}

/**
 * Layer-based Order 8 associative shortcut detection for 1/N pouring:
 * Triggers as soon as the student pours exact 1/4 Cam + 3/4 Dâu (= 1 whole liter)
 * before pouring any Nho (5/6).
 */
export function isAssociativeLayersTriggered(
  layers: Array<{ jugId: string; fraction: Fraction }>
): boolean {
  if (layers.length === 0) return false;
  let camSum: Fraction = { num: 0, den: 1 };
  let dauSum: Fraction = { num: 0, den: 1 };
  for (const l of layers) {
    if (l.jugId === 'cam-1-4') {
      camSum = addFractions(camSum, l.fraction);
    } else if (l.jugId === 'dau-3-4') {
      dauSum = addFractions(dauSum, l.fraction);
    } else {
      return false;
    }
  }
  return equalFractions(camSum, { num: 1, den: 4 }) && equalFractions(dauSum, { num: 3, den: 4 });
}

export function evaluateJuiceServe(
  order: OrderSpec,
  pitcherAmount: Fraction,
  drainedAmount?: Fraction,
  flavorTotals?: Record<string, Fraction>
): ServeEvaluation {
  if (order.juiceMechanic === 'subtract_drain') {
    const targetLeft = order.targetFraction; // 5/8
    const targetDrain = order.drainTargetFraction ?? { num: 1, den: 4 }; // 2/8
    const drained = drainedAmount ?? { num: 0, den: 1 };

    const leftOk = equalFractions(pitcherAmount, targetLeft);
    const drainOk = equalFractions(drained, targetDrain);

    if (leftOk && drainOk) {
      return {
        isCorrect: true,
        served: drained,
        target: targetDrain,
        diff: { num: 0, den: 1 },
        comparison: 0,
        reason: 'exact',
      };
    }

    const cmp = compareFractions(drained, targetDrain);
    return {
      isCorrect: false,
      served: drained,
      target: targetDrain,
      diff: subtractFractions(drained, targetDrain),
      comparison: cmp,
      reason: cmp < 0 ? 'too_little' : cmp > 0 ? 'too_much' : 'wrong_drain',
    };
  }

  const target = order.targetFraction;
  const cmp = compareFractions(pitcherAmount, target);

  if (flavorTotals && order.jugs && order.jugs.length > 0) {
    const allFlavorsMatch = order.jugs.every((jug) => {
      const poured = flavorTotals[jug.id] ?? { num: 0, den: 1 };
      return equalFractions(poured, jug.initialFraction);
    });
    if (!allFlavorsMatch) {
      return {
        isCorrect: false,
        served: pitcherAmount,
        target,
        diff: subtractFractions(pitcherAmount, target),
        comparison: cmp,
        reason: cmp === 0 ? 'wrong_flavor' : cmp < 0 ? 'too_little' : 'too_much',
      };
    }
  }

  return {
    isCorrect: cmp === 0,
    served: pitcherAmount,
    target,
    diff: subtractFractions(pitcherAmount, target),
    comparison: cmp,
    reason: cmp === 0 ? 'exact' : cmp < 0 ? 'too_little' : 'too_much',
  };
}

export function calculateStarReward(
  comboAfterSuccess: number,
  feverActive: boolean,
  bonusStars = 0
): { total: number; base: number; feverMultiplier: number } {
  const base = 10 + Math.min(comboAfterSuccess - 1, 5) * 2;
  const feverMultiplier = feverActive ? 2 : 1;
  return {
    base,
    feverMultiplier,
    total: base * feverMultiplier + bonusStars,
  };
}

export function createInitialOrderStats(): Record<number, OrderAttemptStats> {
  const stats: Record<number, OrderAttemptStats> = {};
  for (const order of ORDERS) {
    stats[order.id] = {
      orderId: order.id,
      shift: order.shift,
      completed: false,
      attemptsCount: 0,
      wrongCount: 0,
      firstTryCorrect: false,
      robotHintsUsed: 0,
      associativeBonusEarned: false,
      starsEarned: 0,
    };
  }
  return stats;
}

export function computeShiftSummaries(
  orderStats: Record<number, OrderAttemptStats>
): ShiftSummaryStats[] {
  const shifts: ShiftNumber[] = [1, 2, 3];
  return shifts.map((shift) => {
    const shiftOrders = ORDERS.filter((o) => o.shift === shift);
    const records = shiftOrders.map((o) => orderStats[o.id]).filter(Boolean);
    const completedOrders = records.filter((r) => r.completed).length;
    const firstTryCount = records.filter((r) => r.completed && r.firstTryCorrect).length;
    const robotHintsUsed = records.reduce((sum, r) => sum + r.robotHintsUsed, 0);
    const firstTryRate =
      completedOrders > 0 ? Math.round((firstTryCount / completedOrders) * 100) : 0;

    return {
      shift,
      shiftName: SHIFT_INFO[shift].name,
      cognitiveLevel: SHIFT_INFO[shift].cognitiveLevel,
      totalOrders: shiftOrders.length,
      completedOrders,
      firstTryCount,
      firstTryRate,
      robotHintsUsed,
    };
  });
}
