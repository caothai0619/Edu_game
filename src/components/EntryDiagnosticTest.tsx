import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  Check,
  Compass,
  Loader2,
  LogOut,
  Map as MapIcon,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DIAGNOSTIC_QUESTIONS,
  type DiagnosticQuestion,
  type OptionKey,
  type VerificationQuestion,
} from '../data/diagnosticQuestions';
import {
  applyVerificationResults,
  buildDiagnosticInsertPayload,
  buildRawResponse,
  buildVerificationResult,
  computeStatusSummary,
  labelMainResponses,
  selectVerificationQuestions,
  TELEMETRY_STATUS_META,
  TELEMETRY_STATUS_ORDER,
  type DiagnosticTestInsertPayload,
  type RawDiagnosticResponse,
  type TelemetryLabeledItem,
  type TelemetryStatusSummary,
  type VerificationResultItem,
} from '../lib/diagnosticEngine';
import {
  formatSupabaseError,
  type AssignedStartLevelMap,
  type StudentSession,
} from '../lib/islandLogic';
import {
  COMPETENCY_META,
  extractStartLevelsFromReport,
  getStartLevelVietnameseLabel,
  type DiagnosticAiReport,
} from '../lib/diagnosticReport';
import {
  applyDiagnosticRoutingToStudent,
  insertDiagnosticTestResult,
  requestAiDiagnosticReport,
  updateDiagnosticTestAiReport,
} from '../lib/supabaseService';
import { DiagnosticVisual, renderMathText } from './DiagnosticVisual';
import { AsLearningCards } from './AsLearningCards';

type TestPhase =
  | 'main'
  | 'verify_intro'
  | 'verify'
  | 'saving'
  | 'analyzing'
  | 'summary';

export interface EntryDiagnosticTestProps {
  student: StudentSession;
  onComplete: (updatedStartLevel?: AssignedStartLevelMap) => void;
  onLogout: () => void;
}

