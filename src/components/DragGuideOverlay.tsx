import type { CSSProperties } from 'react';

export type DragGuideVariant = 'plate' | 'bill' | 'juice';

export interface DragGuideState {
  active: boolean;
  originX: number;
  originY: number;
  targetX: number;
  targetY: number;
  inDropRange: boolean;
  variant?: DragGuideVariant;
}

interface DragGuideOverlayProps {
  guide: DragGuideState | null;
}

/**
 * Translucent straight dashed guide path + gliding ghost silhouette (plate, bill, or juice pitcher)
 * leading from the workbench item toward the customer on the counter while dragging.
 */
export function DragGuideOverlay({ guide }: DragGuideOverlayProps) {
  if (!guide || !guide.active) return null;

  const { originX, originY, targetX, targetY, inDropRange, variant = 'plate' } = guide;
  const dx = targetX - originX;
  const dy = targetY - originY;
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
      data-testid="drag-guide-overlay"
      data-variant={variant}
      aria-hidden="true"
    >
      {/* Faint translucent straight dashed guide line pointing to customer */}
      <svg className="w-full h-full">
        {/* Soft warm glow halo underneath dashed line */}
        <line
          x1={originX}
          y1={originY}
          x2={targetX}
          y2={targetY}
          stroke={inDropRange ? 'rgba(251, 191, 36, 0.45)' : 'rgba(255, 251, 235, 0.35)'}
          strokeWidth={inDropRange ? 8 : 6}
          strokeLinecap="round"
        />
        {/* Crisp subtle flowing dashed line */}
        <line
          x1={originX}
          y1={originY}
          x2={targetX}
          y2={targetY}
          stroke={inDropRange ? 'rgba(245, 158, 11, 0.85)' : 'rgba(255, 251, 235, 0.82)'}
          strokeWidth={3.5}
          strokeDasharray="10 9"
          strokeLinecap="round"
          className="animate-guide-dash"
        />
        {/* Subtle chevron arrowhead at customer destination */}
        <g transform={`translate(${targetX}, ${targetY}) rotate(${angleDeg})`}>
          <path
            d="M -14 -8 L 0 0 L -14 8"
            fill="none"
            stroke={inDropRange ? 'rgba(245, 158, 11, 0.92)' : 'rgba(255, 251, 235, 0.85)'}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
        {/* Subtle landing ring on customer */}
        <circle
          cx={targetX}
          cy={targetY}
          r={inDropRange ? 44 : 36}
          fill={inDropRange ? 'rgba(254, 243, 199, 0.25)' : 'rgba(255, 251, 235, 0.12)'}
          stroke={inDropRange ? 'rgba(245, 158, 11, 0.78)' : 'rgba(255, 251, 235, 0.55)'}
          strokeWidth="2.5"
          strokeDasharray="7 6"
        />
      </svg>

      {/* Translucent ghost silhouette gliding smoothly toward customer */}
      <div
        className="fixed animate-ghost-plate-glide"
        data-testid="drag-guide-ghost-plate"
        style={
          {
            left: `${originX - 34}px`,
            top: `${originY - 34}px`,
            width: '68px',
            height: '68px',
            '--dx': `${dx}px`,
            '--dy': `${dy}px`,
          } as CSSProperties
        }
      >
        {variant === 'bill' ? (
          <svg viewBox="0 0 80 80" className="w-full h-full drop-shadow-[0_4px_10px_rgba(59,35,20,0.2)]">
            <rect
              x="16"
              y="10"
              width="48"
              height="60"
              rx="10"
              fill="rgba(255, 251, 235, 0.86)"
              stroke="rgba(141, 85, 36, 0.82)"
              strokeWidth="3"
            />
            <rect
              x="29"
              y="19"
              width="22"
              height="15"
              rx="4"
              fill="rgba(16, 185, 129, 0.25)"
              stroke="rgba(16, 185, 129, 0.7)"
              strokeWidth="2"
            />
            <line x1="25" y1="40" x2="55" y2="40" stroke="rgba(59, 35, 20, 0.75)" strokeWidth="3" strokeLinecap="round" />
            <rect
              x="29"
              y="46"
              width="22"
              height="15"
              rx="4"
              fill="rgba(244, 63, 94, 0.22)"
              stroke="rgba(244, 63, 94, 0.7)"
              strokeWidth="2"
            />
          </svg>
        ) : variant === 'juice' ? (
          <svg viewBox="0 0 80 80" className="w-full h-full drop-shadow-[0_4px_10px_rgba(59,35,20,0.2)]">
            <path
              d="M 22 14 H 54 V 58 Q 54 68 44 68 H 32 Q 22 68 22 58 Z"
              fill="rgba(255, 253, 247, 0.82)"
              stroke="rgba(92, 58, 33, 0.82)"
              strokeWidth="3.2"
            />
            <path
              d="M 24 38 H 52 V 58 Q 52 66 44 66 H 32 Q 24 66 24 58 Z"
              fill="rgba(251, 146, 60, 0.65)"
            />
            <path
              d="M 54 24 H 61 Q 65 24 65 30 V 42 Q 65 48 61 48 H 54"
              fill="none"
              stroke="rgba(92, 58, 33, 0.78)"
              strokeWidth="3"
            />
            <line x1="26" y1="30" x2="50" y2="30" stroke="rgba(92, 58, 33, 0.45)" strokeWidth="2" />
            <line x1="26" y1="46" x2="50" y2="46" stroke="rgba(92, 58, 33, 0.45)" strokeWidth="2" />
          </svg>
        ) : (
          <svg viewBox="0 0 80 80" className="w-full h-full drop-shadow-[0_4px_10px_rgba(59,35,20,0.2)]">
            <circle
              cx="40"
              cy="40"
              r="35"
              fill="rgba(255, 253, 247, 0.78)"
              stroke="rgba(214, 178, 141, 0.85)"
              strokeWidth="3.5"
            />
            <circle
              cx="40"
              cy="40"
              r="27"
              fill="rgba(255, 251, 235, 0.65)"
              stroke="rgba(231, 211, 188, 0.85)"
              strokeWidth="2"
              strokeDasharray="4 4"
            />
            <path
              d="M 40 40 L 40 16 A 24 24 0 0 1 64 40 Z"
              fill="rgba(252, 211, 77, 0.75)"
              stroke="rgba(180, 83, 9, 0.6)"
              strokeWidth="2"
            />
            <circle cx="49" cy="31" r="3" fill="rgba(220, 38, 38, 0.6)" />
          </svg>
        )}
      </div>
    </div>
  );
}
