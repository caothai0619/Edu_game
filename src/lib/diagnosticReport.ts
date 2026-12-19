import type { GameId } from './islandLogic';
import type {
  TelemetryLabeledItem,
  TelemetryStatusSummary,
  VerificationResultItem,
} from './diagnosticEngine';

export type CompetencyLevel = 1 | 2 | 3;

export interface AsLearningCard {
  id: string;
  title: string;
  status_label: string;
  encouragement: string;
  micro_action: string;
  game_id: GameId;
}

export interface StationRecommendation {
  game_id: GameId;
  recommended_start_level: 1 | 2 | 3;
  unlock_recommended: boolean;
  reason: string;
}

export interface DiagnosticAiReport {
  competency_level: CompetencyLevel;
  competency_title: string;
  student_greeting: string;
  strengths: string[];
  gaps: string[];
  teacher_summary: string;
  teacher_recommendations: string[];
  as_learning_cards: AsLearningCard[];
  station_recommendations: StationRecommendation[];
  recommended_game1_start_level: 1 | 2 | 3;
  generated_at: string;
  model_used?: string;
}

export interface DiagnosticTestRecord {
  id: string;
  student_id: string;
  topic: string;
  raw_responses: unknown[];
  telemetry_labeled: TelemetryLabeledItem[];
  verification_results: VerificationResultItem[];
  status_summary: TelemetryStatusSummary;
  competency_level: CompetencyLevel | null;
  ai_report: DiagnosticAiReport | null;
  completed: boolean;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export const COMPETENCY_META: Record<
  CompetencyLevel,
  {
    level: CompetencyLevel;
    shortLabel: string;
    title: string;
    subtitle: string;
    badgeClass: string;
    cardClass: string;
  }
> = {
  1: {
    level: 1,
    shortLabel: 'Mức 1 · Khởi động',
    title: 'Nhà thám hiểm Khởi động',
    subtitle: 'Bắt đầu vững chắc từ các bài Nhận biết để xây nền tảng phân số thật chắc.',
    badgeClass: 'bg-amber-50 border-amber-300 text-amber-800',
    cardClass: 'bg-amber-50 border-amber-400 text-amber-950',
  },
  2: {
    level: 2,
    shortLabel: 'Mức 2 · Tăng tốc',
    title: 'Hoa tiêu Tăng tốc',
    subtitle: 'Em đã nắm cơ bản và sẵn sàng rèn luyện thêm kỹ năng Thông hiểu & tính toán chính xác.',
    badgeClass: 'bg-sky-50 border-sky-300 text-sky-800',
    cardClass: 'bg-sky-50 border-sky-400 text-sky-950',
  },
  3: {
    level: 3,
    shortLabel: 'Mức 3 · Chinh phục',
    title: 'Thuyền trưởng Chinh phục',
    subtitle: 'Em làm chủ tốt phân số lớp 4 và sẵn sàng thử sức các đơn hàng Vận dụng!',
    badgeClass: 'bg-emerald-50 border-emerald-300 text-emerald-800',
    cardClass: 'bg-emerald-50 border-emerald-400 text-emerald-950',
  },
};

const GAME_IDS: GameId[] = ['game1', 'game2', 'game3', 'game4'];

const GAME_DISPLAY_NAMES: Record<GameId, string> = {
  game1: 'Quán Ăn Siêu Tốc',
  game2: 'Phiêu Lưu Xây Cầu',
  game3: 'Đường Đua Tỉ Lệ',
  game4: 'Xưởng Pha Chế Dây Chuyền',
};

export interface DeterministicDiagnosticBaseline {
  competency_level: CompetencyLevel;
  recommended_game1_start_level: 1 | 2 | 3;
  recommended_start_levels: Record<GameId, 1 | 2 | 3>;
  recommended_unlocks: Record<GameId, boolean>;
  station_stats: Record<
    GameId,
    {
      mastered_or_slow: number;
      struggle_or_rush: number;
      l1_solid: boolean;
      l2_solid: boolean;
      l3_solid: boolean;
    }
  >;
}

function isSolidStatus(status: TelemetryLabeledItem['final_status']): boolean {
  return status === 'MASTERED' || status === 'SLOW_MASTERY';
}

/**
 * Computes a deterministic pedagogical baseline from Layer-1 telemetry labels.
 * Used both as structured grounding for Gemini Layer-2 analysis and to ensure
 * routing recommendations stay mathematically consistent with Grade-4 mastery.
 */
export function computeDiagnosticBaseline(
  labeledItems: TelemetryLabeledItem[]
): DeterministicDiagnosticBaseline {
  const stationStats: DeterministicDiagnosticBaseline['station_stats'] = {
    game1: { mastered_or_slow: 0, struggle_or_rush: 0, l1_solid: false, l2_solid: false, l3_solid: false },
    game2: { mastered_or_slow: 0, struggle_or_rush: 0, l1_solid: false, l2_solid: false, l3_solid: false },
    game3: { mastered_or_slow: 0, struggle_or_rush: 0, l1_solid: false, l2_solid: false, l3_solid: false },
    game4: { mastered_or_slow: 0, struggle_or_rush: 0, l1_solid: false, l2_solid: false, l3_solid: false },
  };

  let totalCorrect = 0;
  let totalSolid = 0;

  for (const item of labeledItems) {
    const g = GAME_IDS.includes(item.game_id) ? item.game_id : 'game1';
    const stat = stationStats[g];
    const solid = isSolidStatus(item.final_status);
    if (item.is_correct) totalCorrect += 1;

    if (solid) {
      stat.mastered_or_slow += 1;
      totalSolid += 1;
      if (item.cognitive_level === 1) stat.l1_solid = true;
      if (item.cognitive_level === 2) stat.l2_solid = true;
      if (item.cognitive_level === 3) stat.l3_solid = true;
    } else {
      stat.struggle_or_rush += 1;
    }
  }

  const totalItems = Math.max(1, labeledItems.length);
  const solidRatio = totalSolid / totalItems;
  const correctRatio = totalCorrect / totalItems;

  let competencyLevel: CompetencyLevel = 1;
  if (solidRatio >= 0.75 || (totalSolid >= 8 && correctRatio >= 0.8)) {
    competencyLevel = 3;
  } else if (solidRatio >= 0.42 || totalSolid >= 5) {
    competencyLevel = 2;
  }

  const recommendedStartLevels: Record<GameId, 1 | 2 | 3> = {
    game1: 1,
    game2: 1,
    game3: 1,
    game4: 1,
  };

  for (const g of GAME_IDS) {
    const s = stationStats[g];
    if (s.l1_solid && s.l2_solid) {
      recommendedStartLevels[g] = 3;
    } else if (s.l1_solid) {
      recommendedStartLevels[g] = 2;
    } else {
      recommendedStartLevels[g] = 1;
    }
  }

  const recommendedUnlocks: Record<GameId, boolean> = {
    game1: true,
    game2: stationStats.game1.l1_solid && stationStats.game1.l2_solid,
    game3:
      stationStats.game1.l1_solid &&
      (stationStats.game2.l1_solid || stationStats.game3.mastered_or_slow >= 2),
    game4:
      competencyLevel === 3 ||
      (stationStats.game2.l1_solid && stationStats.game3.l1_solid),
  };

  return {
    competency_level: competencyLevel,
    recommended_game1_start_level: recommendedStartLevels.game1,
    recommended_start_levels: recommendedStartLevels,
    recommended_unlocks: recommendedUnlocks,
    station_stats: stationStats,
  };
}

export const DIAGNOSTIC_REPORT_SYSTEM_INSTRUCTION = `Bạn là chuyên gia giáo dục Tiểu học môn Toán lớp 4 (Chương trình GDPT 2018) kiêm người thiết kế lộ trình cá nhân hóa cho nền tảng học tập "Đảo Tỉ Lệ".

Nhiệm vụ: Phân tích dữ liệu chẩn đoán Tầng 1 của một học sinh lớp 4 (chủ đề Phân số và các phép tính với phân số — CHỈ dùng phân số chuẩn lớp 4, TUYỆT ĐỐI KHÔNG nhắc tới hỗn số) và trả về JSON đúng schema.

Quy tắc SƯ PHẠM BẮT BUỘC:
1. Ngôn ngữ gửi học sinh (\`student_greeting\`, \`as_learning_cards\`):
   - Ấm áp, khích lệ, dễ hiểu với học sinh lớp 4.
   - TUYỆT ĐỐI KHÔNG nhắc đến số giây, thời gian làm bài, đồng hồ, tốc độ, "đoán mò" hay từ ngữ phán xét tiêu cực. Thay vào đó dùng lời khuyên nhẹ nhàng như "đọc kỹ đề hơn", "kiểm tra lại mẫu số", "làm chậm mà chắc".
2. Ngôn ngữ gửi giáo viên (\`teacher_summary\`, \`teacher_recommendations\`, \`gaps\`):
   - Ngắn gọn, sắc bén, mang tính thực nghiệm sư phạm; được phép đề cập xu hướng làm vội (\`CARELESS_RUSH\`), hiểu nhưng còn chậm (\`SLOW_MASTERY\`), hay lỗi sai điển hình (\`detected_error\`).
3. Thẻ học tập AS Learning (\`as_learning_cards\`):
   - Tạo 3 thẻ súc tích tập trung vào những lỗ hổng nổi bật nhất (hoặc mẹo duy trì phong độ nếu học sinh làm chủ tốt).
   - Mỗi thẻ có \`title\`, \`status_label\`, \`encouragement\` (1-2 câu khích lệ), \`micro_action\` (1 hành động cụ thể học sinh có thể tự áp dụng ngay khi chơi Đảo Tỉ Lệ), \`game_id\`.
4. Mức năng lực (\`competency_level\`):
   - 1 = Khởi động (Nhận biết), 2 = Tăng tốc (Thông hiểu), 3 = Chinh phục (Vận dụng).
   - Bám sát khung năng lực định lượng tham chiếu (\`baseline\`) do hệ thống cung cấp; chỉ điều chỉnh khi có bằng chứng rõ ràng từ vòng xác thực.`;

export const DIAGNOSTIC_REPORT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    competency_level: {
      type: 'integer',
      description: '1 (Khởi động), 2 (Tăng tốc), hoặc 3 (Chinh phục)',
    },
    competency_title: { type: 'string' },
    student_greeting: {
      type: 'string',
      description: 'Lời chào khích lệ cho học sinh lớp 4, tuyệt đối không nhắc số giây hay thời gian làm bài',
    },
    strengths: {
      type: 'array',
      items: { type: 'string' },
    },
    gaps: {
      type: 'array',
      items: { type: 'string' },
    },
    teacher_summary: { type: 'string' },
    teacher_recommendations: {
      type: 'array',
      items: { type: 'string' },
    },
    as_learning_cards: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          status_label: { type: 'string' },
          encouragement: { type: 'string' },
          micro_action: { type: 'string' },
          game_id: {
            type: 'string',
            enum: ['game1', 'game2', 'game3', 'game4'],
          },
        },
        required: ['title', 'status_label', 'encouragement', 'micro_action', 'game_id'],
      },
    },
    station_recommendations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          game_id: {
            type: 'string',
            enum: ['game1', 'game2', 'game3', 'game4'],
          },
          recommended_start_level: { type: 'integer' },
          unlock_recommended: { type: 'boolean' },
          reason: { type: 'string' },
        },
        required: ['game_id', 'recommended_start_level', 'unlock_recommended', 'reason'],
      },
    },
  },
  required: [
    'competency_level',
    'competency_title',
    'student_greeting',
    'strengths',
    'gaps',
    'teacher_summary',
    'teacher_recommendations',
    'as_learning_cards',
    'station_recommendations',
  ],
};

