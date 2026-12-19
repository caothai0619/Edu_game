import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClassReportCsv,
  buildCsvFilename,
  buildNextStartLevelPayload,
  buildNextStudentOverridePayload,
  buildNineOrderRows,
  computeClassAnalytics,
  computeStudentAnalytics,
  CSV_HEADERS,
  escapeCsvCell,
  filterStudentAiChatLogs,
} from './teacherAnalytics';
import type { StudentRecord } from './islandLogic';
import type { AiChatLogRow, GameProgressRow } from '../game/game1SyncLogic';

const sampleStudents: StudentRecord[] = [
  {
    id: 'stu-1',
    class_id: 'cls-1',
    full_name: 'Nguyễn Minh Trí',
    pin_code: '1111',
    total_stars: 82,
    unlocked_games_override: null,
    assigned_start_level: { game1: 1, game2: 2, game3: 1, game4: 3 },
  },
  {
    id: 'stu-2',
    class_id: 'cls-1',
    full_name: 'Trần Nhật Tiến',
    pin_code: '2222',
    total_stars: 10,
    unlocked_games_override: { game1: true, game2: true, game3: false, game4: false },
    assigned_start_level: { game1: 2, game2: 1, game3: 1, game4: 1 },
  },
];

const sampleProgress: GameProgressRow[] = [
  {
    student_id: 'stu-1',
    game_id: 'game1',
    order_id: 1,
    level_tier: 'nhan_biet',
    completed: true,
    first_try_correct: true,
    wrong_attempts: 0,
    stars_earned: 10,
    updated_at: '2026-12-18T01:00:00Z',
  },
  {
    student_id: 'stu-1',
    game_id: 'game1',
    order_id: 2,
    level_tier: 'nhan_biet',
    completed: true,
    first_try_correct: false,
    wrong_attempts: 2,
    stars_earned: 12,
    updated_at: '2026-12-18T01:05:00Z',
  },
  {
    student_id: 'stu-1',
    game_id: 'game1',
    order_id: 4,
    level_tier: 'thong_hieu',
    completed: true,
    first_try_correct: true,
    wrong_attempts: 0,
    stars_earned: 10,
    updated_at: '2026-12-18T01:10:00Z',
  },
  {
    student_id: 'stu-1',
    game_id: 'game1',
    order_id: 7,
    level_tier: 'van_dung',
    completed: true,
    first_try_correct: false,
    wrong_attempts: 1,
    stars_earned: 20,
    updated_at: '2026-12-18T01:15:00Z',
  },
  {
    student_id: 'stu-2',
    game_id: 'game1',
    order_id: 4,
    level_tier: 'thong_hieu',
    completed: true,
    first_try_correct: true,
    wrong_attempts: 0,
    stars_earned: 10,
    updated_at: '2026-12-18T02:00:00Z',
  },
];

const sampleChats: AiChatLogRow[] = [
  {
    id: 'c1',
    student_id: 'stu-1',
    game_id: 'game1',
    order_id: 4,
    sender: 'student',
    message: 'Cắt mấy phần ạ?',
    category: null,
    created_at: '2026-12-18T01:08:00Z',
  },
  {
    id: 'c2',
    student_id: 'stu-1',
    game_id: 'game1',
    order_id: 4,
    sender: 'robot',
    message: '[GOI_Y] Có 4 bạn gấu, em thử cắt mỗi bánh thành 4 phần nhé!',
    category: 'GOI_Y',
    created_at: '2026-12-18T01:08:02Z',
  },
  {
    id: 'c3',
    student_id: 'stu-1',
    game_id: 'game1',
    order_id: 4,
    sender: 'student',
    message: 'Chơi game khác đi',
    category: null,
    created_at: '2026-12-18T01:09:00Z',
  },
  {
    id: 'c4',
    student_id: 'stu-1',
    game_id: 'game1',
    order_id: 4,
    sender: 'robot',
    message: 'Chúng ta đang làm bếp chia bánh nè, quay lại đơn hàng nha!',
    category: 'NGOAI_LE',
    created_at: '2026-12-18T01:09:03Z',
  },
  {
    id: 'c5',
    student_id: 'stu-2',
    game_id: 'game1',
    order_id: 4,
    sender: 'student',
    message: 'Đồ ngốc',
    category: null,
    created_at: '2026-12-18T02:01:00Z',
  },
  {
    id: 'c6',
    student_id: 'stu-2',
    game_id: 'game1',
    order_id: 4,
    sender: 'robot',
    message: 'Chúng mình nói lời lịch sự với nhau nhé!',
    category: 'GIAO_TIEP',
    created_at: '2026-12-18T02:01:02Z',
  },
];

