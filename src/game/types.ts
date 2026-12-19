export interface Fraction {
  num: number;
  den: number;
}

export type ShiftNumber = 1 | 2 | 3;

export type StationType = 'pizza' | 'juice';

export type CustomerSpecies = 'cat' | 'bear' | 'robot' | 'alien';

export type CustomerMood = 'waiting' | 'happy' | 'confused';

export type GameScreenState = 'title' | 'playing' | 'paused' | 'shift_complete' | 'victory';

export type JuiceFlavor = 'orange' | 'strawberry' | 'grape' | 'smoothie';

export interface JuiceJugSpec {
  id: string;
  label: string;
  flavor: JuiceFlavor;
  color: string;
  highlightColor: string;
  initialFraction: Fraction;
  /** Denominators available when tapping the Sync Ring on this jug */
  syncDenominators: number[];
}

export type PizzaMechanic =
  | 'single_cut'          // Order 1: 1 pizza, cut and pick target fraction
  | 'read_write_fraction' // Order 2: Pre-cut pizza (6 parts) + 5 slices on plate -> fill numerator & denominator bill
  | 'divide_share'        // Order 4: 3 pizzas shared among 4 guests -> 1 slice from each = 3/4
  | 'divide_over_one'     // Order 7: 5 mini pizzas shared among 4 VIPs -> 5/4 (1 whole + 1/4)
  | 'multi_step_left';    // Order 9: 2 whole pizzas, eat 3/4 + pack 5/8 -> serve remaining 5/8

export type JuiceMechanic =
  | 'add_same'         // Order 3: 1/5 + 2/5 = 3/5
  | 'add_unlike'       // Order 5: 1/2 + 1/4 = 3/4 (requires sync ring)
  | 'subtract_drain'   // Order 6: 7/8 pitcher, drain 1/4 (= 2/8) into cup, leaving 5/8
  | 'add_associative'; // Order 8: 1/4 + 5/6 + 3/4 = 11/6 (associative shortcut bonus!)

export interface SpeechPart {
  text?: string;
  fraction?: Fraction;
  highlight?: 'orange' | 'rose' | 'violet' | 'purple' | 'emerald' | 'sky' | 'amber';
}

export interface OrderSpec {
  id: number; // 1..9
  shift: ShiftNumber;
  shiftLabel: string;
  cognitiveLevel: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng';
  station: StationType;
  customer: CustomerSpecies;
  customerName: string;
  isVip?: boolean;
  /** Short, visual order badge text (no long instruction paragraphs) */
  shortBubbleTitle: string;
  /** Natural spoken customer request for conceptual Shift 1 orders */
  naturalSpeechText?: string;
  /** Rich natural spoken request with inline fractions for clear guidance */
  naturalSpeechParts?: SpeechPart[];
  /** Mathematical target fraction to serve */
  targetFraction: Fraction;
  /** Optional ghost silhouette hint inside speech bubble */
  showBubbleGhost?: boolean;
  /** Triggers the 3-second visual Concept Synthesis highlight (Denominator -> Numerator) on completion */
  showConceptSynthesis?: boolean;
  /** Pizza-specific config */
  pizzaMechanic?: PizzaMechanic;
  pizzaCount?: number;
  defaultCuts?: number;
  recommendedCuts?: number;
  /** For Order 2 read_write_fraction pre-placed slices */
  prePlacedSlicesCount?: number;
  /** For Order 4 & 7 formula badge fly-in */
  formulaReveal?: string;
  /** For Order 9 sub-trays */
  dineInTarget?: Fraction;
  takeoutTarget?: Fraction;
  /** Juice-specific config */
  juiceMechanic?: JuiceMechanic;
  jugs?: JuiceJugSpec[];
  /** Pitcher max capacity in whole units (1 for Orders 3/5/6, 2 for Order 8) */
  pitcherCapacity?: number;
  /** Order 6 starting liquid in main pitcher */
  initialPitcherFraction?: Fraction;
  /** Order 6 takeout cup target to drain */
  drainTargetFraction?: Fraction;
  /** Tutorial mechanic key for Ghost Hand 3-second intro */
  tutorialKey: string;
  /** Hint target identifier for Robot Helper spotlight after 2 misses */
  robotHintTarget: 'laser_slider' | 'slice_pick' | 'bill_fill' | 'jug_pour' | 'sync_ring' | 'drain_valve' | 'multi_tray';
  robotHintNumber?: number;
}

export interface OrderAttemptStats {
  orderId: number;
  shift: ShiftNumber;
  completed: boolean;
  attemptsCount: number;
  wrongCount: number;
  firstTryCorrect: boolean;
  robotHintsUsed: number;
  associativeBonusEarned?: boolean;
  starsEarned?: number;
}

export interface ShiftSummaryStats {
  shift: ShiftNumber;
  shiftName: string;
  cognitiveLevel: string;
  totalOrders: number;
  completedOrders: number;
  firstTryCount: number;
  firstTryRate: number; // 0..100
  robotHintsUsed: number;
}

export interface GameProgressState {
  currentOrderId: number;
  stars: number;
  combo: number;
  maxCombo: number;
  feverActive: boolean;
  soundEnabled: boolean;
  unlockedFormulas: string[];
  orderStats: Record<number, OrderAttemptStats>;
  /** Hidden counter tracking completed questions so idle onboarding hints only run on the first 6 questions */
  hiddenOnboardingCount?: number;
}
