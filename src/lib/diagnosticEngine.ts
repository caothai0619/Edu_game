import {
  DIAGNOSTIC_QUESTIONS,
  DIAGNOSTIC_TOPIC,
  getVerificationQuestionFor,
  type CognitiveLevel,
  type DiagnosticQuestion,
  type OptionKey,
  type VerificationQuestion,
} from '../data/diagnosticQuestions';
import type { GameId } from './islandLogic';

export type TelemetryStatus =
  | 'MASTERED'
  | 'SUSPECTED_GUESS'
  | 'SLOW_MASTERY'
  | 'COGNITIVE_STRUGGLE'
  | 'CARELESS_RUSH';

export interface RawDiagnosticResponse {
  question_id: string;
  game_id: GameId;
  knowledge_unit: string;
  cognitive_level: CognitiveLevel;
  selected_option: OptionKey;
  correct_option: OptionKey;
  is_correct: boolean;
  student_time_sec: number;
  min_time_sec: number;
  target_time_sec: number;
}

export interface TelemetryLabeledItem extends RawDiagnosticResponse {
  initial_status: TelemetryStatus;
  final_status: TelemetryStatus;
  verify_needed: boolean;
  verified: boolean;
  detected_error: string | null;
}

export interface VerificationResultItem {
  parent_question_id: string;
  verification_question_id: string;
  game_id: GameId;
  knowledge_unit: string;
  cognitive_level: CognitiveLevel;
  selected_option: OptionKey;
  correct_option: OptionKey;
  is_correct: boolean;
  student_time_sec: number;
  min_time_sec: number;
  target_time_sec: number;
  detected_error: string | null;
  resolved_status: TelemetryStatus;
}

export type TelemetryStatusSummary = Record<TelemetryStatus, number>;

export interface DiagnosticTestInsertPayload {
  student_id: string;
  topic: string;
  raw_responses: RawDiagnosticResponse[];
  telemetry_labeled: TelemetryLabeledItem[];
  verification_results: VerificationResultItem[];
  status_summary: TelemetryStatusSummary;
  completed: true;
  is_active: true;
}

export const TELEMETRY_STATUS_ORDER: TelemetryStatus[] = [
  'MASTERED',
  'SLOW_MASTERY',
  'SUSPECTED_GUESS',
  'COGNITIVE_STRUGGLE',
  'CARELESS_RUSH',
];

export const TELEMETRY_STATUS_META: Record<
  TelemetryStatus,
  { label: string; description: string; colorClass: string }
> = {
  MASTERED: {
    label: 'Làm chủ tốt',
    description: 'Trả lời chính xác với thời gian suy nghĩ hợp lý',
    colorClass: 'bg-emerald-50 border-emerald-300 text-emerald-800',
  },
  SLOW_MASTERY: {
    label: 'Hiểu bài nhưng còn chậm',
    description: 'Trả lời đúng nhưng cần thêm thời gian tính toán',
    colorClass: 'bg-sky-50 border-sky-300 text-sky-800',
  },
  SUSPECTED_GUESS: {
    label: 'Cần xác nhận thêm',
    description: 'Trả lời đúng rất nhanh, chưa đến lượt câu phụ',
    colorClass: 'bg-amber-50 border-amber-300 text-amber-800',
  },
  COGNITIVE_STRUGGLE: {
    label: 'Cần luyện thêm kiến thức',
    description: 'Gặp khó khăn khi giải dạng toán này',
    colorClass: 'bg-rose-50 border-rose-300 text-rose-800',
  },
  CARELESS_RUSH: {
    label: 'Làm vội / đoán nhanh',
    description: 'Chọn đáp án quá nhanh nên dễ sai sót hoặc chưa chắc chắn',
    colorClass: 'bg-orange-50 border-orange-300 text-orange-800',
  },
};

export const MAX_VERIFICATION_QUESTIONS = 3;

export function roundTimeSec(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  return Math.round(elapsedMs / 100) / 10;
}

export function classifyResponseStatus(params: {
  isCorrect: boolean;
  studentTimeSec: number;
  minTimeSec: number;
  targetTimeSec: number;
}): TelemetryStatus {
  const { isCorrect, studentTimeSec, minTimeSec, targetTimeSec } = params;
  const slowThreshold = 1.5 * targetTimeSec;

  if (isCorrect) {
    if (studentTimeSec < minTimeSec) return 'SUSPECTED_GUESS';
    if (studentTimeSec <= slowThreshold) return 'MASTERED';
    return 'SLOW_MASTERY';
  }

  return studentTimeSec < minTimeSec ? 'CARELESS_RUSH' : 'COGNITIVE_STRUGGLE';
}

export function buildRawResponse(
  question: DiagnosticQuestion,
  selectedOption: OptionKey,
  elapsedMs: number
): RawDiagnosticResponse {
  const studentTimeSec = roundTimeSec(elapsedMs);
  return {
    question_id: question.question_id,
    game_id: question.game_id,
    knowledge_unit: question.knowledge_unit,
    cognitive_level: question.cognitive_level,
    selected_option: selectedOption,
    correct_option: question.correct_option,
    is_correct: selectedOption === question.correct_option,
    student_time_sec: studentTimeSec,
    min_time_sec: question.min_time_sec,
    target_time_sec: question.target_time_sec,
  };
}

