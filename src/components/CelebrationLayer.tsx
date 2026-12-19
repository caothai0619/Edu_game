import type { CSSProperties } from 'react';

export type ConceptSynthesisPhase = 'idle' | 'denominator' | 'numerator';

interface CelebrationLayerProps {
  burstKey: number;
  starsEarned: number;
  formulaFlyText: string | null;
  conceptPhase: ConceptSynthesisPhase;
  conceptFraction?: { num: number; den: number } | null;
}

const CONFETTI_COLORS = ['#F59E0B', '#EF4444', '#10B981', '#38BDF8', '#A855F7', '#F43F5E'];

export function CelebrationLayer({
  burstKey,
  starsEarned,
  formulaFlyText,
  conceptPhase,
  conceptFraction,
}: CelebrationLayerProps) {
  if (burstKey === 0 && !formulaFlyText && conceptPhase === 'idle') return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden" aria-hidden="true">
      {/* Confetti & Flying Stars on each successful serve */}
      {burstKey > 0 && (
        <div key={burstKey} className="absolute top-[22%] left-1/2 -translate-x-1/2">
          {Array.from({ length: 14 }).map((_, i) => {
            const angle = (i / 14) * Math.PI * 2;
            const dist = 65 + (i % 4) * 28;
            const cx = Math.cos(angle) * dist;
            const cy = Math.sin(angle) * dist - 16;
            const style = {
              '--cx': `${cx}px`,
              '--cy': `${cy}px`,
              '--cr': `${(i % 2 === 0 ? 1 : -1) * (180 + i * 24)}deg`,
              backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
            } as CSSProperties;
            return (
              <span
                key={i}
                style={style}
                className="absolute w-3 h-3 rounded-sm animate-confetti"
              />
            );
          })}

          {[0, 1, 2].map((s) => {
            const style = {
              '--tx': `${180 + s * 45}px`,
              '--ty': `${-150 - s * 15}px`,
              animationDelay: `${s * 90}ms`,
            } as CSSProperties;
            return (
              <span
                key={s}
                style={style}
                className="absolute text-2xl sm:text-3xl text-amber-400 drop-shadow-[0_2px_4px_rgba(120,53,15,0.6)] animate-star-fly"
              >
                ★
              </span>
            );
          })}

          {starsEarned > 0 && (
            <div className="absolute -top-9 left-1/2 -translate-x-1/2 bg-amber-300 text-[#3B2314] border-2 border-[#78350F] rounded-xl px-3 py-0.5 font-display font-extrabold text-base whitespace-nowrap shadow animate-star-fly">
              +{starsEarned} ★
            </div>
          )}
        </div>
      )}

      {/* Order 1 Visual Concept Synthesis Overlay (Denominator 4 -> Numerator 3) */}
      {conceptPhase !== 'idle' && conceptFraction && (
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 flex flex-col items-center gap-2.5 bg-[#FFFDF7]/97 border-4 border-amber-500 rounded-3xl px-7 py-4 shadow-[0_14px_34px_rgba(43,26,18,0.48)]"
          data-testid="concept-synthesis-overlay"
          data-phase={conceptPhase}
        >
          <div className="flex flex-col items-center font-display font-extrabold tabular-nums">
            {/* Numerator */}
            <span
              className={`text-4xl sm:text-5xl leading-none px-4 py-1 rounded-2xl transition-all duration-300 ${
                conceptPhase === 'numerator'
                  ? 'bg-emerald-500 text-white scale-115 shadow-[0_0_20px_rgba(16,185,129,0.75)]'
                  : 'text-[#8B5A2B]/65 scale-95'
              }`}
              data-testid="concept-numerator"
            >
              {conceptFraction.num}
            </span>

            {/* Fraction Bar */}
            <span className="w-16 h-1.5 rounded-full bg-[#3B2314] my-1.5" />

            {/* Denominator */}
            <span
              className={`text-4xl sm:text-5xl leading-none px-4 py-1 rounded-2xl transition-all duration-300 ${
                conceptPhase === 'denominator'
                  ? 'bg-rose-500 text-white scale-115 shadow-[0_0_20px_rgba(244,63,94,0.75)]'
                  : 'text-[#8B5A2B]/65 scale-95'
              }`}
              data-testid="concept-denominator"
            >
              {conceptFraction.den}
            </span>
          </div>

          <div
            className={`px-4 py-1.5 rounded-xl font-display font-extrabold text-sm sm:text-base text-center whitespace-nowrap border-2 transition-colors duration-300 ${
              conceptPhase === 'denominator'
                ? 'bg-rose-50 text-rose-800 border-rose-300'
                : 'bg-emerald-50 text-emerald-800 border-emerald-300'
            }`}
            data-testid="concept-synthesis-caption"
          >
            {conceptPhase === 'denominator'
              ? `Mẫu số ${conceptFraction.den}: tổng số phần bằng nhau`
              : `Tử số ${conceptFraction.num}: số phần đã lấy`}
          </div>
        </div>
      )}

      {/* Glowing Formula Fly-in (Order 4 & Order 7) */}
      {formulaFlyText && (
        <div
          key={`formula-${burstKey}-${formulaFlyText}`}
          className="absolute top-[36%] left-1/2 -translate-x-1/2 bg-[#FFFBEB] border-4 border-amber-500 rounded-3xl px-6 py-3 shadow-[0_10px_28px_rgba(245,158,11,0.55)] animate-formula-fly"
          data-testid="formula-reveal-fly"
        >
          <span className="font-display font-extrabold text-2xl sm:text-3xl text-amber-800 whitespace-nowrap">
            ✨ {formulaFlyText} ✨
          </span>
        </div>
      )}
    </div>
  );
}