export function EntryDiagnosticTest({
  student,
  onComplete,
  onLogout,
}: EntryDiagnosticTestProps) {
  const [phase, setPhase] = useState<TestPhase>('main');
  const [mainIndex, setMainIndex] = useState(0);
  const [verifyIndex, setVerifyIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<OptionKey | null>(null);

  const [rawResponses, setRawResponses] = useState<RawDiagnosticResponse[]>([]);
  const [labeledMain, setLabeledMain] = useState<TelemetryLabeledItem[]>([]);
  const [verificationQueue, setVerificationQueue] = useState<VerificationQuestion[]>([]);
  const [verificationResults, setVerificationResults] = useState<VerificationResultItem[]>([]);

  const [summary, setSummary] = useState<TelemetryStatusSummary | null>(null);
  const [pendingPayload, setPendingPayload] = useState<DiagnosticTestInsertPayload | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedRecordId, setSavedRecordId] = useState<string | null>(null);
  const [aiReport, setAiReport] = useState<DiagnosticAiReport | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [routingAppliedStartLevel, setRoutingAppliedStartLevel] =
    useState<AssignedStartLevelMap | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Silent elapsed timer (NEVER displayed to the student)
  const questionStartMsRef = useRef<number>(Date.now());

  const currentMainQuestion: DiagnosticQuestion = DIAGNOSTIC_QUESTIONS[mainIndex] ?? DIAGNOSTIC_QUESTIONS[0];
  const currentVerifyQuestion: VerificationQuestion | null =
    verificationQueue[verifyIndex] ?? null;

  const activeQuestion: DiagnosticQuestion | null =
    phase === 'main'
      ? currentMainQuestion
      : phase === 'verify'
      ? currentVerifyQuestion
      : null;

  // Reset silent timer whenever active question changes
  useEffect(() => {
    if (phase === 'main' || phase === 'verify') {
      questionStartMsRef.current = Date.now();
      setSelectedOption(null);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        setIsSpeaking(false);
      }
    }
  }, [phase, mainIndex, verifyIndex]);

  // Cancel TTS cleanly on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleToggleSpeak = useCallback(() => {
    if (!activeQuestion) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const synth = window.speechSynthesis;
    if (isSpeaking) {
      synth.cancel();
      setIsSpeaking(false);
      return;
    }

    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(activeQuestion.tts_text || activeQuestion.prompt);
    utterance.lang = 'vi-VN';
    utterance.rate = 0.94;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    const voices = synth.getVoices();
    const viVoice = voices.find((v) => v.lang.toLowerCase().startsWith('vi'));
    if (viVoice) {
      utterance.voice = viVoice;
    }

    setIsSpeaking(true);
    synth.speak(utterance);
  }, [activeQuestion, isSpeaking]);

  const runLayer2Analysis = useCallback(
    async (recordId: string, payload: DiagnosticTestInsertPayload) => {
      setPhase('analyzing');
      setAiError(null);
      try {
        const report = await requestAiDiagnosticReport({
          studentName: student.fullName,
          topic: payload.topic,
          telemetryLabeled: payload.telemetry_labeled,
          verificationResults: payload.verification_results,
          statusSummary: payload.status_summary,
        });

        setAiReport(report);

        // Save Layer-2 AI report to Supabase diagnostic_tests row
        if (recordId && recordId !== 'saved') {
          await updateDiagnosticTestAiReport({
            diagnosticId: recordId,
            competencyLevel: report.competency_level,
            aiReport: report,
          }).catch((err) => {
            console.error('updateDiagnosticTestAiReport error:', err);
          });
        }

        // Automatically sync recommended starting levels per game (keeping teacher class/game locks intact)
        const startLevels = extractStartLevelsFromReport(report);
        try {
          const updatedStudent = await applyDiagnosticRoutingToStudent({
            studentId: student.studentId,
            currentStartLevel: student.assignedStartLevel,
            recommendedStartLevels: startLevels,
          });
          setRoutingAppliedStartLevel(updatedStudent.assigned_start_level);
        } catch (err) {
          console.error('applyDiagnosticRoutingToStudent error:', err);
          setRoutingAppliedStartLevel(startLevels);
        }

        setSummary(payload.status_summary);
        setPhase('summary');
      } catch (err) {
        setAiError(
          err instanceof Error && err.message
            ? err.message
            : 'Chưa thể phân tích AI Tầng 2 lúc này. Em vẫn có thể vào Bản đồ Đảo Tỉ Lệ ngay nhé!'
        );
        setSummary(payload.status_summary);
        setPhase('summary');
      }
    },
    [student.fullName, student.studentId, student.assignedStartLevel]
  );

  const persistDiagnosticPayload = useCallback(
    async (payload: DiagnosticTestInsertPayload) => {
      setPhase('saving');
      setSaveError(null);
      setAiError(null);
      setPendingPayload(payload);
      try {
        const inserted = await insertDiagnosticTestResult(payload);
        const recordId = inserted.id || 'saved';
        setSavedRecordId(recordId);
        setSummary(payload.status_summary);
        await runLayer2Analysis(recordId, payload);
      } catch (err) {
        setSaveError(
          formatSupabaseError(err, 'Chưa lưu được kết quả lên máy chủ. Em bấm thử lại nhé!')
        );
        setSummary(payload.status_summary);
        setPhase('summary');
      }
    },
    [runLayer2Analysis]
  );

  const handleConfirmAnswer = () => {
    if (!selectedOption || !activeQuestion) return;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    }

    const elapsedMs = Math.max(0, Date.now() - questionStartMsRef.current);

    if (phase === 'main') {
      const newRaw = buildRawResponse(currentMainQuestion, selectedOption, elapsedMs);
      const nextRawList = [...rawResponses, newRaw];
      setRawResponses(nextRawList);

      if (mainIndex < DIAGNOSTIC_QUESTIONS.length - 1) {
        setMainIndex((idx) => idx + 1);
        return;
      }

      // Finished all 12 main questions -> run Layer-1 Telemetry Engine
      const labeled = labelMainResponses(nextRawList, DIAGNOSTIC_QUESTIONS);
      const pickedVerification = selectVerificationQuestions(labeled);
      setLabeledMain(labeled);

      if (pickedVerification.length > 0) {
        setVerificationQueue(pickedVerification);
        setVerifyIndex(0);
        setVerificationResults([]);
        setPhase('verify_intro');
        return;
      }

      // No SUSPECTED_GUESS items -> save straight to Supabase
      const payload = buildDiagnosticInsertPayload({
        studentId: student.studentId,
        rawResponses: nextRawList,
        labeledItems: labeled,
        verificationResults: [],
      });
      void persistDiagnosticPayload(payload);
      return;
    }

    if (phase === 'verify' && currentVerifyQuestion) {
      const verifResult = buildVerificationResult(
        currentVerifyQuestion,
        selectedOption,
        elapsedMs
      );
      const nextVerifResults = [...verificationResults, verifResult];
      setVerificationResults(nextVerifResults);

      if (verifyIndex < verificationQueue.length - 1) {
        setVerifyIndex((idx) => idx + 1);
        return;
      }

      const payload = buildDiagnosticInsertPayload({
        studentId: student.studentId,
        rawResponses,
        labeledItems: labeledMain,
        verificationResults: nextVerifResults,
      });
      void persistDiagnosticPayload(payload);
    }
  };

  const progressTotal =
    phase === 'verify' ? verificationQueue.length : DIAGNOSTIC_QUESTIONS.length;
  const progressCurrent =
    phase === 'verify' ? verifyIndex + 1 : mainIndex + 1;
  const progressPct =
    progressTotal > 0 ? Math.min(100, Math.round((progressCurrent / progressTotal) * 100)) : 0;

  const finalSummaryCounts =
    summary ??
    computeStatusSummary(applyVerificationResults(labeledMain, verificationResults));

  const supportsTts = typeof window !== 'undefined' && 'speechSynthesis' in window;

  return (
    <div
      className="w-full min-h-[100dvh] h-[100dvh] overflow-y-auto flex flex-col bg-[#FBF7F0] text-[#3B2314]"
      data-testid="entry-diagnostic-test"
    >
      {/* Top Bar: Student name + clean progress counter (NO timer / NO seconds shown!) */}
      <header className="sticky top-0 z-20 shrink-0 bg-[#4A2C1A] border-b-[3px] border-[#2B1A12] text-amber-50 px-4 sm:px-6 py-2.5">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-400 border-2 border-[#2B1A12] flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5 text-[#3B2314]" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display font-extrabold text-sm sm:text-base text-amber-100 leading-tight truncate">
                Thử thách Khởi hành Đảo Tỉ Lệ
              </h1>
              <p className="text-xs font-bold text-amber-200/90 truncate">
                {student.fullName} · {student.className}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {(phase === 'main' || phase === 'verify') && (
              <div
                className="text-xs sm:text-sm font-display font-extrabold text-amber-300 whitespace-nowrap tabular-nums"
                data-testid="diagnostic-progress-text"
              >
                {phase === 'verify'
                  ? `Câu xác thực nhanh ${verifyIndex + 1} / ${verificationQueue.length}`
                  : `Câu ${mainIndex + 1} / ${DIAGNOSTIC_QUESTIONS.length}`}
              </div>
            )}

            <button
              type="button"
              onClick={onLogout}
              aria-label="Đăng xuất"
              className="h-8 px-2.5 rounded-lg bg-[#6B4423] hover:bg-[#7C502B] text-amber-100 border border-[#8D5524] text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Đăng xuất</span>
            </button>
          </div>
        </div>

        {(phase === 'main' || phase === 'verify') && (
          <div className="max-w-4xl mx-auto mt-2 h-2 rounded-full bg-[#2B1A12] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                phase === 'verify' ? 'bg-sky-400' : 'bg-amber-400'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-4 sm:py-6 flex flex-col justify-center">
        {/* PHASE: MAIN 12 QUESTIONS & VERIFICATION QUESTIONS */}
        {(phase === 'main' || phase === 'verify') && activeQuestion && (
          <div className="flex flex-col gap-4" data-testid={`diagnostic-question-${activeQuestion.question_id}`}>
            <section className="bg-white border-2 border-[#D8C3A5] rounded-3xl p-5 sm:p-6 shadow-[0_5px_0_rgba(92,58,33,0.12)] flex flex-col gap-4">
              {/* Quiet text context & TTS speaker button */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#8B5A2B]">
                  {phase === 'verify' ? 'Xác nhận siêu năng lực' : activeQuestion.knowledge_unit}
                </div>

                {supportsTts && (
                  <button
                    type="button"
                    onClick={handleToggleSpeak}
                    data-testid="diagnostic-tts-btn"
                    className={`tactile-btn h-9 px-3 rounded-xl border-2 text-xs sm:text-sm font-display font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                      isSpeaking
                        ? 'bg-amber-100 border-amber-500 text-amber-900'
                        : 'bg-[#FFFDF7] border-[#D6B28D] text-[#5C3A21] hover:bg-amber-50'
                    }`}
                  >
                    {isSpeaking ? (
                      <>
                        <VolumeX className="w-4 h-4 text-amber-700" />
                        <span>Dừng đọc</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-4 h-4 text-amber-700" />
                        <span>Nghe đọc đề</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* Question Prompt */}
              <h2
                className="font-display font-extrabold text-xl sm:text-2xl text-[#2C1A0E] leading-relaxed"
                data-testid="diagnostic-prompt"
              >
                {renderMathText(activeQuestion.prompt)}
              </h2>

              {/* Optional Crisp SVG Illustration */}
              {activeQuestion.visual && (
                <div className="rounded-2xl bg-[#FFFBF2] border border-[#EEDCC6] px-3 py-2">
                  <DiagnosticVisual visual={activeQuestion.visual} />
                </div>
              )}

              {/* 4 Large Touch-Friendly Answer Cards (A, B, C, D) */}
              <div
                className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1"
                role="radiogroup"
                aria-label="Chọn đáp án đúng"
              >
                {activeQuestion.options.map((option) => {
                  const isSelected = selectedOption === option.key;
                  return (
                    <button
                      key={option.key}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => setSelectedOption(option.key)}
                      data-testid={`diagnostic-option-${option.key}`}
                      className={`min-h-[58px] px-4 py-3 rounded-2xl border-2 text-left flex items-center gap-3.5 transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-amber-100 border-[#3B2314] shadow-[0_3px_0_#3B2314] -translate-y-0.5'
                          : 'bg-[#FFFDF7] border-[#D6B28D] hover:border-[#8D5524] hover:bg-amber-50/70'
                      }`}
                    >
                      <span
                        className={`w-9 h-9 rounded-xl font-display font-extrabold text-base flex items-center justify-center shrink-0 border-2 ${
                          isSelected
                            ? 'bg-[#3B2314] border-[#3B2314] text-amber-200'
                            : 'bg-white border-[#C49A74] text-[#5C3A21]'
                        }`}
                      >
                        {option.key}
                      </span>
                      <span className="font-display font-extrabold text-lg sm:text-xl text-[#2C1A0E] leading-snug">
                        {renderMathText(option.label)}
                      </span>
                      {isSelected && (
                        <Check className="w-5 h-5 text-emerald-700 ml-auto shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Action Footer */}
              <div className="pt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <p className="text-xs font-semibold text-[#8B5A2B]">
                  Chạm chọn 1 đáp án rồi bấm <strong>Chốt đáp án</strong> để qua câu tiếp theo.
                </p>

                <button
                  type="button"
                  disabled={!selectedOption}
                  onClick={handleConfirmAnswer}
                  data-testid="diagnostic-confirm-btn"
                  className="tactile-btn h-12 px-7 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed text-white border-2 border-emerald-900 shadow-[0_3px_0_#064E3B] font-display font-extrabold text-base sm:text-lg inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <span>Chốt đáp án</span>
                  <ArrowRight className="w-5 h-5" />
                </button>
              </div>
            </section>
          </div>
        )}

        {/* PHASE: STEP 3 VERIFICATION INTRO */}
        {phase === 'verify_intro' && (
          <section
            className="bg-white border-2 border-sky-400 rounded-3xl p-6 sm:p-8 shadow-[0_6px_0_rgba(14,165,233,0.18)] text-center max-w-xl mx-auto flex flex-col items-center gap-4"
            data-testid="diagnostic-verify-intro"
          >
            <div className="w-16 h-16 rounded-2xl bg-sky-100 border-2 border-sky-400 flex items-center justify-center">
              <Bot className="w-9 h-9 text-sky-700" />
            </div>
            <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#2C1A0E]">
              Kiểm chứng siêu tốc!
            </h2>
            <p className="text-base sm:text-lg font-bold text-[#5C3A21] leading-relaxed">
              &ldquo;Ồ, bạn trả lời nhanh như chớp! Thử thêm vài câu tương tự để Rô-bốt xác nhận siêu năng lực của bạn nhé!&rdquo;
            </p>
            <p className="text-sm font-semibold text-sky-800">
              Chỉ có <strong>{verificationQueue.length} câu xác thực nhanh</strong> thôi — cứ làm thật bình tĩnh nha!
            </p>
            <button
              type="button"
              onClick={() => setPhase('verify')}
              data-testid="start-verification-btn"
              className="tactile-btn mt-2 h-12 px-8 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white border-2 border-sky-900 shadow-[0_3px_0_#0C4A6E] font-display font-extrabold text-base sm:text-lg inline-flex items-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-5 h-5" />
              <span>Bắt đầu xác thực</span>
            </button>
          </section>
        )}

        {/* PHASE: SAVING / ANALYZING */}
        {(phase === 'saving' || phase === 'analyzing') && (
          <section
            className="bg-white border-2 border-[#D8C3A5] rounded-3xl p-8 text-center max-w-md mx-auto flex flex-col items-center gap-3 shadow-[0_6px_0_rgba(92,58,33,0.1)]"
            data-testid={phase === 'analyzing' ? 'diagnostic-analyzing-screen' : 'diagnostic-saving-screen'}
          >
            <div className="w-14 h-14 rounded-2xl bg-amber-100 border-2 border-amber-400 flex items-center justify-center">
              {phase === 'analyzing' ? (
                <Bot className="w-8 h-8 text-amber-700 animate-pulse" />
              ) : (
                <Loader2 className="w-8 h-8 text-amber-600 animate-spin" />
              )}
            </div>
            <h2 className="font-display font-extrabold text-xl text-[#3B2314]">
              {phase === 'analyzing'
                ? 'Rô-bốt AI đang chuẩn bị lộ trình riêng cho em...'
                : 'Đang lưu kết quả hành trình...'}
            </h2>
            <p className="text-sm font-semibold text-[#7C4D27] leading-relaxed">
              {phase === 'analyzing'
                ? 'Chờ một chút xíu thôi, Rô-bốt đang chọn các thẻ mẹo học tập thật hợp với em trên Đảo Tỉ Lệ!'
                : 'Rô-bốt đang ghi nhận bài làm của em lên Đảo Tỉ Lệ.'}
            </p>
          </section>
        )}

        {/* PHASE: SUMMARY SCREEN (LAYER 1 + LAYER 2 AI REPORT & AS LEARNING CARDS) */}
        {phase === 'summary' && (
          <section
            className="bg-white border-2 border-[#D8C3A5] rounded-3xl p-5 sm:p-7 shadow-[0_6px_0_rgba(92,58,33,0.12)] flex flex-col gap-5"
            data-testid="diagnostic-summary-screen"
          >
            <div className="text-center">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-100 border-2 border-amber-400 flex items-center justify-center mb-3">
                <Sparkles className="w-8 h-8 text-amber-600" />
              </div>
              <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#2C1A0E]">
                Hoàn thành Thử thách Khởi hành!
              </h2>
              <p className="text-sm sm:text-base font-semibold text-[#6B4423] mt-1">
                Cảm ơn <strong>{student.fullName}</strong> đã hoàn thành cả {DIAGNOSTIC_QUESTIONS.length} câu hỏi
                {verificationResults.length > 0
                  ? ` và ${verificationResults.length} câu xác thực nhanh.`
                  : '.'}
              </p>
            </div>

            {saveError && (
              <div
                role="alert"
                className="rounded-2xl bg-rose-50 border-2 border-rose-300 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-rose-800"
              >
                <div className="flex items-start gap-2 text-xs sm:text-sm font-bold">
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <span>{saveError}</span>
                </div>
                {pendingPayload && (
                  <button
                    type="button"
                    onClick={() => void persistDiagnosticPayload(pendingPayload)}
                    className="h-9 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-display font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Thử lưu lại</span>
                  </button>
                )}
              </div>
            )}

            {/* Layer-2 Competency Level Banner + Warm Greeting */}
            {aiReport && (
              <div
                data-testid="diagnostic-ai-banner"
                className={`rounded-2xl border-2 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4 ${
                  COMPETENCY_META[aiReport.competency_level].cardClass
                }`}
              >
                <div className="w-16 h-16 rounded-2xl bg-white/85 border-2 border-current/20 flex flex-col items-center justify-center shrink-0 mx-auto sm:mx-0">
                  <span className="text-[11px] font-extrabold opacity-75 leading-none">
                    MỨC
                  </span>
                  <span className="font-display font-extrabold text-3xl leading-none mt-0.5 tabular-nums">
                    {aiReport.competency_level}
                  </span>
                </div>
                <div className="min-w-0 flex-1 text-center sm:text-left">
                  <div className="font-display font-extrabold text-lg sm:text-xl leading-snug">
                    {aiReport.competency_title}
                  </div>
                  <p className="mt-1 text-sm font-semibold opacity-95 leading-relaxed">
                    {aiReport.student_greeting}
                  </p>
                  <p className="mt-2 text-xs font-extrabold opacity-85">
                    Lộ trình khởi đầu Trò 1 gợi ý:{' '}
                    <span className="underline underline-offset-2">
                      {getStartLevelVietnameseLabel(aiReport.recommended_game1_start_level)}
                    </span>
                  </p>
                </div>
              </div>
            )}

            {/* Non-blocking Layer-2 error notice with Retry button */}
            {aiError && !saveError && (
              <div
                role="alert"
                data-testid="diagnostic-ai-error"
                className="rounded-2xl bg-amber-50 border-2 border-amber-300 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-950"
              >
                <div className="flex items-start gap-2 text-xs sm:text-sm font-bold">
                  <Bot className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
                  <span>{aiError}</span>
                </div>
                {savedRecordId && pendingPayload && (
                  <button
                    type="button"
                    onClick={() => void runLayer2Analysis(savedRecordId, pendingPayload)}
                    data-testid="retry-ai-analysis-btn"
                    className="h-9 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-[#2C1A0E] font-display font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Phân tích lại</span>
                  </button>
                )}
              </div>
            )}

            {/* AS Learning Self-Reflection Cards */}
            {aiReport && aiReport.as_learning_cards.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                  <h3 className="font-display font-extrabold text-base sm:text-lg text-[#2C1A0E]">
                    Thẻ bí kíp dành riêng cho em (Tự đánh giá AS Learning)
                  </h3>
                </div>
                <AsLearningCards cards={aiReport.as_learning_cards} interactive />
              </div>
            )}

            {/* 5 Status Summary Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {TELEMETRY_STATUS_ORDER.map((statusKey) => {
                const meta = TELEMETRY_STATUS_META[statusKey];
                const count = finalSummaryCounts[statusKey] ?? 0;
                return (
                  <div
                    key={statusKey}
                    data-testid={`summary-status-${statusKey}`}
                    className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-1 ${meta.colorClass}`}
                  >
                    <div className="font-display font-extrabold text-3xl tabular-nums leading-none">
                      {count}
                    </div>
                    <div className="font-display font-extrabold text-xs sm:text-sm leading-snug mt-1">
                      {meta.label}
                    </div>
                    <div className="text-[11px] font-semibold opacity-80 leading-snug">
                      {meta.description}
                    </div>
                  </div>
                );
              })}
            </div>

            {savedRecordId && !saveError && (
              <p className="text-center text-xs font-bold text-emerald-700">
                {aiReport
                  ? 'Đã lưu kết quả chẩn đoán & lộ trình học tập cá nhân hóa lên hệ thống.'
                  : 'Đã lưu kết quả chẩn đoán Tầng 1 lên hệ thống.'}
              </p>
            )}

            <div className="pt-1 flex justify-center">
              <button
                type="button"
                onClick={() => onComplete(routingAppliedStartLevel ?? undefined)}
                data-testid="enter-island-map-btn"
                className="tactile-btn h-13 px-8 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white border-2 border-emerald-900 shadow-[0_4px_0_#064E3B] font-display font-extrabold text-lg inline-flex items-center gap-2 cursor-pointer"
              >
                <MapIcon className="w-5 h-5" />
                <span>Vào Bản Đồ Đảo Tỉ Lệ</span>
              </button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
