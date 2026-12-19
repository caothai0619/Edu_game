import { useState } from 'react';

interface BrassBellProps {
  onRing: () => void;
  disabled?: boolean;
  readyPulse?: boolean;
}

export function BrassBell({ onRing, disabled = false, readyPulse = false }: BrassBellProps) {
  const [ringing, setRinging] = useState(false);

  const handleClick = () => {
    if (disabled) return;
    setRinging(true);
    onRing();
    window.setTimeout(() => setRinging(false), 450);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled}
      data-testid="serve-bell-btn"
      aria-label="Rung chuông phục vụ khách (Keng!)"
      className="group relative flex flex-col items-center cursor-pointer focus-visible:outline-none shrink-0"
    >
      {/* Sound ring waves when struck */}
      {ringing && (
        <span
          className="absolute -top-4 left-1/2 -translate-x-1/2 font-display font-extrabold text-xs text-amber-800 bg-amber-200 border border-amber-500 rounded-lg px-2 py-0.5 whitespace-nowrap shadow"
          aria-hidden="true"
        >
          Keng!
        </span>
      )}

      <svg
        viewBox="0 0 84 68"
        className={`w-[48px] h-[40px] sm:w-[78px] sm:h-[64px] drop-shadow-[0_5px_6px_rgba(43,26,18,0.34)] transition-transform duration-150 group-hover:scale-[1.08] group-active:scale-[0.94] ${
          ringing ? 'animate-bell-ring' : readyPulse ? 'animate-invite' : ''
        }`}
        aria-hidden="true"
      >
        {/* Top plunger button */}
        <rect x="33" y="5" width="18" height="7" rx="3.5" fill="#FDE047" stroke="#5C3A21" strokeWidth="2.8" />
        <rect x="39" y="12" width="6" height="6" fill="#B45309" stroke="#5C3A21" strokeWidth="2" />
        {/* Brass dome */}
        <path
          d="M 12 49 C 12 24 24 16 42 16 C 60 16 72 24 72 49 Z"
          fill="#F59E0B"
          stroke="#5C3A21"
          strokeWidth="3.2"
        />
        {/* Specular highlight */}
        <path
          d="M 22 41 C 23 28 31 23 39 22"
          fill="none"
          stroke="#FEF3C7"
          strokeWidth="4"
          strokeLinecap="round"
        />
        {/* Base wooden/bronze rim */}
        <rect x="6" y="48" width="72" height="12" rx="6" fill="#78350F" stroke="#3B2314" strokeWidth="3" />
      </svg>

      <span className="mt-0.5 bg-[#3B2314] text-amber-200 px-1.5 sm:px-2.5 py-0.5 rounded-lg font-display font-extrabold text-[10px] sm:text-xs shadow whitespace-nowrap">
        Keng!
      </span>
    </button>
  );
}