test('computeStudentAnalytics counts tiers, first-try accuracy, wrong attempts, and AI alerts accurately', () => {
  const s1 = computeStudentAnalytics(
    sampleStudents[0],
    sampleProgress.filter((p) => p.student_id === 'stu-1'),
    sampleChats.filter((c) => c.student_id === 'stu-1')
  );

  assert.equal(s1.completedCount, 4);
  assert.deepEqual(s1.tiers, { nhan_biet: 2, thong_hieu: 1, van_dung: 1 });
  assert.equal(s1.firstTryCorrectCount, 2);
  assert.equal(s1.totalWrongAttempts, 3);
  assert.equal(s1.ai.totalQuestions, 2);
  assert.equal(s1.ai.GOI_Y, 1);
  assert.equal(s1.ai.NGOAI_LE, 1);
  assert.equal(s1.ai.GIAO_TIEP, 0);
  assert.equal(s1.ai.alertCount, 1);
  // Stripped leading tag from robot reply
  assert.equal(
    s1.chatLogs[1].message,
    'Có 4 bạn gấu, em thử cắt mỗi bánh thành 4 phần nhé!'
  );
});

test('computeClassAnalytics calculates summary KPIs across the whole class', () => {
  const summary = computeClassAnalytics(sampleStudents, sampleProgress, sampleChats);

  assert.equal(summary.totalStudents, 2);
  assert.equal(summary.averageStars, 46); // (82 + 10) / 2
  assert.equal(summary.totalCompletedOrders, 5); // 4 + 1
  assert.equal(summary.totalPossibleOrders, 18); // 2 * 9
  assert.equal(summary.game1CompletionRatePercent, 28); // Math.round(5/18 * 100)
  assert.equal(summary.totalAiAlerts, 2); // 1 NGOAI_LE + 1 GIAO_TIEP
});

test('buildNineOrderRows always returns orders 1..9 with accurate level tiers and unstarted defaults', () => {
  const s1 = computeStudentAnalytics(
    sampleStudents[0],
    sampleProgress.filter((p) => p.student_id === 'stu-1'),
    []
  );
  const rows = buildNineOrderRows(s1.progressByOrder);

  assert.equal(rows.length, 9);
  assert.equal(rows[0].orderId, 1);
  assert.equal(rows[0].levelTier, 'nhan_biet');
  assert.equal(rows[0].completed, true);
  assert.equal(rows[0].firstTryCorrect, true);
  assert.equal(rows[2].orderId, 3);
  assert.equal(rows[2].completed, false);
  assert.equal(rows[2].firstTryCorrect, null);
  assert.equal(rows[8].orderId, 9);
  assert.equal(rows[8].levelTier, 'van_dung');
});

test('filterStudentAiChatLogs pairs preceding student prompt when filtering a robot category', () => {
  const s1 = computeStudentAnalytics(
    sampleStudents[0],
    [],
    sampleChats.filter((c) => c.student_id === 'stu-1')
  );

  const all = filterStudentAiChatLogs(s1.chatLogs, 'ALL');
  assert.equal(all.length, 4);

  const offTopic = filterStudentAiChatLogs(s1.chatLogs, 'NGOAI_LE');
  assert.equal(offTopic.length, 2);
  assert.equal(offTopic[0].sender, 'student');
  assert.equal(offTopic[0].message, 'Chơi game khác đi');
  assert.equal(offTopic[1].sender, 'robot');
  assert.equal(offTopic[1].category, 'NGOAI_LE');

  const emptyKnowledge = filterStudentAiChatLogs(s1.chatLogs, 'KIEN_THUC');
  assert.equal(emptyKnowledge.length, 0);
});

test('buildNextStartLevelPayload updates only game1 while preserving game2-game4', () => {
  const next = buildNextStartLevelPayload(sampleStudents[0].assigned_start_level, 3);
  assert.deepEqual(next, { game1: 3, game2: 2, game3: 1, game4: 3 });
});

test('buildNextStudentOverridePayload toggles target game while inheriting class defaults for others', () => {
  const classUnlocked = { game1: true, game2: false, game3: true, game4: false };
  const next = buildNextStudentOverridePayload(null, classUnlocked, 'game2');
  assert.deepEqual(next, { game1: true, game2: true, game3: true, game4: false });
});

test('buildClassReportCsv outputs UTF-8 BOM, exact 14 Vietnamese columns, and proper escaping', () => {
  const summary = computeClassAnalytics(sampleStudents, sampleProgress, sampleChats);
  const csv = buildClassReportCsv({ class_code: '4A8' }, sampleStudents, summary);

  assert.equal(csv.startsWith('\uFEFF'), true);
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], CSV_HEADERS.join(','));
  assert.equal(
    lines[1],
    'Nguyễn Minh Trí,4A8,82,4,2,1,1,2,3,2,1,0,1,0'
  );
  assert.equal(
    lines[2],
    'Trần Nhật Tiến,4A8,10,1,0,1,0,1,0,1,0,0,0,1'
  );
  assert.equal(buildCsvFilename('4A8'), 'Bao_cao_Lop_4A8.csv');
  assert.equal(escapeCsvCell('Nguyễn, "An"'), '"Nguyễn, ""An"""');
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
});
