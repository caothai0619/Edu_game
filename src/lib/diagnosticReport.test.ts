import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDiagnosticReportPrompt,
  computeDiagnosticBaseline,
  extractRecommendedUnlocksFromReport,
  extractStartLevelsFromReport,
  parseAndNormalizeAiReport,
  sanitizeStudentFacingText,
} from './diagnosticReport';
import type { TelemetryLabeledItem } from './diagnosticEngine';

function makeItem(
  questionId: string,
  gameId: TelemetryLabeledItem['game_id'],
  level: 1 | 2 | 3,
  finalStatus: TelemetryLabeledItem['final_status'],
  detectedError: string | null = null
): TelemetryLabeledItem {
  const isCorrect = finalStatus === 'MASTERED' || finalStatus === 'SLOW_MASTERY' || finalStatus === 'SUSPECTED_GUESS';
  return {
    question_id: questionId,
    game_id: gameId,
    knowledge_unit: `Kiến thức ${questionId}`,
    cognitive_level: level,
    selected_option: 'A',
    correct_option: isCorrect ? 'A' : 'B',
    is_correct: isCorrect,
    student_time_sec: 12.5,
    min_time_sec: 5,
    target_time_sec: 20,
    initial_status: finalStatus,
    final_status: finalStatus,
    verify_needed: false,
    verified: false,
    detected_error: detectedError,
  };
}

test('computeDiagnosticBaseline computes level 1 when student struggles on foundational items', () => {
  const items: TelemetryLabeledItem[] = [
    makeItem('Q01', 'game1', 1, 'COGNITIVE_STRUGGLE', 'Đảo ngược tử và mẫu'),
    makeItem('Q02', 'game1', 2, 'COGNITIVE_STRUGGLE', 'Cộng cả mẫu số'),
    makeItem('Q03', 'game1', 3, 'CARELESS_RUSH'),
    makeItem('Q04', 'game2', 1, 'MASTERED'),
    makeItem('Q05', 'game2', 2, 'COGNITIVE_STRUGGLE'),
  ];

  const baseline = computeDiagnosticBaseline(items);
  assert.equal(baseline.competency_level, 1);
  assert.equal(baseline.recommended_game1_start_level, 1);
  assert.equal(baseline.recommended_start_levels.game2, 2);
  assert.equal(baseline.recommended_unlocks.game1, true);
  assert.equal(baseline.recommended_unlocks.game2, false);
});

test('computeDiagnosticBaseline promotes to level 3 and recommends game1 start Ca 3 on strong mastery', () => {
  const items: TelemetryLabeledItem[] = [
    makeItem('Q01', 'game1', 1, 'MASTERED'),
    makeItem('Q02', 'game1', 2, 'MASTERED'),
    makeItem('Q03', 'game1', 3, 'SLOW_MASTERY'),
    makeItem('Q04', 'game2', 1, 'MASTERED'),
    makeItem('Q05', 'game2', 2, 'MASTERED'),
    makeItem('Q06', 'game2', 3, 'MASTERED'),
    makeItem('Q07', 'game3', 1, 'MASTERED'),
    makeItem('Q08', 'game3', 2, 'MASTERED'),
    makeItem('Q09', 'game3', 3, 'COGNITIVE_STRUGGLE'),
    makeItem('Q10', 'game4', 1, 'MASTERED'),
    makeItem('Q11', 'game4', 2, 'SLOW_MASTERY'),
    makeItem('Q12', 'game4', 3, 'MASTERED'),
  ];

  const baseline = computeDiagnosticBaseline(items);
  assert.equal(baseline.competency_level, 3);
  assert.equal(baseline.recommended_game1_start_level, 3);
  assert.equal(baseline.recommended_unlocks.game2, true);
  assert.equal(baseline.recommended_unlocks.game3, true);
  assert.equal(baseline.recommended_unlocks.game4, true);
});

test('sanitizeStudentFacingText strips accidental seconds/timer phrasing', () => {
  const cleaned = sanitizeStudentFacingText('Em làm chỉ trong 3.2 giây nên kiểm tra thời gian làm bài nhé.');
  assert.equal(cleaned.includes('giây'), false);
  assert.equal(cleaned.includes('thời gian làm bài'), false);
});

test('buildDiagnosticReportPrompt embeds student errors and verification outcomes', () => {
  const items = [makeItem('Q02', 'game1', 2, 'COGNITIVE_STRUGGLE', 'Cộng cả mẫu số với mẫu số.')];
  const prompt = buildDiagnosticReportPrompt({
    studentName: 'Minh An',
    topic: 'Phân số và các phép tính với phân số',
    labeledItems: items,
    verificationResults: [],
    statusSummary: {
      MASTERED: 0,
      SLOW_MASTERY: 0,
      SUSPECTED_GUESS: 0,
      COGNITIVE_STRUGGLE: 1,
      CARELESS_RUSH: 0,
    },
  });
  assert.equal(prompt.includes('Minh An'), true);
  assert.equal(prompt.includes('Cộng cả mẫu số với mẫu số.'), true);
  assert.equal(prompt.includes('COGNITIVE_STRUGGLE'), true);
});

test('parseAndNormalizeAiReport handles markdown fences and enforces safe defaults', () => {
  const items = [
    makeItem('Q01', 'game1', 1, 'MASTERED'),
    makeItem('Q02', 'game1', 2, 'COGNITIVE_STRUGGLE'),
  ];
  const raw = '```json\n' + JSON.stringify({
    competency_level: 2,
    competency_title: 'Hoa tiêu Tăng tốc',
    student_greeting: 'Tuyệt lắm! Dù làm nhanh 4.5 giây nhưng em rất cố gắng.',
    strengths: ['Nắm khái niệm phân số'],
    gaps: ['Cộng nhầm mẫu số'],
    teacher_summary: 'Học sinh hiểu cơ bản, cần rèn cộng cùng mẫu.',
    teacher_recommendations: ['Cho luyện đơn 4-6'],
    as_learning_cards: [
      {
        title: 'Giữ nguyên mẫu số',
        status_label: 'Cần lưu ý',
        encouragement: 'Em nhớ chậm lại 2 giây trước khi chốt nhé!',
        micro_action: 'Kiểm tra hai mẫu số có giống nhau không.',
        game_id: 'game1',
      },
    ],
    station_recommendations: [
      { game_id: 'game1', recommended_start_level: 2, unlock_recommended: false, reason: 'Vào thẳng Ca 2' },
    ],
  }) + '\n```';

  const report = parseAndNormalizeAiReport({ rawJsonText: raw, labeledItems: items, modelUsed: 'gemini-helium' });
  assert.equal(report.competency_level, 2);
  assert.equal(report.recommended_game1_start_level, 2);
  assert.equal(report.station_recommendations.length, 4);
  assert.equal(report.station_recommendations[0].unlock_recommended, true);
  assert.equal(report.student_greeting.includes('giây'), false);
  assert.equal(report.as_learning_cards[0].encouragement.includes('giây'), false);

  const startLevels = extractStartLevelsFromReport(report);
  assert.equal(startLevels.game1, 2);
  const unlocks = extractRecommendedUnlocksFromReport(report);
  assert.equal(unlocks.game1, true);
});
