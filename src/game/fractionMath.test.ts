import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addFractions,
  calculateStarReward,
  canPourJugIntoPitcher,
  canPourOneUnit,
  canSyncJugToDenominator,
  chunkSlicesIntoPlates,
  computeShiftSummaries,
  createInitialOrderStats,
  equalFractions,
  evaluateJuiceServe,
  evaluatePizzaServe,
  isAssociativeLayersTriggered,
  isAssociativeShortcutTriggered,
  scaleFractionToDenominator,
  simplifyFraction,
  subtractFractions,
  toMixedNumber,
} from './fractionMath';
import { getOrderById, ORDERS } from './orders';
import { buildSliceSvgPath, computeSliceAngles } from './pizzaGeometry';

test('all 9 orders exist across 3 shifts with 3 orders each', () => {
  assert.equal(ORDERS.length, 9);
  assert.equal(ORDERS.filter((o) => o.shift === 1).length, 3);
  assert.equal(ORDERS.filter((o) => o.shift === 2).length, 3);
  assert.equal(ORDERS.filter((o) => o.shift === 3).length, 3);
});

test('fraction simplification, addition, subtraction, and mixed conversion', () => {
  assert.deepEqual(simplifyFraction({ num: 6, den: 8 }), { num: 3, den: 4 });
  assert.deepEqual(addFractions({ num: 1, den: 2 }, { num: 1, den: 4 }), { num: 3, den: 4 });
  assert.deepEqual(subtractFractions({ num: 7, den: 8 }, { num: 1, den: 4 }), { num: 5, den: 8 });
  assert.deepEqual(toMixedNumber({ num: 5, den: 4 }), { whole: 1, rem: { num: 1, den: 4 } });
  assert.deepEqual(scaleFractionToDenominator({ num: 1, den: 2 }, 4), { num: 2, den: 4 });
  assert.equal(scaleFractionToDenominator({ num: 1, den: 3 }, 4), null);
});

test('pizza slice geometry enforces exact 360/N sweep angle for every index i', () => {
  for (const n of [2, 3, 4, 5, 6, 8, 12]) {
    const expectedSweep = 360 / n;
    for (let i = 0; i < n; i++) {
      const spec = computeSliceAngles(i, n);
      assert.ok(Math.abs(spec.sweepDeg - expectedSweep) < 1e-9);
      assert.ok(Math.abs(spec.startDeg - i * expectedSweep) < 1e-9);
      assert.ok(Math.abs(spec.endDeg - (i + 1) * expectedSweep) < 1e-9);
    }
  }
  // If 4-slice pizza has slices 0,1,2 taken, remaining slice 3 stays strictly at 270°..360° (exact 90°!)
  const remainingSlice = computeSliceAngles(3, 4);
  assert.equal(remainingSlice.startDeg, 270);
  assert.equal(remainingSlice.endDeg, 360);
  assert.equal(remainingSlice.sweepDeg, 90);
  assert.ok(buildSliceSvgPath(100, 100, 80, 3, 4).includes('A 80 80 0 0 1'));
});

test('Order 1 (cut into 4, pick 3) and Order 2 (read-write 5/6 bill) evaluate strictly', () => {
  const order1 = getOrderById(1);
  const ok = evaluatePizzaServe(
    order1,
    [
      { num: 1, den: 4 },
      { num: 1, den: 4 },
      { num: 1, den: 4 },
    ],
    undefined,
    undefined,
    4
  );
  assert.equal(ok.isCorrect, true);
  assert.equal(ok.reason, 'exact');

  // Cutting into 8 and picking 6 slices does NOT match "cut into 4 equal parts" on Order 1
  const wrongCuts = evaluatePizzaServe(
    order1,
    Array.from({ length: 6 }, () => ({ num: 1, den: 8 })),
    undefined,
    undefined,
    8
  );
  assert.equal(wrongCuts.isCorrect, false);
  assert.equal(wrongCuts.reason, 'wrong_cuts');

  const low = evaluatePizzaServe(order1, [{ num: 1, den: 4 }, { num: 1, den: 4 }], undefined, undefined, 4);
  assert.equal(low.isCorrect, false);
  assert.equal(low.reason, 'too_little');

  // Order 2: Read-write bill expects exactly 5 on top and 6 on bottom
  const order2 = getOrderById(2);
  assert.equal(evaluatePizzaServe(order2, [], undefined, { num: 5, den: 6 }).isCorrect, true);
  assert.equal(evaluatePizzaServe(order2, [], undefined, { num: 6, den: 5 }).isCorrect, false);
  assert.equal(evaluatePizzaServe(order2, [], undefined, { num: 5, den: null }).isCorrect, false);
});

