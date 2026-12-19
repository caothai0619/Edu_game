import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Sparkles, Check, Minus, Plus, Delete, ArrowUp, Lock } from 'lucide-react';
import type { Fraction, OrderSpec } from '../game/types';
import {
  chunkSlicesIntoPlates,
  equalFractions,
  simplifyFraction,
  sumFractions,
  toMixedNumber,
} from '../game/fractionMath';
import { buildSliceSvgPath, computeSliceAngles, polarPoint } from '../game/pizzaGeometry';
import type { IdleHintStep } from '../game/qolLogic';
import { soundEngine } from '../game/soundEngine';
import { FractionDisplay } from './FractionDisplay';
import { GhostHand } from './GhostHand';
import type { ConceptSynthesisPhase } from './CelebrationLayer';
import type { DragGuideState } from './DragGuideOverlay';

interface PizzaBoardItem {
  id: number;
  cuts: number;
  /** taken[i] === true means slice i was moved onto a plate/tray; false = still sitting on cutting board */
  taken: boolean[];
}

export interface PizzaServePayload {
  plateSlices: Fraction[];
  currentBoardCuts: number;
  boardCutsList?: number[];
  multiTrays?: {
    dineIn: Fraction[];
    takeout: Fraction[];
    remaining: Fraction[];
  };
  billAnswer?: {
    num: number | null;
    den: number | null;
  };
}

interface PizzaStationProps {
  order: OrderSpec;
  robotHintActive: boolean;
  showGhostHand: boolean;
  conceptPhase: ConceptSynthesisPhase;
  idleHintStep: IdleHintStep;
  onUserInteract: () => void;
  onServe: (payload: PizzaServePayload) => void;
  onPlateDragStateChange: (draggingToCustomer: boolean) => void;
  onDragGuideChange: (guide: DragGuideState | null) => void;
  resetSignal: number;
  onPayloadChange: (payload: PizzaServePayload) => void;
}

const SLICE_PRESETS = [2, 3, 4, 5, 6, 8, 10, 12];
const BILL_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8];

interface PlateSliceItem {
  id: string;
  boardId: number;
  sliceIndex: number;
  fraction: Fraction;
}

function buildInitialState(order: OrderSpec): {
  boards: PizzaBoardItem[];
  plateSlices: PlateSliceItem[];
} {
  const count = order.pizzaCount ?? 1;
  const cuts = order.defaultCuts ?? 2;

  if (order.pizzaMechanic === 'read_write_fraction') {
    const preCount = Math.min(cuts, order.prePlacedSlicesCount ?? 5);
    const taken = Array.from({ length: cuts }, (_, i) => i < preCount);
    const plateSlices: PlateSliceItem[] = Array.from({ length: preCount }, (_, i) => ({
      id: `pre-0-${i}`,
      boardId: 0,
      sliceIndex: i,
      fraction: { num: 1, den: cuts },
    }));
    return {
      boards: [{ id: 0, cuts, taken }],
      plateSlices,
    };
  }

  return {
    boards: Array.from({ length: count }, (_, idx) => ({
      id: idx,
      cuts,
      taken: Array.from({ length: cuts }, () => false),
    })),
    plateSlices: [],
  };
}

