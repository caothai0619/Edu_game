import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Compass,
  Loader2,
  Lock,
  MessageSquare,
  RotateCcw,
  Sparkles,
  Star,
  Unlock,
  User,
  X,
  XCircle,
} from 'lucide-react';
import {
  ISLAND_GAMES,
  resolveGameUnlocked,
  type ClassRecord,
  type GameId,
  type StudentRecord,
} from '../lib/islandLogic';
import {
  AI_CATEGORY_LABELS,
  buildNineOrderRows,
  filterStudentAiChatLogs,
  isAlertCategory,
  type AiChatFilterOption,
  type StudentAnalytics,
} from '../lib/teacherAnalytics';
import {
  TELEMETRY_STATUS_META,
  TELEMETRY_STATUS_ORDER,
} from '../lib/diagnosticEngine';
import {
  COMPETENCY_META,
  getStartLevelVietnameseLabel,
  type DiagnosticAiReport,
  type DiagnosticTestRecord,
} from '../lib/diagnosticReport';
import {
  requestAiDiagnosticReport,
  updateDiagnosticTestAiReport,
} from '../lib/supabaseService';
import type { TutorCategory } from '../game/aiTutor';
import { AsLearningCards } from './AsLearningCards';

export interface StudentDetailModalProps {
  classRecord: ClassRecord;
  student: StudentRecord;
  analytics: StudentAnalytics;
  diagnosticRecord: DiagnosticTestRecord | null;
  savingOverrideKey: string | null;
  onToggleStudentGame: (student: StudentRecord, gameId: GameId) => Promise<boolean>;
  onResetOverrideToClassDefault: (student: StudentRecord) => Promise<boolean>;
  onDiagnosticUpdated: (record: DiagnosticTestRecord) => void;
  onApplyDiagnosticRouting: (
    student: StudentRecord,
    report: DiagnosticAiReport
  ) => Promise<boolean>;
  onClose: () => void;
}

type ModalTab = 'progress' | 'chat' | 'diagnostic';

function formatLogTimestamp(raw: string): string {
  if (!raw) return '';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return '';
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  return `${hh}:${mm} · ${dd}/${mo}`;
}

function getTierTextClass(tier: 'nhan_biet' | 'thong_hieu' | 'van_dung'): string {
  if (tier === 'nhan_biet') return 'text-emerald-800 bg-emerald-50 border-emerald-200';
  if (tier === 'thong_hieu') return 'text-sky-800 bg-sky-50 border-sky-200';
  return 'text-amber-800 bg-amber-50 border-amber-200';
}

function getCategoryStyle(category: TutorCategory | null): {
  container: string;
  labelClass: string;
  labelText: string;
} | null {
  if (!category) return null;
  if (category === 'NGOAI_LE') {
    return {
      container: 'bg-orange-50 border-orange-300',
      labelClass: 'text-orange-800 font-extrabold',
      labelText: 'Ngoài lề (NGOAI_LE)',
    };
  }
  if (category === 'GIAO_TIEP') {
    return {
      container: 'bg-rose-50 border-rose-300',
      labelClass: 'text-rose-800 font-extrabold',
      labelText: 'Giao tiếp (GIAO_TIEP)',
    };
  }
  if (category === 'KIEN_THUC') {
    return {
      container: 'bg-sky-50/60 border-sky-200',
      labelClass: 'text-sky-800 font-bold',
      labelText: 'Kiến thức (KIEN_THUC)',
    };
  }
  return {
    container: 'bg-[#FFFDF7] border-[#E5D5C0]',
    labelClass: 'text-emerald-800 font-bold',
    labelText: 'Gợi ý (GOI_Y)',
  };
}

