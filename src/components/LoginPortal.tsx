import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Compass,
  Delete,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Loader2,
  Mail,
  Search,
  UserRound,
  Users,
} from 'lucide-react';
import {
  formatSupabaseError,
  saveStudentSession,
  type ClassRecord,
  type StudentRecord,
  type StudentSession,
} from '../lib/islandLogic';
import {
  buildStudentSession,
  fetchStudentsByClassId,
  findClassByCode,
  signInTeacher,
} from '../lib/supabaseService';

const ISLAND_BG = '/src/assets/images/island_map_backdrop_1797581210912.jpg';

type LoginTab = 'student' | 'teacher';
type StudentStep = 'class_code' | 'pick_student' | 'enter_pin';

export interface LoginPortalProps {
  onStudentLoginSuccess: (session: StudentSession) => void;
  onTeacherLoginSuccess: (teacher: { id: string; email: string }) => void;
}

const KEYPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

function getStudentInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'HS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function LoginPortal({
  onStudentLoginSuccess,
  onTeacherLoginSuccess,
}: LoginPortalProps) {
  const [activeTab, setActiveTab] = useState<LoginTab>('student');

  // Student 3-step state (direct frontend Supabase queries)
  const [studentStep, setStudentStep] = useState<StudentStep>('class_code');
  const [classCodeInput, setClassCodeInput] = useState('');
  const [foundClass, setFoundClass] = useState<ClassRecord | null>(null);
  const [classStudents, setClassStudents] = useState<StudentRecord[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<StudentRecord | null>(null);
  const [pinDigits, setPinDigits] = useState('');
  const [pinShake, setPinShake] = useState(false);
  const [studentLoading, setStudentLoading] = useState(false);
  const [studentError, setStudentError] = useState<string | null>(null);

  // Teacher email/password state
  const [teacherEmail, setTeacherEmail] = useState('');
  const [teacherPassword, setTeacherPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [teacherLoading, setTeacherLoading] = useState(false);
  const [teacherError, setTeacherError] = useState<string | null>(null);

  const handleFindClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setStudentError(null);

    const trimmedCode = classCodeInput.trim();
    if (!trimmedCode) {
      setStudentError('Không tìm thấy mã lớp này, em kiểm tra lại nhé!');
      return;
    }

    setStudentLoading(true);
    try {
      const cls = await findClassByCode(trimmedCode);
      if (!cls) {
        setStudentError('Không tìm thấy mã lớp này, em kiểm tra lại nhé!');
        return;
      }

      const students = await fetchStudentsByClassId(cls.id);
      setFoundClass(cls);
      setClassStudents(students);
      setSelectedStudent(null);
      setPinDigits('');
      setStudentStep('pick_student');
    } catch (err) {
      setStudentError(
        formatSupabaseError(err, 'Chưa thể tìm lớp lúc này, em thử lại nhé!')
      );
    } finally {
      setStudentLoading(false);
    }
  };

  const handleSelectStudent = (student: StudentRecord) => {
    setSelectedStudent(student);
    setPinDigits('');
    setStudentError(null);
    setStudentStep('enter_pin');
  };

  const verifyPinDirect = (pinInput: string) => {
    if (!selectedStudent || !foundClass) return;

    const isMatch = pinInput.trim() === String(selectedStudent.pin_code).trim();
    if (isMatch) {
      const session = buildStudentSession(selectedStudent, foundClass);
      saveStudentSession(session);
      onStudentLoginSuccess(session);
      return;
    }

    setPinShake(true);
    setStudentError('Mã PIN chưa đúng rồi, em thử nhập lại nhé!');
    window.setTimeout(() => {
      setPinShake(false);
      setPinDigits('');
    }, 450);
  };

  const handleKeypadDigit = (digit: string) => {
    if (pinDigits.length >= 4 || pinShake) return;
    setStudentError(null);
    const next = `${pinDigits}${digit}`;
    setPinDigits(next);
    if (next.length === 4) {
      window.setTimeout(() => {
        verifyPinDirect(next);
      }, 100);
    }
  };

  const handleKeypadBackspace = () => {
    if (pinShake) return;
    setStudentError(null);
    setPinDigits((prev) => prev.slice(0, -1));
  };

  const handleKeypadClear = () => {
    if (pinShake) return;
    setStudentError(null);
    setPinDigits('');
  };

  // Keyboard support on Step 3 (PIN entry)
  useEffect(() => {
    if (activeTab !== 'student' || studentStep !== 'enter_pin') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleKeypadDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleKeypadBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleKeypadClear();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleTeacherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTeacherError(null);

    const cleanEmail = teacherEmail.trim();
    if (!cleanEmail || !teacherPassword) {
      setTeacherError('Thầy/cô vui lòng nhập đầy đủ Email và Mật khẩu.');
      return;
    }

    setTeacherLoading(true);
    try {
      const data = await signInTeacher(cleanEmail, teacherPassword);
      const user = data.user;
      if (!user) {
        setTeacherError('Không lấy được thông tin tài khoản giáo viên.');
        return;
      }
      onTeacherLoginSuccess({
        id: user.id,
        email: user.email ?? cleanEmail,
      });
    } catch (err) {
      setTeacherError(formatSupabaseError(err, 'Đăng nhập giáo viên chưa thành công.'));
    } finally {
      setTeacherLoading(false);
    }
  };

  return (
    <div
      className="relative w-full h-[100dvh] overflow-hidden bg-[#FFF8EB] flex flex-col lg:flex-row"
      data-testid="login-portal"
    >
      {/* Left Hero Artwork Panel (Desktop) */}
      <section
        className="relative hidden lg:flex lg:w-[54%] xl:w-[56%] h-full overflow-hidden border-r-[4px] border-[#5C3A21] bg-[#0EA5E9]"
        aria-label="Giới thiệu Đảo Tỉ Lệ"
      >
        <img
          src={ISLAND_BG}
          alt="Bản đồ Đảo Tỉ Lệ với bốn khu vực học Toán phân số lớp 4"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#1E293B]/85 via-[#1E293B]/20 to-transparent" />

        <div className="absolute inset-x-0 bottom-0 p-8 xl:p-10 text-white">
          <p className="text-sm font-bold text-amber-200 tracking-wide">
            Toán Lớp 4 · Chương trình GDPT 2018
          </p>
          <h1 className="font-display font-extrabold text-4xl xl:text-5xl leading-tight mt-1 text-balance drop-shadow-sm">
            Chào mừng đến Đảo Tỉ Lệ
          </h1>
          <p className="text-base text-amber-50/95 font-semibold mt-2 max-w-xl leading-relaxed">
            Khám phá 4 trạm thực hành phân số đầy màu sắc cùng bạn đồng hành Rô-bốt Phụ Bếp AI và thu thập thật nhiều ngôi sao thưởng.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-bold text-amber-100/90">
            <span>Quán Ăn Siêu Tốc</span>
            <span aria-hidden="true">·</span>
            <span>Phiêu Lưu Xây Cầu</span>
            <span aria-hidden="true">·</span>
            <span>Đường Đua Tỉ Lệ</span>
            <span aria-hidden="true">·</span>
            <span>Xưởng Pha Chế Dây Chuyền</span>
          </div>
        </div>
      </section>

      {/* Right Interactive Auth Panel */}
      <main className="relative flex-1 h-full flex flex-col justify-between overflow-hidden bg-[#FFFBF2]">
        {/* Mobile/Tablet compact island banner strip */}
        <div className="lg:hidden relative h-24 sm:h-28 shrink-0 overflow-hidden border-b-[3px] border-[#5C3A21]">
          <img
            src={ISLAND_BG}
            alt="Đảo Tỉ Lệ"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#2B1A12]/80 via-[#2B1A12]/35 to-transparent flex items-end px-4 pb-2.5">
            <div>
              <h1 className="font-display font-extrabold text-xl sm:text-2xl text-white leading-tight">
                Đảo Tỉ Lệ — Toán Lớp 4
              </h1>
              <p className="text-xs font-bold text-amber-200">
                Chọn vai trò để bắt đầu hành trình phân số
              </p>
            </div>
          </div>
        </div>

        {/* Centered Auth Container */}
        <div className="flex-1 min-h-0 flex items-center justify-center px-4 sm:px-8 py-4 overflow-hidden">
          <div className="w-full max-w-md flex flex-col max-h-full">
            {/* Brand Title on Desktop */}
            <div className="hidden lg:flex items-center gap-3 mb-5 shrink-0">
              <div className="w-11 h-11 rounded-2xl bg-amber-400 border-2 border-[#5C3A21] shadow-[0_3px_0_#5C3A21] flex items-center justify-center shrink-0">
                <Compass className="w-6 h-6 text-[#3B2314]" />
              </div>
              <div>
                <h2 className="font-display font-extrabold text-2xl text-[#3B2314] leading-tight">
                  Cổng vào Đảo Tỉ Lệ
                </h2>
                <p className="text-xs font-bold text-[#7C4D27]">
                  Đăng nhập nhanh cho Học sinh và Giáo viên
                </p>
              </div>
            </div>

            {/* Role Tabs: Student (Default) & Teacher */}
            <div
              role="tablist"
              aria-label="Chọn đối tượng đăng nhập"
              className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-[#F3E5D0] border-2 border-[#D6B28D] shrink-0"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'student'}
                data-testid="tab-student"
                onClick={() => {
                  setActiveTab('student');
                  setTeacherError(null);
                }}
                className={`h-11 rounded-xl font-display font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'student'
                    ? 'bg-amber-400 text-[#3B2314] border-2 border-[#5C3A21] shadow-[0_2px_0_#5C3A21]'
                    : 'text-[#6B4423] hover:text-[#3B2314]'
                }`}
              >
                <UserRound className="w-4 h-4 shrink-0" />
                <span>Học sinh</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'teacher'}
                data-testid="tab-teacher"
                onClick={() => {
                  setActiveTab('teacher');
                  setStudentError(null);
                }}
                className={`h-11 rounded-xl font-display font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'teacher'
                    ? 'bg-[#3B2314] text-amber-100 border-2 border-[#2B1A12] shadow-[0_2px_0_#1A0F0A]'
                    : 'text-[#6B4423] hover:text-[#3B2314]'
                }`}
              >
                <GraduationCap className="w-4 h-4 shrink-0" />
                <span>Giáo viên</span>
              </button>
            </div>

            {/* Active Tab Body */}
            <div className="mt-4 flex-1 min-h-0 flex flex-col">
              {activeTab === 'student' ? (
                <div className="flex-1 min-h-0 flex flex-col">
                  {/* Quiet 3-step typographic breadcrumb */}
                  <div
                    className="flex items-center gap-2 text-xs font-bold text-[#8B5A2B] mb-3 shrink-0"
                    aria-label="Các bước đăng nhập học sinh"
                  >
                    <span className={studentStep === 'class_code' ? 'text-[#3B2314] font-extrabold underline decoration-amber-500 decoration-2 underline-offset-4' : ''}>
                      1. Mã lớp
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={studentStep === 'pick_student' ? 'text-[#3B2314] font-extrabold underline decoration-amber-500 decoration-2 underline-offset-4' : ''}>
                      2. Chọn tên
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={studentStep === 'enter_pin' ? 'text-[#3B2314] font-extrabold underline decoration-amber-500 decoration-2 underline-offset-4' : ''}>
                      3. Mã PIN
                    </span>
                  </div>

                  {/* STEP 1: Enter Class Code */}
                  {studentStep === 'class_code' && (
                    <form
                      onSubmit={handleFindClass}
                      className="bg-white border-2 border-[#D6B28D] rounded-3xl p-5 sm:p-6 shadow-[0_6px_0_rgba(92,58,33,0.12)] flex flex-col gap-4"
                      data-testid="student-step-class"
                    >
                      <div>
                        <label
                          htmlFor="class-code-input"
                          className="block font-display font-extrabold text-lg text-[#3B2314]"
                        >
                          Nhập Mã lớp của em
                        </label>
                        <p className="text-xs sm:text-sm font-semibold text-[#7C4D27] mt-0.5">
                          Không cần phân biệt chữ hoa hay chữ thường (ví dụ: 4A1).
                        </p>
                      </div>

                      <input
                        id="class-code-input"
                        type="text"
                        value={classCodeInput}
                        onChange={(e) => {
                          setClassCodeInput(e.target.value.toUpperCase());
                          if (studentError) setStudentError(null);
                        }}
                        maxLength={20}
                        autoComplete="off"
                        placeholder="Ví dụ: 4A1"
                        data-testid="class-code-input"
                        className="w-full h-14 px-4 rounded-2xl bg-[#FFFDF7] border-2 border-[#8D5524] font-display font-extrabold text-2xl tracking-widest text-center text-[#3B2314] placeholder:text-[#C49A74] placeholder:tracking-normal placeholder:font-bold focus:outline-none focus:ring-4 focus:ring-amber-300"
                      />

                      {studentError && (
                        <div
                          role="alert"
                          data-testid="student-login-error"
                          className="rounded-xl bg-rose-50 border-2 border-rose-300 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-rose-800 leading-snug"
                        >
                          {studentError}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={studentLoading}
                        data-testid="find-class-btn"
                        className="tactile-btn w-full h-13 rounded-2xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-60 text-white border-2 border-emerald-800 shadow-[0_4px_0_#14532D] font-display font-extrabold text-lg inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        {studentLoading ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin" />
                            <span>Đang tìm lớp...</span>
                          </>
                        ) : (
                          <>
                            <Search className="w-5 h-5" />
                            <span>Tìm lớp</span>
                          </>
                        )}
                      </button>
                    </form>
                  )}

                  {/* STEP 2: Pick Student Name Card */}
                  {studentStep === 'pick_student' && foundClass && (
                    <div
                      className="bg-white border-2 border-[#D6B28D] rounded-3xl p-4 sm:p-5 shadow-[0_6px_0_rgba(92,58,33,0.12)] flex flex-col min-h-0 max-h-[60dvh]"
                      data-testid="student-step-list"
                    >
                      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EEDCC6] shrink-0">
                        <div className="min-w-0">
                          <h3 className="font-display font-extrabold text-lg text-[#3B2314] truncate">
                            {foundClass.class_name}
                          </h3>
                          <p className="text-xs font-bold text-[#7C4D27]">
                            Mã lớp {foundClass.class_code} · Bấm vào tên của em
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setStudentStep('class_code');
                            setStudentError(null);
                          }}
                          data-testid="back-to-class-btn"
                          className="tactile-btn h-9 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-[#5C3A21] border-2 border-[#D6B28D] font-display font-bold text-xs inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>Đổi lớp</span>
                        </button>
                      </div>

                      {classStudents.length === 0 ? (
                        <div className="py-8 text-center">
                          <Users className="w-10 h-10 text-[#C49A74] mx-auto mb-2" />
                          <p className="font-display font-extrabold text-base text-[#5C3A21]">
                            Lớp này chưa có danh sách học sinh
                          </p>
                          <p className="text-xs font-semibold text-[#8B5A2B] mt-1">
                            Em hãy nhờ thầy/cô vào mục Giáo viên để thêm tên lớp mình nhé!
                          </p>
                        </div>
                      ) : (
                        <div
                          className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 overflow-y-auto pr-1 flex-1 min-h-0"
                          data-testid="student-name-grid"
                        >
                          {classStudents.map((stu) => (
                            <button
                              key={stu.id}
                              type="button"
                              onClick={() => handleSelectStudent(stu)}
                              data-testid={`student-card-${stu.id}`}
                              className="tactile-btn min-h-[56px] px-3 py-2.5 rounded-2xl bg-[#FFFBF2] hover:bg-amber-100 border-2 border-[#D6B28D] hover:border-[#8D5524] flex items-center gap-2.5 text-left cursor-pointer"
                            >
                              <span className="w-9 h-9 rounded-xl bg-amber-400 border-2 border-[#5C3A21] text-[#3B2314] font-display font-extrabold text-xs flex items-center justify-center shrink-0">
                                {getStudentInitials(stu.full_name)}
                              </span>
                              <span className="font-display font-extrabold text-sm sm:text-base text-[#3B2314] leading-tight line-clamp-2">
                                {stu.full_name}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* STEP 3: Large On-Screen 4-Digit PIN Keypad */}
                  {studentStep === 'enter_pin' && selectedStudent && foundClass && (
                    <div
                      className="bg-white border-2 border-[#D6B28D] rounded-3xl p-4 sm:p-5 shadow-[0_6px_0_rgba(92,58,33,0.12)] flex flex-col gap-3"
                      data-testid="student-step-pin"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#7C4D27] truncate">
                            {foundClass.class_name} · Nhập mã PIN 4 số
                          </p>
                          <h3 className="font-display font-extrabold text-lg text-[#3B2314] truncate">
                            {selectedStudent.full_name}
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setStudentStep('pick_student');
                            setPinDigits('');
                            setStudentError(null);
                          }}
                          data-testid="back-to-students-btn"
                          className="tactile-btn h-9 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-[#5C3A21] border-2 border-[#D6B28D] font-display font-bold text-xs inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>Đổi tên</span>
                        </button>
                      </div>

                      {/* 4 PIN Slot Indicators */}
                      <div
                        className={`flex items-center justify-center gap-3 py-1 ${
                          pinShake ? 'animate-jug-shake' : ''
                        }`}
                        aria-label={`Đã nhập ${pinDigits.length} trên 4 số PIN`}
                        data-testid="pin-dots"
                      >
                        {[0, 1, 2, 3].map((idx) => {
                          const filled = idx < pinDigits.length;
                          return (
                            <div
                              key={idx}
                              className={`w-12 h-12 rounded-2xl border-2 flex items-center justify-center transition-colors ${
                                filled
                                  ? 'bg-amber-400 border-[#5C3A21]'
                                  : 'bg-[#FFFBF2] border-[#D6B28D]'
                              }`}
                            >
                              {filled && (
                                <span className="w-4 h-4 rounded-full bg-[#3B2314]" />
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {studentError && (
                        <div
                          role="alert"
                          data-testid="student-pin-error"
                          className="rounded-xl bg-rose-50 border-2 border-rose-300 px-3 py-2 text-xs font-bold text-rose-800 text-center"
                        >
                          {studentError}
                        </div>
                      )}

                      {/* Large Tactile Numeric Keypad (0-9 + Clear + Backspace) */}
                      <div
                        className="grid grid-cols-3 gap-2"
                        role="group"
                        aria-label="Bàn phím nhập mã PIN"
                      >
                        {KEYPAD_DIGITS.map((digit) => (
                          <button
                            key={digit}
                            type="button"
                            onClick={() => handleKeypadDigit(digit)}
                            data-testid={`pin-key-${digit}`}
                            className="tactile-btn h-12 sm:h-13 rounded-2xl bg-[#FFFBF2] hover:bg-amber-100 active:bg-amber-200 border-2 border-[#8D5524] shadow-[0_3px_0_#8D5524] font-display font-extrabold text-2xl text-[#3B2314] cursor-pointer tabular-nums"
                          >
                            {digit}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={handleKeypadClear}
                          data-testid="pin-key-clear"
                          className="tactile-btn h-12 sm:h-13 rounded-2xl bg-amber-50 hover:bg-amber-100 border-2 border-[#C49A74] shadow-[0_3px_0_#C49A74] font-display font-extrabold text-sm text-[#6B4423] cursor-pointer"
                        >
                          Xóa hết
                        </button>
                        <button
                          type="button"
                          onClick={() => handleKeypadDigit('0')}
                          data-testid="pin-key-0"
                          className="tactile-btn h-12 sm:h-13 rounded-2xl bg-[#FFFBF2] hover:bg-amber-100 active:bg-amber-200 border-2 border-[#8D5524] shadow-[0_3px_0_#8D5524] font-display font-extrabold text-2xl text-[#3B2314] cursor-pointer tabular-nums"
                        >
                          0
                        </button>
                        <button
                          type="button"
                          onClick={handleKeypadBackspace}
                          aria-label="Xóa một số"
                          data-testid="pin-key-backspace"
                          className="tactile-btn h-12 sm:h-13 rounded-2xl bg-rose-50 hover:bg-rose-100 border-2 border-rose-300 shadow-[0_3px_0_#FDA4AF] font-display font-extrabold text-sm text-rose-700 inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Delete className="w-5 h-5" />
                          <span>Xóa</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* TAB 2: Teacher Email & Password Login */
                <form
                  onSubmit={handleTeacherSubmit}
                  className="bg-white border-2 border-[#D6B28D] rounded-3xl p-5 sm:p-6 shadow-[0_6px_0_rgba(92,58,33,0.12)] flex flex-col gap-4"
                  data-testid="teacher-login-form"
                >
                  <div>
                    <h3 className="font-display font-extrabold text-lg text-[#3B2314]">
                      Đăng nhập Giáo viên
                    </h3>
                    <p className="text-xs sm:text-sm font-semibold text-[#7C4D27] mt-0.5">
                      Quản lý lớp học, danh sách học sinh và mở khóa trò chơi.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="teacher-email-input"
                      className="block text-xs font-extrabold text-[#5C3A21] mb-1"
                    >
                      Email giáo viên
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#8B5A2B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="teacher-email-input"
                        type="email"
                        required
                        autoComplete="email"
                        value={teacherEmail}
                        onChange={(e) => {
                          setTeacherEmail(e.target.value);
                          if (teacherError) setTeacherError(null);
                        }}
                        placeholder="giaovien@truonghoc.edu.vn"
                        data-testid="teacher-email-input"
                        className="w-full h-12 pl-10 pr-3.5 rounded-xl bg-[#FFFDF7] border-2 border-[#C49A74] focus:border-[#5C3A21] font-sans font-bold text-sm text-[#3B2314] placeholder:text-[#B58B65] focus:outline-none focus:ring-2 focus:ring-amber-300"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="teacher-password-input"
                      className="block text-xs font-extrabold text-[#5C3A21] mb-1"
                    >
                      Mật khẩu
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-[#8B5A2B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="teacher-password-input"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={teacherPassword}
                        onChange={(e) => {
                          setTeacherPassword(e.target.value);
                          if (teacherError) setTeacherError(null);
                        }}
                        placeholder="Nhập mật khẩu"
                        data-testid="teacher-password-input"
                        className="w-full h-12 pl-10 pr-11 rounded-xl bg-[#FFFDF7] border-2 border-[#C49A74] focus:border-[#5C3A21] font-sans font-bold text-sm text-[#3B2314] placeholder:text-[#B58B65] focus:outline-none focus:ring-2 focus:ring-amber-300"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-[#7C4D27] hover:bg-amber-50 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {teacherError && (
                    <div
                      role="alert"
                      data-testid="teacher-login-error"
                      className="rounded-xl bg-rose-50 border-2 border-rose-300 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-rose-800 leading-snug"
                    >
                      {teacherError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={teacherLoading}
                    data-testid="teacher-login-btn"
                    className="tactile-btn w-full h-12 rounded-2xl bg-[#3B2314] hover:bg-[#4F301C] disabled:opacity-60 text-amber-100 border-2 border-[#1F120A] shadow-[0_4px_0_#1F120A] font-display font-extrabold text-base inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {teacherLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Đang đăng nhập...</span>
                      </>
                    ) : (
                      <span>Vào Bảng điều khiển Giáo viên</span>
                    )}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>

        {/* Quiet Footer */}
        <footer className="shrink-0 px-6 py-2.5 text-center text-[11px] font-bold text-[#9C6D44]">
          Đảo Tỉ Lệ · Hệ thống học tập Toán Phân số Lớp 4
        </footer>
      </main>
    </div>
  );
}