export function PizzaStation({
  order,
  robotHintActive,
  showGhostHand,
  conceptPhase,
  idleHintStep,
  onUserInteract,
  onServe,
  onPlateDragStateChange,
  onDragGuideChange,
  resetSignal,
  onPayloadChange,
}: PizzaStationProps) {
  const isShift1 = order.shift === 1;
  const isReadWrite = order.pizzaMechanic === 'read_write_fraction';
  const isMultiStep = order.pizzaMechanic === 'multi_step_left';

  const initial = buildInitialState(order);
  const [boards, setBoards] = useState<PizzaBoardItem[]>(initial.boards);
  const [selectedBoardId, setSelectedBoardId] = useState<number>(0);
  const [laserFlash, setLaserFlash] = useState<boolean>(false);
  const [returningSlot, setReturningSlot] = useState<{ boardId: number; sliceIndex: number } | null>(null);

  const [plateSlices, setPlateSlices] = useState<PlateSliceItem[]>(initial.plateSlices);

  // Order 2 Read-Write Bill state + tap-to-count visual highlight sets (zero numbers!)
  const [billNum, setBillNum] = useState<number | null>(null);
  const [billDen, setBillDen] = useState<number | null>(null);
  const [activeBillSlot, setActiveBillSlot] = useState<'num' | 'den'>('num');
  const [markedPlateSlots, setMarkedPlateSlots] = useState<Set<number>>(() => new Set());
  const [markedBoardSlots, setMarkedBoardSlots] = useState<Set<number>>(() => new Set());
  const [draggingCard, setDraggingCard] = useState<{ value: number; x: number; y: number } | null>(null);
  const cardDragRef = useRef<{ value: number; startX: number; startY: number; moved: boolean } | null>(null);

  // Order 9 Multi-tray slices
  const [dineInSlices, setDineInSlices] = useState<PlateSliceItem[]>([]);
  const [takeoutSlices, setTakeoutSlices] = useState<PlateSliceItem[]>([]);
  const [remainingSlices, setRemainingSlices] = useState<PlateSliceItem[]>([]);
  const [activeTray, setActiveTray] = useState<'dineIn' | 'takeout' | 'remaining'>('dineIn');

  // Pointer drag state for serving plate -> customer (separated cleanly from tapping slices!)
  const plateRef = useRef<HTMLDivElement | null>(null);
  const [draggingPlate, setDraggingPlate] = useState<{ x: number; y: number } | null>(null);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    moved: boolean;
    originX: number;
    originY: number;
    targetX: number;
    targetY: number;
  } | null>(null);
  const suppressNextSliceClickRef = useRef<boolean>(false);

  // Pointer drag state for individual pizza slices -> serving plate
  const [draggingSlice, setDraggingSlice] = useState<{
    boardId: number;
    sliceIndex: number;
    cuts: number;
    x: number;
    y: number;
  } | null>(null);
  const sliceDragStartRef = useRef<{
    boardId: number;
    sliceIndex: number;
    cuts: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);

  // Reset when order or resetSignal changes
  useEffect(() => {
    const fresh = buildInitialState(order);
    setBoards(fresh.boards);
    setSelectedBoardId(0);
    setPlateSlices(fresh.plateSlices);
    setDineInSlices([]);
    setTakeoutSlices([]);
    setRemainingSlices([]);
    setActiveTray('dineIn');
    setBillNum(null);
    setBillDen(null);
    setActiveBillSlot('num');
    setMarkedPlateSlots(new Set());
    setMarkedBoardSlots(new Set());
    setDraggingPlate(null);
    setDraggingSlice(null);
    setDraggingCard(null);
    setReturningSlot(null);
    dragStartRef.current = null;
    onDragGuideChange(null);
    onPlateDragStateChange(false);
  }, [order.id, resetSignal]);

  const currentCuts = boards[selectedBoardId]?.cuts ?? boards[0]?.cuts ?? 4;

  // Sync payload up to parent so Brass Bell and AI Tutor always read live state
  useEffect(() => {
    const boardCutsList = boards.map((b) => b.cuts);
    if (isReadWrite) {
      onPayloadChange({
        plateSlices: plateSlices.map((s) => s.fraction),
        currentBoardCuts: currentCuts,
        boardCutsList,
        billAnswer: { num: billNum, den: billDen },
      });
    } else if (isMultiStep) {
      onPayloadChange({
        plateSlices: remainingSlices.map((s) => s.fraction),
        currentBoardCuts: currentCuts,
        boardCutsList,
        multiTrays: {
          dineIn: dineInSlices.map((s) => s.fraction),
          takeout: takeoutSlices.map((s) => s.fraction),
          remaining: remainingSlices.map((s) => s.fraction),
        },
      });
    } else {
      onPayloadChange({
        plateSlices: plateSlices.map((s) => s.fraction),
        currentBoardCuts: currentCuts,
        boardCutsList,
      });
    }
  }, [
    isReadWrite,
    isMultiStep,
    boards,
    plateSlices,
    currentCuts,
    billNum,
    billDen,
    dineInSlices,
    takeoutSlices,
    remainingSlices,
    onPayloadChange,
  ]);

  // Global pointer tracking for dragging an individual pizza slice
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const st = sliceDragStartRef.current;
      if (!st) return;
      if (Math.hypot(e.clientX - st.startX, e.clientY - st.startY) > 14) {
        st.moved = true;
        setDraggingSlice({
          boardId: st.boardId,
          sliceIndex: st.sliceIndex,
          cuts: st.cuts,
          x: e.clientX,
          y: e.clientY,
        });
      }
    };
    const onUp = (e: PointerEvent) => {
      const st = sliceDragStartRef.current;
      if (!st) return;
      sliceDragStartRef.current = null;
      setDraggingSlice(null);
      if (st.moved) {
        const el = document.elementFromPoint(e.clientX, e.clientY);
        if (el?.closest('[data-testid="tray-dine-in"]')) {
          if (!dineInOk) setActiveTray('dineIn');
          handlePickSlice(st.boardId, st.sliceIndex);
        } else if (el?.closest('[data-testid="tray-takeout"]')) {
          if (!takeoutOk) setActiveTray('takeout');
          handlePickSlice(st.boardId, st.sliceIndex);
        } else if (el?.closest('[data-testid="tray-remaining"]')) {
          setActiveTray('remaining');
          handlePickSlice(st.boardId, st.sliceIndex);
        } else if (
          el?.closest('[data-testid="serving-plate"]') ||
          e.clientX > st.startX + 45
        ) {
          handlePickSlice(st.boardId, st.sliceIndex);
        }
      }
    };
    const onCancel = () => {
      sliceDragStartRef.current = null;
      setDraggingSlice(null);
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

  // Global pointer tracking for dragging a number card onto Order 2 Bill slots
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const st = cardDragRef.current;
      if (!st) return;
      if (Math.hypot(e.clientX - st.startX, e.clientY - st.startY) > 12) {
        st.moved = true;
        setDraggingCard({ value: st.value, x: e.clientX, y: e.clientY });
      }
    };
    const onUp = (e: PointerEvent) => {
      const st = cardDragRef.current;
      if (!st) return;
      cardDragRef.current = null;
      setDraggingCard(null);
      if (st.moved) {
        const el = document.elementFromPoint(e.clientX, e.clientY);
        if (el?.closest('[data-testid="bill-slot-num"]')) {
          onUserInteract();
          soundEngine.playSlicePop(st.value);
          setBillNum(st.value);
          setActiveBillSlot('den');
        } else if (el?.closest('[data-testid="bill-slot-den"]')) {
          onUserInteract();
          soundEngine.playSlicePop(st.value);
          setBillDen(st.value);
        }
      }
    };
    const onCancel = () => {
      cardDragRef.current = null;
      setDraggingCard(null);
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

  const handleSetCuts = (newCuts: number) => {
    if (isReadWrite) return;
    onUserInteract();
    const clamped = Math.max(2, Math.min(12, newCuts));
    soundEngine.playLaserCut(clamped);
    setLaserFlash(true);
    window.setTimeout(() => setLaserFlash(false), 240);

    if (isMultiStep) {
      setBoards((prev) =>
        prev.map((b) =>
          b.id === selectedBoardId
            ? { ...b, cuts: clamped, taken: Array.from({ length: clamped }, () => false) }
            : b
        )
      );
      setDineInSlices((prev) => prev.filter((s) => s.boardId !== selectedBoardId));
      setTakeoutSlices((prev) => prev.filter((s) => s.boardId !== selectedBoardId));
      setRemainingSlices((prev) => prev.filter((s) => s.boardId !== selectedBoardId));
    } else {
      setBoards((prev) =>
        prev.map((b) => ({
          ...b,
          cuts: clamped,
          taken: Array.from({ length: clamped }, () => false),
        }))
      );
      setPlateSlices([]);
    }
  };

  const handlePickSlice = (boardId: number, sliceIndex: number) => {
    if (isReadWrite) return;
    onUserInteract();
    const board = boards.find((b) => b.id === boardId);
    if (!board || board.taken[sliceIndex]) return;

    const frac: Fraction = { num: 1, den: board.cuts };
    const item: PlateSliceItem = {
      id: `${boardId}-${sliceIndex}-${Date.now()}-${Math.random()}`,
      boardId,
      sliceIndex,
      fraction: frac,
    };

    soundEngine.playSlicePop(
      plateSlices.length + dineInSlices.length + takeoutSlices.length + remainingSlices.length
    );

    // Strictly mark taken[sliceIndex] = true without changing geometry of remaining slices!
    setBoards((prev) =>
      prev.map((b) =>
        b.id === boardId
          ? {
              ...b,
              taken: b.taken.map((isTaken, idx) => (idx === sliceIndex ? true : isTaken)),
            }
          : b
      )
    );

    if (isMultiStep) {
      const targetDine = order.dineInTarget ?? { num: 3, den: 4 };
      const targetTake = order.takeoutTarget ?? { num: 5, den: 8 };
      const dineDone = equalFractions(sumFractions(dineInSlices.map((s) => s.fraction)), targetDine);
      const takeDone = equalFractions(sumFractions(takeoutSlices.map((s) => s.fraction)), targetTake);

      let dest = activeTray;
      if (dest === 'dineIn' && dineDone) {
        dest = takeDone ? 'remaining' : 'takeout';
        setActiveTray(dest);
      } else if (dest === 'takeout' && takeDone) {
        dest = dineDone ? 'remaining' : 'dineIn';
        setActiveTray(dest);
      }

      if (dest === 'dineIn') {
        const nextDine = [...dineInSlices, item];
        setDineInSlices(nextDine);
        if (equalFractions(sumFractions(nextDine.map((s) => s.fraction)), targetDine)) {
          setActiveTray(takeDone ? 'remaining' : 'takeout');
        }
      } else if (dest === 'takeout') {
        const nextTake = [...takeoutSlices, item];
        setTakeoutSlices(nextTake);
        if (equalFractions(sumFractions(nextTake.map((s) => s.fraction)), targetTake)) {
          setActiveTray(dineDone ? 'remaining' : 'dineIn');
        }
      } else {
        setRemainingSlices((prev) => [...prev, item]);
      }
    } else {
      setPlateSlices((prev) => [...prev, item]);
    }
  };

  const handleReturnSlice = (
    item: PlateSliceItem,
    source: 'plate' | 'dineIn' | 'takeout' | 'remaining'
  ) => {
    if (isReadWrite) return;
    onUserInteract();
    soundEngine.playSlicePop(0);

    setBoards((prev) =>
      prev.map((b) =>
        b.id === item.boardId && item.sliceIndex < b.taken.length
          ? {
              ...b,
              taken: b.taken.map((isTaken, idx) => (idx === item.sliceIndex ? false : isTaken)),
            }
          : b
      )
    );

    setReturningSlot({ boardId: item.boardId, sliceIndex: item.sliceIndex });
    window.setTimeout(() => {
      setReturningSlot((curr) =>
        curr && curr.boardId === item.boardId && curr.sliceIndex === item.sliceIndex ? null : curr
      );
    }, 360);

    if (source === 'plate') {
      setPlateSlices((prev) => prev.filter((s) => s.id !== item.id));
    } else if (source === 'dineIn') {
      setDineInSlices((prev) => prev.filter((s) => s.id !== item.id));
    } else if (source === 'takeout') {
      setTakeoutSlices((prev) => prev.filter((s) => s.id !== item.id));
    } else {
      setRemainingSlices((prev) => prev.filter((s) => s.id !== item.id));
    }
  };

  const handleTapBillCard = (val: number) => {
    onUserInteract();
    soundEngine.playSlicePop(val);
    if (activeBillSlot === 'num') {
      setBillNum(val);
      setActiveBillSlot('den');
    } else {
      setBillDen(val);
    }
  };

  const toggleMarkPlateSlot = (idx: number) => {
    onUserInteract();
    soundEngine.playSlicePop(idx);
    setMarkedPlateSlots((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const toggleMarkBoardSlot = (idx: number) => {
    onUserInteract();
    soundEngine.playSlicePop(idx);
    setMarkedBoardSlots((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const handleResetStation = () => {
    onUserInteract();
    if (isReadWrite) {
      soundEngine.playSlicePop(1);
      setBillNum(null);
      setBillDen(null);
      setActiveBillSlot('num');
      setMarkedPlateSlots(new Set());
      setMarkedBoardSlots(new Set());
      return;
    }
    soundEngine.playLaserCut(currentCuts);
    const fresh = buildInitialState(order);
    setBoards(fresh.boards);
    setPlateSlices(fresh.plateSlices);
    setDineInSlices([]);
    setTakeoutSlices([]);
    setRemainingSlices([]);
    setActiveTray('dineIn');
  };

  const totalPlateFraction = simplifyFraction(sumFractions(plateSlices.map((s) => s.fraction)));
  const rawNumeratorSameDen =
    plateSlices.length > 0 && plateSlices.every((s) => s.fraction.den === plateSlices[0].fraction.den)
      ? { num: plateSlices.length, den: plateSlices[0].fraction.den }
      : totalPlateFraction;

  const mixedInfo = toMixedNumber(rawNumeratorSameDen);

  // Order 9 tray totals
  const dineInTotal = sumFractions(dineInSlices.map((s) => s.fraction));
  const takeoutTotal = sumFractions(takeoutSlices.map((s) => s.fraction));
  const remainingTotal = sumFractions(remainingSlices.map((s) => s.fraction));
  const dineInOk = order.dineInTarget ? equalFractions(dineInTotal, order.dineInTarget) : false;
  const takeoutOk = order.takeoutTarget ? equalFractions(takeoutTotal, order.takeoutTarget) : false;

  const handlePlatePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isReadWrite) {
      // Allow dragging Tờ Hóa Đơn up to customer once at least one slot is filled
      if (billNum === null && billDen === null) return;
    } else if (plateSlices.length === 0 && remainingSlices.length === 0) {
      return;
    }
    onUserInteract();

    const plateRect = plateRef.current?.getBoundingClientRect();
    const customerRect = document
      .querySelector('[data-testid="customer-drop-anchor"]')
      ?.getBoundingClientRect();

    const originX = plateRect ? plateRect.left + plateRect.width / 2 : e.clientX;
    const originY = plateRect ? plateRect.top + plateRect.height / 2 : e.clientY;
    const targetX = customerRect ? customerRect.left + customerRect.width / 2 : originX;
    const targetY = customerRect ? customerRect.top + customerRect.height / 2 : Math.max(84, originY - 260);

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

  // Global pointer tracking for dragging the serving tray / bill slip to the customer (without stealing clicks!)
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const st = dragStartRef.current;
      if (!st) return;
      const dx = e.clientX - st.x;
      const dy = e.clientY - st.y;
      if (!st.moved && Math.hypot(dx, dy) > 12) {
        st.moved = true;
        suppressNextSliceClickRef.current = true;
      }
      if (st.moved) {
        const inRange = dy < -65;
        setDraggingPlate({ x: dx, y: dy });
        onPlateDragStateChange(inRange);
        onDragGuideChange({
          active: true,
          originX: st.originX,
          originY: st.originY,
          targetX: st.targetX,
          targetY: st.targetY,
          inDropRange: inRange,
          variant: isReadWrite ? 'bill' : 'plate',
        });
      }
    };

    const onUp = (e: PointerEvent) => {
      const st = dragStartRef.current;
      if (!st) return;
      const dy = e.clientY - st.y;
      const wasMoved = st.moved;
      dragStartRef.current = null;
      setDraggingPlate(null);
      onPlateDragStateChange(false);
      onDragGuideChange(null);

      if (wasMoved) {
        window.setTimeout(() => {
          suppressNextSliceClickRef.current = false;
        }, 60);

        if (dy < -75) {
          if (isReadWrite) {
            onServe({
              plateSlices: plateSlices.map((s) => s.fraction),
              currentBoardCuts: currentCuts,
              billAnswer: { num: billNum, den: billDen },
            });
          } else if (isMultiStep) {
            onServe({
              plateSlices: remainingSlices.map((s) => s.fraction),
              currentBoardCuts: currentCuts,
              multiTrays: {
                dineIn: dineInSlices.map((s) => s.fraction),
                takeout: takeoutSlices.map((s) => s.fraction),
                remaining: remainingSlices.map((s) => s.fraction),
              },
            });
          } else {
            onServe({
              plateSlices: plateSlices.map((s) => s.fraction),
              currentBoardCuts: currentCuts,
            });
          }
        }
      }
    };

    const onCancel = () => {
      if (!dragStartRef.current) return;
      dragStartRef.current = null;
      setDraggingPlate(null);
      onPlateDragStateChange(false);
      onDragGuideChange(null);
      suppressNextSliceClickRef.current = false;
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

  // Fixed internal SVG coordinate system (viewBox 200x200) + responsive auto-scaling class by pizza count
  const VB = 200;
  const CX = 100;
  const CY = 100;
  const R = 84;

  const pizzaResponsiveClass =
    boards.length === 1
      ? 'w-[min(42vw,230px)] sm:w-[min(34vh,260px)] aspect-square'
      : boards.length === 2
        ? 'w-[min(32vw,138px)] sm:w-[min(27vh,190px)] aspect-square'
        : boards.length === 3
          ? 'w-[min(26vw,112px)] sm:w-[min(24vh,166px)] aspect-square'
          : 'w-[min(22vw,96px)] sm:w-[min(20vh,132px)] aspect-square';

  const hintOnSlider =
    robotHintActive &&
    (order.robotHintTarget === 'laser_slider' || order.robotHintTarget === 'multi_tray');
  const hintOnBill = robotHintActive && order.robotHintTarget === 'bill_fill';

  return (
    <div
      className={`w-full h-full flex flex-col gap-2 px-2.5 sm:px-5 py-2 ${
        draggingPlate ? 'overflow-visible' : 'overflow-hidden'
      }`}
    >
      {/* Floating dragged pizza slice wedge */}
      {draggingSlice && (
        <div
          className="fixed pointer-events-none z-50 -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_10px_14px_rgba(43,26,18,0.45)]"
          style={{ left: draggingSlice.x, top: draggingSlice.y }}
          aria-hidden="true"
        >
          <svg width="70" height="70" viewBox="0 0 74 74">
            <path d="M 37 64 L 12 14 Q 37 4 62 14 Z" fill="#E09F3E" stroke="#78350F" strokeWidth="2.5" />
            <path d="M 37 58 L 18 19 Q 37 11 56 19 Z" fill="#FCD34D" stroke="#DC2626" strokeWidth="2" />
            <circle cx="37" cy="31" r="6" fill="#DC2626" />
          </svg>
        </div>
      )}

      {/* Floating dragged bill number card (Order 2) */}
      {draggingCard && (
        <div
          className="fixed pointer-events-none z-50 -translate-x-1/2 -translate-y-1/2 w-12 h-12 rounded-2xl bg-amber-400 border-[3px] border-[#5C3A21] flex items-center justify-center font-display font-extrabold text-2xl text-[#3B2314] shadow-xl"
          style={{ left: draggingCard.x, top: draggingCard.y }}
          aria-hidden="true"
        >
          {draggingCard.value}
        </div>
      )}

      {/* ============================================================
          ZONE 2 (MIDDLE FLEX-1): CUTTING BOARD (LEFT) + SERVING PLATE/BILL (RIGHT)
          Zero absolute toolbars overlapping pizzas or plates!
      ============================================================ */}
      <div
        className={`flex-1 min-h-0 flex flex-col md:flex-row gap-2.5 sm:gap-4 items-stretch ${
          draggingPlate ? 'overflow-visible' : 'overflow-hidden'
        }`}
      >
        {/* LEFT PANEL: Wooden Cutting Board */}
        <div
          className={`flex-1 md:flex-[7] min-w-0 min-h-0 flex flex-col rounded-3xl bg-[#C68642]/45 border-[3px] shadow-[inset_0_3px_10px_rgba(92,58,33,0.28)] px-3 py-2 overflow-hidden transition-all ${
            conceptPhase === 'denominator' || (isReadWrite && activeBillSlot === 'den')
              ? 'border-rose-500 ring-4 ring-rose-400/75'
              : 'border-[#8D5524]'
          }`}
          data-testid="cutting-board-panel"
          data-bill-linked={isReadWrite && activeBillSlot === 'den' ? 'true' : 'false'}
        >
          {/* Dedicated Non-Overlapping Board Header Row */}
          <div className="flex items-center justify-between gap-2 pb-1 shrink-0">
            <div className="bg-[#3B2314]/90 text-amber-200 px-2.5 py-0.5 rounded-xl text-xs font-display font-bold tabular-nums shadow-sm">
              {isReadWrite
                ? 'Thớt bánh đã chia sẵn · Chạm từng phần để đếm'
                : isShift1
                  ? 'Thớt cắt bánh Laser'
                  : `Tia Laser: ${currentCuts} phần (1/${currentCuts})`}
            </div>

            {!isReadWrite && (
              <button
                type="button"
                onClick={handleResetStation}
                aria-label="Xếp lại bánh mới"
                className="tactile-btn flex items-center gap-1 bg-[#FFFDF7] text-[#5C3A21] border-2 border-[#8D5524] rounded-xl px-2.5 py-0.5 text-xs font-extrabold shadow-[0_2px_0_#8D5524] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Làm lại</span>
              </button>
            )}
          </div>

          {/* Board Body: Auto-scaled Pizzas */}
          <div className="flex-1 min-h-0 relative flex items-center justify-center overflow-hidden">
            {!isReadWrite && (
              <GhostHand
                visible={showGhostHand}
                mode={plateSlices.length === 0 ? 'tap' : 'drag'}
                dx={84}
                dy={-8}
                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
              />
            )}

            <div
              className={`flex flex-wrap items-center justify-center content-center gap-2 sm:gap-3 w-full h-full ${
                boards.length === 5 ? 'max-w-[520px]' : ''
              }`}
            >
              {boards.map((board, bIdx) => {
                const isSelected = isMultiStep && selectedBoardId === board.id;

                return (
                  <div
                    key={board.id}
                    onClick={
                      isMultiStep && !isSelected
                        ? () => {
                            onUserInteract();
                            setSelectedBoardId(board.id);
                          }
                        : undefined
                    }
                    data-testid={isMultiStep ? `multi-board-card-${board.id}` : undefined}
                    data-laser-selected={isSelected ? 'true' : 'false'}
                    className={`flex flex-col items-center justify-center shrink-0 transition-all duration-150 ${
                      isMultiStep
                        ? isSelected
                          ? 'rounded-2xl px-2.5 py-1.5 border-[3px] border-amber-400 bg-amber-100/35 ring-4 ring-amber-300/75 scale-[1.03]'
                          : 'rounded-2xl px-2.5 py-1.5 border-2 border-dashed border-[#8D5524]/45 bg-[#FFFDF7]/15 opacity-90 hover:opacity-100 cursor-pointer'
                        : ''
                    }`}
                  >
                    {isMultiStep && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUserInteract();
                          setSelectedBoardId(board.id);
                        }}
                        data-testid={`select-board-${board.id}`}
                        className={`mb-1 px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold border-2 transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1 ${
                          isSelected
                            ? 'bg-amber-400 text-[#3B2314] border-[#5C3A21] shadow-sm'
                            : 'bg-[#FFFDF7]/90 text-[#6B4423] border-[#B47B44] hover:bg-amber-100'
                        }`}
                      >
                        {isSelected && <Sparkles className="w-3 h-3 text-rose-600" />}
                        <span>
                          Bánh {bIdx + 1} · {board.cuts} phần{isSelected ? ' · Đang nối Laser' : ''}
                        </span>
                      </button>
                    )}

                    <div className="relative flex items-center justify-center">
                      {idleHintStep === 'pick_slice' && bIdx === 0 && (
                        <div
                          className="pointer-events-none absolute -inset-2.5 rounded-full border-[3px] border-dashed border-amber-300 animate-idle-radiate"
                          data-testid="idle-pick-slice-cue"
                          aria-hidden="true"
                        />
                      )}
                      <svg
                        viewBox={`0 0 ${VB} ${VB}`}
                        className={`${pizzaResponsiveClass} overflow-visible drop-shadow-[0_6px_10px_rgba(59,35,20,0.28)]`}
                        aria-label={`Chiếc bánh pizza số ${bIdx + 1}, đã chia ${board.cuts} phần bằng nhau`}
                        data-testid={`pizza-board-${board.id}`}
                      >
                        {/* Wooden peel base */}
                        <circle
                          cx={CX}
                          cy={CY}
                          r={R + 7}
                          fill="#A46434"
                          stroke={
                            conceptPhase === 'denominator' || (isReadWrite && activeBillSlot === 'den')
                              ? '#F43F5E'
                              : isSelected
                                ? '#FDE047'
                                : '#6F3E18'
                          }
                          strokeWidth={
                            conceptPhase === 'denominator' ||
                            (isReadWrite && activeBillSlot === 'den') ||
                            isSelected
                              ? 4.5
                              : 3
                          }
                        />

                        {/* Render EVERY slot i (0..N-1) at its EXACT fixed angle [i*360/N, (i+1)*360/N] */}
                        {board.taken.map((isTaken, sIdx) => {
                          const spec = computeSliceAngles(sIdx, board.cuts);
                          const dOuter = buildSliceSvgPath(CX, CY, R, sIdx, board.cuts);
                          const dCheese = buildSliceSvgPath(CX, CY, R * 0.85, sIdx, board.cuts);
                          const pepPt = polarPoint(CX, CY, R * 0.52, spec.midRad);
                          const basilPt = polarPoint(CX, CY, R * 0.32, spec.midRad + 0.14);
                          const isCountMarked = isReadWrite && markedBoardSlots.has(sIdx);

                          if (isTaken) {
                            // Empty dashed wedge strictly preserving exact 360/N angular slot
                            return (
                              <path
                                key={`empty-${sIdx}`}
                                d={dOuter}
                                role={isReadWrite ? 'button' : undefined}
                                tabIndex={isReadWrite ? 0 : undefined}
                                aria-label={
                                  isReadWrite
                                    ? `Đánh dấu đếm phần thứ ${sIdx + 1} của chiếc bánh`
                                    : undefined
                                }
                                onClick={isReadWrite ? () => toggleMarkBoardSlot(sIdx) : undefined}
                                onKeyDown={
                                  isReadWrite
                                    ? (e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.preventDefault();
                                          toggleMarkBoardSlot(sIdx);
                                        }
                                      }
                                    : undefined
                                }
                                fill={
                                  isCountMarked
                                    ? 'rgba(244, 63, 94, 0.36)'
                                    : conceptPhase === 'denominator'
                                      ? 'rgba(244, 63, 94, 0.2)'
                                      : 'rgba(124, 71, 31, 0.24)'
                                }
                                stroke={
                                  isCountMarked || conceptPhase === 'denominator'
                                    ? '#F43F5E'
                                    : '#5C3A21'
                                }
                                strokeWidth={isCountMarked || conceptPhase === 'denominator' ? 3 : 1.8}
                                strokeDasharray={isCountMarked ? undefined : '5 4'}
                                data-testid={`pizza-empty-slot-${board.id}-${sIdx}`}
                                data-marked={isCountMarked ? 'true' : 'false'}
                                data-sweep-deg={spec.sweepDeg}
                                className={
                                  isReadWrite
                                    ? `cursor-pointer transition-opacity hover:opacity-90 outline-none focus:outline-none ${
                                        isCountMarked ? 'animate-count-mark' : ''
                                      }`
                                    : ''
                                }
                              />
                            );
                          }

                          const isReturning =
                            returningSlot?.boardId === board.id && returningSlot?.sliceIndex === sIdx;

                          return (
                            <g
                              key={`slice-${sIdx}`}
                              role="button"
                              tabIndex={0}
                              aria-label={
                                isReadWrite
                                  ? `Đánh dấu đếm miếng thứ ${sIdx + 1} trên thớt`
                                  : `Miếng pizza ${sIdx + 1} của bánh ${bIdx + 1}`
                              }
                              data-testid={`pizza-slice-${board.id}-${sIdx}`}
                              data-marked={isCountMarked ? 'true' : 'false'}
                              data-sweep-deg={spec.sweepDeg}
                              onPointerDown={
                                isReadWrite
                                  ? undefined
                                  : (e) => {
                                      sliceDragStartRef.current = {
                                        boardId: board.id,
                                        sliceIndex: sIdx,
                                        cuts: board.cuts,
                                        startX: e.clientX,
                                        startY: e.clientY,
                                        moved: false,
                                      };
                                    }
                              }
                              onClick={
                                isReadWrite
                                  ? () => toggleMarkBoardSlot(sIdx)
                                  : () => handlePickSlice(board.id, sIdx)
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  if (isReadWrite) toggleMarkBoardSlot(sIdx);
                                  else handlePickSlice(board.id, sIdx);
                                }
                              }}
                              className={`cursor-pointer transition-transform duration-150 hover:scale-[1.05] active:scale-[0.96] outline-none focus:outline-none ${
                                isReturning ? 'animate-slice-return' : ''
                              } ${isCountMarked ? 'animate-count-mark' : ''}`}
                              style={{ transformOrigin: `${CX}px ${CY}px` }}
                            >
                              <path
                                d={dOuter}
                                fill={isCountMarked ? '#F59E0B' : '#E09F3E'}
                                stroke={
                                  isCountMarked
                                    ? '#F43F5E'
                                    : isReturning
                                      ? '#F59E0B'
                                      : conceptPhase === 'denominator'
                                        ? '#F43F5E'
                                        : '#78350F'
                                }
                                strokeWidth={
                                  isCountMarked || isReturning || conceptPhase === 'denominator'
                                    ? 3.4
                                    : 2
                                }
                              />
                              <path
                                d={dCheese}
                                fill={isCountMarked ? '#FEF08A' : '#FCD34D'}
                                stroke="#DC2626"
                                strokeWidth="1.8"
                              />
                              <circle cx={pepPt.x} cy={pepPt.y} r="8.5" fill="#DC2626" stroke="#991B1B" strokeWidth="1.2" />
                              {board.cuts <= 8 && (
                                <ellipse
                                  cx={basilPt.x}
                                  cy={basilPt.y}
                                  rx="5.5"
                                  ry="3.2"
                                  fill="#16A34A"
                                  transform={`rotate(${spec.midDeg}, ${basilPt.x}, ${basilPt.y})`}
                                />
                              )}
                            </g>
                          );
                        })}

                        {/* Exact radial laser division lines at i * 360 / N */}
                        {Array.from({ length: board.cuts }).map((_, i) => {
                          const spec = computeSliceAngles(i, board.cuts);
                          const pt = polarPoint(CX, CY, R + 4, spec.startRad);
                          return (
                            <line
                              key={i}
                              x1={CX}
                              y1={CY}
                              x2={pt.x}
                              y2={pt.y}
                              stroke={
                                conceptPhase === 'denominator' || (isReadWrite && activeBillSlot === 'den')
                                  ? '#F43F5E'
                                  : laserFlash
                                    ? '#FEF08A'
                                    : '#EF4444'
                              }
                              strokeWidth={
                                conceptPhase === 'denominator' || (isReadWrite && activeBillSlot === 'den')
                                  ? 3.2
                                  : laserFlash
                                    ? 3.2
                                    : 1.9
                              }
                              strokeOpacity={laserFlash || conceptPhase === 'denominator' ? 1 : 0.78}
                              className="pointer-events-none animate-laser-glow"
                            />
                          );
                        })}

                        {/* Center laser emitter */}
                        <circle
                          cx={CX}
                          cy={CY}
                          r="8"
                          fill={laserFlash ? '#FEF08A' : '#EF4444'}
                          stroke="#7F1D1D"
                          strokeWidth="2"
                          className="pointer-events-none"
                        />
                        <circle cx={CX} cy={CY} r="3" fill="#FFFFFF" className="pointer-events-none" />
                      </svg>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT PANEL: Serving Plate / Order 2 Fraction Bill / Order 9 Three Trays */}
        <div
          className={`flex-1 md:flex-[5] min-w-0 min-h-0 flex items-center justify-center ${
            draggingPlate ? 'overflow-visible z-40' : 'overflow-hidden'
          }`}
        >
          {isReadWrite ? (
            /* ORDER 2: Serving Plate (5 clickable slices for silent counting) + Draggable Tờ Hóa Đơn */
            <div
              className={`w-full h-full flex items-center justify-center gap-2.5 sm:gap-4 px-1 ${
                draggingPlate ? 'overflow-visible' : 'overflow-hidden'
              }`}
            >
              {/* Pre-filled Ceramic Plate showing 5 exact 60° slices — glows emerald when Numerator slot is active */}
              <div
                className={`flex flex-col items-center justify-center rounded-3xl bg-[#FFFDF7]/94 border-[3px] shadow-[0_6px_0_rgba(92,58,33,0.22)] px-3 py-2.5 shrink-0 transition-all ${
                  activeBillSlot === 'num'
                    ? 'border-emerald-500 ring-4 ring-emerald-300/80'
                    : 'border-[#8D5524]'
                }`}
                data-testid="serving-plate"
                data-bill-linked={activeBillSlot === 'num' ? 'true' : 'false'}
              >
                <span className="font-display font-extrabold text-xs sm:text-sm text-[#6B4423] mb-1">
                  Đĩa Phục Vụ
                </span>
                <svg
                  viewBox="0 0 164 164"
                  className="w-[112px] h-[112px] sm:w-[164px] sm:h-[164px] drop-shadow-[0_4px_6px_rgba(59,35,20,0.16)]"
                  aria-label="Đĩa phục vụ đang có 5 miếng bánh trên tổng số 6 phần bằng nhau, chạm từng miếng để đếm"
                >
                  <circle cx="82" cy="82" r="76" fill="#FFFFFF" stroke="#D6B28D" strokeWidth="4" />
                  <circle cx="82" cy="82" r="64" fill="#FFFBEB" stroke="#E7D3BC" strokeWidth="2" strokeDasharray="4 4" />
                  {Array.from({ length: currentCuts }).map((_, idx) => {
                    const hasSlice = idx < plateSlices.length;
                    const spec = computeSliceAngles(idx, currentCuts);
                    const dOuter = buildSliceSvgPath(82, 82, 60, idx, currentCuts);
                    const dCheese = buildSliceSvgPath(82, 82, 51, idx, currentCuts);
                    const pep = polarPoint(82, 82, 31, spec.midRad);
                    const isMarked = markedPlateSlots.has(idx);
                    if (!hasSlice) {
                      return (
                        <path
                          key={`plate-empty-${idx}`}
                          d={dOuter}
                          fill="transparent"
                          stroke="#C69C6D"
                          strokeWidth="1.8"
                          strokeDasharray="4 4"
                        />
                      );
                    }
                    return (
                      <g
                        key={`plate-slice-${idx}`}
                        role="button"
                        tabIndex={0}
                        data-testid={`bill-plate-slice-${idx}`}
                        data-marked={isMarked ? 'true' : 'false'}
                        aria-label={`Đánh dấu đếm miếng bánh ${idx + 1} trên đĩa`}
                        onClick={() => toggleMarkPlateSlot(idx)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleMarkPlateSlot(idx);
                          }
                        }}
                        className={`cursor-pointer outline-none focus:outline-none transition-opacity hover:opacity-90 ${
                          isMarked ? 'animate-count-mark' : ''
                        }`}
                      >
                        <path
                          d={dOuter}
                          fill={isMarked ? '#F59E0B' : '#E09F3E'}
                          stroke={isMarked ? '#10B981' : '#78350F'}
                          strokeWidth={isMarked ? 3.2 : 2}
                        />
                        <path
                          d={dCheese}
                          fill={isMarked ? '#FEF08A' : '#FCD34D'}
                          stroke="#DC2626"
                          strokeWidth="1.5"
                        />
                        <circle cx={pep.x} cy={pep.y} r="5.5" fill="#DC2626" />
                      </g>
                    );
                  })}
                </svg>
                <span className="mt-1 text-[10px] sm:text-[11px] font-bold text-[#8B5A2B]">
                  Chạm từng miếng để đếm
                </span>
              </div>

              {/* Draggable Tờ Hóa Đơn Phân Số (Order Slip with Numerator & Denominator slots, NO swap button!) */}
              <div
                ref={plateRef}
                onPointerDown={handlePlatePointerDown}
                style={
                  draggingPlate
                    ? {
                        transform: `translate(${draggingPlate.x}px, ${draggingPlate.y}px) scale(1.06)`,
                        zIndex: 50,
                      }
                    : undefined
                }
                className={`relative flex flex-col items-center justify-center rounded-3xl bg-[#FFFBEB] border-[3px] px-4 py-3 shadow-[0_6px_0_rgba(92,58,33,0.22)] transition-shadow ${
                  hintOnBill ? 'border-amber-400 ring-4 ring-amber-300/80' : 'border-[#8D5524]'
                } ${billNum !== null || billDen !== null ? 'cursor-grab active:cursor-grabbing' : ''}`}
                data-testid="fraction-bill-slip"
              >
                {idleHintStep === 'fill_bill' && (
                  <div
                    className="pointer-events-none absolute -inset-2 rounded-[28px] border-[3px] border-dashed border-amber-400 animate-idle-radiate"
                    data-testid="idle-bill-cue"
                    aria-hidden="true"
                  />
                )}
                <GhostHand
                  visible={showGhostHand}
                  mode="tap"
                  className="absolute -top-2 right-2"
                />
                <span className="font-display font-extrabold text-xs sm:text-sm text-[#5C3A21] mb-2 whitespace-nowrap">
                  Tờ Hóa Đơn
                </span>

                {/* Numerator Slot */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (suppressNextSliceClickRef.current) return;
                      onUserInteract();
                      if (billNum !== null) {
                        setBillNum(null);
                      }
                      setActiveBillSlot('num');
                    }}
                    data-testid="bill-slot-num"
                    aria-label={billNum !== null ? `Ô Tử số đang là ${billNum}, chạm để sửa` : 'Ô Tử số đang trống'}
                    className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border-[3px] font-display font-extrabold text-2xl sm:text-3xl tabular-nums flex items-center justify-center cursor-pointer transition-all ${
                      activeBillSlot === 'num'
                        ? 'bg-emerald-50 border-emerald-500 ring-4 ring-emerald-200 text-emerald-800'
                        : billNum !== null
                          ? 'bg-white border-[#5C3A21] text-[#3B2314]'
                          : 'bg-white/75 border-dashed border-[#A46434] text-[#B08968]'
                    }`}
                  >
                    {billNum ?? '?'}
                  </button>
                  <span className="text-[11px] font-extrabold text-emerald-800 w-14 leading-tight">
                    Tử số
                  </span>
                </div>

                {/* Fraction Divider Bar */}
                <div className="w-16 h-1.5 rounded-full bg-[#3B2314] my-2 self-start" aria-hidden="true" />

                {/* Denominator Slot */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (suppressNextSliceClickRef.current) return;
                      onUserInteract();
                      if (billDen !== null) {
                        setBillDen(null);
                      }
                      setActiveBillSlot('den');
                    }}
                    data-testid="bill-slot-den"
                    aria-label={billDen !== null ? `Ô Mẫu số đang là ${billDen}, chạm để sửa` : 'Ô Mẫu số đang trống'}
                    className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border-[3px] font-display font-extrabold text-2xl sm:text-3xl tabular-nums flex items-center justify-center cursor-pointer transition-all ${
                      activeBillSlot === 'den'
                        ? 'bg-rose-50 border-rose-500 ring-4 ring-rose-200 text-rose-800'
                        : billDen !== null
                          ? 'bg-white border-[#5C3A21] text-[#3B2314]'
                          : 'bg-white/75 border-dashed border-[#A46434] text-[#B08968]'
                    }`}
                  >
                    {billDen ?? '?'}
                  </button>
                  <span className="text-[11px] font-extrabold text-rose-800 w-14 leading-tight">
                    Mẫu số
                  </span>
                </div>

                {(billNum !== null || billDen !== null) && (
                  <span className="mt-2 text-[10px] sm:text-[11px] font-extrabold text-amber-800 whitespace-nowrap">
                    Kéo hóa đơn lên khách!
                  </span>
                )}
              </div>
            </div>
          ) : isMultiStep ? (
            /* ORDER 9: Three Trays with Soft Lock Protection on Completed Trays */
            <div className="w-full h-full flex flex-col justify-center gap-2 overflow-hidden">
              <div className="grid grid-cols-2 gap-2">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    onUserInteract();
                    if (!dineInOk) setActiveTray('dineIn');
                  }}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && !dineInOk) {
                      e.preventDefault();
                      onUserInteract();
                      setActiveTray('dineIn');
                    }
                  }}
                  data-testid="tray-dine-in"
                  data-locked={dineInOk ? 'true' : 'false'}
                  className={`relative rounded-2xl border-[3px] p-2 text-left transition-all ${
                    dineInOk
                      ? 'bg-emerald-50 border-emerald-600 cursor-default'
                      : activeTray === 'dineIn'
                        ? 'bg-[#FFFDF7] border-orange-500 ring-4 ring-orange-300/60 cursor-pointer'
                        : 'bg-[#FFFDF7]/85 border-[#8D5524] cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-display font-extrabold text-xs text-[#5C3A21]">
                      Ăn tại chỗ (3/4)
                    </span>
                    {dineInOk && (
                      <span
                        className="inline-flex items-center gap-0.5 bg-emerald-600 text-white rounded-lg px-1.5 py-0.5 text-[10px] font-extrabold whitespace-nowrap"
                        data-testid="tray-dine-in-done"
                      >
                        <Lock className="w-2.5 h-2.5" />
                        <span>Đã đủ</span>
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center justify-between">
                    <div className="flex flex-wrap gap-1">
                      {dineInSlices.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleReturnSlice(s, 'dineIn');
                          }}
                          title="Chạm để lấy miếng này ra trả về thớt"
                          className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-400 border border-[#78350F] text-[10px] font-extrabold text-[#3B2314] hover:bg-rose-200 cursor-pointer"
                        >
                          1/{s.fraction.den}
                        </button>
                      ))}
                      {dineInSlices.length === 0 && (
                        <span className="text-[11px] text-[#8B5A2B]/75 font-bold">Chạm miếng bánh...</span>
                      )}
                    </div>
                    <FractionDisplay fraction={dineInTotal} size="sm" className="text-orange-700 ml-1" />
                  </div>
                </div>

                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    onUserInteract();
                    if (!takeoutOk) setActiveTray('takeout');
                  }}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && !takeoutOk) {
                      e.preventDefault();
                      onUserInteract();
                      setActiveTray('takeout');
                    }
                  }}
                  data-testid="tray-takeout"
                  data-locked={takeoutOk ? 'true' : 'false'}
                  className={`relative rounded-2xl border-[3px] p-2 text-left transition-all ${
                    takeoutOk
                      ? 'bg-emerald-50 border-emerald-600 cursor-default'
                      : activeTray === 'takeout'
                        ? 'bg-[#FFFDF7] border-sky-500 ring-4 ring-sky-300/60 cursor-pointer'
                        : 'bg-[#FFFDF7]/85 border-[#8D5524] cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-display font-extrabold text-xs text-[#5C3A21]">
                      Mang về (5/8)
                    </span>
                    {takeoutOk && (
                      <span
                        className="inline-flex items-center gap-0.5 bg-emerald-600 text-white rounded-lg px-1.5 py-0.5 text-[10px] font-extrabold whitespace-nowrap"
                        data-testid="tray-takeout-done"
                      >
                        <Lock className="w-2.5 h-2.5" />
                        <span>Đã đủ</span>
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center justify-between">
                    <div className="flex flex-wrap gap-1">
                      {takeoutSlices.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleReturnSlice(s, 'takeout');
                          }}
                          title="Chạm để lấy miếng này ra trả về thớt"
                          className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-400 border border-[#78350F] text-[10px] font-extrabold text-[#3B2314] hover:bg-rose-200 cursor-pointer"
                        >
                          1/{s.fraction.den}
                        </button>
                      ))}
                      {takeoutSlices.length === 0 && (
                        <span className="text-[11px] text-[#8B5A2B]/75 font-bold">Chạm miếng bánh...</span>
                      )}
                    </div>
                    <FractionDisplay fraction={takeoutTotal} size="sm" className="text-sky-700 ml-1" />
                  </div>
                </div>
              </div>

              <div
                ref={plateRef}
                onClick={() => {
                  onUserInteract();
                  setActiveTray('remaining');
                }}
                onPointerDown={handlePlatePointerDown}
                data-testid="tray-remaining"
                style={
                  draggingPlate
                    ? { transform: `translate(${draggingPlate.x}px, ${draggingPlate.y}px) scale(1.06)`, zIndex: 50 }
                    : undefined
                }
                className={`relative rounded-2xl border-[3px] p-2.5 transition-all shadow-[0_5px_0_rgba(92,58,33,0.22)] ${
                  activeTray === 'remaining'
                    ? 'bg-amber-50 border-amber-500 ring-4 ring-amber-300/60'
                    : 'bg-[#FFFDF7] border-[#8D5524]'
                } ${remainingSlices.length > 0 ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-display font-extrabold text-xs sm:text-sm text-amber-900">
                    Hộp phần bánh còn dư (Kéo lên khách!)
                  </span>
                  <FractionDisplay fraction={remainingTotal} size="md" className="text-amber-700" />
                </div>
                <div className="flex flex-wrap gap-1.5 min-h-[30px] items-center">
                  {remainingSlices.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (suppressNextSliceClickRef.current) return;
                        handleReturnSlice(s, 'remaining');
                      }}
                      className="px-2 py-0.5 rounded-xl bg-amber-400 border-2 border-[#78350F] text-xs font-extrabold text-[#3B2314] hover:bg-rose-200 cursor-pointer"
                    >
                      1/{s.fraction.den} ×
                    </button>
                  ))}
                  {remainingSlices.length === 0 && (
                    <span className="text-xs font-bold text-[#8B5A2B]/80">
                      Bỏ các miếng còn dư vào hộp này rồi kéo lên khách hoặc rung chuông!
                    </span>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* DYNAMIC EXPANDING & COLLAPSING SERVING TRAY (Applies to Orders 1, 4, 7!) */
            (() => {
              const plateDen = plateSlices[0]?.fraction.den ?? currentCuts;
              const plateGroups = chunkSlicesIntoPlates(plateSlices, plateDen);
              const plateCount = plateGroups.length;
              const plateSvgSizeClass =
                plateCount === 1
                  ? 'w-[min(36vw,138px)] sm:w-[min(28vh,196px)] aspect-square'
                  : plateCount === 2
                    ? 'w-[min(27vw,108px)] sm:w-[min(20vh,144px)] aspect-square'
                    : 'w-[min(21vw,86px)] sm:w-[min(15vh,108px)] aspect-square';

              return (
                <div
                  ref={plateRef}
                  onPointerDown={handlePlatePointerDown}
                  data-testid="serving-plate"
                  data-plate-count={plateCount}
                  style={
                    draggingPlate
                      ? {
                          transform: `translate(${draggingPlate.x}px, ${draggingPlate.y}px) scale(1.05)`,
                          zIndex: 50,
                        }
                      : undefined
                  }
                  className={`relative flex flex-col items-center justify-center rounded-3xl bg-[#FFFDF7]/94 border-[3px] shadow-[0_7px_0_rgba(92,58,33,0.22)] px-3.5 sm:px-5 py-2 sm:py-2.5 w-full ${
                    plateCount > 1 ? 'max-w-[440px]' : 'max-w-[330px]'
                  } max-h-full transition-all ${
                    conceptPhase === 'numerator'
                      ? 'border-emerald-500 ring-4 ring-emerald-400/75'
                      : 'border-[#8D5524]'
                  } ${plateSlices.length > 0 ? 'cursor-grab active:cursor-grabbing' : ''}`}
                >
                  {/* Idle subtle radiating dashed border + upward drag invitation */}
                  {idleHintStep === 'drag_plate' && !draggingPlate && (
                    <>
                      <div
                        className="pointer-events-none absolute -inset-2 rounded-[28px] border-[3px] border-dashed border-amber-400 animate-idle-radiate"
                        data-testid="idle-drag-plate-cue"
                        aria-hidden="true"
                      />
                      <div
                        className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-amber-100/95 border-2 border-dashed border-amber-500 text-amber-900 rounded-xl px-2.5 py-0.5 font-display font-extrabold text-[11px] whitespace-nowrap shadow-sm"
                        aria-hidden="true"
                      >
                        <ArrowUp className="w-3.5 h-3.5 text-amber-600" />
                        <span>Thử kéo khay lên khách!</span>
                      </div>
                    </>
                  )}

                  <div className="flex items-center justify-between w-full mb-1">
                    <span className="font-display font-extrabold text-sm sm:text-base text-[#6B4423]">
                      {order.pizzaMechanic === 'divide_over_one'
                        ? `Khay VIP${plateCount > 1 ? ` (${plateCount} đĩa)` : ''}`
                        : plateCount > 1
                          ? `Khay Phục Vụ (${plateCount} đĩa)`
                          : 'Khay Phục Vụ'}
                    </span>

                    {/* HIDE live fraction readout in Shift 1 so student counts slices themselves! */}
                    {!isShift1 && (
                      <div className="flex items-center gap-1.5" data-testid="plate-fraction-readout">
                        {mixedInfo.whole >= 1 && mixedInfo.rem.num > 0 ? (
                          <span className="inline-flex items-center gap-1 font-display font-extrabold text-amber-700 text-sm sm:text-base">
                            <span>{mixedInfo.whole}</span>
                            <span>+</span>
                            <FractionDisplay fraction={mixedInfo.rem} size="xs" />
                            <span className="text-[#8B5A2B]">=</span>
                            <FractionDisplay fraction={rawNumeratorSameDen} size="sm" className="text-orange-600" />
                          </span>
                        ) : (
                          <FractionDisplay
                            fraction={rawNumeratorSameDen}
                            size="lg"
                            className="text-orange-600"
                          />
                        )}
                      </div>
                    )}
                  </div>

                  {/* Dynamic Expanding & Collapsing Ceramic Plates inside the single Draggable Tray */}
                  <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 w-full">
                    {plateGroups.map((groupSlices, plateIdx) => (
                      <div
                        key={`plate-group-${plateIdx}`}
                        data-testid={`serving-plate-item-${plateIdx}`}
                        className="flex flex-col items-center shrink-0"
                      >
                        <svg
                          viewBox="0 0 164 164"
                          className={`${plateSvgSizeClass} drop-shadow-[0_4px_8px_rgba(59,35,20,0.18)]`}
                          aria-label={`Đĩa bánh số ${plateIdx + 1} trên khay phục vụ`}
                        >
                          <circle cx="82" cy="82" r="76" fill="#FFFFFF" stroke="#D6B28D" strokeWidth="4" />
                          <circle cx="82" cy="82" r="64" fill="#FFFBEB" stroke="#E7D3BC" strokeWidth="2" strokeDasharray="4 4" />

                          {/* Render unfilled dashed slots when partially filled so 1/N proportion stays crystal clear */}
                          {groupSlices.length > 0 &&
                            groupSlices.length < plateDen &&
                            Array.from({ length: plateDen - groupSlices.length }).map((_, remIdx) => {
                              const slotIdx = groupSlices.length + remIdx;
                              const dEmpty = buildSliceSvgPath(82, 82, 60, slotIdx, plateDen);
                              return (
                                <path
                                  key={`plate-${plateIdx}-empty-${slotIdx}`}
                                  d={dEmpty}
                                  fill="transparent"
                                  stroke="#D6B28D"
                                  strokeWidth="1.6"
                                  strokeDasharray="4 4"
                                />
                              );
                            })}

                          {/* Render placed slices at exact 360/N angles — tap any slice to return it to its board slot! */}
                          {groupSlices.map((item, localIdx) => {
                            const globalIdx = plateIdx * plateDen + localIdx;
                            const sliceDen = item.fraction.den;
                            const spec = computeSliceAngles(localIdx, sliceDen);
                            const dOuter = buildSliceSvgPath(82, 82, 60, localIdx, sliceDen);
                            const dCheese = buildSliceSvgPath(82, 82, 51, localIdx, sliceDen);
                            const pep = polarPoint(82, 82, 30, spec.midRad);
                            return (
                              <g
                                key={item.id}
                                role="button"
                                tabIndex={0}
                                data-plate-slice="true"
                                data-testid={`plate-slice-${globalIdx}`}
                                aria-label={`Chạm để trả miếng pizza ${globalIdx + 1} về thớt bánh`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (suppressNextSliceClickRef.current) return;
                                  handleReturnSlice(item, 'plate');
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    handleReturnSlice(item, 'plate');
                                  }
                                }}
                                className="cursor-pointer transition-opacity duration-150 hover:opacity-80 active:opacity-65 outline-none focus:outline-none focus-visible:opacity-80"
                              >
                                <title>Chạm để trả miếng bánh này về thớt</title>
                                <path
                                  d={dOuter}
                                  fill="#E09F3E"
                                  stroke={conceptPhase === 'numerator' ? '#10B981' : '#78350F'}
                                  strokeWidth={conceptPhase === 'numerator' ? 3 : 2}
                                />
                                <path d={dCheese} fill="#FCD34D" stroke="#DC2626" strokeWidth="1.5" />
                                <circle cx={pep.x} cy={pep.y} r="5.5" fill="#DC2626" />
                              </g>
                            );
                          })}

                          {plateSlices.length === 0 && plateIdx === 0 && (
                            <text
                              x="82"
                              y="86"
                              textAnchor="middle"
                              fill="#B08968"
                              className="font-display font-bold text-xs"
                            >
                              Chạm hoặc kéo bánh!
                            </text>
                          )}
                        </svg>
                      </div>
                    ))}
                  </div>

                  {plateSlices.length > 0 && (
                    <span className="mt-1 text-[11px] sm:text-xs font-bold text-[#8B5A2B] text-center leading-tight">
                      Chạm miếng bánh để trả về thớt · Kéo cả khay lên đưa khách!
                    </span>
                  )}
                </div>
              );
            })()
          )}
        </div>
      </div>

      {/* ============================================================
          ZONE 3 (BOTTOM FIXED-HEIGHT CONTROL BAR):
          - Order 2: Number Cards 1..8 for Fraction Bill
          - Order 1 (Shift 1): Laser Slider + (-)/(+) ONLY (NO quick number buttons!)
          - Shift 2 & 3: Laser Slider + (-)/(+) + Quick Preset Buttons
      ============================================================ */}
      {isReadWrite ? (
        <div
          className={`relative shrink-0 rounded-2xl bg-[#FFFDF7]/95 border-[3px] px-3 py-2 flex items-center justify-between gap-2 shadow-[0_4px_0_rgba(92,58,33,0.2)] max-w-full ${
            idleHintStep === 'fill_bill' ? 'border-amber-400 ring-2 ring-amber-300/70' : 'border-[#8D5524]'
          }`}
          data-testid="bill-number-cards-bar"
        >
          {idleHintStep === 'fill_bill' && (
            <div
              className="pointer-events-none absolute -inset-1.5 rounded-[20px] border-[3px] border-dashed border-amber-400 animate-idle-radiate"
              aria-hidden="true"
            />
          )}
          <span className="hidden sm:inline font-display font-extrabold text-xs sm:text-sm text-[#5C3A21] whitespace-nowrap">
            Chạm hoặc kéo thẻ số:
          </span>

          <div className="flex items-center justify-center gap-1.5 sm:gap-2 flex-1 overflow-x-auto">
            {BILL_NUMBERS.map((num) => (
              <button
                key={num}
                type="button"
                data-testid={`bill-card-${num}`}
                aria-label={`Chọn số ${num}`}
                onPointerDown={(e) => {
                  cardDragRef.current = {
                    value: num,
                    startX: e.clientX,
                    startY: e.clientY,
                    moved: false,
                  };
                }}
                onClick={() => handleTapBillCard(num)}
                className="tactile-btn min-w-[36px] sm:min-w-[46px] h-10 sm:h-11 px-2 rounded-xl bg-amber-300 hover:bg-amber-400 text-[#3B2314] border-2 border-[#78350F] font-display font-extrabold text-lg sm:text-xl tabular-nums shadow-[0_3px_0_#78350F] cursor-pointer whitespace-nowrap"
              >
                {num}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleResetStation}
            aria-label="Xóa các ô hóa đơn"
            className="tactile-btn flex items-center gap-1 px-2.5 h-10 rounded-xl bg-amber-100 text-[#5C3A21] border-2 border-[#8D5524] font-display font-extrabold text-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            <Delete className="w-4 h-4" />
            <span className="hidden sm:inline">Xóa ô</span>
          </button>
        </div>
      ) : (
        <div
          className={`relative shrink-0 rounded-2xl bg-[#FFFDF7]/95 border-[3px] px-3 sm:px-4 py-1.5 sm:py-2 flex flex-wrap items-center justify-between gap-2 shadow-[0_4px_0_rgba(92,58,33,0.2)] transition-all max-w-full ${
            hintOnSlider || idleHintStep === 'cut_laser'
              ? 'border-amber-400 ring-4 ring-amber-300/80'
              : 'border-[#8D5524]'
          }`}
          data-testid="laser-cutter-bar"
        >
          {idleHintStep === 'cut_laser' && (
            <div
              className="pointer-events-none absolute -inset-1.5 rounded-[20px] border-[3px] border-dashed border-amber-400 animate-idle-radiate"
              data-testid="idle-laser-cue"
              aria-hidden="true"
            />
          )}
          <div className={`flex items-center gap-2 ${isShift1 ? 'w-full justify-center' : 'shrink-0'}`}>
            <span className="inline-flex items-center gap-1 font-display font-extrabold text-xs sm:text-sm text-[#5C3A21] whitespace-nowrap">
              <Sparkles className="w-4 h-4 text-rose-500" />
              <span>Dao Laser</span>
            </span>

            <button
              type="button"
              onClick={() => handleSetCuts(currentCuts - 1)}
              disabled={currentCuts <= 2}
              aria-label="Giảm số phần cắt"
              data-testid="laser-minus-btn"
              className="tactile-btn w-9 h-9 rounded-xl bg-amber-100 border-2 border-[#8D5524] flex items-center justify-center text-[#3B2314] disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Minus className="w-4 h-4 stroke-[3]" />
            </button>

            <input
              type="range"
              min={2}
              max={12}
              value={currentCuts}
              onChange={(e) => handleSetCuts(Number(e.target.value))}
              aria-label="Thanh trượt chia phần pizza từ 2 đến 12"
              data-testid="laser-slider"
              className={`${isShift1 ? 'w-44 sm:w-72' : 'w-24 sm:w-44'} accent-rose-500 h-2.5 cursor-pointer`}
            />

            <button
              type="button"
              onClick={() => handleSetCuts(currentCuts + 1)}
              disabled={currentCuts >= 12}
              aria-label="Tăng số phần cắt"
              data-testid="laser-plus-btn"
              className="tactile-btn w-9 h-9 rounded-xl bg-amber-100 border-2 border-[#8D5524] flex items-center justify-center text-[#3B2314] disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
            </button>

            {isShift1 && (
              <span className="hidden sm:inline text-xs font-bold text-[#8B5A2B] ml-2">
                Kéo hoặc bấm − / + rồi tự đếm số phần bằng nhau trên bánh!
              </span>
            )}
          </div>

          {/* Quick preset buttons ONLY for Shift 2 & Shift 3 (removed on Shift 1!) */}
          {!isShift1 && (
            <div className="flex flex-wrap items-center justify-center gap-1 sm:gap-1.5 py-0.5 max-w-full">
              {SLICE_PRESETS.map((n) => {
                const isActive = currentCuts === n;
                const isHinted = hintOnSlider && order.robotHintNumber === n;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => handleSetCuts(n)}
                    aria-label={`Chia bánh làm ${n} phần`}
                    data-testid={`cut-preset-${n}`}
                    className={`min-w-[30px] sm:min-w-[36px] h-8 sm:h-9 px-1.5 sm:px-2 rounded-xl font-display font-extrabold text-xs sm:text-sm tabular-nums border-2 cursor-pointer whitespace-nowrap transition-colors active:translate-y-[1px] ${
                      isActive
                        ? 'bg-rose-500 text-white border-[#7F1D1D] shadow-[0_2px_0_#7F1D1D]'
                        : isHinted
                          ? 'bg-amber-300 text-[#3B2314] border-amber-600 shadow-[0_2px_0_#B45309] animate-invite'
                          : 'bg-amber-50 text-[#5C3A21] border-[#C69C6D] shadow-[0_2px_0_#C69C6D] hover:bg-amber-100'
                    }`}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