export function StudentDetailModal({
  classRecord,
  student,
  analytics,
  diagnosticRecord,
  savingOverrideKey,
  onToggleStudentGame,
  onResetOverrideToClassDefault,
  onDiagnosticUpdated,
  onApplyDiagnosticRouting,
  onClose,
}: StudentDetailModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>('progress');
  const [chatFilter, setChatFilter] = useState<AiChatFilterOption>('ALL');
  const [overrideNotice, setOverrideNotice] = useState<string | null>(null);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [applyingRouting, setApplyingRouting] = useState(false);
  const [diagNotice, setDiagNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const handleRunAiReport = async () => {
    if (!diagnosticRecord) return;
    setGeneratingAi(true);
    setDiagNotice(null);
    try {
      const report = await requestAiDiagnosticReport({
        studentName: student.full_name,
        topic: diagnosticRecord.topic,
        telemetryLabeled: diagnosticRecord.telemetry_labeled,
        verificationResults: diagnosticRecord.verification_results,
        statusSummary: diagnosticRecord.status_summary,
      });
      const updated = await updateDiagnosticTestAiReport({
        diagnosticId: diagnosticRecord.id,
        competencyLevel: report.competency_level,
        aiReport: report,
      });
      onDiagnosticUpdated(updated);
      setDiagNotice({ type: 'ok', text: 'Đã phân tích và lưu báo cáo AI Tầng 2 thành công.' });
    } catch (err) {
      setDiagNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Chưa thể chạy phân tích AI Tầng 2 lúc này.',
      });
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleApplyRouting = async () => {
    if (!diagnosticRecord?.ai_report) return;
    setApplyingRouting(true);
    setDiagNotice(null);
    try {
      const ok = await onApplyDiagnosticRouting(student, diagnosticRecord.ai_report);
      if (ok) {
        setDiagNotice({
          type: 'ok',
          text: 'Đã áp dụng gợi ý lộ trình và quyền mở khóa trò chơi cho học sinh.',
        });
      }
    } finally {
      setApplyingRouting(false);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const orderRows = useMemo(
    () => buildNineOrderRows(analytics.progressByOrder),
    [analytics.progressByOrder]
  );

  const filteredChats = useMemo(
    () => filterStudentAiChatLogs(analytics.chatLogs, chatFilter),
    [analytics.chatLogs, chatFilter]
  );

  const hasCustomOverride =
    student.unlocked_games_override !== null &&
    student.unlocked_games_override !== undefined;

  const isResettingOverride = savingOverrideKey === `${student.id}-reset`;

  const filterButtons: Array<{ key: AiChatFilterOption; label: string; count: number; isAlert?: boolean }> = [
    { key: 'ALL', label: 'Tất cả', count: analytics.chatLogs.length },
    { key: 'GOI_Y', label: 'Gợi ý (GOI_Y)', count: analytics.ai.GOI_Y },
    { key: 'KIEN_THUC', label: 'Kiến thức (KIEN_THUC)', count: analytics.ai.KIEN_THUC },
    { key: 'NGOAI_LE', label: 'Ngoài lề (NGOAI_LE)', count: analytics.ai.NGOAI_LE, isAlert: true },
    { key: 'GIAO_TIEP', label: 'Giao tiếp (GIAO_TIEP)', count: analytics.ai.GIAO_TIEP, isAlert: true },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#23140B]/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
      data-testid="student-detail-modal-backdrop"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="student-detail-modal-title"
        onClick={(e) => e.stopPropagation()}
        data-testid="student-detail-modal"
        className="w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-[#FFFDF9] border border-[#D8C3A5] rounded-2xl shadow-xl flex flex-col text-[#3B2314] select-text"
      >
        {/* Modal Header & Tabs (Sticky while scrolling) */}
        <div className="sticky top-0 z-10 shrink-0">
          <div className="px-5 py-4 bg-[#3B2314] text-amber-50 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="student-detail-modal-title"
              className="font-display font-extrabold text-lg sm:text-xl leading-snug truncate"
            >
              {student.full_name}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs font-semibold text-amber-200/90 tabular-nums">
              <span>{classRecord.class_name}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">Mã lớp: {classRecord.class_code}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-amber-300 font-bold">
                <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-300" />
                {student.total_stars} sao
              </span>
              <span aria-hidden="true">·</span>
              <span>Hoàn thành {analytics.completedCount}/9 đơn</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ chi tiết học sinh"
            data-testid="close-student-detail-btn"
            className="w-9 h-9 rounded-xl bg-[#5C3A21] hover:bg-[#6E472A] text-amber-100 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 2-Tab Navigation Bar */}
        <div
          role="tablist"
          aria-label="Chi tiết báo cáo học sinh"
          className="shrink-0 px-5 pt-3 bg-[#FBF7F0] border-b border-[#E5D5C0] flex items-center gap-2 overflow-x-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'progress'}
            onClick={() => setActiveTab('progress')}
            data-testid="student-modal-tab-progress"
            className={`px-4 py-2.5 text-sm font-display font-extrabold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'progress'
                ? 'border-[#3B2314] text-[#3B2314]'
                : 'border-transparent text-[#8B5A2B] hover:text-[#3B2314]'
            }`}
          >
            Kết quả 9 đơn hàng &amp; Quyền riêng
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'chat'}
            onClick={() => setActiveTab('chat')}
            data-testid="student-modal-tab-chat"
            className={`px-4 py-2.5 text-sm font-display font-extrabold border-b-2 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2 cursor-pointer ${
              activeTab === 'chat'
                ? 'border-[#3B2314] text-[#3B2314]'
                : 'border-transparent text-[#8B5A2B] hover:text-[#3B2314]'
            }`}
          >
            <span>Nhật ký chat Rô-bốt AI ({analytics.chatLogs.length})</span>
            {analytics.ai.alertCount > 0 && (
              <span className="inline-flex items-center gap-1 text-xs font-extrabold text-rose-700 tabular-nums">
                <span className="w-2 h-2 rounded-full bg-rose-600" aria-hidden="true" />
                {analytics.ai.alertCount} cảnh báo
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'diagnostic'}
            onClick={() => setActiveTab('diagnostic')}
            data-testid="student-modal-tab-diagnostic"
            className={`px-4 py-2.5 text-sm font-display font-extrabold border-b-2 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'diagnostic'
                ? 'border-[#3B2314] text-[#3B2314]'
                : 'border-transparent text-[#8B5A2B] hover:text-[#3B2314]'
            }`}
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>
              Chẩn đoán đầu vào (AI)
              {diagnosticRecord?.competency_level ? ` · Mức ${diagnosticRecord.competency_level}` : ''}
            </span>
          </button>
        </div>
        </div>

        {/* Modal Body */}
        <div className="p-5">
          {activeTab === 'progress' ? (
            <div className="space-y-6">
              {/* Section 1: 9-Order Results Table */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="font-display font-extrabold text-base text-[#3B2314]">
                    Kết quả chi tiết 9 đơn hàng – Trò chơi 1
                  </h3>
                  <div className="text-xs font-semibold text-[#7C4D27] tabular-nums">
                    Đúng lần đầu: <strong className="text-[#3B2314]">{analytics.firstTryCorrectCount}</strong> đơn
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    Tổng bấm sai: <strong className="text-[#3B2314]">{analytics.totalWrongAttempts}</strong> lần
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-[#E5D5C0] bg-white">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-[#FBF7F0] border-b border-[#E5D5C0] text-xs font-bold text-[#6B4423]">
                        <th className="py-2.5 px-3 whitespace-nowrap">Đơn hàng</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Mức độ</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Trạng thái</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Đúng lần đầu</th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">Số lần thử sai</th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">Số sao</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1E6D6]">
                      {orderRows.map((row) => (
                        <tr key={row.orderId} className="hover:bg-[#FFFBF2]">
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-[#3B2314]">
                              Đơn {row.orderId}
                            </div>
                            <div className="text-xs text-[#7C4D27]">{row.orderTitle}</div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md border text-xs font-bold ${getTierTextClass(
                                row.levelTier
                              )}`}
                            >
                              {row.levelTierLabel}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {row.completed ? (
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                                <CheckCircle2 className="w-4 h-4 shrink-0" />
                                Hoàn thành
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                                <Clock className="w-3.5 h-3.5 shrink-0" />
                                Chưa hoàn thành
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {!row.completed ? (
                              <span className="text-xs text-slate-400">—</span>
                            ) : row.firstTryCorrect ? (
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Có
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700">
                                <XCircle className="w-3.5 h-3.5" />
                                Không
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs font-bold tabular-nums text-[#5C3A21]">
                            {row.wrongAttempts}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs font-bold tabular-nums text-amber-700">
                            <span className="inline-flex items-center justify-end gap-1">
                              <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                              {row.starsEarned}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Section 2: Per-Student Game Unlock Override */}
              <div className="pt-4 border-t border-[#E5D5C0]">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <div>
                    <h3 className="font-display font-extrabold text-base text-[#3B2314]">
                      Quyền mở khóa trò chơi riêng của học sinh
                    </h3>
                    <p className="text-xs font-semibold text-[#7C4D27] mt-0.5">
                      {hasCustomOverride
                        ? 'Đang áp dụng thiết lập riêng (ưu tiên cao hơn cấu hình của lớp).'
                        : 'Đang dùng mặc định theo lớp. Bấm vào bất kỳ trò chơi nào bên dưới để tùy chỉnh riêng.'}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={!hasCustomOverride || isResettingOverride}
                    onClick={async () => {
                      setOverrideNotice(null);
                      const ok = await onResetOverrideToClassDefault(student);
                      if (ok) {
                        setOverrideNotice('Đã đặt lại quyền trò chơi về mặc định theo lớp.');
                      }
                    }}
                    data-testid="reset-student-override-btn"
                    className="h-9 px-3 rounded-xl border border-[#D6B28D] bg-white hover:bg-amber-50 disabled:opacity-50 disabled:cursor-not-allowed text-[#5C3A21] font-display font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                  >
                    {isResettingOverride ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5" />
                    )}
                    <span>Dùng mặc định theo lớp</span>
                  </button>
                </div>

                {overrideNotice && (
                  <div
                    role="status"
                    data-testid="student-override-notice"
                    className="mb-3 rounded-xl bg-emerald-50 border border-emerald-300 px-3 py-2 text-xs font-bold text-emerald-800 inline-flex items-center gap-1.5 w-full"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{overrideNotice}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {ISLAND_GAMES.map((game) => {
                    const effectiveOpen = resolveGameUnlocked(
                      game.id,
                      classRecord.unlocked_games,
                      student.unlocked_games_override
                    );
                    const busy = savingOverrideKey === `${student.id}-${game.id}`;

                    return (
                      <button
                        key={game.id}
                        type="button"
                        disabled={busy || isResettingOverride}
                        onClick={async () => {
                          setOverrideNotice(null);
                          const ok = await onToggleStudentGame(student, game.id);
                          if (ok) {
                            setOverrideNotice(
                              `Đã lưu: ${effectiveOpen ? 'Khóa' : 'Mở khóa'} Trò ${game.orderIndex} cho ${student.full_name}.`
                            );
                          }
                        }}
                        data-testid={`student-override-toggle-${game.id}`}
                        aria-pressed={effectiveOpen}
                        className={`p-3 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-60 flex flex-col justify-between gap-2 ${
                          effectiveOpen
                            ? 'bg-emerald-50/90 border-emerald-400 hover:bg-emerald-100/80'
                            : 'bg-slate-50 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display font-extrabold text-sm text-[#3B2314]">
                            Trò {game.orderIndex}
                          </span>
                          {busy ? (
                            <Loader2 className="w-4 h-4 animate-spin text-[#7C4D27]" />
                          ) : effectiveOpen ? (
                            <Unlock className="w-4 h-4 text-emerald-700" />
                          ) : (
                            <Lock className="w-4 h-4 text-slate-500" />
                          )}
                        </div>
                        <div>
                          <div className="text-xs font-bold text-[#5C3A21] truncate">
                            {game.title}
                          </div>
                          <div
                            className={`text-[11px] font-extrabold mt-0.5 ${
                              effectiveOpen ? 'text-emerald-700' : 'text-slate-600'
                            }`}
                          >
                            {effectiveOpen ? 'Đang mở khóa' : 'Đang khóa'}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : activeTab === 'chat' ? (
            /* TAB 2: AI CHAT LOGS */
            <div className="space-y-4">
              {/* 5 Quick Filter Buttons */}
              <div
                role="group"
                aria-label="Lọc nhật ký chat theo nhãn AI"
                className="flex flex-wrap items-center gap-1.5"
              >
                {filterButtons.map((btn) => {
                  const active = chatFilter === btn.key;
                  return (
                    <button
                      key={btn.key}
                      type="button"
                      onClick={() => setChatFilter(btn.key)}
                      data-testid={`chat-filter-${btn.key}`}
                      className={`h-8 px-3 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                        active
                          ? btn.isAlert
                            ? 'bg-rose-700 border-rose-700 text-white'
                            : 'bg-[#3B2314] border-[#3B2314] text-amber-50'
                          : btn.isAlert && btn.count > 0
                          ? 'bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100'
                          : 'bg-white border-[#DFCCB4] text-[#5C3A21] hover:bg-amber-50'
                      }`}
                    >
                      {btn.label} ({btn.count})
                    </button>
                  );
                })}
              </div>

              {/* Conversation Timeline */}
              {analytics.chatLogs.length === 0 ? (
                <div className="py-12 text-center rounded-xl border border-dashed border-[#DFCCB4] bg-[#FBF7F0]/60">
                  <MessageSquare className="w-7 h-7 mx-auto text-[#B08A64] mb-2" />
                  <p className="text-sm font-bold text-[#6B4423]">
                    Học sinh này chưa có lượt trò chuyện nào với Rô-bốt AI.
                  </p>
                </div>
              ) : filteredChats.length === 0 ? (
                <div className="py-10 text-center rounded-xl border border-dashed border-[#DFCCB4] bg-[#FBF7F0]/60">
                  <p className="text-sm font-bold text-[#6B4423]">
                    Không có tin nhắn nào thuộc nhóm lọc này.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5" data-testid="student-chat-log-list">
                  {filteredChats.map((item) => {
                    const isRobot = item.sender === 'robot';
                    const catStyle = isRobot ? getCategoryStyle(item.category) : null;
                    const alertFlag = isRobot && isAlertCategory(item.category);
                    const formattedTime = formatLogTimestamp(item.createdAt);

                    return (
                      <div
                        key={item.id}
                        data-testid={`chat-log-item-${item.sender}-${item.category ?? 'NONE'}`}
                        className={`rounded-xl border p-3.5 ${
                          isRobot
                            ? catStyle?.container ?? 'bg-[#FFFDF7] border-[#E5D5C0]'
                            : 'bg-white border-[#E5D5C0]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-1.5">
                          <div className="flex items-center gap-2 font-bold">
                            {isRobot ? (
                              <span className="inline-flex items-center gap-1 text-[#3B2314]">
                                <Bot className="w-3.5 h-3.5 text-amber-700" />
                                Rô-bốt AI
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[#5C3A21]">
                                <User className="w-3.5 h-3.5 text-[#8B5A2B]" />
                                {student.full_name}
                              </span>
                            )}
                            <span className="text-[#A07A55]" aria-hidden="true">·</span>
                            <span className="font-mono font-bold text-[#6B4423]">
                              Đơn {item.orderId}
                            </span>
                            {isRobot && item.category && (
                              <>
                                <span className="text-[#A07A55]" aria-hidden="true">·</span>
                                <span
                                  className={`inline-flex items-center gap-1 ${
                                    catStyle?.labelClass ?? 'text-[#5C3A21]'
                                  }`}
                                >
                                  {alertFlag && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                                  {AI_CATEGORY_LABELS[item.category]} ({item.category})
                                </span>
                              </>
                            )}
                          </div>

                          {formattedTime && (
                            <span className="font-mono text-[11px] font-semibold text-[#8B5A2B] tabular-nums">
                              {formattedTime}
                            </span>
                          )}
                        </div>

                        <p className="text-sm leading-relaxed text-[#2C1A0E] whitespace-pre-wrap">
                          {item.message}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* TAB 3: ENTRY DIAGNOSTIC TEST (LAYER 1 TELEMETRY + LAYER 2 AI REPORT) */
            <div className="space-y-5" data-testid="student-diagnostic-tab-panel">
              {!diagnosticRecord ? (
                <div className="py-12 text-center rounded-xl border border-dashed border-[#DFCCB4] bg-[#FBF7F0]/60 px-4">
                  <Compass className="w-8 h-8 mx-auto text-[#B08A64] mb-2" />
                  <p className="text-sm font-bold text-[#6B4423]">
                    Học sinh này chưa hoàn thành bài Thử thách Khởi hành Đảo Tỉ Lệ.
                  </p>
                  <p className="text-xs font-semibold text-[#8B5A2B] mt-1">
                    Khi học sinh đăng nhập và làm xong 12 câu, báo cáo AI Tầng 2 và thẻ AS Learning sẽ xuất hiện ngay tại đây.
                  </p>
                </div>
              ) : (
                <>
                  {/* Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div>
                      <h3 className="font-display font-extrabold text-base text-[#3B2314]">
                        {diagnosticRecord.topic || 'Chẩn đoán phân số đầu vào'}
                      </h3>
                      <p className="text-xs font-semibold text-[#7C4D27]">
                        12 câu hỏi chính · {diagnosticRecord.verification_results.length} câu xác thực nhanh
                        {diagnosticRecord.ai_report?.model_used
                          ? ` · Mô hình: ${diagnosticRecord.ai_report.model_used}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={generatingAi}
                        onClick={() => void handleRunAiReport()}
                        data-testid="teacher-generate-ai-report-btn"
                        className="h-9 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-[#3B2314] border border-[#8D5524] font-display font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        {generatingAi ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {diagnosticRecord.ai_report
                            ? 'Phân tích lại AI'
                            : 'Chạy phân tích AI Tầng 2'}
                        </span>
                      </button>

                      {diagnosticRecord.ai_report && (
                        <button
                          type="button"
                          disabled={applyingRouting}
                          onClick={() => void handleApplyRouting()}
                          data-testid="teacher-apply-ai-routing-btn"
                          className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-display font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          {applyingRouting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>Áp dụng gợi ý lộ trình &amp; mở khóa</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {diagNotice && (
                    <div
                      role={diagNotice.type === 'error' ? 'alert' : 'status'}
                      className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                        diagNotice.type === 'error'
                          ? 'bg-rose-50 border-rose-300 text-rose-800'
                          : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                      }`}
                    >
                      {diagNotice.text}
                    </div>
                  )}

                  {/* 5-Status Summary */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {TELEMETRY_STATUS_ORDER.map((statusKey) => {
                      const meta = TELEMETRY_STATUS_META[statusKey];
                      const count = diagnosticRecord.status_summary[statusKey] ?? 0;
                      return (
                        <div
                          key={statusKey}
                          className={`rounded-xl border p-2.5 ${meta.colorClass}`}
                        >
                          <div className="font-display font-extrabold text-xl tabular-nums leading-none">
                            {count}
                          </div>
                          <div className="font-display font-bold text-[11px] mt-1 leading-snug">
                            {meta.label}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Layer-2 AI Pedagogical Report */}
                  {diagnosticRecord.ai_report ? (
                    <div className="space-y-4">
                      <div
                        className={`rounded-2xl border p-4 ${
                          COMPETENCY_META[diagnosticRecord.ai_report.competency_level].cardClass
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-display font-extrabold text-base">
                            Mức {diagnosticRecord.ai_report.competency_level} ·{' '}
                            {diagnosticRecord.ai_report.competency_title}
                          </div>
                          <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-white/80 border border-current/20">
                            Trò 1 gợi ý:{' '}
                            {getStartLevelVietnameseLabel(
                              diagnosticRecord.ai_report.recommended_game1_start_level
                            )}
                          </span>
                        </div>
                        <p className="mt-2 text-sm font-semibold leading-relaxed">
                          {diagnosticRecord.ai_report.teacher_summary}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                          <h4 className="font-display font-extrabold text-xs text-emerald-900 mb-2">
                            Điểm mạnh
                          </h4>
                          <ul className="space-y-1 text-xs font-semibold text-emerald-900/90 list-disc pl-4">
                            {diagnosticRecord.ai_report.strengths.map((s, idx) => (
                              <li key={idx}>{s}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3.5">
                          <h4 className="font-display font-extrabold text-xs text-rose-900 mb-2">
                            Lỗ hổng / Nhầm lẫn cần lưu ý
                          </h4>
                          <ul className="space-y-1 text-xs font-semibold text-rose-900/90 list-disc pl-4">
                            {diagnosticRecord.ai_report.gaps.length > 0 ? (
                              diagnosticRecord.ai_report.gaps.map((g, idx) => (
                                <li key={idx}>{g}</li>
                              ))
                            ) : (
                              <li>Chưa ghi nhận lỗ hổng lớn.</li>
                            )}
                          </ul>
                        </div>
                        <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5">
                          <h4 className="font-display font-extrabold text-xs text-sky-900 mb-2">
                            Gợi ý kèm cặp trên lớp
                          </h4>
                          <ul className="space-y-1 text-xs font-semibold text-sky-900/90 list-disc pl-4">
                            {diagnosticRecord.ai_report.teacher_recommendations.map((r, idx) => (
                              <li key={idx}>{r}</li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      {/* Station Recommendations */}
                      <div>
                        <h4 className="font-display font-extrabold text-sm text-[#3B2314] mb-2">
                          Lộ trình gợi ý 4 trạm Đảo Tỉ Lệ
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                          {diagnosticRecord.ai_report.station_recommendations.map((st) => {
                            const gameMeta = ISLAND_GAMES.find((g) => g.id === st.game_id);
                            return (
                              <div
                                key={st.game_id}
                                className="rounded-xl border border-[#E5D5C0] bg-white p-3 text-xs flex flex-col gap-1"
                              >
                                <div className="flex items-center justify-between gap-1 font-display font-extrabold text-[#3B2314]">
                                  <span>{gameMeta?.title ?? st.game_id}</span>
                                  {st.unlock_recommended ? (
                                    <Unlock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                  ) : (
                                    <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  )}
                                </div>
                                <div className="font-bold text-amber-800">
                                  Ca {st.recommended_start_level} ·{' '}
                                  {st.unlock_recommended ? 'Nên mở' : 'Luyện thêm trước'}
                                </div>
                                <p className="text-[11px] text-[#6B4423] leading-snug">
                                  {st.reason}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* AS Learning Cards Preview */}
                      <div>
                        <h4 className="font-display font-extrabold text-sm text-[#3B2314] mb-2">
                          Thẻ bí kíp AS Learning đã gửi học sinh
                        </h4>
                        <AsLearningCards
                          cards={diagnosticRecord.ai_report.as_learning_cards}
                          interactive={false}
                          compact
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs font-bold text-amber-900">
                      Bài test Tầng 1 đã lưu nhưng chưa có báo cáo phân tích AI Tầng 2. Thầy/cô bấm nút &ldquo;Chạy phân tích AI Tầng 2&rdquo; ở trên để tạo báo cáo ngay nhé.
                    </div>
                  )}

                  {/* Layer-1 Detailed 12-Question Telemetry Table (Teacher Only — shows timing) */}
                  <div className="pt-2 border-t border-[#E5D5C0]">
                    <h4 className="font-display font-extrabold text-sm text-[#3B2314] mb-2">
                      Chi tiết telemetry 12 câu hỏi (chỉ giáo viên xem)
                    </h4>
                    <div className="overflow-x-auto rounded-xl border border-[#E5D5C0] bg-white">
                      <table className="w-full text-left border-collapse text-xs min-w-[680px]">
                        <thead>
                          <tr className="bg-[#FBF7F0] border-b border-[#E5D5C0] text-[#6B4423] font-bold">
                            <th className="py-2 px-3 whitespace-nowrap">Câu</th>
                            <th className="py-2 px-3">Kiến thức</th>
                            <th className="py-2 px-2 text-center whitespace-nowrap">Đáp án</th>
                            <th className="py-2 px-2 text-right whitespace-nowrap">Thời gian</th>
                            <th className="py-2 px-3 whitespace-nowrap">Nhãn cuối</th>
                            <th className="py-2 px-3">Lỗi ghi nhận</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F1E6D6]">
                          {diagnosticRecord.telemetry_labeled.map((item) => {
                            const statusMeta = TELEMETRY_STATUS_META[item.final_status];
                            return (
                              <tr key={item.question_id} className="hover:bg-[#FFFBF2]">
                                <td className="py-2 px-3 font-mono font-bold whitespace-nowrap">
                                  {item.question_id}
                                  <span className="ml-1 text-[10px] text-[#8B5A2B]">
                                    (M{item.cognitive_level})
                                  </span>
                                </td>
                                <td className="py-2 px-3 font-semibold text-[#3B2314]">
                                  {item.knowledge_unit}
                                </td>
                                <td className="py-2 px-2 text-center font-mono font-bold whitespace-nowrap">
                                  <span className={item.is_correct ? 'text-emerald-700' : 'text-rose-700'}>
                                    {item.selected_option}/{item.correct_option}
                                  </span>
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap text-[#5C3A21]">
                                  {item.student_time_sec}s
                                </td>
                                <td className="py-2 px-3 whitespace-nowrap">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded border text-[11px] font-bold ${statusMeta.colorClass}`}
                                  >
                                    {statusMeta.label}
                                  </span>
                                  {item.verified && (
                                    <span className="ml-1 text-[10px] font-bold text-sky-700">
                                      (Đã xác thực)
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 px-3 text-[11px] text-[#6B4423]">
                                  {item.detected_error ?? '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
