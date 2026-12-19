import test from 'node:test';
import assert from 'node:assert/strict';
import { DIAGNOSTIC_QUESTIONS, VERIFICATION_BANK } from '../data/diagnosticQuestions';
import {
  applyVerificationResults,
  buildDiagnosticInsertPayload,
  buildRawResponse,
  buildVerificationResult,
  classifyResponseStatus,
  computeStatusSummary,
  labelMainResponses,
  roundTimeSec,
  selectVerificationQuestions,
} from './diagnosticEngine';

test('question bank has exact 12 main questions and 12 matching verification questions with complete error mappings', () => {
  assert.equal(DIAGNOSTIC_QUESTIONS.length, 12);
  assert.equal(VERIFICATION_BANK.length, 12);

  const byGame = new Map<string, number>();
  for (const q of DIAGNOSTIC_QUESTIONS) {
    byGame.set(q.game_id, (byGame.get(q.game_id) ?? 0) + 1);
    assert.equal(q.options.length, 4);
    for (const opt of q.options) {
      if (opt.key !== q.correct_option) {
        assert.ok(
          Boolean(q.error_mapping[opt.key]),
          `Missing error_mapping for ${q.question_id} option ${opt.key}`
        );
      }
    }
    const verif = VERIFICATION_BANK.find((v) => v.parent_question_id === q.question_id);
    assert.ok(verif, `Missing verification question for ${q.question_id}`);
    assert.equal(verif.options.length, 4);
  }

  assert.equal(byGame.get('game1'), 3);
  assert.equal(byGame.get('game2'), 3);
  assert.equal(byGame.get('game3'), 3);
  assert.equal(byGame.get('game4'), 3);
});

test('roundTimeSec rounds elapsed milliseconds to 1 decimal place', () => {
  assert.equal(roundTimeSec(2340), 2.3);
  assert.equal(roundTimeSec(2360), 2.4);
  assert.equal(roundTimeSec(-50), 0);
});

test('classifyResponseStatus assigns exact 5 telemetry labels across thresholds', () => {
  assert.equal(
    classifyResponseStatus({ isCorrect: true, studentTimeSec: 4.9, minTimeSec: 5, targetTimeSec: 20 }),
    'SUSPECTED_GUESS'
  );
  assert.equal(
    classifyResponseStatus({ isCorrect: true, studentTimeSec: 5.0, minTimeSec: 5, targetTimeSec: 20 }),
    'MASTERED'
  );
  assert.equal(
    classifyResponseStatus({ isCorrect: true, studentTimeSec: 30.0, minTimeSec: 5, targetTimeSec: 20 }),
    'MASTERED'
  );
  assert.equal(
    classifyResponseStatus({ isCorrect: true, studentTimeSec: 30.1, minTimeSec: 5, targetTimeSec: 20 }),
    'SLOW_MASTERY'
  );
  assert.equal(
    classifyResponseStatus({ isCorrect: false, studentTimeSec: 3.2, minTimeSec: 5, targetTimeSec: 20 }),
    'CARELESS_RUSH'
  );
  assert.equal(
    classifyResponseStatus({ isCorrect: false, studentTimeSec: 5.0, minTimeSec: 5, targetTimeSec: 20 }),
    'COGNITIVE_STRUGGLE'
  );
});

test('labelMainResponses captures detected_error from error_mapping and flags fast correct answers for verification', () => {
  const q01 = DIAGNOSTIC_QUESTIONS[0]; // correct A, min 5s, target 20s
  const q02 = DIAGNOSTIC_QUESTIONS[1]; // correct B, min 7s, target 30s
  const q03 = DIAGNOSTIC_QUESTIONS[2]; // correct C, min 12s, target 50s

  const raw = [
    buildRawResponse(q01, 'A', 2100), // fast correct -> SUSPECTED_GUESS
    buildRawResponse(q02, 'A', 10000), // slow wrong -> COGNITIVE_STRUGGLE + error_mapping
    buildRawResponse(q03, 'A', 3000), // fast wrong -> CARELESS_RUSH + error_mapping
  ];

  const labeled = labelMainResponses(raw);
  assert.equal(labeled[0].initial_status, 'SUSPECTED_GUESS');
  assert.equal(labeled[0].verify_needed, true);
  assert.equal(labeled[0].detected_error, null);

  assert.equal(labeled[1].initial_status, 'COGNITIVE_STRUGGLE');
  assert.equal(labeled[1].verify_needed, false);
  assert.ok(labeled[1].detected_error?.includes('mẫu số'));

  assert.equal(labeled[2].initial_status, 'CARELESS_RUSH');
  assert.ok(labeled[2].detected_error?.includes('đã bán'));
});

test('selectVerificationQuestions caps at 3 and prioritizes lowest cognitive_level first', () => {
  const fastCorrectIds = ['Q03', 'Q06', 'Q07', 'Q01', 'Q08']; // levels: 3, 3, 1, 1, 2
  const raw = fastCorrectIds.map((id) => {
    const q = DIAGNOSTIC_QUESTIONS.find((item) => item.question_id === id)!;
    return buildRawResponse(q, q.correct_option, 1500);
  });

  const labeled = labelMainResponses(raw);
  const picked = selectVerificationQuestions(labeled);

  assert.equal(picked.length, 3);
  assert.deepEqual(
    picked.map((v) => v.parent_question_id),
    ['Q01', 'Q07', 'Q08']
  );
});

test('verification resolution upgrades solid answers and downgrades wrong or rushed answers accurately', () => {
  const q01 = DIAGNOSTIC_QUESTIONS[0];
  const q04 = DIAGNOSTIC_QUESTIONS[3];
  const q07 = DIAGNOSTIC_QUESTIONS[6];

  const raw = [
    buildRawResponse(q01, q01.correct_option, 1500),
    buildRawResponse(q04, q04.correct_option, 1500),
    buildRawResponse(q07, q07.correct_option, 1500),
  ];
  const labeled = labelMainResponses(raw);
  const verifs = selectVerificationQuestions(labeled);

  const verifResults = [
    // V01: correct & 8s -> MASTERED
    buildVerificationResult(verifs[0], verifs[0].correct_option, 8000),
    // V04: correct but 2s (<5s) -> CARELESS_RUSH
    buildVerificationResult(verifs[1], verifs[1].correct_option, 2000),
    // V07: wrong & 9s -> COGNITIVE_STRUGGLE
    buildVerificationResult(verifs[2], 'A', 9000),
  ];

  const updated = applyVerificationResults(labeled, verifResults);
  assert.equal(updated[0].final_status, 'MASTERED');
  assert.equal(updated[0].verified, true);
  assert.equal(updated[1].final_status, 'CARELESS_RUSH');
  assert.equal(updated[2].final_status, 'COGNITIVE_STRUGGLE');
  assert.ok(updated[2].detected_error);

  const summary = computeStatusSummary(updated);
  assert.deepEqual(summary, {
    MASTERED: 1,
    SUSPECTED_GUESS: 0,
    SLOW_MASTERY: 0,
    COGNITIVE_STRUGGLE: 1,
    CARELESS_RUSH: 1,
  });

  const payload = buildDiagnosticInsertPayload({
    studentId: 'stu-test-1',
    rawResponses: raw,
    labeledItems: labeled,
    verificationResults: verifResults,
  });
  assert.equal(payload.student_id, 'stu-test-1');
  assert.equal(payload.completed, true);
  assert.equal(payload.is_active, true);
  assert.equal(payload.telemetry_labeled.length, 3);
  assert.equal(payload.verification_results.length, 3);
});
