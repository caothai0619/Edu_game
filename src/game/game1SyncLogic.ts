import { ORDERS } from './orders';
import { createInitialOrderStats } from './fractionMath';
import type { OrderAttemptStats } from './types';
import {
  AI_CHAT_STORAGE_KEY,
  parseTutorResponse,
  type AiChatLogEntry,
  type TutorCategory,
} from './aiTutor';

export type Game1LevelTier = 'nhan_biet' | 'thong_hieu' | 'van_dung';

export const LEGACY_GAME1_STORAGE_KEY = 'qast_fraction_game_v1';

export interface GameProgressRow {
  student_id: string;
  game_id: 'game1';
  order_id: number;
  level_tier: Game1LevelTier;
  completed: boolean;
  first_try_correct: boolean;
  wrong_attempts: number;
  stars_earned: number;
  updated_at: string;
}

export interface AiChatLogRow {
  id: string;
  student_id: string;
  game_id: 'game1';
  order_id: number;
  sender: 'student' | 'robot';
  message: string;
  category: TutorCategory | null;
  created_at?: string;
}

const VALID_TUTOR_CATEGORIES = new Set<TutorCategory>([
  'GOI_Y',
  'KIEN_THUC',
  'NGOAI_LE',
  'GIAO_TIEP',
]);

/**
 * Maps Order ID (1..9) to its curriculum cognitive level_tier in Supabase `game_progress`.
 */
export function getLevelTierForOrder(orderId: number): Game1LevelTier {
  if (orderId <= 3) return 'nhan_biet';
  if (orderId <= 6) return 'thong_hieu';
  return 'van_dung';
}

/**
 * Maps `students.assigned_start_level.game1` (1, 2, or 3) to the starting order ID:
 * - 1 -> Shift 1, Order 1
 * - 2 -> Shift 2, Order 4
 * - 3 -> Shift 3, Order 7
 */
export function getStartOrderIdFromAssignedLevel(
  assignedStartLevel?: number | null
): number {
  if (assignedStartLevel === 2) return 4;
  if (assignedStartLevel === 3) return 7;
  return 1;
}

/**
 * Resolves the order to open when entering Game 1:
 * Finds the first uncompleted order starting from `assigned_start_level.game1` (1, 4, or 7).
 * If every order from that start point through Order 9 is already completed, opens Order 9.
 */
export function resolveInitialOrderId(
  assignedStartLevel: number | undefined | null,
  progressRows: GameProgressRow[]
): number {
  const startOrderId = getStartOrderIdFromAssignedLevel(assignedStartLevel);
  const completedSet = new Set<number>();
  for (const row of progressRows) {
    if (row.completed && row.order_id >= 1 && row.order_id <= 9) {
      completedSet.add(row.order_id);
    }
  }

  for (let orderId = startOrderId; orderId <= 9; orderId++) {
    if (!completedSet.has(orderId)) {
      return orderId;
    }
  }

  return 9;
}

export function sumTotalStarsFromProgressRows(
  rows: Array<{ stars_earned?: number | null }>
): number {
  let total = 0;
  for (const row of rows) {
    const val = Number(row.stars_earned ?? 0);
    if (Number.isFinite(val) && val > 0) {
      total += Math.round(val);
    }
  }
  return total;
}

export interface HydratedGame1State {
  currentOrderId: number;
  orderStats: Record<number, OrderAttemptStats>;
  unlockedFormulas: string[];
  hiddenOnboardingCount: number;
  game1StarsSum: number;
}

/**
 * Hydrates isolated per-student Game 1 state strictly from Supabase `game_progress` rows.
 * Brand-new students with empty rows start cleanly at 0 completed orders and 0 stars.
 */
