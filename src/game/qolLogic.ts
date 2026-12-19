import type { OrderSpec, ShiftNumber } from './types';

/** Number of initial completed questions where gentle Idle Hints stay active */
export const IDLE_ONBOARDING_LIMIT = 6;

/** Inactivity delay before triggering a gentle idle hint (ms) */
export const IDLE_DELAY_MS = 5500;

export type ServeSource = 'drag' | 'bell';

export type PreSubmitAction =
  | 'grade_now'
  | 'soft_drag_warning'
  | 'bell_confirm_modal';

export interface PreSubmitDecisionInput {
  isCorrect: boolean;
  source: ServeSource;
  remainingShiftWarnings: number;
  alreadyWarnedOrder: boolean;
}

export interface PreSubmitDecision {
  action: PreSubmitAction;
  nextRemainingShiftWarnings: number;
  markOrderWarned: boolean;
}

/**
 * Fixed warning allowance per shift based on difficulty:
 * - Shift 1 (Easy): 3 warnings
 * - Shift 2 (Medium): 2 warnings
 * - Shift 3 (Hard): 1 warning
 */
export function getShiftWarningBudget(shift: ShiftNumber): number {
  if (shift === 1) return 3;
  if (shift === 2) return 2;
  return 1;
}

export function createInitialShiftWarningBudgets(): Record<ShiftNumber, number> {
  return {
    1: getShiftWarningBudget(1),
    2: getShiftWarningBudget(2),
    3: getShiftWarningBudget(3),
  };
}

/**
 * Decides whether an incorrect submission should trigger a gentle pre-submit warning
 * (once per order max, bounded by shift budget) or proceed immediately to normal grading.
 *
 * - Dragging a wrong plate -> soft gentle warning banner & return plate (keeps combo)
 * - Ringing the bell with a wrong dish -> confirmation dialog ("Kiểm tra lại" vs "Vẫn đưa cho khách")
 */
export function decidePreSubmitWarning(
  input: PreSubmitDecisionInput
): PreSubmitDecision {
  const { isCorrect, source, remainingShiftWarnings, alreadyWarnedOrder } = input;

  if (isCorrect || alreadyWarnedOrder || remainingShiftWarnings <= 0) {
    return {
      action: 'grade_now',
      nextRemainingShiftWarnings: Math.max(0, remainingShiftWarnings),
      markOrderWarned: alreadyWarnedOrder,
    };
  }

  return {
    action: source === 'bell' ? 'bell_confirm_modal' : 'soft_drag_warning',
    nextRemainingShiftWarnings: Math.max(0, remainingShiftWarnings - 1),
    markOrderWarned: true,
  };
}

export type IdleHintStep =
  | 'none'
  | 'cut_laser'
  | 'pick_slice'
  | 'drag_plate'
  | 'fill_bill'
  | 'ring_bell'
  | 'pour_jug'
  | 'sync_or_drain';

export interface IdleHintInput {
  hiddenOnboardingCount: number;
  order: OrderSpec;
  currentBoardCuts: number;
  plateSliceCount: number;
  billNum: number | null;
  billDen: number | null;
  pitcherHasLiquid: boolean;
  allJugsPoured: boolean;
  drainedNum: number;
}

/**
 * Computes the exact context-aware gentle idle hint step when a student pauses
 * during their first IDLE_ONBOARDING_LIMIT (6) questions.
 */
export function computeIdleHintStep(input: IdleHintInput): IdleHintStep {
  if (input.hiddenOnboardingCount >= IDLE_ONBOARDING_LIMIT) {
    return 'none';
  }

  const { order } = input;

  if (order.station === 'pizza') {
    if (order.pizzaMechanic === 'read_write_fraction') {
      if (input.billNum === null || input.billDen === null) {
        return 'fill_bill';
      }
      return 'ring_bell';
    }

    if (input.plateSliceCount > 0) {
      return 'drag_plate';
    }

    const defaultCuts = order.defaultCuts ?? 2;
    if (
      order.recommendedCuts &&
      input.currentBoardCuts === defaultCuts &&
      order.recommendedCuts !== defaultCuts
    ) {
      return 'cut_laser';
    }

    return 'pick_slice';
  }

  // Juice station
  if (order.juiceMechanic === 'subtract_drain') {
    return input.drainedNum > 0 ? 'ring_bell' : 'sync_or_drain';
  }

  if (input.pitcherHasLiquid && input.allJugsPoured) {
    return 'ring_bell';
  }

  return 'pour_jug';
}

export function getSoftDragWarningMessage(order: OrderSpec): string {
  if (order.pizzaMechanic === 'read_write_fraction') {
    return 'Khoan đã! Bạn đã chắc chắn phân số ghi trên Tờ Hóa Đơn khớp với đĩa bánh chưa? Kiểm tra lại hoặc kéo lên lần nữa nhé!';
  }
  if (order.juiceMechanic === 'subtract_drain') {
    return 'Khoan đã! Mực nước trong Ly Mang Đi chưa khớp vạch cần rót, bạn kiểm tra lại hoặc kéo ly lên lần nữa nhé!';
  }
  if (order.station === 'juice') {
    return 'Khoan đã! Bạn đã chắc chắn lượng từng vị nước ép khớp với yêu cầu chưa? Kiểm tra lại hoặc kéo ly lên lần nữa nhé!';
  }
  return 'Khoan đã! Bạn đã chắc chắn số phần trên khay khớp với yêu cầu của khách chưa? Kiểm tra lại hoặc kéo khay lên lần nữa nhé!';
}

export function getBellConfirmMessage(order: OrderSpec): string {
  if (order.pizzaMechanic === 'read_write_fraction') {
    return 'Bạn đã chắc chắn với phân số ghi trên Tờ Hóa Đơn chưa? Hãy đếm lại số miếng trên đĩa và tổng số phần của chiếc bánh nhé!';
  }
  if (order.station === 'juice') {
    return 'Bạn đã chắc chắn với lượng nước ép trong bình chưa? Hãy kiểm tra lại từng vị và các vạch đo thật kỹ nhé!';
  }
  return 'Bạn đã chắc chắn với số phần pizza trên khay chưa? Hãy kiểm tra lại số phần trên bánh và trên khay nhé!';
}
