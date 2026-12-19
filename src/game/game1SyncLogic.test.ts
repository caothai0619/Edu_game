import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOrderCompletionUpsertPayload,
  getLevelTierForOrder,
  getStartOrderIdFromAssignedLevel,
  hydrateGame1ProgressFromRows,
  mapAiChatLogRowToEntry,
  resolveInitialOrderId,
  sumTotalStarsFromProgressRows,
  type GameProgressRow,
} from './game1SyncLogic';

test('getLevelTierForOrder maps orders 1-3, 4-6, 7-9 to exact Supabase level_tier values', () => {
  assert.equal(getLevelTierForOrder(1), 'nhan_biet');
  assert.equal(getLevelTierForOrder(3), 'nhan_biet');
  assert.equal(getLevelTierForOrder(4), 'thong_hieu');
  assert.equal(getLevelTierForOrder(6), 'thong_hieu');
  assert.equal(getLevelTierForOrder(7), 'van_dung');
  assert.equal(getLevelTierForOrder(9), 'van_dung');
});

test('getStartOrderIdFromAssignedLevel maps level 1->1, 2->4, 3->7 with safe default 1', () => {
  assert.equal(getStartOrderIdFromAssignedLevel(1), 1);
  assert.equal(getStartOrderIdFromAssignedLevel(2), 4);
  assert.equal(getStartOrderIdFromAssignedLevel(3), 7);
  assert.equal(getStartOrderIdFromAssignedLevel(undefined), 1);
  assert.equal(getStartOrderIdFromAssignedLevel(null), 1);
});

test('resolveInitialOrderId picks first uncompleted order from assigned start level or Order 9 if all done', () => {
  // Fresh student with default start level 1 -> Order 1
  assert.equal(resolveInitialOrderId(1, []), 1);

  // Teacher assigned level 2 (Shift 2 -> Order 4), fresh student -> Order 4
  assert.equal(resolveInitialOrderId(2, []), 4);

  // Teacher assigned level 2, Orders 4 and 5 done -> Order 6
  const rows: GameProgressRow[] = [
    {
      student_id: 's1',
      game_id: 'game1',
      order_id: 4,
      level_tier: 'thong_hieu',
      completed: true,
      first_try_correct: true,
      wrong_attempts: 0,
      stars_earned: 10,
      updated_at: '2026-01-01T00:00:00Z',
    },
    {
      student_id: 's1',
      game_id: 'game1',
      order_id: 5,
      level_tier: 'thong_hieu',
      completed: true,
      first_try_correct: false,
      wrong_attempts: 2,
      stars_earned: 12,
      updated_at: '2026-01-01T00:01:00Z',
    },
  ];
  assert.equal(resolveInitialOrderId(2, rows), 6);

  // All orders from level 3 (7, 8, 9) completed -> falls back to Order 9
  const allShift3: GameProgressRow[] = [7, 8, 9].map((id) => ({
    student_id: 's1',
    game_id: 'game1',
    order_id: id,
    level_tier: 'van_dung',
    completed: true,
    first_try_correct: true,
    wrong_attempts: 0,
    stars_earned: 20,
    updated_at: '2026-01-01T00:00:00Z',
  }));
  assert.equal(resolveInitialOrderId(3, allShift3), 9);
});

test('hydrateGame1ProgressFromRows starts brand-new student clean at 0 stars and 0 completed orders', () => {
  const fresh = hydrateGame1ProgressFromRows([], 1);
  assert.equal(fresh.currentOrderId, 1);
  assert.equal(fresh.game1StarsSum, 0);
  assert.equal(fresh.hiddenOnboardingCount, 0);
  assert.equal(fresh.unlockedFormulas.length, 0);
  assert.equal(fresh.orderStats[1].completed, false);
  assert.equal(fresh.orderStats[1].starsEarned, 0);
});

test('buildOrderCompletionUpsertPayload preserves first_try_correct and highest stars_earned on replay', () => {
  const firstRun = buildOrderCompletionUpsertPayload({
    studentId: 'stu-1',
    orderId: 4,
    existingStat: {
      orderId: 4,
      shift: 2,
      completed: false,
      attemptsCount: 0,
      wrongCount: 0,
      firstTryCorrect: false,
      robotHintsUsed: 0,
      starsEarned: 0,
    },
    earnedStarsThisRun: 24,
    nowIso: '2026-01-01T10:00:00.000Z',
  });

  assert.equal(firstRun.level_tier, 'thong_hieu');
  assert.equal(firstRun.completed, true);
  assert.equal(firstRun.first_try_correct, true);
  assert.equal(firstRun.wrong_attempts, 0);
  assert.equal(firstRun.stars_earned, 24);

  // Replay with 1 wrong attempt and lower stars (10) -> must keep first_try_correct=true and stars_earned=24
  const replayLower = buildOrderCompletionUpsertPayload({
    studentId: 'stu-1',
    orderId: 4,
    existingStat: {
      orderId: 4,
      shift: 2,
      completed: true,
      attemptsCount: 2,
      wrongCount: 1,
      firstTryCorrect: true,
      robotHintsUsed: 0,
      starsEarned: 24,
    },
    earnedStarsThisRun: 10,
    nowIso: '2026-01-01T10:05:00.000Z',
  });

  assert.equal(replayLower.first_try_correct, true);
  assert.equal(replayLower.stars_earned, 24);
  assert.equal(replayLower.wrong_attempts, 1);

  // Replay with higher stars (32) -> upgrades stars_earned to 32 while preserving first_try_correct=false
  const replayHigher = buildOrderCompletionUpsertPayload({
    studentId: 'stu-1',
    orderId: 7,
    existingStat: {
      orderId: 7,
      shift: 3,
      completed: true,
      attemptsCount: 3,
      wrongCount: 2,
      firstTryCorrect: false,
      robotHintsUsed: 1,
      starsEarned: 12,
    },
    earnedStarsThisRun: 32,
  });

  assert.equal(replayHigher.level_tier, 'van_dung');
  assert.equal(replayHigher.first_try_correct, false);
  assert.equal(replayHigher.stars_earned, 32);
});

test('sumTotalStarsFromProgressRows sums across all rows cleanly', () => {
  assert.equal(
    sumTotalStarsFromProgressRows([{ stars_earned: 10 }, { stars_earned: 24 }, { stars_earned: null }]),
    34
  );
  assert.equal(sumTotalStarsFromProgressRows([]), 0);
});

test('mapAiChatLogRowToEntry strips hidden robot tag and enforces null category for student rows', () => {
  const studentEntry = mapAiChatLogRowToEntry({
    id: 'm1',
    student_id: 'stu-1',
    game_id: 'game1',
    order_id: 2,
    sender: 'student',
    message: 'Tử số là gì vậy?',
    category: 'KIEN_THUC',
    created_at: '2026-01-01T00:00:00Z',
  });
  assert.equal(studentEntry.sender, 'student');
  assert.equal(studentEntry.category, null);
  assert.equal(studentEntry.text, 'Tử số là gì vậy?');

  const robotEntry = mapAiChatLogRowToEntry({
    id: 'm2',
    student_id: 'stu-1',
    game_id: 'game1',
    order_id: 2,
    sender: 'robot',
    message: '[KIEN_THUC] Tử số là số miếng bánh bạn đã chọn đó!',
    category: 'KIEN_THUC',
    created_at: '2026-01-01T00:00:05Z',
  });
  assert.equal(robotEntry.sender, 'robot');
  assert.equal(robotEntry.category, 'KIEN_THUC');
  assert.equal(robotEntry.text, 'Tử số là số miếng bánh bạn đã chọn đó!');
});
