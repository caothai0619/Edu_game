import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Flame,
  Home,
  Map as MapIcon,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  CustomerMood,
  GameProgressState,
  GameScreenState,
  ShiftNumber,
} from '../game/types';
import { getOrderById, ORDERS, SHIFT_INFO } from '../game/orders';
import {
  calculateStarReward,
  createInitialOrderStats,
  evaluateJuiceServe,
  evaluatePizzaServe,
  type ServeEvaluation,
} from '../game/fractionMath';
import {
  IDLE_DELAY_MS,
  IDLE_ONBOARDING_LIMIT,
  computeIdleHintStep,
  createInitialShiftWarningBudgets,
  decidePreSubmitWarning,
  getBellConfirmMessage,
  getSoftDragWarningMessage,
  type IdleHintStep,
  type ServeSource,
} from '../game/qolLogic';
import { soundEngine } from '../game/soundEngine';
import { TitleScreen } from './TitleScreen';
import { CustomerCharacter } from './CustomerCharacter';
import { RobotHelper } from './RobotHelper';
import { BrassBell } from './BrassBell';
import { PizzaStation, type PizzaServePayload } from './PizzaStation';
import { JuiceStation, type JuiceServePayload } from './JuiceStation';
import { CelebrationLayer, type ConceptSynthesisPhase } from './CelebrationLayer';
import { DragGuideOverlay, type DragGuideState } from './DragGuideOverlay';
import { AiTutorDrawer } from './AiTutorDrawer';
import {
  BATTERY_FALLBACK_MESSAGE,
  buildLiveKitchenContext,
  getRecentHistoryForApi,
  parseTutorResponse,
  type AiChatLogEntry,
} from '../game/aiTutor';
import {
  buildOrderCompletionUpsertPayload,
  clearLegacySharedGameStorage,
  getStartOrderIdFromAssignedLevel,
  hydrateGame1ProgressFromRows,
} from '../game/game1SyncLogic';
import type { StudentSession } from '../lib/islandLogic';
import {
  fetchStudentGame1ChatLogs,
  fetchStudentGame1Progress,
  fetchStudentTotalStarsFromProgress,
  insertStudentAiChatLog,
  upsertGame1OrderProgressAndSyncStars,
} from '../lib/supabaseService';

export interface Game1KitchenProps {
  student?: StudentSession | null;
  onBackToMap?: () => void;
  autoStartPlaying?: boolean;
  onTotalStarsChange?: (totalStars: number) => void;
}

const BACKDROP_IMG = '/src/assets/images/pizzeria_window_bg_1796995533832.jpg';

function createCleanInitialProgress(student?: StudentSession | null): GameProgressState {
  const assignedLevel = student?.assignedStartLevel?.game1 ?? 1;
  const startOrderId = getStartOrderIdFromAssignedLevel(assignedLevel);
  const initialStars =
    student && Number.isFinite(student.totalStars) ? Math.max(0, student.totalStars) : 0;

  return {
    currentOrderId: startOrderId,
    stars: initialStars,
    combo: 0,
    maxCombo: 0,
    feverActive: false,
    soundEnabled: true,
    unlockedFormulas: [],
    orderStats: createInitialOrderStats(),
    hiddenOnboardingCount: 0,
  };
}

function resolveIdleDelayMs(): number {
  if (typeof window !== 'undefined') {
    const raw = new URLSearchParams(window.location.search).get('idlems');
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed >= 100 && parsed <= 30000) {
      return parsed;
    }
  }
  return IDLE_DELAY_MS;
}