test('Order 5 unlike denominators require sync ring before pouring', () => {
  // Pitcher already has 1/2 (grid den = 2), trying to pour 1/4 (den = 4) -> blocked!
  assert.equal(canPourJugIntoPitcher({ num: 1, den: 2 }, 2, 4), false);
  // After syncing 1/2 to 2/4 (grid den = 4), pouring 1/4 (den = 4) -> allowed!
  assert.equal(canPourJugIntoPitcher({ num: 2, den: 4 }, 4, 4), true);

  const order5 = getOrderById(5);
  const sum = addFractions({ num: 2, den: 4 }, { num: 1, den: 4 });
  assert.equal(evaluateJuiceServe(order5, sum).isCorrect, true);
});

test('Order 6 subtraction (7/8 - 1/4 = 5/8) checks both drained cup and remaining pitcher', () => {
  const order6 = getOrderById(6);
  const pass = evaluateJuiceServe(order6, { num: 5, den: 8 }, { num: 2, den: 8 });
  assert.equal(pass.isCorrect, true);

  const tooLittle = evaluateJuiceServe(order6, { num: 6, den: 8 }, { num: 1, den: 8 });
  assert.equal(tooLittle.isCorrect, false);
  assert.equal(tooLittle.reason, 'too_little');
});

test('Order 7 (5 : 4 = 5/4) accepts 5 quarter slices or 1 whole + 1 quarter', () => {
  const order7 = getOrderById(7);
  const fiveQuarters = evaluatePizzaServe(
    order7,
    Array.from({ length: 5 }, () => ({ num: 1, den: 4 }))
  );
  assert.equal(fiveQuarters.isCorrect, true);

  const wholePlusQuarter = evaluatePizzaServe(order7, [
    { num: 1, den: 1 },
    { num: 1, den: 4 },
  ]);
  assert.equal(wholePlusQuarter.isCorrect, true);
});

test('Order 8 associative shortcut triggers when pouring 1/4 and 3/4 first and unlocks seamless 5/6 pour', () => {
  assert.equal(isAssociativeShortcutTriggered(['cam-1-4', 'dau-3-4']), true);
  assert.equal(isAssociativeShortcutTriggered(['dau-3-4', 'cam-1-4']), true);
  assert.equal(isAssociativeShortcutTriggered(['cam-1-4', 'nho-5-6']), false);

  // When pitcher reaches exact integer 1 (4/4), pouring 5/6 (den=6) is allowed seamlessly!
  assert.equal(canPourJugIntoPitcher({ num: 4, den: 4 }, 4, 6), true);

  const order8 = getOrderById(8);
  const total = addFractions(
    addFractions({ num: 1, den: 4 }, { num: 3, den: 4 }),
    { num: 5, den: 6 }
  );
  assert.equal(equalFractions(total, { num: 11, den: 6 }), true);
  assert.equal(evaluateJuiceServe(order8, total).isCorrect, true);
});

test('Order 9 multi-step accepts BOTH 8-slice strategy and mixed 4-slice + 8-slice strategy', () => {
  const order9 = getOrderById(9);
  // Strategy A: Cut Pizza 1 into 4 (3/4 dine-in, 1/4 left) and Pizza 2 into 8 (5/8 takeout, 3/8 left)
  // Remaining = 1/4 + 3/8 = 5/8!
  const mixedRes = evaluatePizzaServe(order9, [], {
    dineIn: [{ num: 1, den: 4 }, { num: 1, den: 4 }, { num: 1, den: 4 }],
    takeout: Array.from({ length: 5 }, () => ({ num: 1, den: 8 })),
    remaining: [
      { num: 1, den: 4 },
      { num: 1, den: 8 },
      { num: 1, den: 8 },
      { num: 1, den: 8 },
    ],
  });
  assert.equal(mixedRes.isCorrect, true);

  // Strategy B: Incomplete takeout tray fails with incomplete_trays
  const incomplete = evaluatePizzaServe(order9, [], {
    dineIn: [{ num: 3, den: 4 }],
    takeout: [{ num: 4, den: 8 }],
    remaining: [{ num: 5, den: 8 }],
  });
  assert.equal(incomplete.isCorrect, false);
  assert.equal(incomplete.reason, 'incomplete_trays');
});