export function buildDiagnosticReportPrompt(params: {
  studentName: string;
  topic: string;
  labeledItems: TelemetryLabeledItem[];
  verificationResults: VerificationResultItem[];
  statusSummary: TelemetryStatusSummary;
}): string {
  const baseline = computeDiagnosticBaseline(params.labeledItems);

  const itemLines = params.labeledItems.map((item) => {
    const errPart = item.detected_error ? ` | Lỗi: ${item.detected_error}` : '';
    const verPart = item.verified ? ' | Đã qua câu xác thực' : '';
    return `- ${item.question_id} (${item.game_id}, Mức ${item.cognitive_level}, "${item.knowledge_unit}"): chọn ${item.selected_option}/${item.correct_option}, ${item.is_correct ? 'ĐÚNG' : 'SAI'}, ${item.student_time_sec}s (min ${item.min_time_sec}s, target ${item.target_time_sec}s), nhãn đầu=${item.initial_status}, nhãn cuối=${item.final_status}${verPart}${errPart}`;
  });

  const verLines =
    params.verificationResults.length > 0
      ? params.verificationResults.map(
          (v) =>
            `- ${v.verification_question_id} (xác thực ${v.parent_question_id}): chọn ${v.selected_option}/${v.correct_option}, ${v.is_correct ? 'ĐÚNG' : 'SAI'}, ${v.student_time_sec}s, kết luận=${v.resolved_status}${v.detected_error ? ` | Lỗi: ${v.detected_error}` : ''}`
        )
      : ['(Không có câu xác thực phụ)'];

  return [
    `Học sinh: ${params.studentName}`,
    `Chủ đề: ${params.topic}`,
    '',
    '=== TỔNG HỢP 5 NHÃN TẦNG 1 ===',
    `MASTERED: ${params.statusSummary.MASTERED}, SLOW_MASTERY: ${params.statusSummary.SLOW_MASTERY}, SUSPECTED_GUESS: ${params.statusSummary.SUSPECTED_GUESS}, COGNITIVE_STRUGGLE: ${params.statusSummary.COGNITIVE_STRUGGLE}, CARELESS_RUSH: ${params.statusSummary.CARELESS_RUSH}`,
    '',
    '=== KHUNG ĐỊNH LƯỢNG THAM CHIẾU (BASELINE) ===',
    `Mức năng lực gợi ý: ${baseline.competency_level}`,
    `Điểm bắt đầu gợi ý: game1=Ca ${baseline.recommended_start_levels.game1}, game2=Ca ${baseline.recommended_start_levels.game2}, game3=Ca ${baseline.recommended_start_levels.game3}, game4=Ca ${baseline.recommended_start_levels.game4}`,
    `Gợi ý mở khóa: game1=${baseline.recommended_unlocks.game1}, game2=${baseline.recommended_unlocks.game2}, game3=${baseline.recommended_unlocks.game3}, game4=${baseline.recommended_unlocks.game4}`,
    '',
    '=== CHI TIẾT 12 CÂU CHÍNH ===',
    ...itemLines,
    '',
    '=== KẾT QUẢ VÒNG XÁC THỰC NHANH ===',
    ...verLines,
    '',
    'Hãy xuất đúng JSON theo schema đã quy định.',
  ].join('\n');
}

