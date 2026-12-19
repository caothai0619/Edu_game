import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bot,
  Check,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  GraduationCap,
  Loader2,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  formatSupabaseError,
  ISLAND_GAMES,
  isValidClassCode,
  isValidPin,
  normalizeClassCode,
  toUnlockedGamesMap,
  type ClassRecord,
  type GameId,
  type StudentRecord,
} from '../lib/islandLogic';
import {
  applyDiagnosticRoutingToStudent,
  createStudentInClass,
  createTeacherClass,
  deleteStudentById,
  fetchClassDiagnosticTests,
  fetchClassGame1ChatLogs,
  fetchClassGame1Progress,
  fetchStudentsByClassId,
  fetchTeacherClasses,
  updateClassUnlockedGames,
  updateStudentStartLevel,
  updateStudentUnlockedOverride,
} from '../lib/supabaseService';
import {
  COMPETENCY_META,
  extractRecommendedUnlocksFromReport,
  extractStartLevelsFromReport,
  type DiagnosticAiReport,
  type DiagnosticTestRecord,
} from '../lib/diagnosticReport';
import {
  buildClassReportCsv,
  buildCsvFilename,
  buildNextStudentOverridePayload,
  computeClassAnalytics,
  START_LEVEL_OPTIONS,
  type Game1StartLevel,
} from '../lib/teacherAnalytics';
import type { AiChatLogRow, GameProgressRow } from '../game/game1SyncLogic';
import { StudentDetailModal } from './StudentDetailModal';

export interface TeacherDashboardProps {
  teacher: {
    id: string;
    email: string;
  };
  onLogout: () => void;
}

