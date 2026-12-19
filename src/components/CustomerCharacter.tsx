import type { CustomerMood, CustomerSpecies, OrderSpec, SpeechPart } from '../game/types';
import type { ServeEvaluation } from '../game/fractionMath';
import { FractionDisplay } from './FractionDisplay';

const SPEECH_HIGHLIGHT_CLASSES: Record<NonNullable<SpeechPart['highlight']>, string> = {
  orange: 'text-orange-600',
  rose: 'text-rose-600',
  violet: 'text-violet-600',
  purple: 'text-purple-700',
  emerald: 'text-emerald-700',
  sky: 'text-sky-700',
  amber: 'text-amber-700',
};

interface CustomerCharacterProps {
  order: OrderSpec;
  mood: CustomerMood;
  lastEval: ServeEvaluation | null;
  isDropTarget?: boolean;
  onDropServe?: () => void;
  onDismissConfused?: () => void;
}

function CharacterSvg({
  species,
  mood,
  isVip,
}: {
  species: CustomerSpecies;
  mood: CustomerMood;
  isVip?: boolean;
}) {
  const animClass =
    mood === 'happy'
      ? 'animate-customer-happy'
      : mood === 'confused'
        ? 'animate-customer-confused'
        : 'animate-customer-idle';

  const renderEyes = (y = 70) => {
    if (mood === 'happy') {
      return (
        <g stroke="#2B1A12" strokeWidth="4" strokeLinecap="round" fill="none">
          <path d={`M 48 ${y + 3} Q 56 ${y - 7} 64 ${y + 3}`} />
          <path d={`M 86 ${y + 3} Q 94 ${y - 7} 102 ${y + 3}`} />
        </g>
      );
    }
    if (mood === 'confused') {
      return (
        <g>
          <circle cx="56" cy={y} r="5.5" fill="#2B1A12" />
          <circle cx="58" cy={y - 2} r="2" fill="#FFF" />
          <circle cx="94" cy={y + 2} r="4.2" fill="#2B1A12" />
          <circle cx="95.5" cy={y} r="1.5" fill="#FFF" />
          <path d={`M 46 ${y - 10} Q 56 ${y - 15} 65 ${y - 9}`} stroke="#2B1A12" strokeWidth="2.8" fill="none" strokeLinecap="round" />
          <path d={`M 86 ${y - 7} Q 94 ${y - 11} 103 ${y - 12}`} stroke="#2B1A12" strokeWidth="2.8" fill="none" strokeLinecap="round" />
        </g>
      );
    }
    return (
      <g>
        <circle cx="56" cy={y} r="5.5" fill="#2B1A12" />
        <circle cx="58" cy={y - 2} r="2" fill="#FFF" />
        <circle cx="94" cy={y} r="5.5" fill="#2B1A12" />
        <circle cx="96" cy={y - 2} r="2" fill="#FFF" />
      </g>
    );
  };

  const renderMouth = (y = 88) => {
    if (mood === 'happy') {
      return (
        <path
          d={`M 63 ${y - 2} Q 75 ${y + 15} 87 ${y - 2} Z`}
          fill="#F43F5E"
          stroke="#2B1A12"
          strokeWidth="3"
          strokeLinejoin="round"
        />
      );
    }
    if (mood === 'confused') {
      return (
        <path
          d={`M 65 ${y + 3} Q 70 ${y - 2} 75 ${y + 3} T 85 ${y + 3}`}
          fill="none"
          stroke="#2B1A12"
          strokeWidth="3"
          strokeLinecap="round"
        />
      );
    }
    return (
      <path
        d={`M 66 ${y} Q 75 ${y + 9} 84 ${y}`}
        fill="none"
        stroke="#2B1A12"
        strokeWidth="3"
        strokeLinecap="round"
      />
    );
  };

  const renderCrown = () =>
    isVip ? (
      <g transform="translate(50, 4)">
        <path
          d="M 6 24 L 2 6 L 16 15 L 25 2 L 34 15 L 48 6 L 44 24 Z"
          fill="#FBBF24"
          stroke="#78350F"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <circle cx="25" cy="14" r="3" fill="#EF4444" />
        <circle cx="13" cy="18" r="2.2" fill="#38BDF8" />
        <circle cx="37" cy="18" r="2.2" fill="#38BDF8" />
      </g>
    ) : null;

  return (
    <svg
      viewBox="0 0 150 142"
      className={`w-[72px] h-[68px] sm:w-[104px] sm:h-[98px] drop-shadow-[0_5px_7px_rgba(59,35,20,0.28)] ${animClass}`}
      aria-hidden="true"
    >
      {species === 'cat' && (
        <g>
          <path d="M 32 140 C 32 108 118 108 118 140 Z" fill="#FB923C" stroke="#3B2314" strokeWidth="3.5" />
          <path d="M 55 118 Q 75 130 95 118 L 95 140 L 55 140 Z" fill="#FEF3C7" stroke="#3B2314" strokeWidth="2.5" />
          <path d="M 34 58 L 28 24 L 58 40 Z" fill="#FDBA74" stroke="#3B2314" strokeWidth="3.5" strokeLinejoin="round" />
          <path d="M 38 50 L 35 33 L 50 42 Z" fill="#FDA4AF" />
          <path d="M 116 58 L 122 24 L 92 40 Z" fill="#FDBA74" stroke="#3B2314" strokeWidth="3.5" strokeLinejoin="round" />
          <path d="M 112 50 L 115 33 L 100 42 Z" fill="#FDA4AF" />
          <ellipse cx="75" cy="74" rx="45" ry="38" fill="#FDBA74" stroke="#3B2314" strokeWidth="3.5" />
          <path d="M 75 37 L 75 49 M 65 39 L 68 48 M 85 39 L 82 48" stroke="#C2410C" strokeWidth="3" strokeLinecap="round" />
          <path d="M 22 76 L 38 78 M 20 85 L 38 84 M 128 76 L 112 78 M 130 85 L 112 84" stroke="#3B2314" strokeWidth="2.4" strokeLinecap="round" />
          <ellipse cx="45" cy="82" rx="7" ry="4" fill="#FDA4AF" opacity="0.7" />
          <ellipse cx="105" cy="82" rx="7" ry="4" fill="#FDA4AF" opacity="0.7" />
          <polygon points="75,80 71,75 79,75" fill="#F43F5E" />
          {renderEyes(68)}
          {renderMouth(88)}
        </g>
      )}

      {species === 'bear' && (
        <g>
          <path d="M 26 140 C 26 106 124 106 124 140 Z" fill="#10B981" stroke="#3B2314" strokeWidth="3.5" />
          <path d="M 60 116 L 75 130 L 90 116" fill="none" stroke="#FEF3C7" strokeWidth="4" strokeLinecap="round" />
          <circle cx="38" cy="40" r="15" fill="#A16207" stroke="#3B2314" strokeWidth="3.5" />
          <circle cx="38" cy="40" r="7" fill="#FDE68A" />
          <circle cx="112" cy="40" r="15" fill="#A16207" stroke="#3B2314" strokeWidth="3.5" />
          <circle cx="112" cy="40" r="7" fill="#FDE68A" />
          <ellipse cx="75" cy="74" rx="46" ry="40" fill="#B45309" stroke="#3B2314" strokeWidth="3.5" />
          <ellipse cx="75" cy="84" rx="22" ry="15" fill="#FEF3C7" stroke="#3B2314" strokeWidth="2.5" />
          <ellipse cx="75" cy="77" rx="7" ry="4.8" fill="#3B2314" />
          <ellipse cx="44" cy="81" rx="7" ry="4" fill="#FCA5A5" opacity="0.55" />
          <ellipse cx="106" cy="81" rx="7" ry="4" fill="#FCA5A5" opacity="0.55" />
          {renderEyes(65)}
          {renderMouth(89)}
        </g>
      )}

      {species === 'robot' && (
        <g>
          <rect x="34" y="112" width="82" height="28" rx="12" fill="#38BDF8" stroke="#1E293B" strokeWidth="3.5" />
          <circle cx="75" cy="126" r="6" fill="#FBBF24" stroke="#1E293B" strokeWidth="2.2" />
          <line x1="75" y1="36" x2="75" y2="18" stroke="#1E293B" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="75" cy="16" r="7" fill={mood === 'happy' ? '#4ADE80' : '#F43F5E'} stroke="#1E293B" strokeWidth="2.5" />
          <rect x="20" y="64" width="12" height="18" rx="4" fill="#94A3B8" stroke="#1E293B" strokeWidth="3" />
          <rect x="118" y="64" width="12" height="18" rx="4" fill="#94A3B8" stroke="#1E293B" strokeWidth="3" />
          <rect x="30" y="36" width="90" height="74" rx="20" fill="#BAE6FD" stroke="#1E293B" strokeWidth="3.5" />
          <rect x="40" y="48" width="70" height="48" rx="12" fill="#F8FAFC" stroke="#1E293B" strokeWidth="2.5" />
          {renderEyes(67)}
          {renderMouth(84)}
        </g>
      )}

      {species === 'alien' && (
        <g>
          <path d="M 30 140 C 30 108 120 108 120 140 Z" fill="#8B5CF6" stroke="#2E1065" strokeWidth="3.5" />
          <circle cx="75" cy="126" r="7" fill="#FDE047" stroke="#2E1065" strokeWidth="2" />
          <path d="M 52 40 Q 44 20 38 18" fill="none" stroke="#14532D" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="37" cy="18" r="6.5" fill="#A3E635" stroke="#14532D" strokeWidth="2.5" />
          <path d="M 98 40 Q 106 20 112 18" fill="none" stroke="#14532D" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="113" cy="18" r="6.5" fill="#A3E635" stroke="#14532D" strokeWidth="2.5" />
          <ellipse cx="75" cy="74" rx="44" ry="37" fill="#86EFAC" stroke="#14532D" strokeWidth="3.5" />
          <ellipse cx="45" cy="83" rx="6.5" ry="3.8" fill="#F472B6" opacity="0.55" />
          <ellipse cx="105" cy="83" rx="6.5" ry="3.8" fill="#F472B6" opacity="0.55" />
          {renderEyes(68)}
          {renderMouth(88)}
        </g>
      )}

      {renderCrown()}
    </svg>
  );
}

