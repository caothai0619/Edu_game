import { ORDERS } from '../game/orders';
import {
  getLevelTierForOrder,
  normalizeTutorCategory,
  type AiChatLogRow,
  type Game1LevelTier,
  type GameProgressRow,
} from '../game/game1SyncLogic';
import { parseTutorResponse, type TutorCategory } from '../game/aiTutor';
import {
  normalizeAssignedStartLevel,
  resolveGameUnlocked,
  type AssignedStartLevelMap,
  type ClassRecord,
  type GameId,
  type StudentRecord,
  type UnlockedGamesValue,
} from './islandLogic';

export type Game1StartLevel = 1 | 2 | 3;

export type AiChatFilterOption = 'ALL' | TutorCategory;

export interface TierCompletionCounts {
  nhan_biet: number;
  thong_hieu: number;
  van_dung: number;
}

export interface AiCategoryCounts {
  totalQuestions: number;
  GOI_Y: number;
  KIEN_THUC: number;
  NGOAI_LE: number;
  GIAO_TIEP: number;
  alertCount: number;
}

export interface StudentAnalytics {
  student: StudentRecord;
  completedCount: number;
  tiers: TierCompletionCounts;
  firstTryCorrectCount: number;
  totalWrongAttempts: number;
  ai: AiCategoryCounts;
  progressByOrder: Record<number, GameProgressRow>;
  chatLogs: NormalizedChatLogItem[];
}

export interface NormalizedChatLogItem {
  id: string;
  studentId: string;
  orderId: number;
  sender: 'student' | 'robot';
  message: string;
  category: TutorCategory | null;
  createdAt: string;
}

export interface ClassAnalyticsSummary {
  totalStudents: number;
  averageStars: number;
  game1CompletionRatePercent: number;
  totalCompletedOrders: number;
  totalPossibleOrders: number;
  totalAiAlerts: number;
  byStudentId: Record<string, StudentAnalytics>;
}

export interface StudentOrderDetailRow {
  orderId: number;
  orderTitle: string;
  shiftLabel: string;
  levelTier: Game1LevelTier;
  levelTierLabel: string;
  completed: boolean;
  firstTryCorrect: boolean | null;
  wrongAttempts: number;
  starsEarned: number;
  updatedAt: string | null;
}

export const LEVEL_TIER_LABELS: Record<Game1LevelTier, string> = {
  nhan_biet: 'Nhận biết',
  thong_hieu: 'Thông hiểu',
  van_dung: 'Vận dụng',
};

export const START_LEVEL_OPTIONS: Array<{ value: Game1StartLevel; label: string }> = [
  { value: 1, label: 'Ca 1 – Nhận biết (1)' },
  { value: 2, label: 'Ca 2 – Thông hiểu (2)' },
  { value: 3, label: 'Ca 3 – Vận dụng (3)' },
];

export const AI_CATEGORY_LABELS: Record<TutorCategory, string> = {
  GOI_Y: 'Gợi ý',
  KIEN_THUC: 'Kiến thức',
  NGOAI_LE: 'Ngoài lề',
  GIAO_TIEP: 'Giao tiếp',
};

export function normalizeChatLogRow(row: AiChatLogRow): NormalizedChatLogItem {
  const sender: 'student' | 'robot' = row.sender === 'robot' ? 'robot' : 'student';
  const rawMessage = String(row.message ?? '');
  const message = sender === 'robot' ? parseTutorResponse(rawMessage).text : rawMessage;
  const category = sender === 'student' ? null : normalizeTutorCategory(row.category);

  return {
    id: String(row.id ?? `${row.student_id}-${row.order_id}-${row.created_at ?? ''}`),
    studentId: String(row.student_id ?? ''),
    orderId: Number(row.order_id) || 1,
    sender,
    message,
    category,
    createdAt: row.created_at ? String(row.created_at) : '',
  };
}

export function isAlertCategory(category: TutorCategory | null | undefined): boolean {
  return category === 'GIAO_TIEP' || category === 'NGOAI_LE';
}