export function TeacherDashboard({ teacher, onLogout }: TeacherDashboardProps) {
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [classProgressRows, setClassProgressRows] = useState<GameProgressRow[]>([]);
  const [classChatRows, setClassChatRows] = useState<AiChatLogRow[]>([]);
  const [classDiagnosticsByStudent, setClassDiagnosticsByStudent] = useState<
    Record<string, DiagnosticTestRecord>
  >({});
  const [loadingClasses, setLoadingClasses] = useState(true);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);

  // Create Class form state
  const [newClassName, setNewClassName] = useState('');
  const [newClassCode, setNewClassCode] = useState('');
  const [creatingClass, setCreatingClass] = useState(false);

  // Create Student form state
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentPin, setNewStudentPin] = useState('');
  const [creatingStudent, setCreatingStudent] = useState(false);

  // Per-row interactive states
  const [revealedPins, setRevealedPins] = useState<Record<string, boolean>>({});
  const [savingStartLevelStudentId, setSavingStartLevelStudentId] = useState<string | null>(null);
  const [savingOverrideKey, setSavingOverrideKey] = useState<string | null>(null);

  // Refs for instant optimistic updates & serialized per-class Supabase writes (prevents stutter & rapid-click race conditions)
  const classesRef = useRef<ClassRecord[]>([]);
  classesRef.current = classes;
  const classSaveQueueRef = useRef<Map<string, Promise<void>>>(new Map());
  const classServerConfirmedRef = useRef<Map<string, Record<GameId, boolean>>>(new Map());
  const toastTimerRef = useRef<number | null>(null);

  const showSuccessToast = useCallback((message: string) => {
    setStatusError(null);
    setStatusSuccess(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setStatusSuccess(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Modals state
  const [detailStudentId, setDetailStudentId] = useState<string | null>(null);
  const [deleteTargetStudent, setDeleteTargetStudent] = useState<StudentRecord | null>(null);
  const [deletingStudent, setDeletingStudent] = useState(false);

  const selectedClass = classes.find((c) => c.id === selectedClassId) ?? null;

  const classAnalytics = useMemo(
    () => computeClassAnalytics(students, classProgressRows, classChatRows),
    [students, classProgressRows, classChatRows]
  );

  const detailStudent = detailStudentId
    ? students.find((s) => s.id === detailStudentId) ?? null
    : null;

  const loadClasses = useCallback(async () => {
    setLoadingClasses(true);
    setStatusError(null);
    try {
      const list = await fetchTeacherClasses(teacher.id);
      setClasses(list);
      for (const cls of list) {
        classServerConfirmedRef.current.set(cls.id, toUnlockedGamesMap(cls.unlocked_games));
      }
      setSelectedClassId((prev) => {
        if (prev && list.some((c) => c.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err) {
      setStatusError(formatSupabaseError(err, 'Chưa thể tải danh sách lớp học.'));
    } finally {
      setLoadingClasses(false);
    }
  }, [teacher.id]);

  const loadSelectedClassData = useCallback(async (classId: string) => {
    setLoadingStudents(true);
    setStatusError(null);
    try {
      const studentList = await fetchStudentsByClassId(classId);
      setStudents(studentList);

      const studentIds = studentList.map((s) => s.id);
      if (studentIds.length === 0) {
        setClassProgressRows([]);
        setClassChatRows([]);
        setClassDiagnosticsByStudent({});
        return;
      }

      const [progressRows, chatRows, diagnosticMap] = await Promise.all([
        fetchClassGame1Progress(studentIds),
        fetchClassGame1ChatLogs(studentIds),
        fetchClassDiagnosticTests(studentIds),
      ]);
      setClassProgressRows(progressRows);
      setClassChatRows(chatRows);
      setClassDiagnosticsByStudent(diagnosticMap);
    } catch (err) {
      setStatusError(
        formatSupabaseError(err, 'Chưa thể tải dữ liệu học sinh và báo cáo thực nghiệm.')
      );
    } finally {
      setLoadingStudents(false);
    }
  }, []);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  useEffect(() => {
    if (selectedClassId) {
      loadSelectedClassData(selectedClassId);
    } else {
      setStudents([]);
      setClassProgressRows([]);
      setClassChatRows([]);
      setClassDiagnosticsByStudent({});
    }
  }, [selectedClassId, loadSelectedClassData]);

  const handleRefreshAll = async () => {
    await loadClasses();
    if (selectedClassId) {
      await loadSelectedClassData(selectedClassId);
    }
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusError(null);
    setStatusSuccess(null);

    const cleanName = newClassName.trim();
    const cleanCode = normalizeClassCode(newClassCode);

    if (!cleanName) {
      setStatusError('Vui lòng nhập Tên lớp (ví dụ: Lớp 4A1).');
      return;
    }
    if (!isValidClassCode(cleanCode)) {
      setStatusError('Mã lớp cần từ 2–20 ký tự chữ hoặc số, không dấu (ví dụ: 4A1).');
      return;
    }

    setCreatingClass(true);
    try {
      const created = await createTeacherClass({
        className: cleanName,
        classCode: cleanCode,
        teacherId: teacher.id,
      });
      setClasses((prev) => [created, ...prev]);
      classServerConfirmedRef.current.set(created.id, toUnlockedGamesMap(created.unlocked_games));
      setSelectedClassId(created.id);
      setNewClassName('');
      setNewClassCode('');
      showSuccessToast(`Đã tạo lớp "${created.class_name}" với mã ${created.class_code}.`);
    } catch (err) {
      setStatusError(formatSupabaseError(err, 'Không thể tạo lớp mới.'));
    } finally {
      setCreatingClass(false);
    }
  };

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClass) return;
    setStatusError(null);
    setStatusSuccess(null);

    const cleanName = newStudentName.trim();
    const cleanPin = newStudentPin.trim();

    if (!cleanName) {
      setStatusError('Vui lòng nhập Họ và tên học sinh.');
      return;
    }
    if (!isValidPin(cleanPin)) {
      setStatusError('Mã PIN của học sinh phải gồm đúng 4 chữ số (ví dụ: 1234).');
      return;
    }

    setCreatingStudent(true);
    try {
      const created = await createStudentInClass({
        classId: selectedClass.id,
        fullName: cleanName,
        pinCode: cleanPin,
      });
      setStudents((prev) =>
        [...prev, created].sort((a, b) => a.full_name.localeCompare(b.full_name, 'vi'))
      );
      setNewStudentName('');
      setNewStudentPin('');
      showSuccessToast(`Đã thêm học sinh "${created.full_name}" vào ${selectedClass.class_name}.`);
    } catch (err) {
      setStatusError(formatSupabaseError(err, 'Không thể thêm học sinh mới.'));
    } finally {
      setCreatingStudent(false);
    }
  };

  const handleToggleClassGame = (cls: ClassRecord, gameId: GameId) => {
    setStatusError(null);

    // Read the latest optimistic class record so rapid consecutive clicks never lose previous toggles
    const latestClass = classesRef.current.find((item) => item.id === cls.id) ?? cls;
    const prevMap = toUnlockedGamesMap(latestClass.unlocked_games);
    if (!classServerConfirmedRef.current.has(cls.id)) {
      classServerConfirmedRef.current.set(cls.id, { ...prevMap });
    }

    const nextMap: Record<GameId, boolean> = {
      ...prevMap,
      [gameId]: !prevMap[gameId],
    };

    // 1. Instant optimistic UI update (0ms latency, zero freeze)
    const nextClasses = classesRef.current.map((item) =>
      item.id === cls.id ? { ...item, unlocked_games: nextMap } : item
    );
    classesRef.current = nextClasses;
    setClasses(nextClasses);

    const gameMeta = ISLAND_GAMES.find((g) => g.id === gameId);
    const actionLabel = nextMap[gameId] ? 'Mở khóa' : 'Khóa';

    // 2. Serialize Supabase writes per class so rapid toggles persist in exact order without clobbering
    const prevQueue = classSaveQueueRef.current.get(cls.id) ?? Promise.resolve();
    const nextQueue = prevQueue.then(async () => {
      try {
        const updated = await updateClassUnlockedGames(cls.id, nextMap);
        classServerConfirmedRef.current.set(cls.id, toUnlockedGamesMap(updated.unlocked_games));
        showSuccessToast(
          `Đã lưu: ${actionLabel} Trò ${gameMeta?.orderIndex ?? ''} (${gameMeta?.title ?? gameId}) cho ${cls.class_name}.`
        );
      } catch (err) {
        const fallbackMap = classServerConfirmedRef.current.get(cls.id) ?? prevMap;
        setClasses((prev) =>
          prev.map((item) =>
            item.id === cls.id ? { ...item, unlocked_games: fallbackMap } : item
          )
        );
        setStatusError(
          formatSupabaseError(err, 'Chưa cập nhật được trạng thái mở khóa trò chơi của lớp.')
        );
      }
    });

    classSaveQueueRef.current.set(cls.id, nextQueue);
  };

  const handleChangeStartLevel = async (student: StudentRecord, nextLevel: Game1StartLevel) => {
    const prevLevel = student.assigned_start_level;
    setSavingStartLevelStudentId(student.id);
    setStatusError(null);

    // Optimistic UI update so dropdown reflects choice immediately
    setStudents((prev) =>
      prev.map((item) =>
        item.id === student.id
          ? { ...item, assigned_start_level: { ...item.assigned_start_level, game1: nextLevel } }
          : item
      )
    );

    try {
      const updated = await updateStudentStartLevel(student.id, prevLevel, nextLevel);
      setStudents((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      const levelOption = START_LEVEL_OPTIONS.find((opt) => opt.value === nextLevel);
      showSuccessToast(
        `Đã cập nhật lộ trình Trò 1 cho "${student.full_name}": ${levelOption?.label ?? `Ca ${nextLevel}`}.`
      );
    } catch (err) {
      setStudents((prev) =>
        prev.map((item) =>
          item.id === student.id ? { ...item, assigned_start_level: prevLevel } : item
        )
      );
      setStatusError(
        formatSupabaseError(err, 'Chưa lưu được lộ trình bắt đầu Trò 1 của học sinh.')
      );
    } finally {
      setSavingStartLevelStudentId(null);
    }
  };

  const handleToggleStudentGameOverride = async (
    student: StudentRecord,
    gameId: GameId
  ): Promise<boolean> => {
    if (!selectedClass) return false;
    const prevOverride = student.unlocked_games_override;
    const nextOverride = buildNextStudentOverridePayload(
      prevOverride,
      selectedClass.unlocked_games,
      gameId
    );
    const key = `${student.id}-${gameId}`;
    setSavingOverrideKey(key);
    setStatusError(null);

    // Optimistic update for instant toggle feel inside modal
    setStudents((prev) =>
      prev.map((item) =>
        item.id === student.id ? { ...item, unlocked_games_override: nextOverride } : item
      )
    );

    try {
      const updated = await updateStudentUnlockedOverride(student.id, nextOverride);
      setStudents((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      const gameMeta = ISLAND_GAMES.find((g) => g.id === gameId);
      showSuccessToast(
        `Đã cập nhật quyền riêng cho "${student.full_name}": ${
          nextOverride[gameId] ? 'Mở khóa' : 'Khóa'
        } Trò ${gameMeta?.orderIndex ?? ''}.`
      );
      return true;
    } catch (err) {
      setStudents((prev) =>
        prev.map((item) =>
          item.id === student.id ? { ...item, unlocked_games_override: prevOverride } : item
        )
      );
      setStatusError(
        formatSupabaseError(err, 'Chưa cập nhật được quyền mở khóa riêng của học sinh.')
      );
      return false;
    } finally {
      setSavingOverrideKey(null);
    }
  };

  const handleResetStudentOverride = async (student: StudentRecord): Promise<boolean> => {
    const prevOverride = student.unlocked_games_override;
    setSavingOverrideKey(`${student.id}-reset`);
    setStatusError(null);

    setStudents((prev) =>
      prev.map((item) =>
        item.id === student.id ? { ...item, unlocked_games_override: null } : item
      )
    );

    try {
      const updated = await updateStudentUnlockedOverride(student.id, null);
      setStudents((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      showSuccessToast(
        `Đã đặt lại quyền trò chơi của "${student.full_name}" về mặc định theo lớp.`
      );
      return true;
    } catch (err) {
      setStudents((prev) =>
        prev.map((item) =>
          item.id === student.id ? { ...item, unlocked_games_override: prevOverride } : item
        )
      );
      setStatusError(
        formatSupabaseError(err, 'Chưa thể đặt lại quyền mặc định theo lớp cho học sinh.')
      );
      return false;
    } finally {
      setSavingOverrideKey(null);
    }
  };

  const handleDiagnosticUpdated = useCallback((updated: DiagnosticTestRecord) => {
    setClassDiagnosticsByStudent((prev) => ({
      ...prev,
      [updated.student_id]: updated,
    }));
  }, []);

  const handleApplyDiagnosticRouting = useCallback(
    async (student: StudentRecord, report: DiagnosticAiReport): Promise<boolean> => {
      setStatusError(null);
      try {
        const updated = await applyDiagnosticRoutingToStudent({
          studentId: student.id,
          currentStartLevel: student.assigned_start_level,
          recommendedStartLevels: extractStartLevelsFromReport(report),
          recommendedUnlocks: extractRecommendedUnlocksFromReport(report),
        });
        setStudents((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        showSuccessToast(
          `Đã áp dụng gợi ý lộ trình & mở khóa AI cho "${student.full_name}".`
        );
        return true;
      } catch (err) {
        setStatusError(
          formatSupabaseError(err, 'Chưa thể áp dụng lộ trình gợi ý từ AI cho học sinh.')
        );
        return false;
      }
    },
    [showSuccessToast]
  );

  const handleConfirmDeleteStudent = async () => {
    if (!deleteTargetStudent) return;
    setDeletingStudent(true);
    setStatusError(null);
    const target = deleteTargetStudent;
    try {
      await deleteStudentById(target.id);
      setStudents((prev) => prev.filter((item) => item.id !== target.id));
      setClassProgressRows((prev) => prev.filter((row) => row.student_id !== target.id));
      setClassChatRows((prev) => prev.filter((row) => row.student_id !== target.id));
      if (detailStudentId === target.id) {
        setDetailStudentId(null);
      }
      setDeleteTargetStudent(null);
      showSuccessToast(`Đã xóa tài khoản học sinh "${target.full_name}".`);
    } catch (err) {
      setStatusError(formatSupabaseError(err, 'Chưa thể xóa tài khoản học sinh này.'));
    } finally {
      setDeletingStudent(false);
    }
  };

  const handleExportCsv = () => {
    if (!selectedClass || students.length === 0) return;
    const csvContent = buildClassReportCsv(selectedClass, students, classAnalytics);
    const filename = buildCsvFilename(selectedClass.class_code);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showSuccessToast(`Đã xuất file báo cáo "${filename}" (chuẩn UTF-8 Excel).`);
  };

  return (
    <div
      className="w-full h-screen overflow-y-auto flex flex-col bg-[#FBF7F0] text-[#3B2314] select-text"
      data-testid="teacher-dashboard"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-20 shrink-0 flex items-center justify-between gap-4 px-4 sm:px-6 h-15 bg-[#3B2314] border-b-2 border-[#23140B] text-amber-50">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-400 text-[#3B2314] flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-base sm:text-lg leading-tight truncate">
              Bảng điều khiển Giáo viên
            </h1>
            <p className="text-xs font-semibold text-amber-200/85 truncate">{teacher.email}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={loadingClasses || loadingStudents}
            className="tactile-btn h-9 px-3 rounded-xl bg-[#5C3A21] hover:bg-[#6E472A] text-amber-100 border border-[#8D5524] font-display font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loadingClasses || loadingStudents ? 'animate-spin' : ''}`}
            />
            <span className="hidden sm:inline">Làm mới</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            data-testid="teacher-logout-btn"
            className="tactile-btn h-9 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#3B2314] font-display font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </header>

      {/* Floating Status Toast (zero layout shift on clicks) */}
      {(statusError || statusSuccess) && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md w-[calc(100vw-2rem)] pointer-events-none flex flex-col gap-2">
          {statusError && (
            <div
              role="alert"
              className="pointer-events-auto rounded-xl bg-rose-50 border border-rose-300 shadow-lg px-4 py-3 text-xs sm:text-sm font-bold text-rose-800 flex items-start justify-between gap-2.5"
            >
              <span>{statusError}</span>
              <button
                type="button"
                onClick={() => setStatusError(null)}
                aria-label="Đóng thông báo lỗi"
                className="p-0.5 rounded hover:bg-rose-200/70 text-rose-700 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {statusSuccess && (
            <div
              role="status"
              data-testid="teacher-status-success"
              className="pointer-events-auto rounded-xl bg-emerald-50 border border-emerald-300 shadow-lg px-4 py-3 text-xs sm:text-sm font-bold text-emerald-800 flex items-center justify-between gap-2.5"
            >
              <div className="inline-flex items-center gap-2 min-w-0">
                <Check className="w-4 h-4 shrink-0 text-emerald-600" />
                <span className="leading-snug">{statusSuccess}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusSuccess(null)}
                aria-label="Đóng thông báo"
                className="p-0.5 rounded hover:bg-emerald-200/70 text-emerald-700 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main 2-Column Workspace */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-4 pb-12 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Create & Manage Classes */}
        <section className="lg:col-span-4 xl:col-span-3 flex flex-col gap-4">
          {/* Create Class Card */}
          <form
            onSubmit={handleCreateClass}
            className="bg-white border border-[#E2D2BC] rounded-2xl p-4 shadow-sm flex flex-col gap-3"
            data-testid="create-class-form"
          >
            <h2 className="font-display font-extrabold text-base text-[#3B2314]">
              Tạo lớp học mới
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
              <div className="sm:col-span-3">
                <label
                  htmlFor="new-class-name"
                  className="block text-xs font-bold text-[#6B4423] mb-1"
                >
                  Tên lớp
                </label>
                <input
                  id="new-class-name"
                  type="text"
                  value={newClassName}
                  onChange={(e) => setNewClassName(e.target.value)}
                  maxLength={60}
                  placeholder="Ví dụ: Lớp 4A1"
                  data-testid="new-class-name-input"
                  className="w-full h-10 px-3 rounded-xl bg-[#FFFDF7] border border-[#D6B28D] font-sans font-bold text-sm text-[#3B2314] focus:outline-none focus:ring-2 focus:ring-amber-300"
                />
              </div>
              <div className="sm:col-span-2">
                <label
                  htmlFor="new-class-code"
                  className="block text-xs font-bold text-[#6B4423] mb-1"
                >
                  Mã lớp
                </label>
                <input
                  id="new-class-code"
                  type="text"
                  value={newClassCode}
                  onChange={(e) => setNewClassCode(e.target.value.toUpperCase())}
                  maxLength={20}
                  placeholder="4A1"
                  data-testid="new-class-code-input"
                  className="w-full h-10 px-3 rounded-xl bg-[#FFFDF7] border border-[#D6B28D] font-mono font-bold text-sm text-[#3B2314] uppercase focus:outline-none focus:ring-2 focus:ring-amber-300"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={creatingClass}
              data-testid="create-class-btn"
              className="tactile-btn h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-display font-extrabold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {creatingClass ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              <span>Tạo lớp học</span>
            </button>
          </form>

          {/* Classes List */}
          <div className="bg-white border border-[#E2D2BC] rounded-2xl p-4 shadow-sm flex flex-col">
            <div className="mb-3">
              <h2 className="font-display font-extrabold text-base text-[#3B2314]">
                Danh sách lớp ({classes.length})
              </h2>
              <p className="text-xs font-semibold text-[#8B5A2B] mt-0.5">
                Chọn lớp để xem thống kê hoặc bấm nút để khóa / mở trò chơi
              </p>
            </div>

            {loadingClasses ? (
              <div className="py-10 flex items-center justify-center text-[#7C4D27] gap-2 text-sm font-bold">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Đang tải lớp học...</span>
              </div>
            ) : classes.length === 0 ? (
              <div className="py-10 text-center text-sm font-semibold text-[#8B5A2B]">
                Chưa có lớp học nào. Thầy/cô hãy tạo lớp đầu tiên ở phía trên.
              </div>
            ) : (
              <div className="space-y-2.5">
                {classes.map((cls) => {
                  const isSelected = cls.id === selectedClassId;
                  const unlockedMap = toUnlockedGamesMap(cls.unlocked_games);

                  return (
                    <div
                      key={cls.id}
                      data-testid={`class-card-${cls.class_code}`}
                      className={`rounded-xl border p-3 transition-colors ${
                        isSelected
                          ? 'bg-amber-50/90 border-amber-500'
                          : 'bg-[#FFFDF7] border-[#E8D9C5] hover:border-[#C49A74]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedClassId(cls.id)}
                        className="w-full text-left flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="font-display font-extrabold text-base text-[#3B2314] truncate">
                          {cls.class_name}
                        </span>
                        <span className="font-mono text-xs font-bold text-[#7C4D27] shrink-0">
                          Mã: {cls.class_code}
                        </span>
                      </button>

                      {/* Quick Unlock Toggles for Games 1-4 (Instant Optimistic Toggle) */}
                      <div className="mt-2.5 pt-2 border-t border-[#EEDCC6] grid grid-cols-2 gap-1.5">
                        {ISLAND_GAMES.map((game) => {
                          const open = unlockedMap[game.id];
                          return (
                            <button
                              key={game.id}
                              type="button"
                              onClick={() => handleToggleClassGame(cls, game.id)}
                              aria-pressed={open}
                              aria-label={`${open ? 'Khóa' : 'Mở khóa'} Trò ${game.orderIndex} cho lớp ${cls.class_name}`}
                              data-testid={`class-toggle-${cls.class_code}-${game.id}`}
                              title={`Bật/tắt mở khóa ${game.title}`}
                              className={`h-8 px-2.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 border cursor-pointer transition-colors active:scale-95 whitespace-nowrap ${
                                open
                                  ? 'bg-emerald-50 border-emerald-400 text-emerald-800 hover:bg-emerald-100'
                                  : 'bg-slate-100 border-slate-300 text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              {open ? (
                                <Unlock className="w-3.5 h-3.5" />
                              ) : (
                                <Lock className="w-3.5 h-3.5" />
                              )}
                              <span>Trò {game.orderIndex}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: Summary KPIs + Add Student + Student Analytics Table */}
        <section className="lg:col-span-8 xl:col-span-9 flex flex-col gap-4 min-w-0">
          {/* 4 Pedagogical Research Summary KPI Cards */}
          <div
            className="grid grid-cols-2 xl:grid-cols-4 gap-3"
            data-testid="class-summary-cards"
          >
            <div className="bg-white border border-[#E2D2BC] rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-bold text-[#7C4D27]">
                <span>Tổng số học sinh</span>
                <Users className="w-4 h-4 text-[#8B5A2B]" />
              </div>
              <div
                className="mt-2 font-display font-extrabold text-2xl text-[#3B2314] tabular-nums"
                data-testid="kpi-total-students"
              >
                {classAnalytics.totalStudents}
              </div>
              <div className="mt-0.5 text-xs font-semibold text-[#8B5A2B] truncate">
                {selectedClass ? `${selectedClass.class_name} · ${selectedClass.class_code}` : 'Chưa chọn lớp'}
              </div>
            </div>

            <div className="bg-white border border-[#E2D2BC] rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-bold text-[#7C4D27]">
                <span>Trung bình số sao</span>
                <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
              </div>
              <div
                className="mt-2 font-display font-extrabold text-2xl text-amber-700 tabular-nums"
                data-testid="kpi-average-stars"
              >
                {classAnalytics.averageStars}
              </div>
              <div className="mt-0.5 text-xs font-semibold text-[#8B5A2B]">
                sao / học sinh
              </div>
            </div>

            <div className="bg-white border border-[#E2D2BC] rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-bold text-[#7C4D27]">
                <span>Tỉ lệ hoàn thành Trò 1</span>
                <BarChart3 className="w-4 h-4 text-emerald-600" />
              </div>
              <div
                className="mt-2 font-display font-extrabold text-2xl text-emerald-700 tabular-nums"
                data-testid="kpi-completion-rate"
              >
                {classAnalytics.game1CompletionRatePercent}%
              </div>
              <div className="mt-0.5 text-xs font-semibold text-[#8B5A2B] tabular-nums">
                {classAnalytics.totalCompletedOrders}/{classAnalytics.totalPossibleOrders} đơn hoàn thành
              </div>
            </div>

            <div
              className={`border rounded-2xl p-4 shadow-sm ${
                classAnalytics.totalAiAlerts > 0
                  ? 'bg-rose-50/70 border-rose-300'
                  : 'bg-white border-[#E2D2BC]'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-bold text-[#7C4D27]">
                <span>Cảnh báo giao tiếp / ngoài lề AI</span>
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 ${
                    classAnalytics.totalAiAlerts > 0 ? 'text-rose-600' : 'text-slate-400'
                  }`}
                />
              </div>
              <div
                className={`mt-2 font-display font-extrabold text-2xl tabular-nums ${
                  classAnalytics.totalAiAlerts > 0 ? 'text-rose-700' : 'text-[#3B2314]'
                }`}
                data-testid="kpi-ai-alerts"
              >
                {classAnalytics.totalAiAlerts}
              </div>
              <div className="mt-0.5 text-xs font-semibold text-[#8B5A2B]">
                lượt gắn nhãn GIAO_TIEP / NGOAI_LE
              </div>
            </div>
          </div>

          {/* Add Student Form */}
          <form
            onSubmit={handleCreateStudent}
            className="bg-white border border-[#E2D2BC] rounded-2xl p-4 shadow-sm flex flex-col gap-3"
            data-testid="create-student-form"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-extrabold text-base text-[#3B2314]">
                {selectedClass
                  ? `Thêm học sinh vào ${selectedClass.class_name}`
                  : 'Thêm học sinh mới'}
              </h2>
              {selectedClass && (
                <span className="font-mono text-xs font-bold text-[#7C4D27]">
                  Mã lớp {selectedClass.class_code}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-6">
                <label
                  htmlFor="new-student-name"
                  className="block text-xs font-bold text-[#6B4423] mb-1"
                >
                  Họ và tên học sinh
                </label>
                <input
                  id="new-student-name"
                  type="text"
                  disabled={!selectedClass}
                  value={newStudentName}
                  onChange={(e) => setNewStudentName(e.target.value)}
                  maxLength={80}
                  placeholder="Ví dụ: Nguyễn Minh An"
                  data-testid="new-student-name-input"
                  className="w-full h-10 px-3 rounded-xl bg-[#FFFDF7] border border-[#D6B28D] font-sans font-bold text-sm text-[#3B2314] disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-amber-300"
                />
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="new-student-pin"
                  className="block text-xs font-bold text-[#6B4423] mb-1"
                >
                  Mã PIN 4 số
                </label>
                <input
                  id="new-student-pin"
                  type="text"
                  inputMode="numeric"
                  disabled={!selectedClass}
                  value={newStudentPin}
                  onChange={(e) => setNewStudentPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  maxLength={4}
                  placeholder="1234"
                  data-testid="new-student-pin-input"
                  className="w-full h-10 px-2.5 rounded-xl bg-[#FFFDF7] border border-[#D6B28D] font-mono font-bold text-sm text-center text-[#3B2314] disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-amber-300"
                />
              </div>

              <div className="sm:col-span-3 flex items-end">
                <button
                  type="submit"
                  disabled={!selectedClass || creatingStudent}
                  data-testid="create-student-btn"
                  className="tactile-btn w-full h-10 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-[#3B2314] border border-[#8D5524] font-display font-extrabold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {creatingStudent ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <UserPlus className="w-4 h-4" />
                  )}
                  <span>Thêm học sinh</span>
                </button>
              </div>
            </div>
          </form>

          {/* Students Analytics Table Card */}
          <div className="bg-white border border-[#E2D2BC] rounded-2xl p-4 shadow-sm flex flex-col min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#EEDCC6]">
              <div className="flex items-center gap-2 min-w-0">
                <Users className="w-4 h-4 text-[#7C4D27] shrink-0" />
                <h2 className="font-display font-extrabold text-base text-[#3B2314] truncate">
                  Danh sách học sinh ({students.length})
                </h2>
              </div>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={!selectedClass || students.length === 0}
                data-testid="export-csv-btn"
                className="tactile-btn h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-display font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Xuất Excel (.csv)</span>
                <Download className="w-3.5 h-3.5 opacity-90" />
              </button>
            </div>

            {!selectedClass ? (
              <div className="py-12 text-center text-sm font-semibold text-[#8B5A2B]">
                Chọn hoặc tạo một lớp học ở cột bên trái để xem danh sách học sinh và thống kê thực nghiệm.
              </div>
            ) : loadingStudents ? (
              <div className="py-12 flex items-center justify-center gap-2 text-sm font-bold text-[#7C4D27]">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Đang tải danh sách học sinh và tiến độ...</span>
              </div>
            ) : students.length === 0 ? (
              <div className="py-12 text-center text-sm font-semibold text-[#8B5A2B]">
                Lớp {selectedClass.class_name} chưa có học sinh nào. Thầy/cô hãy thêm tên và mã PIN 4 số ở phía trên để học sinh đăng nhập thử ngay.
              </div>
            ) : (
              <div className="w-full overflow-x-auto mt-2 pb-1" data-testid="students-table-scroll">
                <table className="w-full text-left border-collapse min-w-[760px]">
                  <thead>
                    <tr className="border-b border-[#EEDCC6] text-xs font-bold text-[#7C4D27]">
                      <th className="py-2.5 pr-2 whitespace-nowrap">Họ và tên / PIN</th>
                      <th className="py-2.5 px-1.5 whitespace-nowrap">Lộ trình bắt đầu Trò 1</th>
                      <th className="py-2.5 px-1.5 whitespace-nowrap">Tiến độ Trò 1</th>
                      <th className="py-2.5 px-1.5 whitespace-nowrap">Đúng lần đầu</th>
                      <th className="py-2.5 px-1.5 whitespace-nowrap">Hỏi Rô-bốt AI</th>
                      <th className="py-2.5 px-1.5 text-right whitespace-nowrap">Tổng sao</th>
                      <th className="py-2.5 pl-1.5 text-right whitespace-nowrap">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3E7D7] text-sm">
                    {students.map((stu) => {
                      const revealed = Boolean(revealedPins[stu.id]);
                      const stat = classAnalytics.byStudentId[stu.id];
                      const currentStartLevel =
                        stu.assigned_start_level?.game1 === 2
                          ? 2
                          : stu.assigned_start_level?.game1 === 3
                          ? 3
                          : 1;
                      const savingLevel = savingStartLevelStudentId === stu.id;

                      return (
                        <tr
                          key={stu.id}
                          data-testid={`student-row-${stu.id}`}
                          className="hover:bg-[#FFFBF2] align-middle"
                        >
                          {/* Name + Inline PIN */}
                          <td className="py-3 pr-3">
                            <div className="font-bold text-[#3B2314] leading-snug">
                              {stu.full_name}
                            </div>
                            <div className="mt-0.5 inline-flex items-center gap-1 font-mono text-xs font-semibold text-[#7C4D27] tabular-nums">
                              <span>PIN: {revealed ? stu.pin_code : '••••'}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedPins((prev) => ({
                                    ...prev,
                                    [stu.id]: !prev[stu.id],
                                  }))
                                }
                                aria-label={
                                  revealed
                                    ? `Ẩn mã PIN của ${stu.full_name}`
                                    : `Hiện mã PIN của ${stu.full_name}`
                                }
                                className="p-0.5 rounded text-[#8B5A2B] hover:bg-amber-100 cursor-pointer"
                              >
                                {revealed ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                            {(() => {
                              const diag = classDiagnosticsByStudent[stu.id];
                              if (!diag) return null;
                              if (diag.competency_level) {
                                const meta = COMPETENCY_META[diag.competency_level];
                                return (
                                  <div className="mt-1">
                                    <span
                                      className={`inline-block text-[10px] font-extrabold px-1.5 py-0.5 rounded border ${meta.badgeClass}`}
                                    >
                                      {meta.shortLabel}
                                    </span>
                                  </div>
                                );
                              }
                              return (
                                <div className="mt-1">
                                  <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded border bg-slate-50 border-slate-200 text-slate-600">
                                    Đã test (chờ AI)
                                  </span>
                                </div>
                              );
                            })()}
                          </td>

                          {/* Assigned Start Level Dropdown */}
                          <td className="py-3 px-2">
                            <div className="inline-flex items-center gap-1.5">
                              <select
                                aria-label={`Lộ trình bắt đầu Trò 1 cho ${stu.full_name}`}
                                data-testid={`start-level-select-${stu.id}`}
                                disabled={savingLevel}
                                value={currentStartLevel}
                                onChange={(e) =>
                                  handleChangeStartLevel(
                                    stu,
                                    Number(e.target.value) as Game1StartLevel
                                  )
                                }
                                className="h-8 px-2 rounded-lg bg-[#FFFDF7] border border-[#D6B28D] text-xs font-bold text-[#3B2314] focus:outline-none focus:ring-2 focus:ring-amber-300 disabled:opacity-60 cursor-pointer"
                              >
                                {START_LEVEL_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                              {savingLevel && (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7C4D27]" />
                              )}
                            </div>
                          </td>

                          {/* Game 1 Progress + NB / TH / VD */}
                          <td className="py-3 px-2">
                            <div className="font-mono text-xs font-extrabold text-[#3B2314] tabular-nums">
                              {stat?.completedCount ?? 0} / 9 đơn
                            </div>
                            <div className="mt-1 flex items-center gap-1 text-[11px] font-mono font-bold tabular-nums">
                              <span
                                className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 whitespace-nowrap"
                                title="Nhận biết (Đơn 1–3)"
                              >
                                NB: {stat?.tiers.nhan_biet ?? 0}/3
                              </span>
                              <span
                                className="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 whitespace-nowrap"
                                title="Thông hiểu (Đơn 4–6)"
                              >
                                TH: {stat?.tiers.thong_hieu ?? 0}/3
                              </span>
                              <span
                                className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 whitespace-nowrap"
                                title="Vận dụng (Đơn 7–9)"
                              >
                                VD: {stat?.tiers.van_dung ?? 0}/3
                              </span>
                            </div>
                          </td>

                          {/* First-Try Correct + Wrong Attempts */}
                          <td className="py-3 px-2 whitespace-nowrap tabular-nums">
                            <div className="font-mono text-xs font-extrabold text-emerald-800">
                              {stat?.firstTryCorrectCount ?? 0} đơn
                            </div>
                            <div className="text-[11px] font-semibold text-[#8B5A2B]">
                              {stat?.totalWrongAttempts ?? 0} lần sai
                            </div>
                          </td>

                          {/* AI Chat Questions + Alert Indicator */}
                          <td className="py-3 px-2 whitespace-nowrap tabular-nums">
                            <div className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[#3B2314]">
                              <Bot className="w-3.5 h-3.5 text-[#8B5A2B]" />
                              <span>{stat?.ai.totalQuestions ?? 0} lượt</span>
                              {(stat?.ai.alertCount ?? 0) > 0 && (
                                <span
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 border border-rose-300 text-[11px] font-extrabold text-rose-700"
                                  title="Có tin nhắn gắn nhãn Ngoài lề hoặc Nhắc giao tiếp"
                                >
                                  <span
                                    className="w-2 h-2 rounded-full bg-rose-600 shrink-0"
                                    aria-hidden="true"
                                  />
                                  {stat?.ai.alertCount}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Total Stars */}
                          <td className="py-3 px-2 text-right font-mono font-bold text-amber-700 tabular-nums whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 justify-end">
                              <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                              {stu.total_stars}
                            </span>
                          </td>

                          {/* Row Actions: Chi tiết + Xóa */}
                          <td className="py-3 pl-2 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setDetailStudentId(stu.id)}
                                aria-label={`Xem chi tiết của ${stu.full_name}`}
                                data-testid={`student-detail-btn-${stu.id}`}
                                className="h-8 px-2.5 rounded-lg bg-[#3B2314] hover:bg-[#52321E] text-amber-50 font-display font-bold text-xs cursor-pointer transition-colors whitespace-nowrap"
                              >
                                Chi tiết
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTargetStudent(stu)}
                                aria-label={`Xóa học sinh ${stu.full_name}`}
                                data-testid={`student-delete-btn-${stu.id}`}
                                className="h-8 px-2.5 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 font-display font-bold text-xs inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Xóa</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* 3-Tab Student Detail Modal */}
      {selectedClass && detailStudent && classAnalytics.byStudentId[detailStudent.id] && (
        <StudentDetailModal
          classRecord={selectedClass}
          student={detailStudent}
          analytics={classAnalytics.byStudentId[detailStudent.id]}
          diagnosticRecord={classDiagnosticsByStudent[detailStudent.id] ?? null}
          savingOverrideKey={savingOverrideKey}
          onToggleStudentGame={handleToggleStudentGameOverride}
          onResetOverrideToClassDefault={handleResetStudentOverride}
          onDiagnosticUpdated={handleDiagnosticUpdated}
          onApplyDiagnosticRouting={handleApplyDiagnosticRouting}
          onClose={() => setDetailStudentId(null)}
        />
      )}

      {/* Delete Student Confirmation Modal */}
      {deleteTargetStudent && (
        <div
          className="fixed inset-0 z-50 bg-[#23140B]/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !deletingStudent && setDeleteTargetStudent(null)}
          data-testid="delete-student-modal-backdrop"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-student-modal-title"
            onClick={(e) => e.stopPropagation()}
            data-testid="delete-student-modal"
            className="w-full max-w-md bg-white border border-[#D8C3A5] rounded-2xl shadow-xl p-5 text-[#3B2314]"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="delete-student-modal-title"
                  className="font-display font-extrabold text-base text-[#3B2314]"
                >
                  Xóa tài khoản học sinh?
                </h2>
                <p className="mt-1.5 text-sm text-[#5C3A21] leading-relaxed">
                  Thầy/cô có chắc chắn muốn xóa{' '}
                  <strong className="text-[#3B2314]">{deleteTargetStudent.full_name}</strong>
                  {selectedClass ? ` khỏi ${selectedClass.class_name}` : ''}? Tiến trình và nhật ký
                  chat AI của học sinh này cũng sẽ bị xóa khỏi hệ thống.
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingStudent}
                onClick={() => setDeleteTargetStudent(null)}
                data-testid="cancel-delete-student-btn"
                className="h-9 px-4 rounded-xl border border-[#D6B28D] bg-white hover:bg-amber-50 text-[#5C3A21] font-display font-bold text-sm cursor-pointer transition-colors"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deletingStudent}
                onClick={handleConfirmDeleteStudent}
                data-testid="confirm-delete-student-btn"
                className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-display font-extrabold text-sm inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {deletingStudent && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Xác nhận xóa</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