export function labelMainResponses(
  rawResponses: RawDiagnosticResponse[],
  questionBank: DiagnosticQuestion[] = DIAGNOSTIC_QUESTIONS
): TelemetryLabeledItem[] {
  const byId = new Map(questionBank.map((q) => [q.question_id, q]));

  return rawResponses.map((resp) => {
    const question = byId.get(resp.question_id);
    const status = classifyResponseStatus({
      isCorrect: resp.is_correct,
      studentTimeSec: resp.student_time_sec,
      minTimeSec: resp.min_time_sec,
      targetTimeSec: resp.target_time_sec,
    });
    const detectedError = resp.is_correct
      ? null
      : question?.error_mapping[resp.selected_option] ?? null;

    return {
      ...resp,
      initial_status: status,
      final_status: status,
      verify_needed: status === 'SUSPECTED_GUESS',
      verified: false,
      detected_error: detectedError,
    };
  });
}

/**
 * Selects up to 3 follow-up verification questions for items marked `verify_needed: true`,
 * prioritizing lower `cognitive_level` first so foundational gaps are caught immediately.
 */
export function selectVerificationQuestions(
  labeledItems: TelemetryLabeledItem[],
  maxCount: number = MAX_VERIFICATION_QUESTIONS,
  resolveQuestion: (parentId: string) => VerificationQuestion | null = getVerificationQuestionFor
): VerificationQuestion[] {
  const candidates = labeledItems
    .filter((item) => item.verify_needed)
    .sort((a, b) => {
      if (a.cognitive_level !== b.cognitive_level) {
        return a.cognitive_level - b.cognitive_level;
      }
      return a.question_id.localeCompare(b.question_id);
    });

  const selected: VerificationQuestion[] = [];
  for (const item of candidates) {
    if (selected.length >= maxCount) break;
    const verificationQ = resolveQuestion(item.question_id);
    if (verificationQ) {
      selected.push(verificationQ);
    }
  }
  return selected;
}

export function buildVerificationResult(
  verificationQuestion: VerificationQuestion,
  selectedOption: OptionKey,
  elapsedMs: number
): VerificationResultItem {
  const studentTimeSec = roundTimeSec(elapsedMs);
  const isCorrect = selectedOption === verificationQuestion.correct_option;
  const slowThreshold = 1.5 * verificationQuestion.target_time_sec;

  let resolvedStatus: TelemetryStatus;
  if (isCorrect && studentTimeSec >= verificationQuestion.min_time_sec) {
    resolvedStatus = studentTimeSec <= slowThreshold ? 'MASTERED' : 'SLOW_MASTERY';
  } else if (!isCorrect && studentTimeSec >= verificationQuestion.min_time_sec) {
    resolvedStatus = 'COGNITIVE_STRUGGLE';
  } else {
    resolvedStatus = 'CARELESS_RUSH';
  }

  const detectedError = isCorrect
    ? null
    : verificationQuestion.error_mapping[selectedOption] ?? null;

  return {
    parent_question_id: verificationQuestion.parent_question_id,
    verification_question_id: verificationQuestion.question_id,
    game_id: verificationQuestion.game_id,
    knowledge_unit: verificationQuestion.knowledge_unit,
    cognitive_level: verificationQuestion.cognitive_level,
    selected_option: selectedOption,
    correct_option: verificationQuestion.correct_option,
    is_correct: isCorrect,
    student_time_sec: studentTimeSec,
    min_time_sec: verificationQuestion.min_time_sec,
    target_time_sec: verificationQuestion.target_time_sec,
    detected_error: detectedError,
    resolved_status: resolvedStatus,
  };
}

export function applyVerificationResults(
  labeledItems: TelemetryLabeledItem[],
  verificationResults: VerificationResultItem[]
): TelemetryLabeledItem[] {
  const byParentId = new Map(verificationResults.map((v) => [v.parent_question_id, v]));

  return labeledItems.map((item) => {
    const result = byParentId.get(item.question_id);
    if (!result) return item;

    return {
      ...item,
      final_status: result.resolved_status,
      verified: true,
      detected_error: result.detected_error ?? item.detected_error,
    };
  });
}

export function computeStatusSummary(
  finalLabeledItems: TelemetryLabeledItem[]
): TelemetryStatusSummary {
  const summary: TelemetryStatusSummary = {
    MASTERED: 0,
    SUSPECTED_GUESS: 0,
    SLOW_MASTERY: 0,
    COGNITIVE_STRUGGLE: 0,
    CARELESS_RUSH: 0,
  };

  for (const item of finalLabeledItems) {
    summary[item.final_status] += 1;
  }

  return summary;
}

export function buildDiagnosticInsertPayload(params: {
  studentId: string;
  rawResponses: RawDiagnosticResponse[];
  labeledItems: TelemetryLabeledItem[];
  verificationResults: VerificationResultItem[];
}): DiagnosticTestInsertPayload {
  const finalLabeled = applyVerificationResults(params.labeledItems, params.verificationResults);
  const summary = computeStatusSummary(finalLabeled);

  return {
    student_id: params.studentId,
    topic: DIAGNOSTIC_TOPIC,
    raw_responses: params.rawResponses,
    telemetry_labeled: finalLabeled,
    verification_results: params.verificationResults,
    status_summary: summary,
    completed: true,
    is_active: true,
  };
}