function getGentleWrongFeedbackText(order: OrderSpec, lastEval: ServeEvaluation | null): string {
  if (order.pizzaMechanic === 'read_write_fraction') {
    return 'Ơ, phân số trên hóa đơn chưa khớp rồi, bạn đếm kỹ số miếng trên đĩa và tổng số phần của chiếc bánh nhé!';
  }
  if (lastEval?.reason === 'incomplete_trays') {
    return 'Ơ, có khay chưa đủ phần rồi, bạn kiểm tra lại các khay bánh nhé!';
  }
  if (lastEval?.reason === 'wrong_flavor') {
    return 'Ơ, lượng từng vị nước ép chưa khớp yêu cầu rồi, bạn kiểm tra lại số phần của mỗi vị nhé!';
  }
  if (order.station === 'juice') {
    return 'Ơ, lượng nước trong bình chưa khớp yêu cầu rồi, bạn kiểm tra lại các vạch đo nhé!';
  }
  return 'Ơ, số phần chưa khớp yêu cầu rồi, bạn kiểm tra lại số phần trên bánh và trên đĩa nhé!';
}

export function CustomerCharacter({
  order,
  mood,
  lastEval,
  isDropTarget = false,
  onDropServe,
  onDismissConfused,
}: CustomerCharacterProps) {
  return (
    <div
      className={`relative flex items-end justify-center gap-2 sm:gap-4 px-1 sm:px-2 transition-transform duration-150 min-w-0 ${
        isDropTarget ? 'scale-[1.03]' : ''
      }`}
      onPointerUp={() => {
        if (isDropTarget && onDropServe) {
          onDropServe();
        }
      }}
      data-testid="customer-zone"
    >
      {/* Customer SVG Avatar */}
      <div
        className="relative flex flex-col items-center shrink-0"
        data-testid="customer-drop-anchor"
      >
        {isDropTarget && (
          <div className="absolute -inset-1.5 rounded-2xl border-3 border-dashed border-amber-400 bg-amber-200/30 pointer-events-none animate-pulse" />
        )}
        <CharacterSvg species={order.customer} mood={mood} isVip={order.isVip} />
      </div>

      {/* Speech Bubble OR Gentle Non-Spoiler Confused Bubble */}
      <div className="relative mb-1.5 sm:mb-2 max-w-[245px] sm:max-w-[520px] lg:max-w-[580px] min-w-0">
        {/* Bubble pointer tail */}
        <div
          className="absolute -left-2 bottom-4 w-3.5 h-3.5 rotate-45 bg-[#FFFDF7] border-l-[3px] border-b-[3px] border-[#5C3A21]"
          aria-hidden="true"
        />

        {mood === 'confused' ? (
          <button
            type="button"
            onClick={onDismissConfused}
            title="Chạm để xem lại yêu cầu của khách"
            className="relative text-left bg-[#FFFDF7] border-[3px] border-[#5C3A21] rounded-2xl px-3 py-2 sm:px-4 sm:py-2 shadow-[0_5px_0_rgba(92,58,33,0.2)] cursor-pointer hover:bg-amber-50/80 transition-colors"
            data-testid="confused-feedback-bubble"
          >
            <p className="font-display font-bold text-xs sm:text-sm text-amber-900 leading-snug">
              {getGentleWrongFeedbackText(order, lastEval)}
            </p>
          </button>
        ) : mood === 'happy' ? (
          <div
            className="relative bg-[#FFFBEB] border-[3px] border-amber-500 rounded-2xl px-3.5 py-2 sm:px-4 shadow-[0_5px_0_rgba(217,119,6,0.28)]"
            data-testid="happy-feedback-bubble"
          >
            <div className="font-display font-extrabold text-sm sm:text-base text-emerald-700 leading-tight">
              Tuyệt cú mèo! Đúng chuẩn luôn!
            </div>
          </div>
        ) : (
          <div
            className="relative bg-[#FFFDF7] border-[3px] border-[#5C3A21] rounded-2xl px-3 py-1.5 sm:px-4 sm:py-2 shadow-[0_5px_0_rgba(92,58,33,0.18)]"
            data-testid="order-speech-bubble"
          >
            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] font-extrabold text-[#8B5A2B] leading-tight">
                {order.customerName} · {order.shortBubbleTitle}
              </span>

              {/* Natural spoken request for Shift 1 conceptual orders (no ghost pie / no fraction spoilers) */}
              {order.naturalSpeechText ? (
                <p className="font-display font-extrabold text-xs sm:text-base text-[#3B2314] leading-snug">
                  “{order.naturalSpeechText}”
                </p>
              ) : order.naturalSpeechParts && order.naturalSpeechParts.length > 0 ? (
                <p className="font-display font-extrabold text-[11px] sm:text-sm text-[#3B2314] leading-[1.35]">
                  “
                  {order.naturalSpeechParts.map((part, idx) => {
                    const colorClass = part.highlight
                      ? SPEECH_HIGHLIGHT_CLASSES[part.highlight]
                      : '';
                    if (part.fraction) {
                      return (
                        <span
                          key={idx}
                          className={`inline-flex align-middle mx-0.5 ${colorClass}`}
                        >
                          <FractionDisplay fraction={part.fraction} size="xs" />
                        </span>
                      );
                    }
                    return (
                      <span key={idx} className={colorClass || undefined}>
                        {part.text}
                      </span>
                    );
                  })}
                  ”
                </p>
              ) : (
                <div className="flex items-center gap-2 text-[#3B2314]">
                  {order.juiceMechanic === 'add_same' && order.jugs && (
                    <div className="flex items-center gap-1.5 font-display font-extrabold text-sm sm:text-base">
                      <span className="text-orange-600">
                        <FractionDisplay fraction={order.jugs[0].initialFraction} size="sm" />
                      </span>
                      <span>+</span>
                      <span className="text-rose-600">
                        <FractionDisplay fraction={order.jugs[1].initialFraction} size="sm" />
                      </span>
                      <span className="text-xs font-bold text-[#7C4D27]">vào bình tổng</span>
                    </div>
                  )}

                  {order.juiceMechanic === 'add_unlike' && order.jugs && (
                    <div className="flex items-center gap-1.5 font-display font-extrabold text-sm sm:text-base">
                      <span className="text-orange-600">
                        <FractionDisplay fraction={order.jugs[0].initialFraction} size="sm" />
                      </span>
                      <span>+</span>
                      <span className="text-rose-600">
                        <FractionDisplay fraction={order.jugs[1].initialFraction} size="sm" />
                      </span>
                      <span className="text-xs font-bold text-[#7C4D27]">vào bình tổng</span>
                    </div>
                  )}

                  {order.juiceMechanic === 'subtract_drain' && order.initialPitcherFraction && order.drainTargetFraction && (
                    <div className="flex items-center gap-1.5 font-display font-extrabold text-sm sm:text-base">
                      <span className="text-purple-700">
                        <FractionDisplay fraction={order.initialPitcherFraction} size="sm" />
                      </span>
                      <span>−</span>
                      <span className="text-rose-600">
                        <FractionDisplay fraction={order.drainTargetFraction} size="sm" />
                      </span>
                      <span className="text-xs font-bold text-[#7C4D27]">ly mang đi</span>
                    </div>
                  )}

                  {order.juiceMechanic === 'add_associative' && order.jugs && (
                    <div className="flex items-center gap-1.5 font-display font-extrabold text-sm sm:text-base">
                      <span className="text-orange-600">
                        <FractionDisplay fraction={order.jugs[0].initialFraction} size="sm" />
                      </span>
                      <span>+</span>
                      <span className="text-violet-600">
                        <FractionDisplay fraction={order.jugs[1].initialFraction} size="sm" />
                      </span>
                      <span>+</span>
                      <span className="text-rose-600">
                        <FractionDisplay fraction={order.jugs[2].initialFraction} size="sm" />
                      </span>
                    </div>
                  )}

                  {order.pizzaMechanic === 'divide_share' && (
                    <div className="flex items-center gap-2 font-display font-extrabold text-sm sm:text-base">
                      <span className="text-orange-700">3 bánh ÷ 4 bạn</span>
                      <span className="text-[#8B5A2B]">→</span>
                      <span className="text-emerald-700">1 suất đĩa</span>
                    </div>
                  )}

                  {order.pizzaMechanic === 'divide_over_one' && (
                    <div className="flex items-center gap-2 font-display font-extrabold text-sm sm:text-base">
                      <span className="text-amber-700">5 bánh ÷ 4 VIP</span>
                      <span className="text-[#8B5A2B]">→</span>
                      <span className="text-orange-600">1 khay VIP</span>
                    </div>
                  )}

                  {order.pizzaMechanic === 'multi_step_left' && order.dineInTarget && order.takeoutTarget && (
                    <div className="flex items-center gap-1.5 font-display font-extrabold text-xs sm:text-sm flex-wrap">
                      <span className="text-[#5C3A21]">2 bánh: ăn</span>
                      <FractionDisplay fraction={order.dineInTarget} size="xs" className="text-orange-600" />
                      <span className="text-[#5C3A21]">· gói</span>
                      <FractionDisplay fraction={order.takeoutTarget} size="xs" className="text-sky-700" />
                      <span className="text-amber-700">· còn dư?</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
