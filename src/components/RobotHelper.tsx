interface RobotHelperProps {
  hintActive: boolean;
  feverActive: boolean;
  chatOpen: boolean;
  onOpenChat: () => void;
}

export function RobotHelper({
  hintActive,
  feverActive,
  chatOpen,
  onOpenChat,
}: RobotHelperProps) {
  return (
    <button
      type="button"
      onClick={onOpenChat}
      aria-label="Mở khung trò chuyện với Rô-bốt Phụ Bếp AI"
      aria-expanded={chatOpen}
      data-testid="robot-helper"
      data-hint-active={hintActive ? 'true' : 'false'}
      className="group relative flex flex-col items-center shrink-0 select-none cursor-pointer focus-visible:outline-none"
    >
      {/* Gentle pulse indicator after 2 mistakes when drawer is closed (no hardcoded hint text!) */}
      {hintActive && !chatOpen && (
        <span
          className="absolute -top-3.5 right-0 whitespace-nowrap bg-amber-300 text-[#3B2314] border-2 border-[#5C3A21] rounded-xl px-2 py-0.5 font-display font-extrabold text-[10px] shadow-[0_2px_0_#5C3A21] z-30 animate-bounce"
          aria-hidden="true"
        >
          Hỏi mình!
        </span>
      )}

      {/* Mini Kitchen Helper Robot SVG (identical silhouette & palette) */}
      <svg
        viewBox="0 0 88 92"
        className={`w-[50px] h-[52px] sm:w-[64px] sm:h-[66px] drop-shadow-[0_4px_6px_rgba(43,26,18,0.28)] transition-transform duration-150 group-hover:scale-105 group-active:scale-95 ${
          hintActive && !chatOpen ? 'animate-invite' : ''
        }`}
        aria-hidden="true"
      >
        {/* Chef hat */}
        <path
          d="M 26 24 C 20 14 32 6 44 10 C 56 6 68 14 62 24 Z"
          fill="#FFFDF7"
          stroke="#3B2314"
          strokeWidth="2.6"
        />
        <rect x="28" y="21" width="32" height="7" rx="2" fill="#FDE68A" stroke="#3B2314" strokeWidth="2.4" />
        {/* Head */}
        <rect
          x="18"
          y="27"
          width="52"
          height="38"
          rx="13"
          fill={feverActive ? '#FBBF24' : '#38BDF8'}
          stroke="#1E293B"
          strokeWidth="3"
        />
        {/* Visor */}
        <rect x="25" y="34" width="38" height="22" rx="7" fill="#0F172A" />
        {/* Glowing Eyes */}
        <circle cx="36" cy="45" r="4.2" fill={hintActive || chatOpen ? '#FDE047' : '#38BDF8'} />
        <circle cx="52" cy="45" r="4.2" fill={hintActive || chatOpen ? '#FDE047' : '#38BDF8'} />
        {/* Cheek antenna dot */}
        <circle
          cx="16"
          cy="46"
          r="5"
          fill={hintActive || chatOpen ? '#FEF08A' : '#94A3B8'}
          stroke="#1E293B"
          strokeWidth="2.2"
        />
        {/* Torso */}
        <rect x="24" y="67" width="40" height="22" rx="9" fill="#E0F2FE" stroke="#1E293B" strokeWidth="3" />
        <circle cx="44" cy="78" r="4.5" fill={chatOpen ? '#F59E0B' : '#10B981'} />
      </svg>

      <span
        className={`-mt-0.5 px-1.5 sm:px-2 py-0.5 rounded-lg font-display font-extrabold text-[10px] sm:text-[11px] shadow whitespace-nowrap transition-colors ${
          chatOpen
            ? 'bg-amber-400 text-[#3B2314]'
            : 'bg-[#0F172A] text-sky-200 group-hover:bg-[#1E293B]'
        }`}
      >
        Hỏi AI
      </span>
    </button>
  );
}