function clampLevel(raw: unknown, fallback: 1 | 2 | 3): 1 | 2 | 3 {
  const num = Number(raw);
  if (num === 1 || num === 2 || num === 3) return num;
  if (Number.isFinite(num)) {
    if (num <= 1) return 1;
    if (num >= 3) return 3;
    return 2;
  }
  return fallback;
}

function cleanGameId(raw: unknown): GameId {
  if (raw === 'game1' || raw === 'game2' || raw === 'game3' || raw === 'game4') {
    return raw;
  }
  return 'game1';
}

function cleanStringList(raw: unknown, maxLen: number): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => (typeof entry === 'string' ? entry.trim() : ''))
    .filter(Boolean)
    .slice(0, maxLen);
}

/**
 * Strips accidental timer/seconds phrasing from student-facing copy so students
 * never feel pressured by silent telemetry metrics.
 */
export function sanitizeStudentFacingText(text: string): string {
  return text
    .replace(/\b\d+([.,]\d+)?\s*(giây|s\b|phút)/gi, 'một lúc')
    .replace(/thời gian làm bài/gi, 'nhịp độ suy nghĩ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function parseAndNormalizeAiReport(params: {
  rawJsonText: string;
  labeledItems: TelemetryLabeledItem[];
  modelUsed?: string;
}): DiagnosticAiReport {
  const baseline = computeDiagnosticBaseline(params.labeledItems);
  const cleanedRaw = params.rawJsonText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  const parsed = JSON.parse(cleanedRaw) as Record<string, unknown>;
  const competencyLevel = clampLevel(parsed.competency_level, baseline.competency_level);
  const defaultMeta = COMPETENCY_META[competencyLevel];

  const rawCards = Array.isArray(parsed.as_learning_cards) ? parsed.as_learning_cards : [];
  const asLearningCards: AsLearningCard[] = rawCards
    .slice(0, 4)
    .map((item, idx) => {
      const rec = (item ?? {}) as Record<string, unknown>;
      const title = typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : `Mẹo học số ${idx + 1}`;
      const statusLabel =
        typeof rec.status_label === 'string' && rec.status_label.trim()
          ? rec.status_label.trim()
          : 'Tự kiểm tra';
      const encouragement = sanitizeStudentFacingText(
        typeof rec.encouragement === 'string' && rec.encouragement.trim()
          ? rec.encouragement
          : 'Em cứ bình tĩnh đọc kỹ đề từng bước nhé!'
      );
      const microAction = sanitizeStudentFacingText(
        typeof rec.micro_action === 'string' && rec.micro_action.trim()
          ? rec.micro_action
          : 'Đọc nhẩm lại đề bài và kiểm tra mẫu số trước khi chọn đáp án.'
      );
      return {
        id: `as-card-${idx + 1}`,
        title: sanitizeStudentFacingText(title),
        status_label: sanitizeStudentFacingText(statusLabel),
        encouragement,
        micro_action: microAction,
        game_id: cleanGameId(rec.game_id),
      };
    });

  const rawStations = Array.isArray(parsed.station_recommendations)
    ? parsed.station_recommendations
    : [];
  const stationByGame = new Map<GameId, StationRecommendation>();
  for (const rawItem of rawStations) {
    const rec = (rawItem ?? {}) as Record<string, unknown>;
    const gid = cleanGameId(rec.game_id);
    stationByGame.set(gid, {
      game_id: gid,
      recommended_start_level: clampLevel(
        rec.recommended_start_level,
        baseline.recommended_start_levels[gid]
      ),
      unlock_recommended:
        gid === 'game1'
          ? true
          : typeof rec.unlock_recommended === 'boolean'
          ? rec.unlock_recommended
          : baseline.recommended_unlocks[gid],
      reason:
        typeof rec.reason === 'string' && rec.reason.trim()
          ? rec.reason.trim()
          : `Phù hợp để bắt đầu từ Ca ${baseline.recommended_start_levels[gid]} tại ${GAME_DISPLAY_NAMES[gid]}.`,
    });
  }

  const stationRecommendations: StationRecommendation[] = GAME_IDS.map((gid) => {
    const existing = stationByGame.get(gid);
    if (existing) return existing;
    return {
      game_id: gid,
      recommended_start_level: baseline.recommended_start_levels[gid],
      unlock_recommended: gid === 'game1' ? true : baseline.recommended_unlocks[gid],
      reason: `Đề xuất khởi hành từ Ca ${baseline.recommended_start_levels[gid]} tại ${GAME_DISPLAY_NAMES[gid]}.`,
    };
  });

  const game1Rec = stationRecommendations.find((s) => s.game_id === 'game1');

  return {
    competency_level: competencyLevel,
    competency_title:
      typeof parsed.competency_title === 'string' && parsed.competency_title.trim()
        ? sanitizeStudentFacingText(parsed.competency_title.trim())
        : defaultMeta.title,
    student_greeting: sanitizeStudentFacingText(
      typeof parsed.student_greeting === 'string' && parsed.student_greeting.trim()
        ? parsed.student_greeting
        : defaultMeta.subtitle
    ),
    strengths: cleanStringList(parsed.strengths, 4),
    gaps: cleanStringList(parsed.gaps, 4),
    teacher_summary:
      typeof parsed.teacher_summary === 'string' && parsed.teacher_summary.trim()
        ? parsed.teacher_summary.trim()
        : `Học sinh đạt khung năng lực Mức ${competencyLevel} (${defaultMeta.shortLabel}).`,
    teacher_recommendations: cleanStringList(parsed.teacher_recommendations, 4),
    as_learning_cards:
      asLearningCards.length > 0
        ? asLearningCards
        : [
            {
              id: 'as-card-1',
              title: 'Đọc kỹ đề từng bước',
              status_label: 'Mẹo học tập',
              encouragement: 'Mỗi bài toán phân số đều dễ hơn khi em làm thật bình tĩnh!',
              micro_action: 'Gạch chân tử số, mẫu số và câu hỏi chính trước khi chọn đáp án.',
              game_id: 'game1',
            },
          ],
    station_recommendations: stationRecommendations,
    recommended_game1_start_level:
      game1Rec?.recommended_start_level ?? baseline.recommended_game1_start_level,
    generated_at: new Date().toISOString(),
    model_used: params.modelUsed,
  };
}

export function extractStartLevelsFromReport(
  report: DiagnosticAiReport
): Record<GameId, 1 | 2 | 3> {
  const result: Record<GameId, 1 | 2 | 3> = {
    game1: report.recommended_game1_start_level ?? 1,
    game2: 1,
    game3: 1,
    game4: 1,
  };
  for (const item of report.station_recommendations ?? []) {
    if (GAME_IDS.includes(item.game_id)) {
      result[item.game_id] = item.recommended_start_level;
    }
  }
  return result;
}

export function extractRecommendedUnlocksFromReport(
  report: DiagnosticAiReport
): Record<GameId, boolean> {
  const result: Record<GameId, boolean> = {
    game1: true,
    game2: false,
    game3: false,
    game4: false,
  };
  for (const item of report.station_recommendations ?? []) {
    if (GAME_IDS.includes(item.game_id)) {
      result[item.game_id] = item.game_id === 'game1' ? true : Boolean(item.unlock_recommended);
    }
  }
  return result;
}

export function getStartLevelVietnameseLabel(level: 1 | 2 | 3): string {
  if (level === 2) return 'Ca 2 – Thông hiểu';
  if (level === 3) return 'Ca 3 – Vận dụng';
  return 'Ca 1 – Nhận biết';
}