export function computeStudentAnalytics(
  student: StudentRecord,
  studentProgressRows: GameProgressRow[],
  studentChatRows: AiChatLogRow[]
): StudentAnalytics {
  const progressByOrder: Record<number, GameProgressRow> = {};

  for (const row of studentProgressRows) {
    if (row.game_id && row.game_id !== 'game1') continue;
    const orderId = Number(row.order_id);
    if (!Number.isInteger(orderId) || orderId < 1 || orderId > 9) continue;
    progressByOrder[orderId] = {
      ...row,
      order_id: orderId,
      level_tier:
        row.level_tier === 'nhan_biet' ||
        row.level_tier === 'thong_hieu' ||
        row.level_tier === 'van_dung'
          ? row.level_tier
          : getLevelTierForOrder(orderId),
      completed: Boolean(row.completed),
      first_try_correct: Boolean(row.first_try_correct),
      wrong_attempts: Math.max(0, Math.round(Number(row.wrong_attempts ?? 0) || 0)),
      stars_earned: Math.max(0, Math.round(Number(row.stars_earned ?? 0) || 0)),
    };
  }

  let completedCount = 0;
  let firstTryCorrectCount = 0;
  let totalWrongAttempts = 0;
  const tiers: TierCompletionCounts = {
    nhan_biet: 0,
    thong_hieu: 0,
    van_dung: 0,
  };

  for (let orderId = 1; orderId <= 9; orderId++) {
    const row = progressByOrder[orderId];
    if (!row) continue;

    totalWrongAttempts += row.wrong_attempts;
    if (row.completed) {
      completedCount += 1;
      tiers[row.level_tier] += 1;
      if (row.first_try_correct) {
        firstTryCorrectCount += 1;
      }
    }
  }

  const normalizedChats = studentChatRows
    .filter((row) => !row.game_id || row.game_id === 'game1')
    .map(normalizeChatLogRow)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const ai: AiCategoryCounts = {
    totalQuestions: 0,
    GOI_Y: 0,
    KIEN_THUC: 0,
    NGOAI_LE: 0,
    GIAO_TIEP: 0,
    alertCount: 0,
  };

  for (const item of normalizedChats) {
    if (item.sender === 'student') {
      ai.totalQuestions += 1;
    } else if (item.category) {
      ai[item.category] += 1;
      if (isAlertCategory(item.category)) {
        ai.alertCount += 1;
      }
    }
  }

  return {
    student,
    completedCount,
    tiers,
    firstTryCorrectCount,
    totalWrongAttempts,
    ai,
    progressByOrder,
    chatLogs: normalizedChats,
  };
}

export function computeClassAnalytics(
  students: StudentRecord[],
  allProgressRows: GameProgressRow[],
  allChatRows: AiChatLogRow[]
): ClassAnalyticsSummary {
  const progressByStudent = new Map<string, GameProgressRow[]>();
  const chatsByStudent = new Map<string, AiChatLogRow[]>();

  for (const row of allProgressRows) {
    const list = progressByStudent.get(row.student_id);
    if (list) {
      list.push(row);
    } else {
      progressByStudent.set(row.student_id, [row]);
    }
  }

  for (const row of allChatRows) {
    const list = chatsByStudent.get(row.student_id);
    if (list) {
      list.push(row);
    } else {
      chatsByStudent.set(row.student_id, [row]);
    }
  }

  const byStudentId: Record<string, StudentAnalytics> = {};
  let totalStarsSum = 0;
  let totalCompletedOrders = 0;
  let totalAiAlerts = 0;

  for (const student of students) {
    const analytics = computeStudentAnalytics(
      student,
      progressByStudent.get(student.id) ?? [],
      chatsByStudent.get(student.id) ?? []
    );
    byStudentId[student.id] = analytics;
    totalStarsSum += Number.isFinite(student.total_stars) ? student.total_stars : 0;
    totalCompletedOrders += analytics.completedCount;
    totalAiAlerts += analytics.ai.alertCount;
  }

  const totalStudents = students.length;
  const totalPossibleOrders = totalStudents * 9;
  const averageStars =
    totalStudents > 0 ? Math.round((totalStarsSum / totalStudents) * 10) / 10 : 0;
  const game1CompletionRatePercent =
    totalPossibleOrders > 0
      ? Math.round((totalCompletedOrders / totalPossibleOrders) * 100)
      : 0;

  return {
    totalStudents,
    averageStars,
    game1CompletionRatePercent,
    totalCompletedOrders,
    totalPossibleOrders,
    totalAiAlerts,
    byStudentId,
  };
}

