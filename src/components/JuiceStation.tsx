import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, RefreshCw, Sparkles, ArrowDown, Check, Undo2 } from 'lucide-react';
import type { Fraction, JuiceJugSpec, OrderSpec } from '../game/types';
import type { IdleHintStep } from '../game/qolLogic';
import {
  addFractions,
  canPourOneUnit,
  canSyncJugToDenominator,
  equalFractions,
  isAssociativeLayersTriggered,
  scaleFractionToDenominator,
  simplifyFraction,
  subtractFractions,
  toMixedNumber,
} from '../game/fractionMath';
import { soundEngine } from '../game/soundEngine';
import { FractionDisplay } from './FractionDisplay';
import { GhostHand } from './GhostHand';
import type { DragGuideState } from './DragGuideOverlay';

export interface JuiceServePayload {
  pitcherAmount: Fraction;
  drainedAmount?: Fraction;
  subCupDen?: number;
  jugSummary?: Array<{
    label: string;
    den: number;
    remainingNum: number;
    remainingDen: number;
  }>;
  flavorTotals?: Record<string, Fraction>;
  associativeBonusEarned?: boolean;
  allJugsPoured?: boolean;
}

interface PitcherLayer {
  id: string;
  jugId: string;
  label: string;
  color: string;
  highlightColor: string;
  fraction: Fraction;
}

interface JuiceStationProps {
  order: OrderSpec;
  robotHintActive: boolean;
  showGhostHand: boolean;
  idleHintStep: IdleHintStep;
  onUserInteract: () => void;
  onServe: (payload: JuiceServePayload) => void;
  onDragStateChange: (draggingToCustomer: boolean) => void;
  onDragGuideChange: (guide: DragGuideState | null) => void;
  onAssociativeBonus: () => void;
  resetSignal: number;
  onPayloadChange: (payload: JuiceServePayload) => void;
}

function buildInitialJugState(order: OrderSpec): {
  dens: Record<string, number>;
  remainings: Record<string, Fraction>;
} {
  const dens: Record<string, number> = {};
  const remainings: Record<string, Fraction> = {};
  (order.jugs ?? []).forEach((j) => {
    const d = j.initialFraction.den;
    dens[j.id] = d;
    // Start every source jug 100% FULL (d/d) so student taps 1 unit (1/d) per pour!
    remainings[j.id] = { num: d, den: d };
  });
  return { dens, remainings };
}