export function hydrateGame1ProgressFromRows(
  progressRows: GameProgressRow[],
  assignedStartLevel?: number | null
): HydratedGame1State {
  const orderStats = createInitialOrderStats();
  const completedIds = new Set<number>();

  for (const row of progressRows) {
    const orderId = Number(row.order_id);
    if (!orderStats[orderId]) continue;

    const wrongCount = Math.max(0, Math.round(Number(row.wrong_attempts ?? 0) || 0));
    const starsEarned = Math.max(0, Math.round(Number(row.stars_earned ?? 0) || 0));
    const completed = Boolean(row.completed);

    orderStats[orderId] = {
      ...orderStats[orderId],
      completed,
      wrongCount,
      attemptsCount: completed ? Math.max(1, wrongCount + 1) : wrongCount,
      firstTryCorrect: Boolean(row.first_try_correct),
      starsEarned,
    };

    if (completed) {
      completedIds.add(orderId);
    }
  }

  const unlockedFormulas: string[] = [];
  for (const order of ORDERS) {
    if (order.formulaReveal && completedIds.has(order.id)) {
      unlockedFormulas.push(order.formulaReveal);
    }
  }

  const currentOrderId = resolveInitialOrderId(assignedStartLevel, progressRows);
  const game1StarsSum = sumTotalStarsFromProgressRows(progressRows);

  return {
    currentOrderId,
    orderStats,
    unlockedFormulas,
    hiddenOnboardingCount: completedIds.size,
    game1StarsSum,
  };
}

/**
 * Builds the exact Supabase `game_progress` upsert payload on completing an order:
 * - Preserves `first_try_correct` if the order was already completed earlier.
 * - Keeps the highest `stars_earned` when replaying an already-completed order.
 */
export function buildOrderCompletionUpsertPayload(params: {
  studentId: string;
  orderId: number;
  existingStat?: OrderAttemptStats;
  earnedStarsThisRun: number;
  nowIso?: string;
}): GameProgressRow {
  const { studentId, orderId, existingStat, earnedStarsThisRun, nowIso } = params;
  const wrongAttempts = Math.max(0, Math.round(existingStat?.wrongCount ?? 0));
  const wasAlreadyCompleted = Boolean(existingStat?.completed);
  const firstTryCorrect = wasAlreadyCompleted
    ? Boolean(existingStat?.firstTryCorrect)
    : wrongAttempts === 0;
  const prevBestStars = Math.max(0, Math.round(existingStat?.starsEarned ?? 0));
  const safeEarned = Math.max(0, Math.round(earnedStarsThisRun));
  const bestStars = Math.max(prevBestStars, safeEarned);

  return {
    student_id: studentId,
    game_id: 'game1',
    order_id: orderId,
    level_tier: getLevelTierForOrder(orderId),
    completed: true,
    first_try_correct: firstTryCorrect,
    wrong_attempts: wrongAttempts,
    stars_earned: bestStars,
    updated_at: nowIso ?? new Date().toISOString(),
  };
}

export function normalizeTutorCategory(raw: unknown): TutorCategory | null {
  if (typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase() as TutorCategory;
  return VALID_TUTOR_CATEGORIES.has(upper) ? upper : null;
}

export function mapAiChatLogRowToEntry(row: AiChatLogRow): AiChatLogEntry {
  const sender: 'student' | 'robot' = row.sender === 'robot' ? 'robot' : 'student';
  const rawMessage = String(row.message ?? '');
  const text = sender === 'robot' ? parseTutorResponse(rawMessage).text : rawMessage;
  const category = sender === 'student' ? null : normalizeTutorCategory(row.category);

  return {
    id: String(row.id ?? `db-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
    orderId: Number(row.order_id) || 1,
    timestamp: row.created_at ? String(row.created_at) : new Date().toISOString(),
    sender,
    text,
    category,
  };
}

/**
 * Removes legacy shared localStorage keys so progress/stars/chats never bleed across students.
 */
export function clearLegacySharedGameStorage(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(LEGACY_GAME1_STORAGE_KEY);
    window.localStorage.removeItem(AI_CHAT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