export function Game1Kitchen({
  student,
  onBackToMap,
  autoStartPlaying = true,
  onTotalStarsChange,
}: Game1KitchenProps) {
  const studentId = student?.studentId ?? null;
  const assignedStartLevel = student?.assignedStartLevel?.game1 ?? 1;

  const [progress, setProgress] = useState<GameProgressState>(() =>
    createCleanInitialProgress(student)
  );
  const [screen, setScreen] = useState<GameScreenState>(() => {
    if (autoStartPlaying) return 'playing';
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        return 'playing';
      }
    }
    return 'title';
  });
  const [selectedTitleShift, setSelectedTitleShift] = useState<ShiftNumber>(() => {
    if (assignedStartLevel === 2) return 2;
    if (assignedStartLevel === 3) return 3;
    return 1;
  });
  const [notebookOpen, setNotebookOpen] = useState<boolean>(false);

  // AI Tutor Side Drawer & per-student chat logs hydrated from Supabase `ai_chat_logs`
  const [aiTutorOpen, setAiTutorOpen] = useState<boolean>(false);
  const [aiTutorTyping, setAiTutorTyping] = useState<boolean>(false);
  const [aiChatLogs, setAiChatLogs] = useState<AiChatLogEntry[]>([]);

  // Live order interaction state
  const [customerMood, setCustomerMood] = useState<CustomerMood>('waiting');
  const [lastEval, setLastEval] = useState<ServeEvaluation | null>(null);
  const [consecutiveMisses, setConsecutiveMisses] = useState<number>(0);
  const [robotHintActive, setRobotHintActive] = useState<boolean>(false);
  const [plateDraggingToCustomer, setPlateDraggingToCustomer] = useState<boolean>(false);
  const [dragGuide, setDragGuide] = useState<DragGuideState | null>(null);
  const [stationResetSignal, setStationResetSignal] = useState<number>(0);
  const [orderBonusPending, setOrderBonusPending] = useState<number>(0);

  // QoL Pre-submit gentle warning state (difficulty-scaled shift budgets, max 1 warning/question)
  const [shiftWarningBudgets, setShiftWarningBudgets] = useState<Record<ShiftNumber, number>>(
    () => createInitialShiftWarningBudgets()
  );
  const [warnedOnCurrentOrder, setWarnedOnCurrentOrder] = useState<boolean>(false);
  const [softDragWarningText, setSoftDragWarningText] = useState<string | null>(null);
  const [bellConfirmPending, setBellConfirmPending] = useState<{
    evaluation: ServeEvaluation;
    message: string;
  } | null>(null);

  // QoL Idle hint state (active only while hiddenOnboardingCount < 6)
  const [idleActive, setIdleActive] = useState<boolean>(false);
  const [idleTick, setIdleTick] = useState<number>(0);
  const [payloadTick, setPayloadTick] = useState<number>(0);

  // Zero-Text Ghost Hand: visible for first 3s of each unseen mechanic, vanishes on first touch
  const [seenTutorials, setSeenTutorials] = useState<Set<string>>(() => new Set());
  const [ghostHandVisible, setGhostHandVisible] = useState<boolean>(false);

  // Celebration & Order 1 Concept Synthesis state
  const [burstKey, setBurstKey] = useState<number>(0);
  const [lastStarsEarned, setLastStarsEarned] = useState<number>(0);
  const [formulaFlyText, setFormulaFlyText] = useState<string | null>(null);
  const [conceptPhase, setConceptPhase] = useState<ConceptSynthesisPhase>('idle');
  const [completedShiftNumber, setCompletedShiftNumber] = useState<ShiftNumber>(1);

  // Refs holding latest station payloads so Brass Bell always evaluates live dish
  const pizzaPayloadRef = useRef<PizzaServePayload>({ plateSlices: [], currentBoardCuts: 2 });
  const juicePayloadRef = useRef<JuiceServePayload>({ pitcherAmount: { num: 0, den: 1 } });
  const advanceTimerRef = useRef<number | null>(null);
  const conceptTimerRef = useRef<number | null>(null);
  const softWarningTimerRef = useRef<number | null>(null);
  const confusedTimerRef = useRef<number | null>(null);

  const currentOrder = getOrderById(progress.currentOrderId);
  const hiddenOnboardingCount = progress.hiddenOnboardingCount ?? 0;

  // Clear legacy shared localStorage keys on mount so progress never bleeds across students
  useEffect(() => {
    clearLegacySharedGameStorage();
  }, []);

  // Sync sound engine
  useEffect(() => {
    soundEngine.setEnabled(progress.soundEnabled);
  }, [progress.soundEnabled]);

  // Hydrate per-student progress (`game_progress`), total stars, and AI chat logs (`ai_chat_logs`) from Supabase
  useEffect(() => {
    if (!studentId) return;
    let active = true;

    Promise.all([
      fetchStudentGame1Progress(studentId),
      fetchStudentGame1ChatLogs(studentId),
      fetchStudentTotalStarsFromProgress(studentId),
    ])
      .then(([progressRows, chatLogs, allStarsSummary]) => {
        if (!active) return;

        const hydrated = hydrateGame1ProgressFromRows(progressRows, assignedStartLevel);
        const resolvedTotalStars = allStarsSummary?.hasRows
          ? allStarsSummary.totalStars
          : Math.max(0, Number(student?.totalStars ?? 0) || 0);

        setProgress((prev) => ({
          ...prev,
          currentOrderId: hydrated.currentOrderId,
          stars: resolvedTotalStars,
          orderStats: hydrated.orderStats,
          unlockedFormulas: hydrated.unlockedFormulas,
          hiddenOnboardingCount: hydrated.hiddenOnboardingCount,
        }));
        setStationResetSignal((s) => s + 1);
        setAiChatLogs((prev) => (prev.length === 0 ? chatLogs : [...chatLogs, ...prev]));

        if (allStarsSummary?.hasRows) {
          onTotalStarsChange?.(resolvedTotalStars);
        }
      })
      .catch((err) => {
        console.error('Hydrate Game 1 student state error:', err);
      });

    return () => {
      active = false;
    };
  }, [studentId, assignedStartLevel]);

  // Mirror game state to document.body.dataset.state
  useEffect(() => {
    const mapped =
      screen === 'title'
        ? 'title'
        : screen === 'playing'
          ? 'playing'
          : screen === 'paused'
            ? 'paused'
            : 'gameover';
    document.body.dataset.state = mapped;
  }, [screen]);

  // Ghost Hand 3-second intro timer per new tutorialKey
  useEffect(() => {
    if (screen !== 'playing') {
      setGhostHandVisible(false);
      return;
    }
    if (seenTutorials.has(currentOrder.tutorialKey)) {
      setGhostHandVisible(false);
      return;
    }
    setGhostHandVisible(true);
    const t = window.setTimeout(() => {
      setGhostHandVisible(false);
      setSeenTutorials((prev) => new Set(prev).add(currentOrder.tutorialKey));
    }, 3000);
    return () => window.clearTimeout(t);
  }, [screen, currentOrder.tutorialKey, seenTutorials]);

  const dismissConfusedFeedback = useCallback(() => {
    if (confusedTimerRef.current !== null) {
      window.clearTimeout(confusedTimerRef.current);
      confusedTimerRef.current = null;
    }
    setCustomerMood((curr) => (curr === 'confused' ? 'waiting' : curr));
  }, []);

  const dismissGhostHand = useCallback(() => {
    setGhostHandVisible((wasVisible) => {
      if (wasVisible) {
        setSeenTutorials((prev) => new Set(prev).add(currentOrder.tutorialKey));
      }
      return false;
    });
    setIdleActive(false);
    setIdleTick((t) => t + 1);
    setSoftDragWarningText(null);
    dismissConfusedFeedback();
  }, [currentOrder.tutorialKey, dismissConfusedFeedback]);

  // Idle timer: gently activates after ~5.5s of inactivity ONLY during the first 6 hidden onboarding questions
  useEffect(() => {
    if (
      screen !== 'playing' ||
      customerMood !== 'waiting' ||
      bellConfirmPending !== null ||
      notebookOpen ||
      aiTutorOpen ||
      dragGuide?.active ||
      hiddenOnboardingCount >= IDLE_ONBOARDING_LIMIT
    ) {
      setIdleActive(false);
      return;
    }

    const delayMs = resolveIdleDelayMs();
    const timer = window.setTimeout(() => {
      setIdleActive(true);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    screen,
    customerMood,
    bellConfirmPending,
    notebookOpen,
    aiTutorOpen,
    dragGuide?.active,
    hiddenOnboardingCount,
    currentOrder.id,
    idleTick,
  ]);

  // Compute live context-aware idle hint step
  const idleHintStep: IdleHintStep = idleActive
    ? computeIdleHintStep({
        hiddenOnboardingCount,
        order: currentOrder,
        currentBoardCuts: pizzaPayloadRef.current.currentBoardCuts,
        plateSliceCount: pizzaPayloadRef.current.plateSlices.length,
        billNum: pizzaPayloadRef.current.billAnswer?.num ?? null,
        billDen: pizzaPayloadRef.current.billAnswer?.den ?? null,
        pitcherHasLiquid: juicePayloadRef.current.pitcherAmount.num > 0,
        allJugsPoured: Boolean(juicePayloadRef.current.allJugsPoured),
        drainedNum: juicePayloadRef.current.drainedAmount?.num ?? 0,
      })
    : 'none';
  void payloadTick;

  const clearPendingTimers = () => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    if (conceptTimerRef.current !== null) {
      window.clearTimeout(conceptTimerRef.current);
      conceptTimerRef.current = null;
    }
    if (softWarningTimerRef.current !== null) {
      window.clearTimeout(softWarningTimerRef.current);
      softWarningTimerRef.current = null;
    }
    if (confusedTimerRef.current !== null) {
      window.clearTimeout(confusedTimerRef.current);
      confusedTimerRef.current = null;
    }
  };

  const resetOrderLocalState = () => {
    clearPendingTimers();
    setCustomerMood('waiting');
    setLastEval(null);
    setConsecutiveMisses(0);
    setRobotHintActive(false);
    setPlateDraggingToCustomer(false);
    setDragGuide(null);
    setOrderBonusPending(0);
    setFormulaFlyText(null);
    setConceptPhase('idle');
    setWarnedOnCurrentOrder(false);
    setSoftDragWarningText(null);
    setBellConfirmPending(null);
    setIdleActive(false);
    setIdleTick((t) => t + 1);
    pizzaPayloadRef.current = { plateSlices: [], currentBoardCuts: 2 };
    juicePayloadRef.current = { pitcherAmount: { num: 0, den: 1 } };
  };

  const goToOrder = (orderId: number) => {
    resetOrderLocalState();
    setProgress((prev) => ({ ...prev, currentOrderId: orderId }));
    setStationResetSignal((s) => s + 1);
    setScreen('playing');
  };

  const handleStartGame = (shift?: ShiftNumber) => {
    const targetShift = shift ?? selectedTitleShift;
    const firstOrderOfShift = ORDERS.find((o) => o.shift === targetShift)?.id ?? 1;
    soundEngine.playBellRing();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    goToOrder(firstOrderOfShift);
  };

  const handleToggleSound = () => {
    setProgress((prev) => {
      const next = !prev.soundEnabled;
      soundEngine.setEnabled(next);
      return { ...prev, soundEnabled: next };
    });
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'm' || e.key === 'M') {
        handleToggleSound();
        return;
      }
      if (e.key === 'Escape') {
        if (bellConfirmPending) {
          setBellConfirmPending(null);
        } else if (aiTutorOpen) {
          setAiTutorOpen(false);
        } else if (notebookOpen) {
          setNotebookOpen(false);
        } else if (screen === 'playing') {
          setScreen('paused');
        } else if (screen === 'paused') {
          setScreen('playing');
        }
        return;
      }
      if (screen === 'title' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        handleStartGame(selectedTitleShift);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, notebookOpen, aiTutorOpen, bellConfirmPending, selectedTitleShift]);

  const handleSendToAI = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || aiTutorTyping) return;

      const orderId = currentOrder.id;
      const studentEntry: AiChatLogEntry = {
        id: `stu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        orderId,
        timestamp: new Date().toISOString(),
        sender: 'student',
        text,
        category: null,
      };

      const historyForApi = getRecentHistoryForApi(
        aiChatLogs.filter((entry) => entry.orderId === orderId),
        6
      );

      setAiChatLogs((prev) => [...prev, studentEntry]);
      setAiTutorTyping(true);

      if (studentId) {
        void insertStudentAiChatLog({
          studentId,
          orderId,
          sender: 'student',
          message: text,
          category: null,
        });
      }

      const contextSummary = buildLiveKitchenContext({
        order: currentOrder,
        pizza: currentOrder.station === 'pizza' ? pizzaPayloadRef.current : undefined,
        juice: currentOrder.station === 'juice' ? juicePayloadRef.current : undefined,
        wrongCountOnOrder: progress.orderStats[orderId]?.wrongCount ?? 0,
        lastWrongReason: lastEval && !lastEval.isCorrect ? lastEval.reason : null,
      });

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 20000);

      try {
        const resp = await fetch('/api/tutor', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            message: text,
            contextSummary,
            history: historyForApi,
          }),
        });

        const data = (await resp.json().catch(() => null)) as {
          reply?: string;
          category?: AiChatLogEntry['category'];
          error?: string;
        } | null;

        const isErrorFallback = !resp.ok || Boolean(data?.error);
        const rawReply =
          typeof data?.reply === 'string' && data.reply.trim().length > 0
            ? data.reply
            : BATTERY_FALLBACK_MESSAGE;
        const parsed = parseTutorResponse(rawReply);
        const finalCategory = isErrorFallback
          ? null
          : data?.category ?? parsed.category;

        const robotEntry: AiChatLogEntry = {
          id: `bot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          orderId,
          timestamp: new Date().toISOString(),
          sender: 'robot',
          text: parsed.text,
          category: finalCategory,
        };
        setAiChatLogs((prev) => [...prev, robotEntry]);

        if (studentId && !isErrorFallback) {
          void insertStudentAiChatLog({
            studentId,
            orderId,
            sender: 'robot',
            message: parsed.text,
            category: finalCategory,
          });
        }
      } catch {
        const fallbackEntry: AiChatLogEntry = {
          id: `bot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          orderId,
          timestamp: new Date().toISOString(),
          sender: 'robot',
          text: BATTERY_FALLBACK_MESSAGE,
          category: null,
        };
        setAiChatLogs((prev) => [...prev, fallbackEntry]);
      } finally {
        window.clearTimeout(timeoutId);
        setAiTutorTyping(false);
      }
    },
    [aiChatLogs, aiTutorTyping, currentOrder, lastEval, progress.orderStats, studentId]
  );

  const handlePizzaPayloadChange = useCallback((payload: PizzaServePayload) => {
    pizzaPayloadRef.current = payload;
    setPayloadTick((t) => t + 1);
  }, []);

  const handleJuicePayloadChange = useCallback((payload: JuiceServePayload) => {
    juicePayloadRef.current = payload;
    setPayloadTick((t) => t + 1);
  }, []);

  const handleAssociativeBonus = useCallback(() => {
    setOrderBonusPending(30);
    setProgress((prev) => ({
      ...prev,
      orderStats: {
        ...prev.orderStats,
        [8]: {
          ...prev.orderStats[8],
          associativeBonusEarned: true,
        },
      },
    }));
  }, []);

  const processServeEvaluation = (evaluation: ServeEvaluation) => {
    if (customerMood === 'happy') return;
    dismissGhostHand();
    soundEngine.playBellRing();

    if (evaluation.isCorrect) {
      const nextCombo = progress.combo + 1;
      const nextFever = nextCombo >= 3;
      const reward = calculateStarReward(nextCombo, nextFever, orderBonusPending);
      const existingStat = progress.orderStats[currentOrder.id];
      const upsertPayload = buildOrderCompletionUpsertPayload({
        studentId: studentId ?? '',
        orderId: currentOrder.id,
        existingStat,
        earnedStarsThisRun: reward.total,
      });

      const prevOrderBestStars = Math.max(0, Math.round(existingStat?.starsEarned ?? 0));
      const starGainDelta = Math.max(0, upsertPayload.stars_earned - prevOrderBestStars);
      const optimisticTotalStars = progress.stars + starGainDelta;

      setCustomerMood('happy');
      setLastEval(evaluation);
      setLastStarsEarned(reward.total);
      setBurstKey((k) => k + 1);
      onTotalStarsChange?.(optimisticTotalStars);

      if (nextFever && !progress.feverActive) {
        soundEngine.playFeverFanfare();
      } else {
        soundEngine.playHappyChime(nextCombo);
      }

      if (currentOrder.formulaReveal) {
        setFormulaFlyText(currentOrder.formulaReveal);
      }

      setProgress((prev) => {
        const existing = prev.orderStats[currentOrder.id];
        const attemptsCount = existing.attemptsCount + 1;
        const nextFormulas =
          currentOrder.formulaReveal &&
          !prev.unlockedFormulas.includes(currentOrder.formulaReveal)
            ? [...prev.unlockedFormulas, currentOrder.formulaReveal]
            : prev.unlockedFormulas;

        return {
          ...prev,
          stars: prev.stars + starGainDelta,
          combo: nextCombo,
          maxCombo: Math.max(prev.maxCombo, nextCombo),
          feverActive: nextFever,
          unlockedFormulas: nextFormulas,
          hiddenOnboardingCount: (prev.hiddenOnboardingCount ?? 0) + 1,
          orderStats: {
            ...prev.orderStats,
            [currentOrder.id]: {
              ...existing,
              completed: true,
              attemptsCount,
              firstTryCorrect: upsertPayload.first_try_correct,
              starsEarned: upsertPayload.stars_earned,
            },
          },
        };
      });

      if (studentId) {
        void upsertGame1OrderProgressAndSyncStars(upsertPayload).then(({ totalStars }) => {
          if (typeof totalStars === 'number') {
            setProgress((prev) => ({ ...prev, stars: totalStars }));
            onTotalStarsChange?.(totalStars);
          }
        });
      }

      clearPendingTimers();

      // Order 1 Visual Concept Synthesis: Denominator 4 (1.4s) -> Numerator 3 (1.5s) -> Advance
      if (currentOrder.showConceptSynthesis) {
        setConceptPhase('denominator');
        conceptTimerRef.current = window.setTimeout(() => {
          setConceptPhase('numerator');
          soundEngine.playSlicePop(4);
        }, 1450);

        advanceTimerRef.current = window.setTimeout(() => {
          setConceptPhase('idle');
          goToOrder(currentOrder.id + 1);
        }, 3000);
        return;
      }

      const delay = currentOrder.formulaReveal ? 2250 : 1450;
      advanceTimerRef.current = window.setTimeout(() => {
        const isLastOfShift = currentOrder.id % 3 === 0;
        if (currentOrder.id === 9) {
          setCompletedShiftNumber(3);
          setScreen('victory');
        } else if (isLastOfShift) {
          setCompletedShiftNumber(currentOrder.shift);
          setScreen('shift_complete');
        } else {
          goToOrder(currentOrder.id + 1);
        }
      }, delay);
    } else {
      // Wrong serve: NO red X, NO answer reveal!
      soundEngine.playBoing();
      const nextMisses = consecutiveMisses + 1;
      const shouldActivateRobotHint = nextMisses >= 2 && !robotHintActive;

      setCustomerMood('confused');
      setLastEval(evaluation);
      setConsecutiveMisses(nextMisses);
      if (nextMisses >= 2) {
        setRobotHintActive(true);
      }

      if (confusedTimerRef.current !== null) {
        window.clearTimeout(confusedTimerRef.current);
      }
      confusedTimerRef.current = window.setTimeout(() => {
        setCustomerMood((curr) => (curr === 'confused' ? 'waiting' : curr));
        confusedTimerRef.current = null;
      }, 2800);

      setProgress((prev) => {
        const existing = prev.orderStats[currentOrder.id];
        return {
          ...prev,
          combo: 0,
          feverActive: false,
          orderStats: {
            ...prev.orderStats,
            [currentOrder.id]: {
              ...existing,
              attemptsCount: existing.attemptsCount + 1,
              wrongCount: existing.wrongCount + 1,
              robotHintsUsed: existing.robotHintsUsed + (shouldActivateRobotHint ? 1 : 0),
            },
          },
        };
      });
    }
  };

  const handleEvaluateWithPreWarning = (
    evaluation: ServeEvaluation,
    source: ServeSource
  ) => {
    if (customerMood === 'happy') return;
    dismissGhostHand();

    const remainingForShift = shiftWarningBudgets[currentOrder.shift] ?? 0;
    const decision = decidePreSubmitWarning({
      isCorrect: evaluation.isCorrect,
      source,
      remainingShiftWarnings: remainingForShift,
      alreadyWarnedOrder: warnedOnCurrentOrder,
    });

    if (decision.action === 'soft_drag_warning') {
      soundEngine.playSlicePop(2);
      setShiftWarningBudgets((prev) => ({
        ...prev,
        [currentOrder.shift]: decision.nextRemainingShiftWarnings,
      }));
      setWarnedOnCurrentOrder(true);
      setSoftDragWarningText(getSoftDragWarningMessage(currentOrder));
      if (softWarningTimerRef.current !== null) {
        window.clearTimeout(softWarningTimerRef.current);
      }
      softWarningTimerRef.current = window.setTimeout(() => {
        setSoftDragWarningText(null);
      }, 4500);
      return;
    }

    if (decision.action === 'bell_confirm_modal') {
      soundEngine.playSlicePop(3);
      setShiftWarningBudgets((prev) => ({
        ...prev,
        [currentOrder.shift]: decision.nextRemainingShiftWarnings,
      }));
      setWarnedOnCurrentOrder(true);
      setBellConfirmPending({
        evaluation,
        message: getBellConfirmMessage(currentOrder),
      });
      return;
    }

    processServeEvaluation(evaluation);
  };

  const handleServePizza = (payload: PizzaServePayload, source: ServeSource = 'drag') => {
    const evalRes = evaluatePizzaServe(
      currentOrder,
      payload.plateSlices,
      payload.multiTrays,
      payload.billAnswer,
      payload.currentBoardCuts
    );
    handleEvaluateWithPreWarning(evalRes, source);
  };

  const handleServeJuice = (payload: JuiceServePayload, source: ServeSource = 'drag') => {
    const evalRes = evaluateJuiceServe(
      currentOrder,
      payload.pitcherAmount,
      payload.drainedAmount,
      payload.flavorTotals
    );
    handleEvaluateWithPreWarning(evalRes, source);
  };

  const handleRingBell = () => {
    if (currentOrder.station === 'pizza') {
      handleServePizza(pizzaPayloadRef.current, 'bell');
    } else {
      handleServeJuice(juicePayloadRef.current, 'bell');
    }
  };

  const handleResetAll = () => {
    clearPendingTimers();
    const startOrderId = getStartOrderIdFromAssignedLevel(assignedStartLevel);
    setProgress((prev) => ({
      ...prev,
      currentOrderId: startOrderId,
      stars: studentId ? prev.stars : 0,
      combo: 0,
      maxCombo: 0,
      feverActive: false,
      orderStats: studentId ? prev.orderStats : createInitialOrderStats(),
    }));
    setShiftWarningBudgets(createInitialShiftWarningBudgets());
    setSeenTutorials(new Set());
    resetOrderLocalState();
    setStationResetSignal((s) => s + 1);
    setScreen('playing');
  };

  if (screen === 'title') {
    return (
      <div className="relative w-full h-[100dvh]">
        {onBackToMap && (
          <button
            type="button"
            onClick={() => {
              clearPendingTimers();
              onBackToMap();
            }}
            data-testid="back-to-map-btn"
            className="tactile-btn fixed top-3 left-3 z-40 h-9 px-3 rounded-xl bg-[#FFFDF7] hover:bg-amber-50 text-[#5C3A21] border-2 border-[#5C3A21] shadow-[0_3px_0_#5C3A21] inline-flex items-center gap-1.5 font-display font-extrabold text-xs sm:text-sm cursor-pointer whitespace-nowrap"
          >
            <MapIcon className="w-4 h-4 text-emerald-700" />
            <span>Về Bản đồ</span>
          </button>
        )}
        <TitleScreen
          selectedShift={selectedTitleShift}
          onSelectShift={setSelectedTitleShift}
          onStart={handleStartGame}
          soundEnabled={progress.soundEnabled}
          onToggleSound={handleToggleSound}
          totalStars={progress.stars}
        />
      </div>
    );
  }

  return (
    <div
      className="relative w-full h-[100dvh] overflow-hidden flex flex-col bg-[#3B2314]"
      data-testid="game-viewport"
      data-fever={progress.feverActive ? 'true' : 'false'}
      data-order-id={currentOrder.id}
    >
      {/* Fever Mode compositor-only golden frame overlay */}
      {progress.feverActive && (
        <div
          className="pointer-events-none fixed inset-0 z-30 border-[6px] border-amber-400 shadow-[inset_0_0_26px_rgba(251,191,36,0.55)] animate-fever-frame"
          aria-hidden="true"
        />
      )}

      {/* Celebrations, Confetti, Flying Stars, Concept Synthesis, Formula Fly-in */}
      <CelebrationLayer
        burstKey={burstKey}
        starsEarned={lastStarsEarned}
        formulaFlyText={formulaFlyText}
        conceptPhase={conceptPhase}
        conceptFraction={currentOrder.showConceptSynthesis ? currentOrder.targetFraction : null}
      />

      {/* Translucent Dashed Drag Guide & Gliding Ghost Plate Overlay */}
      <DragGuideOverlay guide={dragGuide} />

      {/* ============================================================
          ZONE 1 (TOP ~22% HEIGHT): STATUS BAR + CUSTOMER COUNTER
      ============================================================ */}
      <div
        className="flex flex-col shrink-0 h-[24%] sm:h-[23%] min-h-[154px] max-h-[218px] w-full overflow-hidden"
        data-testid="zone-top"
      >
        {/* Clean Student Top Rail (Teacher Corner button REMOVED) */}
        <div className="relative z-30 flex items-center justify-between gap-1.5 sm:gap-2 px-2 sm:px-4 py-1 bg-[#4A2C1A] border-b-2 border-[#2B1A12] text-amber-50 shrink-0 w-full max-w-full overflow-hidden">
          {/* Left: Back to Island Map + Home + Quick Shift/Order Map */}
          <div className="flex items-center gap-1 sm:gap-2 min-w-0">
            {onBackToMap && (
              <button
                type="button"
                onClick={() => {
                  clearPendingTimers();
                  onBackToMap();
                }}
                aria-label="Về Bản đồ Đảo Tỉ Lệ"
                data-testid="back-to-map-btn"
                className="tactile-btn h-7 sm:h-8 px-2 sm:px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-300/60 flex items-center gap-1 font-display font-extrabold text-[11px] sm:text-xs cursor-pointer shrink-0 whitespace-nowrap"
              >
                <MapIcon className="w-3.5 h-3.5 shrink-0" />
                <span>Về Bản đồ</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                clearPendingTimers();
                setScreen('title');
              }}
              aria-label="Về màn hình chính"
              className="tactile-btn w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#6B4423] hover:bg-[#7C502B] text-amber-100 border border-[#8D5524] flex items-center justify-center cursor-pointer shrink-0"
            >
              <Home className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>

            <div
              className="flex items-center gap-0.5 sm:gap-1 bg-[#2B1A12]/70 p-0.5 sm:p-1 rounded-xl border border-[#7C4D27] min-w-0"
              role="tablist"
              aria-label="Chọn ca làm việc"
            >
              {([1, 2, 3] as ShiftNumber[]).map((s) => {
                const isCurrentShift = currentOrder.shift === s;
                const shiftOrders = ORDERS.filter((o) => o.shift === s);
                return (
                  <div key={s} className="flex items-center gap-0.5">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isCurrentShift}
                      data-testid={`hud-shift-${s}`}
                      onClick={() => goToOrder(shiftOrders[0].id)}
                      className={`px-1.5 sm:px-2 py-0.5 rounded-lg font-display font-extrabold text-[11px] sm:text-xs transition-colors cursor-pointer whitespace-nowrap ${
                        isCurrentShift
                          ? 'bg-amber-400 text-[#3B2314]'
                          : 'text-amber-200/80 hover:text-white'
                      }`}
                    >
                      {SHIFT_INFO[s].shortName}
                    </button>
                    {isCurrentShift && (
                      <div className="hidden sm:flex items-center gap-1 px-1">
                        {shiftOrders.map((ord) => {
                          const done = progress.orderStats[ord.id]?.completed;
                          const active = ord.id === currentOrder.id;
                          return (
                            <button
                              key={ord.id}
                              type="button"
                              onClick={() => goToOrder(ord.id)}
                              aria-label={`Chuyển đến Đơn ${ord.id}`}
                              data-testid={`hud-order-${ord.id}`}
                              className={`w-5 h-5 rounded-full font-mono text-[10px] font-bold flex items-center justify-center cursor-pointer transition-transform ${
                                active
                                  ? 'bg-white text-[#3B2314] scale-110 ring-2 ring-amber-400'
                                  : done
                                    ? 'bg-emerald-500 text-white'
                                    : 'bg-[#5C3A21] text-amber-200 hover:bg-[#7C4D27]'
                              }`}
                            >
                              {ord.id}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Formula Notebook + Combo/Fever + Stars + Sound */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setNotebookOpen((v) => !v)}
              aria-label="Sổ tay công thức"
              data-testid="formula-notebook-btn"
              className="tactile-btn relative h-7 sm:h-8 px-1.5 sm:px-2.5 rounded-lg bg-[#6B4423] border border-[#8D5524] flex items-center gap-1 text-amber-100 text-xs font-display font-bold cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5 text-amber-300" />
              <span className="hidden md:inline">Sổ Tay</span>
              {progress.unlockedFormulas.length > 0 && (
                <span className="font-mono text-amber-300 tabular-nums">
                  {progress.unlockedFormulas.length}
                </span>
              )}
            </button>

            {progress.combo > 0 && (
              <div
                className={`flex items-center gap-1 px-1.5 sm:px-2.5 h-7 sm:h-8 rounded-lg font-display font-extrabold text-[11px] sm:text-sm tabular-nums whitespace-nowrap ${
                  progress.feverActive
                    ? 'bg-amber-400 text-[#3B2314] shadow-[0_0_14px_rgba(251,191,36,0.8)]'
                    : 'bg-[#6B4423] text-amber-200 border border-[#8D5524]'
                }`}
                data-testid="combo-hud"
              >
                <Flame className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${progress.feverActive ? 'text-rose-600 fill-rose-500' : 'text-orange-400'}`} />
                <span className="hidden sm:inline">
                  {progress.feverActive ? `Siêu Đầu Bếp x2 · ${progress.combo}` : `Combo ${progress.combo}`}
                </span>
                <span className="sm:hidden">
                  {progress.feverActive ? `x2·${progress.combo}` : `${progress.combo}`}
                </span>
              </div>
            )}

            <div
              className="flex items-center gap-1 bg-[#2B1A12] border border-amber-500/70 rounded-lg px-2 sm:px-2.5 h-7 sm:h-8 font-display font-extrabold text-xs sm:text-sm text-amber-300 tabular-nums whitespace-nowrap"
              data-testid="stars-hud"
            >
              <span>★</span>
              <span>{progress.stars}</span>
            </div>

            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={progress.soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
              data-testid="sound-toggle-btn"
              className="tactile-btn w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#6B4423] hover:bg-[#7C502B] text-amber-100 border border-[#8D5524] flex items-center justify-center cursor-pointer"
            >
              {progress.soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-200/50" />
              )}
            </button>
          </div>
        </div>

        {/* Sunny Diner Window & Customer Counter */}
        <section
          className="relative flex-1 min-h-0 w-full flex items-end justify-between gap-1 px-2 sm:px-6 pb-0 overflow-hidden"
          aria-label="Quầy đón khách"
        >
          <div className="absolute inset-0">
            <img
              src={BACKDROP_IMG}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center opacity-90"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#2B1A12]/15 via-transparent to-[#4A2C1A]/45" />
          </div>

          <div className="hidden md:block absolute top-1.5 left-4 z-20 bg-[#FFFDF7]/92 border-2 border-[#5C3A21] rounded-xl px-2 py-0.5 font-display font-extrabold text-[11px] text-[#5C3A21] shadow-sm">
            Đơn {currentOrder.id}/9 · {currentOrder.shiftLabel}
          </div>

          <div className="relative z-20 flex-1 min-w-0 flex items-end justify-start sm:justify-center">
            <CustomerCharacter
              order={currentOrder}
              mood={customerMood}
              lastEval={lastEval}
              isDropTarget={plateDraggingToCustomer}
              onDismissConfused={dismissConfusedFeedback}
            />
          </div>

          <div className="relative z-20 flex items-end gap-1 sm:gap-3 pb-1 shrink-0">
            <div className="relative">
              {idleHintStep === 'ring_bell' && (
                <div
                  className="pointer-events-none absolute -inset-1.5 rounded-2xl border-[3px] border-dashed border-amber-300 animate-idle-radiate"
                  data-testid="idle-bell-cue"
                  aria-hidden="true"
                />
              )}
              <BrassBell
                onRing={handleRingBell}
                disabled={customerMood === 'happy'}
                readyPulse={
                  customerMood === 'waiting' &&
                  (orderBonusPending > 0 || idleHintStep === 'ring_bell')
                }
              />
            </div>
            <div className="shrink-0">
              <RobotHelper
                hintActive={robotHintActive}
                feverActive={progress.feverActive}
                chatOpen={aiTutorOpen}
                onOpenChat={() => {
                  dismissGhostHand();
                  setAiTutorOpen((v) => !v);
                }}
              />
            </div>
          </div>
        </section>
      </div>

      {/* Formula Notebook Quick Popover */}
      {notebookOpen && (
        <div
          className="absolute top-11 right-4 z-40 w-64 bg-[#FFFDF7] border-[3px] border-[#5C3A21] rounded-2xl p-3 shadow-xl text-[#3B2314]"
          data-testid="formula-notebook-popover"
        >
          <div className="font-display font-extrabold text-sm text-amber-900 mb-1.5">
            Sổ Tay Công Thức Đầu Bếp
          </div>
          {progress.unlockedFormulas.length === 0 ? (
            <p className="text-xs font-bold text-[#8B5A2B]">
              Hoàn thành các đơn chia bánh ở Ca 2 &amp; Ca 3 để lưu công thức bí kíp nhé!
            </p>
          ) : (
            <ul className="space-y-1.5">
              {progress.unlockedFormulas.map((f) => (
                <li
                  key={f}
                  className="bg-amber-100/80 border border-amber-300 rounded-xl px-3 py-1.5 font-display font-extrabold text-sm text-amber-900 text-center"
                >
                  {f}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Wooden Service Counter Rail Divider */}
      <div
        className="h-2.5 w-full bg-gradient-to-b from-[#B46E36] via-[#8D5524] to-[#5C3A21] border-y-2 border-[#3B2314] shrink-0 shadow-md z-20"
        aria-hidden="true"
      />

      {/* ============================================================
          ZONE 2 (MIDDLE FLEX-1) + ZONE 3 (BOTTOM BAR) INSIDE WORKBENCH
      ============================================================ */}
      <main
        className={`relative flex-1 min-h-0 w-full wood-counter-surface flex flex-col ${
          plateDraggingToCustomer ? 'overflow-visible z-30' : 'overflow-hidden'
        }`}
        aria-label={currentOrder.station === 'pizza' ? 'Bàn Cắt Pizza Laser' : 'Quầy Pha Chế Bình Đong'}
      >
        {/* Gentle Soft Drag Warning Toast (non-blocking, preserves Combo, max 1/order within shift budget) */}
        {softDragWarningText && (
          <div
            className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 md:left-auto md:right-5 md:translate-x-0 z-40 max-w-[92%] sm:max-w-sm animate-soft-warning"
            data-testid="soft-drag-warning-toast"
            role="status"
          >
            <div className="bg-[#FFFBEB] border-[3px] border-amber-500 rounded-2xl px-3.5 py-2 shadow-[0_6px_16px_rgba(92,58,33,0.25)] text-center">
              <p className="font-display font-extrabold text-xs sm:text-sm text-amber-950 leading-snug">
                {softDragWarningText}
              </p>
            </div>
          </div>
        )}

        {currentOrder.station === 'pizza' ? (
          <PizzaStation
            order={currentOrder}
            robotHintActive={robotHintActive}
            showGhostHand={ghostHandVisible}
            conceptPhase={conceptPhase}
            idleHintStep={idleHintStep}
            onUserInteract={dismissGhostHand}
            onServe={(payload) => handleServePizza(payload, 'drag')}
            onPlateDragStateChange={setPlateDraggingToCustomer}
            onDragGuideChange={setDragGuide}
            resetSignal={stationResetSignal}
            onPayloadChange={handlePizzaPayloadChange}
          />
        ) : (
          <JuiceStation
            order={currentOrder}
            robotHintActive={robotHintActive}
            showGhostHand={ghostHandVisible}
            idleHintStep={idleHintStep}
            onUserInteract={dismissGhostHand}
            onServe={(payload) => handleServeJuice(payload, 'drag')}
            onDragStateChange={setPlateDraggingToCustomer}
            onDragGuideChange={setDragGuide}
            onAssociativeBonus={handleAssociativeBonus}
            resetSignal={stationResetSignal}
            onPayloadChange={handleJuicePayloadChange}
          />
        )}
      </main>

      {/* AI Tutor Side Drawer (~340px on right so left cutting board/jugs stay visible) */}
      <AiTutorDrawer
        open={aiTutorOpen}
        order={currentOrder}
        messages={aiChatLogs}
        isTyping={aiTutorTyping}
        onClose={() => setAiTutorOpen(false)}
        onSendToAI={handleSendToAI}
      />

      {/* ============================================================
          BELL PRE-SUBMIT CONFIRMATION MODAL (Gentle check before grading)
      ============================================================ */}
      {bellConfirmPending && (
        <div
          className="fixed inset-0 z-50 bg-[#1C1009]/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          data-testid="bell-confirm-modal"
        >
          <div className="w-full max-w-sm bg-[#FFFDF7] border-4 border-amber-500 rounded-3xl p-5 sm:p-6 text-center shadow-2xl animate-soft-warning">
            <h2 className="font-display font-extrabold text-xl sm:text-2xl text-[#3B2314]">
              Khoan đã, kiểm tra chút nhé!
            </h2>
            <p className="mt-2 text-sm font-bold text-[#7C4D27] leading-relaxed">
              {bellConfirmPending.message}
            </p>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                data-testid="bell-confirm-recheck"
                onClick={() => {
                  soundEngine.playSlicePop(1);
                  setBellConfirmPending(null);
                  setIdleTick((t) => t + 1);
                }}
                className="tactile-btn w-full py-3 rounded-2xl bg-amber-400 hover:bg-amber-500 text-[#3B2314] border-[3px] border-[#78350F] font-display font-extrabold text-base cursor-pointer shadow-[0_4px_0_#78350F]"
              >
                Kiểm tra lại
              </button>
              <button
                type="button"
                data-testid="bell-confirm-proceed"
                onClick={() => {
                  const evalToGrade = bellConfirmPending.evaluation;
                  setBellConfirmPending(null);
                  processServeEvaluation(evalToGrade);
                }}
                className="tactile-btn w-full py-2.5 rounded-2xl bg-white hover:bg-amber-50 text-[#6B4423] border-2 border-[#D6B28D] font-display font-extrabold text-sm cursor-pointer"
              >
                Vẫn đưa cho khách
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          MODALS: PAUSE, SHIFT COMPLETE, VICTORY (NO TEACHER BUTTONS!)
      ============================================================ */}
      {screen === 'paused' && (
        <div
          className="fixed inset-0 z-50 bg-[#1C1009]/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          data-testid="pause-modal"
        >
          <div className="w-full max-w-sm bg-[#FFFDF7] border-4 border-[#5C3A21] rounded-3xl p-6 text-center shadow-2xl">
            <h2 className="font-display font-extrabold text-2xl text-[#3B2314] mb-4">
              Tạm nghỉ tay một chút!
            </h2>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => setScreen('playing')}
                className="tactile-btn w-full py-3 rounded-2xl bg-emerald-500 text-white border-[3px] border-emerald-800 font-display font-extrabold text-lg cursor-pointer"
              >
                Tiếp tục nấu!
              </button>
              <button
                type="button"
                onClick={() => {
                  setStationResetSignal((s) => s + 1);
                  setScreen('playing');
                }}
                className="tactile-btn w-full py-2.5 rounded-2xl bg-amber-100 text-[#5C3A21] border-2 border-[#8D5524] font-display font-extrabold text-base cursor-pointer"
              >
                Làm lại đơn này
              </button>
              <button
                type="button"
                onClick={() => setScreen('title')}
                className="tactile-btn w-full py-2.5 rounded-2xl bg-white text-[#6B4423] border-2 border-[#D6B28D] font-display font-bold text-sm cursor-pointer"
              >
                Về trang chính
              </button>
            </div>
          </div>
        </div>
      )}

      {(screen === 'shift_complete' || screen === 'victory') && (
        <div
          className="fixed inset-0 z-50 bg-[#1C1009]/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          data-testid={screen === 'victory' ? 'victory-modal' : 'shift-complete-modal'}
        >
          <div className="w-full max-w-md bg-[#FFFDF7] border-4 border-amber-500 rounded-3xl p-6 text-center shadow-2xl">
            <div className="text-4xl mb-2" aria-hidden="true">
              {screen === 'victory' ? '🏆✨' : '🎉⭐'}
            </div>
            <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#3B2314]">
              {screen === 'victory'
                ? 'Siêu Đầu Bếp Phân Số!'
                : `Hoàn thành ${SHIFT_INFO[completedShiftNumber].name}!`}
            </h2>
            <p className="text-sm font-bold text-[#7C4D27] mt-1">
              {screen === 'victory'
                ? 'Chúc mừng em đã phục vụ xuất sắc cả 3 ca làm việc!'
                : 'Khách hàng ai cũng khen ngon nức nở! Sẵn sàng cho ca tiếp theo nhé!'}
            </p>

            <div className="grid grid-cols-2 gap-3 my-5">
              <div className="rounded-2xl bg-amber-50 border-2 border-amber-300 p-3">
                <div className="text-xs font-bold text-amber-800">Tổng sao</div>
                <div className="font-mono font-extrabold text-2xl text-amber-600 tabular-nums">
                  ★ {progress.stars}
                </div>
              </div>
              <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-300 p-3">
                <div className="text-xs font-bold text-emerald-800">Combo cao nhất</div>
                <div className="font-mono font-extrabold text-2xl text-emerald-600 tabular-nums">
                  {progress.maxCombo}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              {screen === 'shift_complete' ? (
                <button
                  type="button"
                  data-start="true"
                  onClick={() => {
                    const nextShift = Math.min(3, completedShiftNumber + 1) as ShiftNumber;
                    const nextOrder = ORDERS.find((o) => o.shift === nextShift)?.id ?? 1;
                    goToOrder(nextOrder);
                  }}
                  className="tactile-btn inline-flex items-center justify-center gap-2 w-full py-3.5 rounded-2xl bg-emerald-500 text-white border-[3px] border-emerald-800 font-display font-extrabold text-lg cursor-pointer shadow-[0_5px_0_#14532D]"
                >
                  <Play className="w-5 h-5 fill-white" />
                  <span>Sang Ca {Math.min(3, completedShiftNumber + 1)} ngay!</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-start="true"
                  onClick={handleResetAll}
                  className="tactile-btn inline-flex items-center justify-center gap-2 w-full py-3.5 rounded-2xl bg-emerald-500 text-white border-[3px] border-emerald-800 font-display font-extrabold text-lg cursor-pointer shadow-[0_5px_0_#14532D]"
                >
                  <RotateCcw className="w-5 h-5" />
                  <span>Chơi lại từ Ca 1</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setScreen('title')}
                className="tactile-btn w-full py-2.5 rounded-2xl bg-amber-100 text-[#5C3A21] border-2 border-[#8D5524] font-display font-extrabold text-sm cursor-pointer"
              >
                Về màn hình chính
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