export function JuiceStation({
  order,
  robotHintActive,
  showGhostHand,
  idleHintStep,
  onUserInteract,
  onServe,
  onDragStateChange,
  onDragGuideChange,
  onAssociativeBonus,
  resetSignal,
  onPayloadChange,
}: JuiceStationProps) {
  const isShift1 = order.shift === 1;
  const isSubtract = order.juiceMechanic === 'subtract_drain';
  const capacity = order.pitcherCapacity ?? 1;

  // Source jugs state (Orders 3, 5, 8): full 100% start, each tap pours 1/currentDen
  const [jugDens, setJugDens] = useState<Record<string, number>>(() => buildInitialJugState(order).dens);
  const [jugRemainings, setJugRemainings] = useState<Record<string, Fraction>>(
    () => buildInitialJugState(order).remainings
  );
  const [layers, setLayers] = useState<PitcherLayer[]>([]);
  const [pitcherGridDen, setPitcherGridDen] = useState<number | null>(null);
  const [pouringJugId, setPouringJugId] = useState<string | null>(null);
  const [shakingJugId, setShakingJugId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [glowSyncTargets, setGlowSyncTargets] = useState<string[]>([]);
  const [flashingTicksId, setFlashingTicksId] = useState<string | null>(null);
  const [bonusBanner, setBonusBanner] = useState<boolean>(false);

  // Order 6 subtraction state (starts with 7/8 in pitcher, drains 1/8 per pull once cup synced to 2/8)
  const [subPitcherNum, setSubPitcherNum] = useState<number>(order.initialPitcherFraction?.num ?? 7);
  const [subDrainedNum, setSubDrainedNum] = useState<number>(0);
  const [subCupDen, setSubCupDen] = useState<number>(order.drainTargetFraction?.den ?? 4);
  const [drainingNow, setDrainingNow] = useState<boolean>(false);
  const [valveShake, setValveShake] = useState<boolean>(false);

  // Drag-to-customer state for Ly Tổng (Orders 3, 5, 8) and Bình Sinh Tố (Order 6)
  const draggableRef = useRef<HTMLDivElement | null>(null);
  const [draggingPitcher, setDraggingPitcher] = useState<{ x: number; y: number } | null>(null);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    moved: boolean;
    originX: number;
    originY: number;
    targetX: number;
    targetY: number;
  } | null>(null);
  const suppressNextLayerClickRef = useRef<boolean>(false);
  const bonusAwardedRef = useRef<boolean>(false);

  useEffect(() => {
    const fresh = buildInitialJugState(order);
    setJugDens(fresh.dens);
    setJugRemainings(fresh.remainings);
    setLayers([]);
    setPitcherGridDen(null);
    setPouringJugId(null);
    setShakingJugId(null);
    setStatusMessage(null);
    setGlowSyncTargets([]);
    setFlashingTicksId(null);
    setBonusBanner(false);
    bonusAwardedRef.current = false;

    // Order 6 init
    setSubPitcherNum(order.initialPitcherFraction?.num ?? 7);
    setSubDrainedNum(0);
    setSubCupDen(order.drainTargetFraction?.den ?? 4);
    setDrainingNow(false);
    setValveShake(false);

    // Clear drag
    setDraggingPitcher(null);
    dragStartRef.current = null;
    onDragGuideChange(null);
    onDragStateChange(false);
  }, [order.id, resetSignal]);

  const pitcherAmount: Fraction = useMemo(() => {
    if (isSubtract) {
      return { num: subPitcherNum, den: order.initialPitcherFraction?.den ?? 8 };
    }
    return layers.reduce<Fraction>((acc, l) => addFractions(acc, l.fraction), { num: 0, den: 1 });
  }, [isSubtract, subPitcherNum, order.initialPitcherFraction?.den, layers]);

  const flavorTotals: Record<string, Fraction> = useMemo(() => {
    const totals: Record<string, Fraction> = {};
    (order.jugs ?? []).forEach((j) => {
      totals[j.id] = { num: 0, den: 1 };
    });
    for (const layer of layers) {
      totals[layer.jugId] = addFractions(totals[layer.jugId] ?? { num: 0, den: 1 }, layer.fraction);
    }
    return totals;
  }, [order.jugs, layers]);

  const drainedAmount: Fraction = useMemo(
    () => ({ num: subDrainedNum, den: order.initialPitcherFraction?.den ?? 8 }),
    [subDrainedNum, order.initialPitcherFraction?.den]
  );

  // Ready state for idle hint: all target flavors have at least some liquid poured (or total matches target)
  const allJugsPoured = useMemo(() => {
    if (isSubtract) return subDrainedNum > 0;
    const jugs = order.jugs ?? [];
    if (jugs.length === 0) return false;
    return jugs.every((j) => (flavorTotals[j.id]?.num ?? 0) > 0);
  }, [isSubtract, subDrainedNum, order.jugs, flavorTotals]);

  const livePayload: JuiceServePayload = useMemo(() => {
    const jugSummary = !isSubtract
      ? (order.jugs ?? []).map((j) => {
          const den = jugDens[j.id] ?? j.initialFraction.den;
          const rem = jugRemainings[j.id] ?? { num: den, den };
          const scaled =
            rem.num === 0 ? { num: 0, den } : scaleFractionToDenominator(rem, den) ?? rem;
          return {
            label: j.label,
            den,
            remainingNum: scaled.num,
            remainingDen: scaled.den,
          };
        })
      : undefined;

    return {
      pitcherAmount,
      drainedAmount: isSubtract ? drainedAmount : undefined,
      subCupDen: isSubtract ? subCupDen : undefined,
      jugSummary,
      flavorTotals: isSubtract ? undefined : flavorTotals,
      associativeBonusEarned: bonusBanner,
      allJugsPoured,
    };
  }, [
    pitcherAmount,
    drainedAmount,
    subCupDen,
    isSubtract,
    order.jugs,
    jugDens,
    jugRemainings,
    flavorTotals,
    bonusBanner,
    allJugsPoured,
  ]);

  useEffect(() => {
    onPayloadChange(livePayload);
  }, [livePayload, onPayloadChange]);

  const canPitcherSync =
    !isSubtract &&
    pitcherAmount.num > 0 &&
    pitcherAmount.num % pitcherAmount.den !== 0 &&
    (order.id === 5 || order.id === 8);

  const triggerMismatch = (jug: JuiceJugSpec) => {
    soundEngine.playMismatchSpark();
    setShakingJugId(jug.id);
    setStatusMessage('Lệch vạch đo! Bấm nút Vòng Đồng Bộ đang sáng nhé!');

    // Highlight the exact sync ring(s) that will help match tick denominators!
    const targets: string[] = [];
    if (jug.syncDenominators.length > 1) {
      targets.push(jug.id);
    }
    if (canPitcherSync) {
      targets.push('pitcher');
    }
    setGlowSyncTargets(targets);

    window.setTimeout(() => setShakingJugId(null), 480);
    window.setTimeout(() => setStatusMessage(null), 2600);
  };

  const triggerTickFlash = (id: string) => {
    setFlashingTicksId(id);
    window.setTimeout(() => {
      setFlashingTicksId((curr) => (curr === id ? null : curr));
    }, 620);
  };

  const handleCycleSyncRing = (jug: JuiceJugSpec) => {
    onUserInteract();
    const current = jugDens[jug.id] ?? jug.initialFraction.den;
    const rem = jugRemainings[jug.id] ?? { num: current, den: current };
    const validOpts = jug.syncDenominators.filter((d) => canSyncJugToDenominator(rem, d));
    if (validOpts.length <= 1) return;

    const currentIdx = validOpts.indexOf(current);
    const nextDen = validOpts[(currentIdx + 1) % validOpts.length];
    soundEngine.playSyncClick(nextDen);
    setJugDens((prev) => ({ ...prev, [jug.id]: nextDen }));
    const rescaled = scaleFractionToDenominator(rem, nextDen);
    if (rescaled) {
      setJugRemainings((prev) => ({ ...prev, [jug.id]: rescaled }));
    }
    setStatusMessage(null);
    setGlowSyncTargets([]);
    triggerTickFlash(jug.id);
  };

  const handleCyclePitcherSync = () => {
    onUserInteract();
    if (!pitcherGridDen || pitcherAmount.num === 0) return;
    const possible =
      order.id === 5 ? [2, 4, 8] : order.id === 8 ? [4, 6, 12] : [pitcherGridDen];
    const valid = possible.filter((d) => scaleFractionToDenominator(pitcherAmount, d) !== null);
    if (valid.length <= 1) return;
    const idx = valid.indexOf(pitcherGridDen);
    const nextDen = valid[(idx + 1) % valid.length];
    soundEngine.playSyncClick(nextDen);
    setPitcherGridDen(nextDen);
    setStatusMessage(null);
    setGlowSyncTargets([]);
    triggerTickFlash('pitcher');
  };

  const handlePourOneUnit = (jug: JuiceJugSpec) => {
    onUserInteract();
    const currentDen = jugDens[jug.id] ?? jug.initialFraction.den;
    const rem = jugRemainings[jug.id] ?? { num: currentDen, den: currentDen };

    const check = canPourOneUnit(rem, currentDen, pitcherAmount, pitcherGridDen, capacity);
    if (!check.ok) {
      if (check.reason === 'mismatch') {
        triggerMismatch(jug);
      } else if (check.reason === 'overflow') {
        soundEngine.playMismatchSpark();
        setShakingJugId(jug.id);
        setStatusMessage('Ly tổng đã đầy! Chạm lớp trên cùng trong ly để rót bớt nhé!');
        window.setTimeout(() => setShakingJugId(null), 460);
        window.setTimeout(() => setStatusMessage(null), 2400);
      } else {
        soundEngine.playSlicePop(0);
        setShakingJugId(jug.id);
        setStatusMessage(`Bình ${jug.label} đã rót hết rồi!`);
        window.setTimeout(() => setShakingJugId(null), 420);
        window.setTimeout(() => setStatusMessage(null), 1800);
      }
      return;
    }

    const unit: Fraction = { num: 1, den: currentDen };
    const nextRemRaw = subtractFractions(rem, unit);
    const nextRemScaled =
      nextRemRaw.num === 0
        ? { num: 0, den: currentDen }
        : scaleFractionToDenominator(nextRemRaw, currentDen) ?? nextRemRaw;

    const newLayer: PitcherLayer = {
      id: `${jug.id}-${Date.now()}-${Math.random()}`,
      jugId: jug.id,
      label: jug.label,
      color: jug.color,
      highlightColor: jug.highlightColor,
      fraction: unit,
    };

    const nextLayers = [...layers, newLayer];

    soundEngine.playLiquidPour();
    setPouringJugId(jug.id);
    setStatusMessage(null);
    setGlowSyncTargets([]);
    setJugRemainings((prev) => ({ ...prev, [jug.id]: nextRemScaled }));
    setLayers(nextLayers);
    setPitcherGridDen(currentDen);

    window.setTimeout(() => {
      setPouringJugId((curr) => (curr === jug.id ? null : curr));
    }, 200);

    // Order 8 Associative Bonus detection (1/4 Cam + 3/4 Dâu = 1 whole liter before pouring Nho!)
    if (
      order.juiceMechanic === 'add_associative' &&
      !bonusAwardedRef.current &&
      isAssociativeLayersTriggered(nextLayers)
    ) {
      bonusAwardedRef.current = true;
      setBonusBanner(true);
      soundEngine.playBonusSparkle();
      onAssociativeBonus();
    }
  };

  const handleUndoTopLayer = () => {
    if (layers.length === 0) return;
    onUserInteract();
    const top = layers[layers.length - 1];
    const nextLayers = layers.slice(0, -1);

    soundEngine.playSlicePop(0);
    setLayers(nextLayers);

    // Return exact top.fraction back to top.jugId
    const curDen = jugDens[top.jugId] ?? top.fraction.den;
    const curRem = jugRemainings[top.jugId] ?? { num: 0, den: curDen };
    const restoredRaw = addFractions(curRem, top.fraction);
    const restoredScaled = scaleFractionToDenominator(restoredRaw, curDen);
    if (restoredScaled) {
      setJugRemainings((prev) => ({ ...prev, [top.jugId]: restoredScaled }));
    } else {
      // Keep exact denominator if jug was rescaled before undo
      const fallbackDen = restoredRaw.den;
      setJugDens((prev) => ({ ...prev, [top.jugId]: fallbackDen }));
      setJugRemainings((prev) => ({ ...prev, [top.jugId]: restoredRaw }));
    }

    if (nextLayers.length === 0) {
      setPitcherGridDen(null);
    } else {
      const nextSum = nextLayers.reduce<Fraction>((acc, l) => addFractions(acc, l.fraction), {
        num: 0,
        den: 1,
      });
      if (pitcherGridDen && scaleFractionToDenominator(nextSum, pitcherGridDen) === null) {
        setPitcherGridDen(nextSum.den);
      }
    }
    setStatusMessage(null);
    setGlowSyncTargets([]);
  };

  // Order 6: Sync Takeout Cup & Pull Drain Valve
  const handleCycleCupSync = () => {
    onUserInteract();
    const nextDen = subCupDen === 4 ? 8 : 4;
    soundEngine.playSyncClick(nextDen);
    setSubCupDen(nextDen);
    setStatusMessage(null);
    setGlowSyncTargets([]);
    triggerTickFlash('takeout-cup');
  };

  const handlePullDrainValve = () => {
    onUserInteract();
    const pitcherDen = order.initialPitcherFraction?.den ?? 8;
    if (subCupDen !== pitcherDen) {
      soundEngine.playMismatchSpark();
      setValveShake(true);
      setStatusMessage('Lệch vạch đo! Bấm Vòng Đồng Bộ bên dưới ly mang đi nhé!');
      setGlowSyncTargets(['takeout-cup']);
      window.setTimeout(() => setValveShake(false), 500);
      window.setTimeout(() => setStatusMessage(null), 2400);
      return;
    }
    if (subPitcherNum <= 0) return;

    const nextDrained = subDrainedNum + 1;
    const drainTarget = order.drainTargetFraction ?? { num: 1, den: 4 };
    const hitTarget = equalFractions({ num: nextDrained, den: pitcherDen }, drainTarget);

    if (hitTarget) {
      soundEngine.playHappyChime(1);
    } else {
      soundEngine.playLiquidPour();
    }
    setDrainingNow(true);
    setSubPitcherNum((n) => Math.max(0, n - 1));
    setSubDrainedNum(nextDrained);
    window.setTimeout(() => setDrainingNow(false), 260);
  };

  const handleUndoDrain = () => {
    if (suppressNextLayerClickRef.current) return;
    onUserInteract();
    if (subDrainedNum <= 0) return;
    soundEngine.playSlicePop(0);
    setSubPitcherNum((n) => n + 1);
    setSubDrainedNum((n) => Math.max(0, n - 1));
  };

  const handleReset = () => {
    onUserInteract();
    soundEngine.playSyncClick(4);
    const fresh = buildInitialJugState(order);
    setJugDens(fresh.dens);
    setJugRemainings(fresh.remainings);
    setLayers([]);
    setPitcherGridDen(null);
    setStatusMessage(null);
    setGlowSyncTargets([]);
    setBonusBanner(false);
    bonusAwardedRef.current = false;
    setSubPitcherNum(order.initialPitcherFraction?.num ?? 7);
    setSubDrainedNum(0);
    setSubCupDen(order.drainTargetFraction?.den ?? 4);
  };

  // Drag-to-customer pointer handler for Ly Tổng (Orders 3, 5, 8) & Ly Mang Đi (Order 6)
  const canDragPitcher = isSubtract ? subDrainedNum > 0 : layers.length > 0;

  const handlePitcherPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canDragPitcher) return;
    // Ignore pointer down directly on Sync Ring button inside pitcher card
    if ((e.target as HTMLElement).closest('button[data-no-drag="true"]')) return;
    onUserInteract();

    const rect = draggableRef.current?.getBoundingClientRect();
    const customerRect = document
      .querySelector('[data-testid="customer-drop-anchor"]')
      ?.getBoundingClientRect();

    const originX = rect ? rect.left + rect.width / 2 : e.clientX;
    const originY = rect ? rect.top + rect.height / 2 : e.clientY;
    const targetX = customerRect ? customerRect.left + customerRect.width / 2 : originX;
    const targetY = customerRect
      ? customerRect.top + customerRect.height / 2
      : Math.max(84, originY - 260);

    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      moved: false,
      originX,
      originY,
      targetX,
      targetY,
    };
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const st = dragStartRef.current;
      if (!st) return;
      const dx = e.clientX - st.x;
      const dy = e.clientY - st.y;
      if (!st.moved && Math.hypot(dx, dy) > 12) {
        st.moved = true;
        suppressNextLayerClickRef.current = true;
      }
      if (st.moved) {
        const inRange = dy < -65;
        setDraggingPitcher({ x: dx, y: dy });
        onDragStateChange(inRange);
        onDragGuideChange({
          active: true,
          originX: st.originX,
          originY: st.originY,
          targetX: st.targetX,
          targetY: st.targetY,
          inDropRange: inRange,
          variant: 'juice',
        });
      }
    };

    const onUp = (e: PointerEvent) => {
      const st = dragStartRef.current;
      if (!st) return;
      const dy = e.clientY - st.y;
      const wasMoved = st.moved;
      dragStartRef.current = null;
      setDraggingPitcher(null);
      onDragStateChange(false);
      onDragGuideChange(null);

      if (wasMoved) {
        window.setTimeout(() => {
          suppressNextLayerClickRef.current = false;
        }, 60);

        if (dy < -75) {
          onServe(livePayload);
        }
      }
    };

    const onCancel = () => {
      if (!dragStartRef.current) return;
      dragStartRef.current = null;
      setDraggingPitcher(null);
      onDragStateChange(false);
      onDragGuideChange(null);
      suppressNextLayerClickRef.current = false;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  });

  // Display fraction on Mixing Pitcher
  const displayPitcherFraction: Fraction = (() => {
    if (isSubtract) return pitcherAmount;
    if (pitcherAmount.num === 0) return { num: 0, den: pitcherGridDen ?? 1 };
    if (pitcherGridDen) {
      const scaled = scaleFractionToDenominator(pitcherAmount, pitcherGridDen);
      if (scaled) return scaled;
    }
    return simplifyFraction(pitcherAmount);
  })();

  const pitcherMixed = toMixedNumber(pitcherAmount);
  const pitcherFillPct = Math.min(100, (pitcherAmount.num / (pitcherAmount.den * capacity)) * 100);
  const tickCount = isSubtract
    ? order.initialPitcherFraction?.den ?? 8
    : (pitcherGridDen ?? (order.jugs?.[0]?.initialFraction.den ?? 4)) * capacity;

  const subTargetMatched =
    isSubtract &&
    equalFractions(
      { num: subDrainedNum, den: order.initialPitcherFraction?.den ?? 8 },
      order.drainTargetFraction ?? { num: 1, den: 4 }
    );

  return (
    <div
      className={`w-full h-full flex flex-col justify-between gap-2 px-2.5 sm:px-5 py-2 ${
        draggingPitcher ? 'overflow-visible' : 'overflow-hidden'
      }`}
    >
      {/* ============================================================
          ZONE 2 (MIDDLE FLEX-1): JUGS & PITCHER
      ============================================================ */}
      {isSubtract ? (
        <div
          className={`flex-1 min-h-0 flex items-center justify-center gap-3 sm:gap-10 px-2 ${
            draggingPitcher ? 'overflow-visible z-40' : 'overflow-hidden'
          }`}
        >
          {/* Left: Stationary Shop Smoothie Pitcher (shows remaining 7/8 -> 5/8) */}
          <div
            data-testid="subtract-pitcher-card"
            className="relative flex flex-col items-center gap-1.5"
          >
            <span className="font-display font-extrabold text-xs sm:text-sm text-[#5C3A21]">
              Bình Sinh Tố (Còn lại)
            </span>
            <div className="relative flex items-end gap-2.5">
              <div
                className="relative w-24 sm:w-32 h-[min(32vh,196px)] rounded-b-3xl rounded-t-xl border-4 border-[#5C3A21] bg-[#FFFDF7]/92 overflow-hidden shadow-[0_7px_0_rgba(92,58,33,0.2)]"
                data-testid="subtract-pitcher"
              >
                <div
                  className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-purple-600 to-fuchsia-400 transition-all duration-200"
                  style={{ height: `${(subPitcherNum / 8) * 100}%` }}
                >
                  <div className="w-full h-1.5 bg-purple-200/60" />
                </div>
                {Array.from({ length: 7 }).map((_, i) => (
                  <div
                    key={i}
                    className="absolute inset-x-0 border-t-2 border-[#3B2314]/35 flex justify-end pr-1.5 pointer-events-none"
                    style={{ bottom: `${((i + 1) / 8) * 100}%` }}
                  >
                    <span className="text-[10px] font-mono font-bold text-[#3B2314]/75 -mt-3.5">
                      {i + 1}/8
                    </span>
                  </div>
                ))}
              </div>

              <div className="mb-1.5 bg-[#FFFDF7] border-2 border-[#5C3A21] rounded-xl px-2.5 py-1 shadow">
                <FractionDisplay
                  fraction={{ num: subPitcherNum, den: 8 }}
                  size="lg"
                  className="text-purple-700"
                />
              </div>
            </div>
          </div>

          {/* Center: Drain Valve Lever */}
          <div className="flex flex-col items-center gap-2 relative">
            <GhostHand
              visible={showGhostHand}
              mode="tap"
              className="absolute -top-8 left-1/2 -translate-x-1/2"
            />
            <div className="relative">
              {idleHintStep === 'sync_or_drain' && subCupDen === 8 && (
                <div
                  className="pointer-events-none absolute -inset-2 rounded-2xl border-[3px] border-dashed border-amber-400 animate-idle-radiate"
                  aria-hidden="true"
                />
              )}
              <button
                type="button"
                onClick={handlePullDrainValve}
                data-testid="drain-valve-btn"
                aria-label="Kéo van xả rót 1/8 lít vào ly mang đi"
                className={`tactile-btn flex flex-col items-center gap-1 px-3.5 py-2.5 rounded-2xl border-[3px] font-display font-extrabold text-xs sm:text-sm cursor-pointer shadow-[0_5px_0_#78350F] ${
                  valveShake ? 'animate-jug-shake bg-amber-300 border-amber-700' : ''
                } ${
                  subCupDen === 8
                    ? 'bg-emerald-500 text-white border-emerald-800'
                    : 'bg-amber-400 text-[#3B2314] border-[#78350F]'
                } ${robotHintActive && subCupDen === 8 ? 'ring-4 ring-amber-300 animate-invite' : ''}`}
              >
                <ArrowDown className={`w-5 h-5 stroke-[3] ${drainingNow ? 'translate-y-1' : ''}`} />
                <span>Van Xả (−1/8)</span>
              </button>
            </div>
          </div>

          {/* Right: Draggable Customer Takeout Cup (Tap purple liquid to return 1/8; drag card up to deliver!) */}
          <div
            ref={draggableRef}
            onPointerDown={handlePitcherPointerDown}
            data-testid="takeout-cup-card"
            style={
              draggingPitcher
                ? {
                    transform: `translate(${draggingPitcher.x}px, ${draggingPitcher.y}px) scale(1.05)`,
                    zIndex: 50,
                  }
                : undefined
            }
            className={`relative flex flex-col items-center gap-1.5 rounded-3xl bg-[#FFFDF7]/94 border-[3px] px-4 py-2.5 shadow-[0_7px_0_rgba(92,58,33,0.22)] transition-shadow ${
              canDragPitcher ? 'cursor-grab active:cursor-grabbing' : ''
            } ${
              subTargetMatched && !draggingPitcher
                ? 'border-emerald-500 ring-2 ring-emerald-300/70'
                : 'border-[#8D5524]'
            }`}
          >
            <span className="font-display font-extrabold text-xs sm:text-sm text-[#5C3A21]">
              Ly Mang Đi (Cần {subCupDen === 8 ? '2/8' : '1/4'})
            </span>

            <div className="relative flex items-end gap-2">
              <div
                className={`relative w-24 sm:w-32 h-[min(32vh,196px)] rounded-b-3xl rounded-t-xl border-4 bg-[#FFFDF7]/92 overflow-hidden shadow-inner transition-colors ${
                  subTargetMatched ? 'border-emerald-600' : 'border-[#5C3A21]'
                }`}
                data-testid="takeout-cup"
              >
                {drainingNow && (
                  <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 160">
                    <line
                      x1="50"
                      y1="0"
                      x2="50"
                      y2="160"
                      stroke="#A855F7"
                      strokeWidth="8"
                      className="animate-pour-flow"
                    />
                  </svg>
                )}

                {/* Tappable purple liquid inside Takeout Cup -> returns 1/8 cleanly */}
                {subDrainedNum > 0 && (
                  <button
                    type="button"
                    onClick={handleUndoDrain}
                    data-testid="takeout-cup-undo"
                    aria-label="Chạm vào nước trong ly mang đi để trả lại 1/8 lít về bình"
                    title="Chạm để rót ngược 1/8 về bình"
                    className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-purple-500 to-fuchsia-400 hover:brightness-110 active:brightness-95 transition-all duration-200 cursor-pointer flex items-center justify-center focus-visible:outline-none"
                    style={{ height: `${(subDrainedNum / 8) * 100}%` }}
                  >
                    <span className="sr-only">Trả lại 1/8 lít</span>
                  </button>
                )}

                {/* Target dashed marker line at 1/4 = 2/8: glows emerald with checkmark when matched! */}
                <div
                  className={`absolute inset-x-0 border-t-[3px] border-dashed z-10 pointer-events-none flex justify-end pr-1 transition-colors ${
                    subTargetMatched ? 'border-emerald-500' : 'border-rose-600'
                  }`}
                  style={{ bottom: '25%' }}
                  data-testid="takeout-target-line"
                  data-matched={subTargetMatched ? 'true' : 'false'}
                >
                  {subTargetMatched && (
                    <span className="-mt-4 inline-flex items-center gap-0.5 bg-emerald-500 text-white rounded-md px-1 py-0.5 text-[10px] font-extrabold shadow-sm">
                      <Check className="w-3 h-3 stroke-[3]" />
                      <span>2/8</span>
                    </span>
                  )}
                </div>

                {Array.from({ length: subCupDen - 1 }).map((_, i) => (
                  <div
                    key={i}
                    className={`absolute inset-x-0 border-t-2 pointer-events-none ${
                      flashingTicksId === 'takeout-cup'
                        ? 'border-cyan-500 animate-tick-flash'
                        : 'border-[#3B2314]/35'
                    }`}
                    style={{ bottom: `${((i + 1) / subCupDen) * 100}%` }}
                  />
                ))}
              </div>

              <div className="mb-1.5 bg-[#FFFDF7] border-2 border-[#5C3A21] rounded-xl px-2 py-1 shadow">
                <FractionDisplay
                  fraction={{ num: subDrainedNum, den: 8 }}
                  size="md"
                  className={subTargetMatched ? 'text-emerald-600' : 'text-rose-600'}
                />
              </div>
            </div>

            {subDrainedNum > 0 && (
              <span className="text-[11px] font-bold text-[#7C4D27] text-center leading-tight">
                {subTargetMatched
                  ? 'Kéo Ly Mang Đi lên đưa khách! · Chạm nước tím để rót ngược'
                  : 'Chạm phần nước tím để rót ngược (+1/8)'}
              </span>
            )}

            <button
              type="button"
              data-no-drag="true"
              onClick={handleCycleCupSync}
              data-testid="cup-sync-ring"
              aria-label={`Vòng đồng bộ vạch ly mang đi, hiện đang chia ${subCupDen} phần`}
              className={`tactile-btn flex items-center gap-1.5 px-3 py-1 rounded-xl border-2 font-display font-extrabold text-xs cursor-pointer shadow-[0_3px_0_#155E75] ${
                subCupDen === 8
                  ? 'bg-emerald-100 text-emerald-900 border-emerald-700'
                  : 'bg-cyan-400 text-[#1E293B] border-[#155E75]'
              } ${
                (robotHintActive && subCupDen !== 8) || glowSyncTargets.includes('takeout-cup')
                  ? 'ring-4 ring-amber-300 animate-sync-glow'
                  : ''
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>
                Vòng Đồng Bộ: {subCupDen === 8 ? '2/8 ✓' : '1/4 → 2/8'}
              </span>
            </button>
          </div>
        </div>
      ) : (
        /* ORDERS 3, 5, 8: FULL 100% SOURCE JUGS (1/N PER TAP) -> DRAGGABLE MIXING PITCHER */
        <div
          className={`flex-1 min-h-0 flex flex-col md:flex-row gap-2.5 sm:gap-4 items-stretch ${
            draggingPitcher ? 'overflow-visible' : 'overflow-hidden'
          }`}
        >
          {/* LEFT: Full-Start Source Measuring Jugs */}
          <div className="flex-1 md:flex-[7] min-w-0 min-h-0 flex items-center justify-center gap-3 sm:gap-6 relative rounded-3xl bg-[#C68642]/38 border-[3px] border-[#8D5524] shadow-[inset_0_3px_10px_rgba(92,58,33,0.22)] px-3 py-2 overflow-hidden">
            <GhostHand
              visible={showGhostHand}
              mode="tap"
              className="absolute top-1/2 left-1/3 -translate-x-1/2 -translate-y-1/2"
            />

            {(order.jugs ?? []).map((jug, jIdx) => {
              const currentDen = jugDens[jug.id] ?? jug.initialFraction.den;
              const rem = jugRemainings[jug.id] ?? { num: currentDen, den: currentDen };
              const scaledRem =
                rem.num === 0
                  ? { num: 0, den: currentDen }
                  : scaleFractionToDenominator(rem, currentDen) ?? rem;
              const isEmpty = scaledRem.num <= 0;
              const isPouring = pouringJugId === jug.id;
              const isShaking = shakingJugId === jug.id;
              const hasSyncRing = jug.syncDenominators.length > 1;
              const fillPct = Math.max(0, Math.min(100, (scaledRem.num / scaledRem.den) * 100));
              const pouredOfThis = flavorTotals[jug.id] ?? { num: 0, den: 1 };
              const pouredCountDisplay =
                pouredOfThis.num > 0
                  ? scaleFractionToDenominator(pouredOfThis, currentDen) ?? simplifyFraction(pouredOfThis)
                  : null;

              const syncGlow =
                glowSyncTargets.includes(jug.id) ||
                (robotHintActive &&
                  order.robotHintTarget === 'sync_ring' &&
                  hasSyncRing &&
                  currentDen !== (order.robotHintNumber ?? 4));

              const hintAssociative =
                robotHintActive &&
                order.id === 8 &&
                (jug.id === 'cam-1-4' || jug.id === 'dau-3-4') &&
                !equalFractions(pouredOfThis, jug.initialFraction);

              const idleHighlightJug = idleHintStep === 'pour_jug' && jIdx === 0;

              return (
                <div
                  key={jug.id}
                  className="flex flex-col items-center justify-center gap-1 relative"
                >
                  {idleHighlightJug && (
                    <div
                      className="pointer-events-none absolute -inset-2 rounded-3xl border-[3px] border-dashed border-amber-400 animate-idle-radiate"
                      data-testid="idle-jug-cue"
                      aria-hidden="true"
                    />
                  )}
                  <button
                    type="button"
                    disabled={isEmpty}
                    onClick={() => handlePourOneUnit(jug)}
                    data-testid={`jug-${jug.id}`}
                    aria-label={`Rót thêm 1/${currentDen} bình ${jug.label}, còn lại ${scaledRem.num}/${scaledRem.den}`}
                    className={`group relative flex flex-col items-center focus-visible:outline-none ${
                      isEmpty ? 'opacity-50 cursor-default' : 'cursor-pointer'
                    } ${isShaking ? 'animate-jug-shake' : ''}`}
                  >
                    {isShaking && (
                      <span
                        className="absolute -top-3 -right-2 text-lg pointer-events-none select-none"
                        aria-hidden="true"
                      >
                        ⚡
                      </span>
                    )}

                    <div className="relative flex items-center">
                      <div
                        className={`relative w-20 sm:w-28 h-[min(30vh,188px)] rounded-b-3xl rounded-t-lg border-4 border-[#5C3A21] bg-[#FFFDF7]/92 overflow-hidden shadow-[0_7px_0_rgba(92,58,33,0.22)] transition-transform duration-150 ${
                          isPouring
                            ? 'rotate-[22deg] translate-x-2 -translate-y-1.5'
                            : !isEmpty
                              ? 'group-hover:-translate-y-1.5 group-hover:scale-[1.03] group-active:scale-[0.97]'
                              : ''
                        } ${hintAssociative ? 'ring-4 ring-amber-300 animate-invite' : ''}`}
                      >
                        {/* Liquid Column: Exact remaining height (starts at 100%, drops 1/N per tap!) */}
                        <div
                          className="absolute bottom-0 inset-x-0 transition-all duration-200"
                          style={{
                            height: `${fillPct}%`,
                            background: `linear-gradient(180deg, ${jug.highlightColor} 0%, ${jug.color} 16%, ${jug.color} 100%)`,
                          }}
                          data-fill-pct={fillPct}
                        >
                          {!isEmpty && (
                            <>
                              <span
                                className="absolute bottom-2 left-3 w-2 h-2 rounded-full bg-white/60 animate-bubble"
                                style={{ animationDelay: '0.1s' }}
                              />
                              <span
                                className="absolute bottom-3 right-4 w-2 h-2 rounded-full bg-white/55 animate-bubble"
                                style={{ animationDelay: '0.7s' }}
                              />
                            </>
                          )}
                        </div>

                        {/* Crisp exact horizontal tick lines (flash bright cyan on sync!) */}
                        {Array.from({ length: currentDen - 1 }).map((_, idx) => (
                          <div
                            key={idx}
                            className={`absolute inset-x-0 border-t-2 pointer-events-none ${
                              flashingTicksId === jug.id
                                ? 'border-cyan-400 animate-tick-flash'
                                : 'border-[#3B2314]/45'
                            }`}
                            style={{ bottom: `${((idx + 1) / currentDen) * 100}%` }}
                          />
                        ))}

                        {/* Glass shine highlight */}
                        <div className="absolute top-2 left-2 bottom-3 w-1.5 rounded-full bg-white/45 pointer-events-none" />

                        {/* Center Unit Label showing 1 tap = 1/currentDen */}
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          <div className="bg-[#FFFDF7]/94 border-2 border-[#5C3A21] rounded-xl px-2 py-0.5 shadow-sm flex flex-col items-center">
                            <span className="text-[9px] font-extrabold text-[#8B5A2B] leading-none">
                              +1 phần
                            </span>
                            <FractionDisplay
                              fraction={{ num: 1, den: currentDen }}
                              size="sm"
                              className="text-[#3B2314]"
                            />
                          </div>
                        </div>
                      </div>
                      <div
                        className="w-3 h-12 sm:h-16 border-4 border-l-0 border-[#5C3A21] rounded-r-2xl bg-transparent -ml-1 pointer-events-none"
                        aria-hidden="true"
                      />
                    </div>

                    <span className="mt-1 font-display font-extrabold text-xs sm:text-sm text-[#3B2314]">
                      {jug.label}
                      {pouredCountDisplay && !isShift1
                        ? ` (Đã rót ${pouredCountDisplay.num}/${pouredCountDisplay.den})`
                        : isEmpty
                          ? ' (Hết bình)'
                          : ''}
                    </span>
                  </button>

                  {/* Fixed-height slot for Vòng Đồng Bộ Vạch */}
                  {hasSyncRing && (
                    <div className="h-8 flex items-center justify-center">
                      <button
                        type="button"
                        onClick={() => handleCycleSyncRing(jug)}
                        data-testid={`sync-ring-${jug.id}`}
                        aria-label={`Vòng đồng bộ vạch bình ${jug.label}, đang là mẫu số ${currentDen}`}
                        className={`tactile-btn flex items-center gap-1 px-2.5 py-1 rounded-xl border-2 text-xs font-display font-extrabold cursor-pointer shadow-[0_3px_0_#155E75] whitespace-nowrap ${
                          currentDen !== jug.initialFraction.den
                            ? 'bg-emerald-200 text-emerald-950 border-emerald-700'
                            : 'bg-cyan-300 text-[#0F172A] border-[#155E75]'
                        } ${syncGlow ? 'ring-4 ring-amber-300 animate-sync-glow' : ''}`}
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Vạch /{currentDen}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* RIGHT: Draggable Central Mixing Pitcher (Ly Tổng / Bình Tiệc) */}
          <div
            className={`flex-1 md:flex-[5] min-w-0 min-h-0 flex flex-col items-center justify-center ${
              draggingPitcher ? 'overflow-visible z-40' : 'overflow-hidden'
            }`}
          >
            <div
              ref={draggableRef}
              onPointerDown={handlePitcherPointerDown}
              data-testid="mixing-pitcher-card"
              style={
                draggingPitcher
                  ? {
                      transform: `translate(${draggingPitcher.x}px, ${draggingPitcher.y}px) scale(1.05)`,
                      zIndex: 50,
                    }
                  : undefined
              }
              className={`relative flex flex-col items-center bg-[#FFFDF7]/94 border-[3px] border-[#8D5524] rounded-3xl px-4 sm:px-5 py-2.5 sm:py-3 shadow-[0_7px_0_rgba(92,58,33,0.22)] max-h-full transition-shadow ${
                canDragPitcher ? 'cursor-grab active:cursor-grabbing' : ''
              }`}
            >
              <div className="flex items-end gap-3.5">
                <div className="flex flex-col items-center">
                  <span className="font-display font-extrabold text-xs sm:text-sm text-[#6B4423] mb-1">
                    {capacity > 1 ? 'Bình Tiệc (2 Lít)' : 'Ly Tổng Pha Chế'}
                  </span>

                  <div
                    className="relative w-28 sm:w-38 h-[min(32vh,206px)] rounded-b-3xl rounded-t-xl border-4 border-[#5C3A21] bg-amber-50/75 overflow-hidden shadow-inner"
                    data-testid="mixing-pitcher"
                  >
                    {pouringJugId && (
                      <svg className="absolute inset-0 w-full h-full pointer-events-none z-20" viewBox="0 0 120 180">
                        <line
                          x1="60"
                          y1="0"
                          x2="60"
                          y2="180"
                          stroke={
                            order.jugs?.find((j) => j.id === pouringJugId)?.color ?? '#FB923C'
                          }
                          strokeWidth="10"
                          className="animate-pour-flow"
                        />
                      </svg>
                    )}

                    {/* Exact mathematical stacked colorful layers — TOP layer is clickable to undo 1/N! */}
                    <div
                      className="absolute bottom-0 inset-x-0 flex flex-col-reverse transition-all duration-200"
                      style={{ height: `${pitcherFillPct}%` }}
                      data-pitcher-fill-pct={pitcherFillPct}
                    >
                      {layers.map((layer, idx) => {
                        const isTop = idx === layers.length - 1;
                        const layerShare =
                          pitcherAmount.num > 0
                            ? ((layer.fraction.num / layer.fraction.den) /
                                (pitcherAmount.num / pitcherAmount.den)) *
                              100
                            : 0;

                        if (isTop) {
                          return (
                            <button
                              key={layer.id}
                              type="button"
                              data-testid="pitcher-top-layer-undo"
                              aria-label={`Chạm để rót ngược 1/${layer.fraction.den} ${layer.label} về bình`}
                              title="Chạm lớp trên cùng để rót ngược 1 phần về bình"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (suppressNextLayerClickRef.current) return;
                                handleUndoTopLayer();
                              }}
                              style={{
                                height: `${layerShare}%`,
                                backgroundColor: layer.color,
                              }}
                              className="w-full relative border-t-2 border-white/75 hover:brightness-110 active:brightness-95 cursor-pointer flex items-center justify-center focus-visible:outline-none"
                            >
                              <Undo2 className="w-3.5 h-3.5 text-white/85 drop-shadow" aria-hidden="true" />
                            </button>
                          );
                        }

                        return (
                          <div
                            key={layer.id}
                            style={{
                              height: `${layerShare}%`,
                              backgroundColor: layer.color,
                            }}
                            className="w-full relative border-t border-white/40 pointer-events-none"
                          />
                        );
                      })}
                    </div>

                    {capacity === 2 && (
                      <div
                        className="absolute inset-x-0 border-t-[3px] border-dashed border-amber-500 z-10 flex justify-end pr-1.5 pointer-events-none"
                        style={{ bottom: '50%' }}
                      >
                        <span className="bg-amber-300 text-[#3B2314] text-[10px] font-extrabold px-1 rounded -mt-2.5">
                          1 Lít
                        </span>
                      </div>
                    )}

                    {/* Horizontal measuring ticks */}
                    {Array.from({ length: Math.min(24, Math.max(0, tickCount - 1)) }).map((_, i) => (
                      <div
                        key={i}
                        className={`absolute inset-x-0 border-t-2 pointer-events-none ${
                          flashingTicksId === 'pitcher'
                            ? 'border-cyan-500 animate-tick-flash'
                            : 'border-[#3B2314]/35'
                        }`}
                        style={{ bottom: `${((i + 1) / tickCount) * 100}%` }}
                      />
                    ))}
                  </div>
                </div>

                {/* Live Pitcher Readout (hidden on Shift 1 Order 3 so student counts!) + Pitcher Sync Ring */}
                {(!isShift1 || canPitcherSync) && (
                  <div className="flex flex-col items-center gap-2 pb-1">
                    {!isShift1 && (
                      <div
                        className="bg-amber-50 border-2 border-[#8D5524] rounded-2xl px-3 py-2 text-center min-w-[66px]"
                        data-testid="pitcher-fraction-readout"
                      >
                        {pitcherMixed.whole >= 1 && pitcherMixed.rem.num > 0 ? (
                          <div className="flex flex-col items-center">
                            <div className="flex items-center gap-1 font-display font-extrabold text-amber-800 text-lg">
                              <span>{pitcherMixed.whole}</span>
                              <FractionDisplay fraction={pitcherMixed.rem} size="sm" />
                            </div>
                            <span className="text-[11px] font-bold text-[#8B5A2B]">
                              (= {displayPitcherFraction.num}/{displayPitcherFraction.den})
                            </span>
                          </div>
                        ) : (
                          <FractionDisplay
                            fraction={displayPitcherFraction}
                            size="lg"
                            showWholeIfInteger={capacity > 1}
                            className="text-orange-600"
                          />
                        )}
                      </div>
                    )}

                    {canPitcherSync && (
                      <button
                        type="button"
                        data-no-drag="true"
                        onClick={handleCyclePitcherSync}
                        data-testid="pitcher-sync-ring"
                        className={`tactile-btn flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-cyan-300 text-[#0F172A] border-2 border-[#155E75] text-xs font-display font-extrabold cursor-pointer shadow-[0_3px_0_#155E75] whitespace-nowrap ${
                          glowSyncTargets.includes('pitcher')
                            ? 'ring-4 ring-amber-300 animate-sync-glow'
                            : ''
                        }`}
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Vạch /{pitcherGridDen}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {layers.length > 0 && (
                <span className="mt-1.5 text-[11px] font-bold text-[#8B5A2B] text-center leading-tight">
                  Chạm lớp trên để rót lại · Kéo ly lên đưa khách!
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          ZONE 3 (BOTTOM FIXED-HEIGHT CONTROL BAR): Status + Pha lại
      ============================================================ */}
      <div className="shrink-0 rounded-2xl bg-[#FFFDF7]/95 border-[3px] border-[#8D5524] px-3 sm:px-4 py-1.5 flex items-center justify-between gap-2 shadow-[0_4px_0_rgba(92,58,33,0.2)]">
        <div className="flex items-center gap-2 min-w-0">
          {bonusBanner ? (
            <span
              className="inline-flex items-center gap-1.5 bg-amber-300 text-[#3B2314] border-2 border-[#78350F] rounded-xl px-3 py-0.5 font-display font-extrabold text-xs sm:text-sm whitespace-nowrap"
              data-testid="associative-bonus-banner"
            >
              <Sparkles className="w-4 h-4 text-amber-700" />
              <span>Mẹo Pha Chế +30 Sao! (1/4 + 3/4 = 1 bình đầy!)</span>
            </span>
          ) : statusMessage ? (
            <span
              className="inline-flex items-center gap-1 bg-amber-300 text-[#3B2314] border-2 border-[#78350F] rounded-xl px-3 py-0.5 font-display font-extrabold text-xs sm:text-sm animate-jug-shake truncate"
              data-testid="mismatch-warning"
            >
              ⚡ {statusMessage}
            </span>
          ) : (
            <span className="font-display font-bold text-xs sm:text-sm text-[#6B4423] truncate">
              {isSubtract
                ? 'Đồng bộ vạch ly mang đi, kéo Van Xả rồi kéo Ly Mang Đi lên đưa khách!'
                : 'Mỗi chạm rót 1 phần vào ly tổng · Chạm lớp trên để rót lại · Kéo ly lên đưa khách!'}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleReset}
          aria-label="Pha lại từ đầu"
          className="tactile-btn flex items-center gap-1 bg-amber-100 text-[#5C3A21] border-2 border-[#8D5524] rounded-xl px-3 py-1 text-xs font-extrabold shadow-[0_2px_0_#8D5524] cursor-pointer shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Pha lại</span>
        </button>
      </div>
    </div>
  );
}
