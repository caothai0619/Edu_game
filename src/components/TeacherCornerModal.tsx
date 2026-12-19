import { X, RotateCcw, Award, HelpCircle, CheckCircle2 } from 'lucide-react';
import type { OrderAttemptStats } from '../game/types';
import { computeShiftSummaries } from '../game/fractionMath';
import { ORDERS } from '../game/orders';

interface TeacherCornerModalProps {
  open: boolean;
  onClose: () => void;
  orderStats: Record<number, OrderAttemptStats>;
  totalStars: number;
  maxCombo: number;
  onResetAll: () => void;
}

export function TeacherCornerModal({
  open,
  onClose,
  orderStats,
  totalStars,
  maxCombo,
  onResetAll,
}: TeacherCornerModalProps) {
  if (!open) return null;

  const summaries = computeShiftSummaries(orderStats);
  const totalCompleted = summaries.reduce((acc, s) => acc + s.completedOrders, 0);
  const totalHints = summaries.reduce((acc, s) => acc + s.robotHintsUsed, 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C1009]/70 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="teacher-modal-title"
      data-testid="teacher-corner-modal"
    >
      <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto bg-[#FFFDF7] border-4 border-[#5C3A21] rounded-3xl shadow-2xl p-5 sm:p-6 text-[#3B2314]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E5D3BC]">
          <div>
            <h2 id="teacher-modal-title" className="font-display font-extrabold text-xl sm:text-2xl text-[#3B2314]">
              Góc Giáo Viên — Thống Kê Thời Gian Thực
            </h2>
            <p className="text-xs sm:text-sm font-semibold text-[#7C4D27] mt-0.5">
              Phân tách dữ liệu học sinh theo 3 mức độ nhận thức Toán lớp 4 (Mạch Phân số)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng Góc Giáo Viên"
            data-testid="close-teacher-modal-btn"
            className="tactile-btn w-9 h-9 rounded-xl bg-amber-100 border-2 border-[#8D5524] flex items-center justify-center text-[#5C3A21] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Overview KPI Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4">
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3">
            <div className="text-xs font-bold text-[#7C4D27]">Đơn hoàn thành</div>
            <div className="font-mono font-bold text-2xl text-[#3B2314] tabular-nums mt-0.5">
              {totalCompleted}/9
            </div>
          </div>
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3">
            <div className="text-xs font-bold text-emerald-800">Tổng sao thưởng</div>
            <div className="font-mono font-bold text-2xl text-emerald-700 tabular-nums mt-0.5">
              ★ {totalStars}
            </div>
          </div>
          <div className="rounded-2xl bg-sky-50 border border-sky-200 p-3">
            <div className="text-xs font-bold text-sky-800">Chuỗi Combo max</div>
            <div className="font-mono font-bold text-2xl text-sky-700 tabular-nums mt-0.5">
              {maxCombo}
            </div>
          </div>
          <div className="rounded-2xl bg-orange-50 border border-orange-200 p-3">
            <div className="text-xs font-bold text-orange-800">Lượt Rô-bốt gợi ý</div>
            <div className="font-mono font-bold text-2xl text-orange-700 tabular-nums mt-0.5">
              {totalHints}
            </div>
          </div>
        </div>

        {/* 3 Cognitive Level Breakdown Table */}
        <div className="overflow-x-auto rounded-2xl border border-[#DFC7A9] bg-white">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#FDF3E3] text-[#5C3A21] border-b border-[#DFC7A9]">
                <th className="py-2.5 px-3 font-extrabold">Mức độ &amp; Ca làm</th>
                <th className="py-2.5 px-3 font-extrabold text-center">Hoàn thành</th>
                <th className="py-2.5 px-3 font-extrabold text-center">Đúng lần đầu</th>
                <th className="py-2.5 px-3 font-extrabold text-center">Rô-bốt gợi ý</th>
              </tr>
            </thead>
            <tbody>
              {summaries.map((s) => (
                <tr
                  key={s.shift}
                  className="border-b last:border-b-0 border-[#F0E1CC]"
                  data-testid={`teacher-shift-row-${s.shift}`}
                >
                  <td className="py-3 px-3">
                    <div className="font-display font-extrabold text-[#3B2314]">
                      {s.cognitiveLevel}
                    </div>
                    <div className="text-xs font-semibold text-[#8B5A2B]">{s.shiftName}</div>
                  </td>
                  <td className="py-3 px-3 text-center font-mono font-bold tabular-nums">
                    {s.completedOrders}/{s.totalOrders}
                  </td>
                  <td className="py-3 px-3 text-center font-mono font-bold tabular-nums text-emerald-700">
                    {s.completedOrders > 0 ? `${s.firstTryRate}% (${s.firstTryCount}/${s.completedOrders})` : '—'}
                  </td>
                  <td className="py-3 px-3 text-center font-mono font-bold tabular-nums text-orange-700">
                    {s.robotHintsUsed}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Compact Per-Order Detail Grid */}
        <div className="mt-4">
          <div className="text-xs font-extrabold text-[#7C4D27] mb-2">
            Chi tiết từng đơn hàng (Đơn 1 – Đơn 9)
          </div>
          <div className="grid grid-cols-3 gap-2">
            {ORDERS.map((o) => {
              const st = orderStats[o.id];
              return (
                <div
                  key={o.id}
                  className={`rounded-xl border px-2.5 py-2 text-xs ${
                    st?.completed
                      ? 'bg-emerald-50/70 border-emerald-300'
                      : 'bg-amber-50/40 border-[#E5D3BC]'
                  }`}
                >
                  <div className="flex items-center justify-between font-extrabold">
                    <span>Đơn {o.id}</span>
                    {st?.completed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <span className="text-[#8B5A2B]/60">Chưa</span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#6B4423] truncate mt-0.5">
                    {o.shortBubbleTitle}
                  </div>
                  <div className="flex items-center gap-2 mt-1 text-[11px] font-mono tabular-nums text-[#7C4D27]">
                    <span title="Số lần nộp">Nộp: {st?.attemptsCount ?? 0}</span>
                    <span title="Gợi ý Rô-bốt" className="inline-flex items-center gap-0.5">
                      <HelpCircle className="w-3 h-3" /> {st?.robotHintsUsed ?? 0}
                    </span>
                    {st?.associativeBonusEarned && (
                      <span title="Đạt Mẹo Pha Chế" className="text-amber-600 inline-flex items-center">
                        <Award className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer actions */}
        <div className="mt-5 pt-4 border-t border-[#E5D3BC] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onResetAll}
            data-testid="teacher-reset-all-btn"
            className="tactile-btn inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-100 hover:bg-rose-200 text-rose-800 border-2 border-rose-400 font-display font-extrabold text-sm cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Chơi lại từ đầu</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="tactile-btn px-5 py-2 rounded-xl bg-[#5C3A21] text-amber-50 font-display font-extrabold text-sm cursor-pointer"
          >
            Quay lại bếp
          </button>
        </div>
      </div>
    </div>
  );
}
