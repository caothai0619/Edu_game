import { Volume2, VolumeX, Play } from 'lucide-react';
import type { ShiftNumber } from '../game/types';
import { SHIFT_INFO } from '../game/orders';

const BACKDROP_IMG = '/src/assets/images/pizzeria_window_bg_1796995533832.jpg';

interface TitleScreenProps {
  selectedShift: ShiftNumber;
  onSelectShift: (shift: ShiftNumber) => void;
  onStart: (shift?: ShiftNumber) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  totalStars: number;
}

export function TitleScreen({
  selectedShift,
  onSelectShift,
  onStart,
  soundEnabled,
  onToggleSound,
  totalStars,
}: TitleScreenProps) {
  return (
    <div
      className="relative w-full h-[100dvh] overflow-hidden flex flex-col justify-between bg-[#4A2C1A]"
      data-testid="title-screen"
    >
      {/* Illustrated Cozy Bakery Window Backdrop with calm upper sky negative space */}
      <div className="absolute inset-0">
        <img
          src={BACKDROP_IMG}
          alt="Cảnh phố bánh ngọt ấm cúng nhìn qua khung cửa sổ quán ăn"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center"
        />
        <div
          className="absolute inset-0 bg-gradient-to-b from-[#2B1A12]/45 via-[#2B1A12]/15 to-[#2B1A12]/80"
          aria-hidden="true"
        />
      </div>

      {/* Top utility row: Clean student-only HUD (Stars & Sound toggle, no Teacher Corner gear) */}
      <div className="relative z-20 flex items-center justify-end px-4 sm:px-6 pt-3 sm:pt-4">
        <div className="flex items-center gap-2.5">
          {totalStars > 0 && (
            <div className="bg-[#FFFDF7]/90 border-2 border-amber-500 rounded-xl px-3 py-1.5 font-display font-extrabold text-sm text-amber-800 tabular-nums shadow">
              ★ {totalStars}
            </div>
          )}
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
            data-testid="sound-toggle-btn"
            className="tactile-btn w-10 h-10 rounded-xl bg-[#FFFDF7]/90 text-[#5C3A21] border-2 border-[#5C3A21] flex items-center justify-center shadow cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5 text-slate-400" />}
          </button>
        </div>
      </div>

      {/* Center Stage: Bespoke Inline SVG Wooden Signboard Title Lockup + Primary CTA */}
      <div className="relative z-20 flex-1 flex flex-col items-center justify-center px-4 text-center">
        <div className="w-full max-w-[540px] mb-5 sm:mb-6">
          <svg
            viewBox="0 0 560 190"
            className="w-full h-auto drop-shadow-[0_14px_24px_rgba(28,15,8,0.55)]"
            role="img"
            aria-label="Quán Ăn Siêu Tốc — Tiệm Bánh & Pha Chế Tỉ Lệ"
          >
            <line x1="120" y1="0" x2="120" y2="28" stroke="#5C3A21" strokeWidth="6" strokeDasharray="6 4" />
            <line x1="440" y1="0" x2="440" y2="28" stroke="#5C3A21" strokeWidth="6" strokeDasharray="6 4" />

            <path d="M 38 36 Q 280 14 522 36 L 512 58 L 48 58 Z" fill="#DC2626" stroke="#5C3A21" strokeWidth="4" />
            <path d="M 105 30 L 145 27 L 145 58 L 105 58 Z" fill="#FFFBEB" />
            <path d="M 205 23 L 248 22 L 248 58 L 205 58 Z" fill="#FFFBEB" />
            <path d="M 312 22 L 355 23 L 355 58 L 312 58 Z" fill="#FFFBEB" />
            <path d="M 415 27 L 455 30 L 455 58 L 415 58 Z" fill="#FFFBEB" />

            <rect
              x="28"
              y="48"
              width="504"
              height="128"
              rx="26"
              fill="#FFF8E7"
              stroke="#5C3A21"
              strokeWidth="6"
            />
            <rect
              x="40"
              y="60"
              width="480"
              height="104"
              rx="18"
              fill="none"
              stroke="#E6B87A"
              strokeWidth="3"
              strokeDasharray="8 5"
            />

            <circle cx="54" cy="74" r="5" fill="#D97706" stroke="#5C3A21" strokeWidth="2" />
            <circle cx="506" cy="74" r="5" fill="#D97706" stroke="#5C3A21" strokeWidth="2" />
            <circle cx="54" cy="150" r="5" fill="#D97706" stroke="#5C3A21" strokeWidth="2" />
            <circle cx="506" cy="150" r="5" fill="#D97706" stroke="#5C3A21" strokeWidth="2" />

            <text
              x="280"
              y="112"
              textAnchor="middle"
              fill="#C2410C"
              stroke="#FFF8E7"
              strokeWidth="6"
              paintOrder="stroke fill"
              style={{ fontFamily: '"Baloo 2", sans-serif', fontWeight: 800, fontSize: '44px' }}
            >
              QUÁN ĂN SIÊU TỐC
            </text>

            <text
              x="280"
              y="147"
              textAnchor="middle"
              fill="#5C3A21"
              style={{ fontFamily: '"Nunito", sans-serif', fontWeight: 800, fontSize: '19px' }}
            >
              Tiệm Bánh &amp; Pha Chế Tỉ Lệ · Toán Lớp 4
            </text>
          </svg>
        </div>

        {/* Shift Quick Selector (3 Shifts) */}
        <div
          className="inline-flex items-center gap-1.5 bg-[#3B2314]/85 p-1.5 rounded-2xl border-2 border-[#D9A15F] mb-5 shadow-lg"
          role="group"
          aria-label="Chọn ca làm việc"
        >
          {([1, 2, 3] as ShiftNumber[]).map((s) => {
            const info = SHIFT_INFO[s];
            const active = selectedShift === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => onSelectShift(s)}
                data-testid={`title-shift-${s}`}
                className={`px-3 sm:px-4 py-2 rounded-xl font-display font-extrabold text-xs sm:text-sm transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-amber-400 text-[#3B2314] shadow-[0_3px_0_#92400E]'
                    : 'text-amber-100 hover:bg-white/10'
                }`}
              >
                {info.name}
              </button>
            );
          })}
        </div>

        {/* Primary Start CTA */}
        <button
          type="button"
          data-start="true"
          data-testid="start-game-btn"
          onClick={() => onStart(selectedShift)}
          className="tactile-btn inline-flex items-center gap-3 bg-emerald-500 hover:bg-emerald-400 text-white border-4 border-[#14532D] rounded-3xl px-9 py-4 font-display font-extrabold text-2xl sm:text-3xl shadow-[0_8px_0_#14532D,0_14px_28px_rgba(0,0,0,0.4)] cursor-pointer whitespace-nowrap"
        >
          <Play className="w-7 h-7 fill-white" />
          <span>Mở Cửa Quán!</span>
        </button>
      </div>

      {/* Bottom Wooden Counter Sill */}
      <div className="relative z-20 wood-counter-surface border-t-4 border-[#5C3A21] px-4 py-3 flex items-center justify-center">
        <p className="font-display font-bold text-xs sm:text-sm text-[#5C3A21] text-center">
          Chạm hoặc kéo cắt bánh · Bấm Vòng Đồng Bộ rót nước · Rung chuông Keng! phục vụ khách
        </p>
      </div>
    </div>
  );
}
