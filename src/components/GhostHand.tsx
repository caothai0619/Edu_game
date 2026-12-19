import type { CSSProperties } from 'react';

interface GhostHandProps {
  visible: boolean;
  mode: 'slide' | 'drag' | 'tap';
  dx?: number;
  dy?: number;
  className?: string;
}

export function GhostHand({
  visible,
  mode,
  dx = 68,
  dy = 0,
  className = '',
}: GhostHandProps) {
  if (!visible) return null;

  const style = {
    '--gx': `${dx}px`,
    '--gy': `${dy}px`,
  } as CSSProperties;

  const animClass = mode === 'tap' ? 'animate-ghost-tap' : 'animate-ghost-drag';

  return (
    <div
      className={`pointer-events-none select-none z-40 ${animClass} ${className}`}
      style={style}
      aria-hidden="true"
      data-testid="ghost-hand"
    >
      <div className="relative flex items-center justify-center">
        {/* Soft touch ripple ring */}
        <span className="absolute -top-1 -left-1 w-7 h-7 rounded-full border-2 border-white/90 bg-amber-300/40" />
        <svg
          width="46"
          height="46"
          viewBox="0 0 48 48"
          className="drop-shadow-[0_4px_8px_rgba(43,26,18,0.45)] opacity-90"
        >
          {/* Cartoon gloved pointing hand */}
          <path
            d="M 18 8 C 18 5.2 22.8 5.2 22.8 8 L 22.8 20.5 L 25.5 19 C 28 17.8 30.8 19.6 30.8 22.2 L 30.8 23.5 L 33.2 22.5 C 35.5 21.5 38 23.3 38 25.8 L 38 32.5 C 38 38.8 33 43 26.5 43 L 22 43 C 16.5 43 13.5 39.2 11.2 34.5 L 8.2 28.2 C 7 25.6 9.4 22.8 12.1 24 L 18 27 Z"
            fill="#FFFDF7"
            fillOpacity="0.92"
            stroke="#3B2314"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          <line x1="22.8" y1="22" x2="22.8" y2="31" stroke="#3B2314" strokeWidth="1.8" strokeLinecap="round" opacity="0.45" />
          <line x1="28.2" y1="24" x2="28.2" y2="32" stroke="#3B2314" strokeWidth="1.8" strokeLinecap="round" opacity="0.45" />
        </svg>
      </div>
    </div>
  );
}