export function buildNineOrderRows(
  progressByOrder: Record<number, GameProgressRow>
): StudentOrderDetailRow[] {
  return ORDERS.map((order) => {
    const row = progressByOrder[order.id];
    const levelTier = row?.level_tier ?? getLevelTierForOrder(order.id);
    const completed = Boolean(row?.completed);

    return {
      orderId: order.id,
      orderTitle: order.shortBubbleTitle,
      shiftLabel: order.shiftLabel,
      levelTier,
      levelTierLabel: LEVEL_TIER_LABELS[levelTier],
      completed,
      firstTryCorrect: row ? Boolean(row.first_try_correct) : null,
      wrongAttempts: row ? row.wrong_attempts : 0,
      starsEarned: row ? row.stars_earned : 0,
      updatedAt: row?.updated_at ?? null,
    };
  });
}

/**
 * Filters a student's AI chat history by category.
 * When filtering by a specific robot category (e.g., NGOAI_LE, GIAO_TIEP), includes
 * the immediately preceding student message on the same order so the teacher sees
 * the student's question alongside the robot's categorized response.
 */
export function filterStudentAiChatLogs(
  chatLogs: NormalizedChatLogItem[],
  filter: AiChatFilterOption
): NormalizedChatLogItem[] {
  if (filter === 'ALL') return chatLogs;

  const includedIndices = new Set<number>();
  for (let i = 0; i < chatLogs.length; i++) {
    const item = chatLogs[i];
    if (item.category === filter) {
      includedIndices.add(i);
      const prev = i > 0 ? chatLogs[i - 1] : null;
      if (prev && prev.sender === 'student' && prev.orderId === item.orderId) {
        includedIndices.add(i - 1);
      }
    }
  }

  return chatLogs.filter((_, idx) => includedIndices.has(idx));
}

export function buildNextStartLevelPayload(
  current: AssignedStartLevelMap | undefined | null,
  newGame1Level: Game1StartLevel
): AssignedStartLevelMap {
  const normalized = normalizeAssignedStartLevel(current);
  return {
    ...normalized,
    game1: newGame1Level,
  };
}

export function buildNextStudentOverridePayload(
  currentOverride: UnlockedGamesValue,
  classUnlocked: UnlockedGamesValue,
  gameId: GameId
): Record<GameId, boolean> {
  const currentEffective: Record<GameId, boolean> = {
    game1: resolveGameUnlocked('game1', classUnlocked, currentOverride),
    game2: resolveGameUnlocked('game2', classUnlocked, currentOverride),
    game3: resolveGameUnlocked('game3', classUnlocked, currentOverride),
    game4: resolveGameUnlocked('game4', classUnlocked, currentOverride),
  };

  return {
    ...currentEffective,
    [gameId]: !currentEffective[gameId],
  };
}

export const CSV_HEADERS = [
  'Họ và tên',
  'Mã lớp',
  'Tổng sao',
  'Đơn hoàn thành (/9)',
  'Nhận biết (/3)',
  'Thông hiểu (/3)',
  'Vận dụng (/3)',
  'Số đơn đúng lần đầu',
  'Tổng số lần bấm sai',
  'Tổng lượt hỏi AI',
  'AI - Gợi ý',
  'AI - Kiến thức',
  'AI - Ngoài lề',
  'AI - Nhắc giao tiếp',
] as const;

export function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function buildCsvFilename(classCode: string): string {
  const safeCode = classCode.trim().replace(/[^A-Za-z0-9_-]/g, '_') || 'Lop';
  return `Bao_cao_Lop_${safeCode}.csv`;
}

export function buildClassReportCsv(
  classRecord: Pick<ClassRecord, 'class_code'>,
  students: StudentRecord[],
  classAnalytics: ClassAnalyticsSummary
): string {
  const headerLine = CSV_HEADERS.map(escapeCsvCell).join(',');
  const lines = [headerLine];

  for (const stu of students) {
    const stat = classAnalytics.byStudentId[stu.id];
    const rowValues: Array<string | number> = [
      stu.full_name,
      classRecord.class_code,
      stu.total_stars,
      stat ? stat.completedCount : 0,
      stat ? stat.tiers.nhan_biet : 0,
      stat ? stat.tiers.thong_hieu : 0,
      stat ? stat.tiers.van_dung : 0,
      stat ? stat.firstTryCorrectCount : 0,
      stat ? stat.totalWrongAttempts : 0,
      stat ? stat.ai.totalQuestions : 0,
      stat ? stat.ai.GOI_Y : 0,
      stat ? stat.ai.KIEN_THUC : 0,
      stat ? stat.ai.NGOAI_LE : 0,
      stat ? stat.ai.GIAO_TIEP : 0,
    ];
    lines.push(rowValues.map(escapeCsvCell).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}
