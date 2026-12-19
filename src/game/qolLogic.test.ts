import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IDLE_ONBOARDING_LIMIT,
  computeIdleHintStep,
  createInitialShiftWarningBudgets,
  decidePreSubmitWarning,
  getBellConfirmMessage,
  getShiftWarningBudget,
  getSoftDragWarningMessage,
} from './qolLogic.ts';
import { getOrderById } from './orders.ts';

test('shift warning budgets scale down with shift difficulty (3 -> 2 -> 1)', () => {
  assert.equal(getShiftWarningBudget(1), 3);
  assert.equal(getShiftWarningBudget(2), 2);
  assert.equal(getShiftWarningBudget(3), 1);
  assert.deepEqual(createInitialShiftWarningBudgets(), { 1: 3, 2: 2, 3: 1 });
});

test('pre-submit warning differentiates drag vs bell, enforces max 1 per order and shift budget', () => {
  // Correct serve always grades immediately without consuming budget
  const ok = decidePreSubmitWarning({
    isCorrect: true,
    source: 'drag',
    remainingShiftWarnings: 3,
    alreadyWarnedOrder: false,
  });
  assert.equal(ok.action, 'grade_now');
  assert.equal(ok.nextRemainingShiftWarnings, 3);

  // Wrong drag with budget remaining -> soft_drag_warning and consumes 1 warning
  const firstDragWrong = decidePreSubmitWarning({
    isCorrect: false,
    source: 'drag',
    remainingShiftWarnings: 3,
    alreadyWarnedOrder: false,
  });
  assert.equal(firstDragWrong.action, 'soft_drag_warning');
  assert.equal(firstDragWrong.nextRemainingShiftWarnings, 2);
  assert.equal(firstDragWrong.markOrderWarned, true);

  // Second wrong attempt on the SAME order -> grades immediately (max 1 per question!)
  const secondWrongSameOrder = decidePreSubmitWarning({
    isCorrect: false,
    source: 'drag',
    remainingShiftWarnings: 2,
    alreadyWarnedOrder: true,
  });
  assert.equal(secondWrongSameOrder.action, 'grade_now');
  assert.equal(secondWrongSameOrder.nextRemainingShiftWarnings, 2);

  // Wrong bell press on a fresh order -> bell_confirm_modal
  const firstBellWrong = decidePreSubmitWarning({
    isCorrect: false,
    source: 'bell',
    remainingShiftWarnings: 2,
    alreadyWarnedOrder: false,
  });
  assert.equal(firstBellWrong.action, 'bell_confirm_modal');
  assert.equal(firstBellWrong.nextRemainingShiftWarnings, 1);
  assert.equal(firstBellWrong.markOrderWarned, true);

  // Exhausted shift budget -> grades immediately even on fresh order
  const noBudgetLeft = decidePreSubmitWarning({
    isCorrect: false,
    source: 'bell',
    remainingShiftWarnings: 0,
    alreadyWarnedOrder: false,
  });
  assert.equal(noBudgetLeft.action, 'grade_now');
  assert.equal(noBudgetLeft.nextRemainingShiftWarnings, 0);
});

test('idle hints activate only during first 6 hidden onboarding questions and target exact step', () => {
  const order1 = getOrderById(1);
  const order2 = getOrderById(2);
  const order3 = getOrderById(3);

  // Order 1 initial (cuts=2, plate=0) -> cut_laser
  assert.equal(
    computeIdleHintStep({
      hiddenOnboardingCount: 0,
      order: order1,
      currentBoardCuts: 2,
      plateSliceCount: 0,
      billNum: null,
      billDen: null,
      pitcherHasLiquid: false,
      allJugsPoured: false,
      drainedNum: 0,
    }),
    'cut_laser'
  );

  // Order 1 after cutting to 4 (plate=0) -> pick_slice
  assert.equal(
    computeIdleHintStep({
      hiddenOnboardingCount: 0,
      order: order1,
      currentBoardCuts: 4,
      plateSliceCount: 0,
      billNum: null,
      billDen: null,
      pitcherHasLiquid: false,
      allJugsPoured: false,
      drainedNum: 0,
    }),
    'pick_slice'
  );

  // Order 1 with slices on plate -> drag_plate
  assert.equal(
    computeIdleHintStep({
      hiddenOnboardingCount: 2,
      order: order1,
      currentBoardCuts: 4,
      plateSliceCount: 3,
      billNum: null,
      billDen: null,
      pitcherHasLiquid: false,
      allJugsPoured: false,
      drainedNum: 0,
    }),
    'drag_plate'
  );

  // Order 2 empty bill -> fill_bill; filled bill -> ring_bell
  assert.equal(
    computeIdleHintStep({
      hiddenOnboardingCount: 1,
      order: order2,
      currentBoardCuts: 6,
      plateSliceCount: 5,
      billNum: null,
      billDen: null,
      pitcherHasLiquid: false,
      allJugsPoured: false,
      drainedNum: 0,
    }),
    'fill_bill'
  );
  assert.equal(
    computeIdleHintStep({
      hiddenOnboardingCount: 1,
      order: order2,
      currentBoardCuts: 6,
      plateSliceCount: 5,
      billNum: 5,
      billDen: 6,
      pitcherHasLiquid: false,
      allJugsPoured: false,
      drainedNum: 0,
    }),
    'ring_bell'
  );

  // Order 3 juice unpoured -> pour_jug; poured -> ring_bell
  assert.equal(
    computeIdleHintStep({
      hiddenOnboardingCount: 5,
      order: order3,
      currentBoardCuts: 2,
      plateSliceCount: 0,
      billNum: null,
      billDen: null,
      pitcherHasLiquid: false,
      allJugsPoured: false,
      drainedNum: 0,
    }),
    'pour_jug'
  );

  // Hidden counter at or above limit (6) -> disables idle hints completely
  assert.equal(
    computeIdleHintStep({
      hiddenOnboardingCount: IDLE_ONBOARDING_LIMIT,
      order: order1,
      currentBoardCuts: 2,
      plateSliceCount: 0,
      billNum: null,
      billDen: null,
      pitcherHasLiquid: false,
      allJugsPoured: false,
      drainedNum: 0,
    }),
    'none'
  );
});

test('pre-submit warning messages never leak target fraction answers', () => {
  for (const id of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
    const order = getOrderById(id);
    const dragMsg = getSoftDragWarningMessage(order);
    const bellMsg = getBellConfirmMessage(order);
    const targetStr = `${order.targetFraction.num}/${order.targetFraction.den}`;
    assert.ok(!dragMsg.includes(targetStr), `Drag warning leaked ${targetStr}`);
    assert.ok(!bellMsg.includes(targetStr), `Bell confirm leaked ${targetStr}`);
  }
});