test('Fever Mode doubles base stars and Teacher Corner shift summaries compute accurately', () => {
  const normal = calculateStarReward(1, false, 0);
  const fever = calculateStarReward(3, true, 30);
  assert.equal(normal.total, 10);
  assert.equal(fever.feverMultiplier, 2);
  assert.equal(fever.total, (10 + 4) * 2 + 30);

  const stats = createInitialOrderStats();
  stats[1].completed = true;
  stats[1].firstTryCorrect = true;
  stats[2].completed = true;
  stats[2].firstTryCorrect = false;
  stats[2].robotHintsUsed = 1;

  const summaries = computeShiftSummaries(stats);
  assert.equal(summaries[0].completedOrders, 2);
  assert.equal(summaries[0].firstTryRate, 50);
  assert.equal(summaries[0].robotHintsUsed, 1);
  assert.equal(summaries[1].completedOrders, 0);
});

test('chunkSlicesIntoPlates expands dynamically past 1 whole pizza and collapses back to 1 plate', () => {
  assert.deepEqual(chunkSlicesIntoPlates([], 4), [[]]);
  assert.deepEqual(chunkSlicesIntoPlates(['a', 'b', 'c', 'd'], 4), [['a', 'b', 'c', 'd']]);
  assert.deepEqual(chunkSlicesIntoPlates(['a', 'b', 'c', 'd', 'e'], 4), [
    ['a', 'b', 'c', 'd'],
    ['e'],
  ]);
  assert.deepEqual(chunkSlicesIntoPlates([1, 2, 3, 4, 5, 6, 7, 8, 9], 4), [
    [1, 2, 3, 4],
    [5, 6, 7, 8],
    [9],
  ]);
});

test('full-jug 1/N pouring validates remaining liquid, denominator match, overflow, and sync rescaling', () => {
  // Full 2/2 jug pouring 1/2 into empty pitcher (cap 1) -> ok
  assert.deepEqual(
    canPourOneUnit({ num: 2, den: 2 }, 2, { num: 0, den: 1 }, null, 1),
    { ok: true }
  );
  // Empty jug -> blocked
  assert.deepEqual(
    canPourOneUnit({ num: 0, den: 5 }, 5, { num: 1, den: 5 }, 5, 1),
    { ok: false, reason: 'empty' }
  );
  // Mismatched tick grid -> blocked
  assert.deepEqual(
    canPourOneUnit({ num: 4, den: 4 }, 4, { num: 1, den: 2 }, 2, 1),
    { ok: false, reason: 'mismatch' }
  );
  // Overflow above capacity 1 -> blocked
  assert.deepEqual(
    canPourOneUnit({ num: 3, den: 4 }, 4, { num: 4, den: 4 }, 4, 1),
    { ok: false, reason: 'overflow' }
  );
  // Sync rescaling checks
  assert.equal(canSyncJugToDenominator({ num: 1, den: 2 }, 4), true);
  assert.equal(canSyncJugToDenominator({ num: 3, den: 4 }, 2), false);
  assert.equal(canSyncJugToDenominator({ num: 3, den: 4 }, 8), true);
});

test('flavor-aware juice evaluation rejects wrong flavor composition even when total matches', () => {
  const order3 = getOrderById(3); // Needs 1/5 Cam + 2/5 Dâu = 3/5
  // 3/5 all Cam -> rejected with wrong_flavor!
  const wrongFlavor = evaluateJuiceServe(order3, { num: 3, den: 5 }, undefined, {
    'cam-1-5': { num: 3, den: 5 },
    'dau-2-5': { num: 0, den: 5 },
  });
  assert.equal(wrongFlavor.isCorrect, false);
  assert.equal(wrongFlavor.reason, 'wrong_flavor');

  // Exact 1/5 Cam + 2/5 Dâu -> accepted!
  const exactFlavor = evaluateJuiceServe(order3, { num: 3, den: 5 }, undefined, {
    'cam-1-5': { num: 1, den: 5 },
    'dau-2-5': { num: 2, den: 5 },
  });
  assert.equal(exactFlavor.isCorrect, true);
  assert.equal(exactFlavor.reason, 'exact');

  // Order 8 layer-based associative bonus: 1/4 Cam + 3/4 Dâu before Nho
  assert.equal(
    isAssociativeLayersTriggered([
      { jugId: 'cam-1-4', fraction: { num: 1, den: 4 } },
      { jugId: 'dau-3-4', fraction: { num: 1, den: 4 } },
      { jugId: 'dau-3-4', fraction: { num: 1, den: 4 } },
      { jugId: 'dau-3-4', fraction: { num: 1, den: 4 } },
    ]),
    true
  );
  assert.equal(
    isAssociativeLayersTriggered([
      { jugId: 'cam-1-4', fraction: { num: 1, den: 4 } },
      { jugId: 'nho-5-6', fraction: { num: 1, den: 6 } },
    ]),
    false
  );
});
