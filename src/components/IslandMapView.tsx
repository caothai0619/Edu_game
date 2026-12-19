import { useEffect, useState } from 'react';
import { Compass, Loader2, Lock, LogOut, Play, Sparkles, Star, X } from 'lucide-react';
import {
  ISLAND_GAMES,
  resolveGameUnlocked,
  type GameId,
  type IslandGameMeta,
  type StudentSession,
} from '../lib/islandLogic';
import {
  COMPETENCY_META,
  getStartLevelVietnameseLabel,
  type DiagnosticTestRecord,
} from '../lib/diagnosticReport';
import { fetchLatestStudentDiagnosticTest } from '../lib/supabaseService';
import { AsLearningCards } from './AsLearningCards';

const ISLAND_BG = '/src/assets/images/island_map_backdrop_1797581210912.jpg';

export interface IslandMapViewProps {
  session: StudentSession;
  onEnterGame1: () => void;
  onLogout: () => void;
}

export function IslandMapView({
  session,
  onEnterGame1,
  onLogout,
}: IslandMapViewProps) {
  const [comingSoonGame, setComingSoonGame] = useState<IslandGameMeta | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [diagnosticRecord, setDiagnosticRecord] = useState<DiagnosticTestRecord | null>(null);

  useEffect(() => {
    let active = true;
    fetchLatestStudentDiagnosticTest(session.studentId)
      .then((rec) => {
        if (!active) return;
        setDiagnosticRecord(rec);
      })
      .catch(() => {
        // Ignore if offline
      });
    return () => {
      active = false;
    };
  }, [session.studentId]);

  const handleOpenProfile = async () => {
    setProfileOpen(true);
    setLoadingProfile(true);
    try {
      const fresh = await fetchLatestStudentDiagnosticTest(session.studentId);
      setDiagnosticRecord(fresh);
    } finally {
      setLoadingProfile(false);
    }
  };

  const handleSelectGame = (game: IslandGameMeta, isUnlocked: boolean) => {
    if (!isUnlocked) return;
    if (game.id === 'game1') {
      onEnterGame1();
      return;
    }
    setComingSoonGame(game);
  };

  return (
    <div
      className="relative w-full min-h-screen flex flex-col bg-[#0C4A6E] overflow-x-hidden"
      data-testid="island-map-view"
    >
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-20 shrink-0 flex items-center justify-between gap-4 px-4 sm:px-6 h-14 sm:h-16 bg-[#4A2C1A] border-b-[3px] border-[#2B1A12] text-amber-50">
        {/* Zone 1: Island Brand + Student & Class Identity (unboxed clean typography) */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-400 border-2 border-[#2B1A12] flex items-center justify-center shrink-0">
            <Compass className="w-5 h-5 text-[#3B2314]" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-base sm:text-lg text-amber-100 leading-tight truncate">
              Đảo Tỉ Lệ
            </h1>
            <div
              className="flex items-center gap-1.5 text-xs font-bold text-amber-200/90 truncate"
              data-testid="student-identity-bar"
            >
              <span className="truncate">{session.fullName}</span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap shrink-0">{session.className}</span>
            </div>
          </div>
        </div>

        {/* Zone 2 & 3: Profile + Total Stars + Logout */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {diagnosticRecord && (
            <button
              type="button"
              onClick={() => void handleOpenProfile()}
              data-testid="open-learning-profile-btn"
              className="tactile-btn h-9 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#3B2314] border border-[#2B1A12] font-display font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Hồ sơ học tập</span>
            </button>
          )}

          <div
            className="flex items-center gap-1.5 px-3 h-9 rounded-xl bg-[#2B1A12] border border-amber-400/70 font-display font-extrabold text-sm sm:text-base text-amber-300 tabular-nums whitespace-nowrap"
            aria-label={`Tổng số sao: ${session.totalStars}`}
            data-testid="student-total-stars"
          >
            <Star className="w-4 h-4 text-amber-300 fill-amber-300 shrink-0" />
            <span>{session.totalStars} sao</span>
          </div>

          <button
            type="button"
            onClick={onLogout}
            data-testid="student-logout-btn"
            className="tactile-btn h-9 px-3 sm:px-3.5 rounded-xl bg-[#6B4423] hover:bg-[#7C502B] text-amber-100 border border-[#8D5524] font-display font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </header>

      {/* Main Illustrated Island Map Arena */}
      <main className="relative flex-1 w-full overflow-y-auto">
        {/* Full-bleed Illustrated Island Backdrop */}
        <div className="fixed inset-0 pointer-events-none z-0">
          <img
            src={ISLAND_BG}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0C4A6E]/45 via-[#FFFBF2]/15 to-[#1E293B]/55" />
        </div>

        {/* Foreground Vertical Flow Container (guaranteed zero overlap at all heights) */}
        <div className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-6 flex flex-col">
          {/* Welcome Banner Block in normal document flow */}
          <section
            data-testid="island-title-banner"
            className="relative mb-6 rounded-2xl bg-[#0F172A]/45 backdrop-blur-sm border border-white/15 px-4 sm:px-5 py-3.5 shadow-sm flex flex-wrap items-end justify-between gap-2 text-white"
          >
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-amber-200 drop-shadow-sm">
                Bản đồ phiêu lưu phân số lớp 4
              </p>
              <h2 className="font-display font-extrabold text-xl sm:text-2xl lg:text-[26px] leading-snug drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]">
                Chọn địa điểm để bắt đầu nhé, {session.fullName}!
              </h2>
            </div>
            <p className="text-xs sm:text-sm font-bold text-amber-100/95 drop-shadow-sm">
              4 khu vực khám phá · Mở khóa theo tiến độ{' '}
              {session.className.trim().toLowerCase().startsWith('lớp')
                ? session.className
                : `lớp ${session.className}`}
            </p>
          </section>

          {/* 4 Game Location Cards on the Island */}
          <div className="relative w-full">
            {/* Subtle Winding Golden Trail SVG on Desktop */}
            <svg
              viewBox="0 0 1000 380"
              className="hidden md:block pointer-events-none absolute inset-0 w-full h-full opacity-65"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M 240 95 C 420 75, 580 75, 760 95 C 860 115, 860 265, 760 285 C 580 305, 420 305, 240 285"
                fill="none"
                stroke="#FDE68A"
                strokeWidth="7"
                strokeDasharray="14 14"
                strokeLinecap="round"
              />
            </svg>

            <div
              className="relative z-10 w-full grid grid-cols-1 md:grid-cols-2 gap-5"
              data-testid="island-games-grid"
            >
              {ISLAND_GAMES.map((game) => {
                const isUnlocked = resolveGameUnlocked(
                  game.id as GameId,
                  session.classUnlockedGames,
                  session.studentUnlockedOverride
                );

                return (
                  <article
                    key={game.id}
                    data-testid={`island-card-${game.id}`}
                    data-unlocked={isUnlocked ? 'true' : 'false'}
                    className={`relative rounded-3xl overflow-hidden border-[3px] transition-transform duration-150 flex flex-col sm:flex-row bg-[#FFFDF7] ${
                      isUnlocked
                        ? 'border-[#5C3A21] shadow-[0_6px_0_rgba(59,35,20,0.42)] hover:-translate-y-1'
                        : 'border-[#64748B] shadow-[0_5px_0_rgba(30,41,59,0.35)] opacity-95'
                    }`}
                  >
                    {/* Location Artwork */}
                    <div className="relative sm:w-[42%] h-36 sm:h-auto sm:min-h-[164px] shrink-0 overflow-hidden bg-[#E7B87D]">
                      <img
                        src={game.image}
                        alt={game.title}
                        referrerPolicy="no-referrer"
                        className={`w-full h-full object-cover object-center ${
                          isUnlocked ? '' : 'grayscale-[55%] brightness-75'
                        }`}
                      />
                      {!isUnlocked && (
                        <div className="absolute inset-0 bg-slate-900/40 flex flex-col items-center justify-center p-2 text-center">
                          <div className="w-11 h-11 rounded-2xl bg-slate-900/80 border-2 border-slate-300 flex items-center justify-center">
                            <Lock className="w-5 h-5 text-amber-300" />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Location Details & Action */}
                    <div className="flex-1 p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 min-w-0">
                      <div>
                        <p className="text-[11px] font-bold text-[#8B5A2B]">
                          {game.shortTag}
                        </p>
                        <h3 className="font-display font-extrabold text-lg text-[#3B2314] leading-snug mt-0.5">
                          {game.title}
                        </h3>
                        <p className="text-xs sm:text-[13px] font-semibold text-[#5C3A21] mt-1 leading-relaxed">
                          {game.topics}
                        </p>
                      </div>

                      <div className="pt-1">
                        {isUnlocked ? (
                          <button
                            type="button"
                            onClick={() => handleSelectGame(game, true)}
                            data-testid={`play-btn-${game.id}`}
                            className="tactile-btn w-full h-10 sm:h-11 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white border-2 border-emerald-800 shadow-[0_3px_0_#14532D] font-display font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                          >
                            <Play className="w-4 h-4 fill-current shrink-0" />
                            <span>Vào chơi ngay</span>
                          </button>
                        ) : (
                          <div
                            data-testid={`locked-label-${game.id}`}
                            className="w-full h-10 sm:h-11 px-3 rounded-2xl bg-slate-100 border-2 border-slate-300 text-slate-600 font-display font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                          >
                            <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                            <span>Chờ thầy/cô mở khóa</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </main>

      {/* Friendly modal if teacher unlocks game2/game3/game4 before those mini-games are built */}
      {comingSoonGame && (
        <div
          className="fixed inset-0 z-50 bg-[#1E293B]/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={comingSoonGame.title}
        >
          <div className="w-full max-w-md rounded-3xl bg-[#FFFDF7] border-[3px] border-[#5C3A21] shadow-2xl p-6 text-center">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setComingSoonGame(null)}
                aria-label="Đóng thông báo"
                className="w-9 h-9 rounded-xl bg-amber-50 hover:bg-amber-100 border-2 border-[#D6B28D] text-[#5C3A21] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={comingSoonGame.image}
              alt={comingSoonGame.title}
              referrerPolicy="no-referrer"
              className="w-full h-36 object-cover rounded-2xl border-2 border-[#D6B28D] mt-1"
            />
            <h3 className="font-display font-extrabold text-2xl text-[#3B2314] mt-4">
              {comingSoonGame.title}
            </h3>
            <p className="text-sm font-semibold text-[#6B4423] mt-1.5 leading-relaxed">
              Khu vực này đã được mở khóa trên Đảo Tỉ Lệ và đang hoàn thiện bàn chơi mới. Em hãy ghé chơi <strong>Quán Ăn Siêu Tốc</strong> để tích thêm sao trước nhé!
            </p>
            <button
              type="button"
              onClick={() => setComingSoonGame(null)}
              className="tactile-btn mt-5 w-full h-11 rounded-2xl bg-amber-400 hover:bg-amber-300 text-[#3B2314] border-2 border-[#5C3A21] shadow-[0_3px_0_#5C3A21] font-display font-extrabold text-base cursor-pointer"
            >
              Quay lại Bản đồ
            </button>
          </div>
        </div>
      )}

      {/* Student Personal Learning Profile Modal (Competency Level + AS Learning Cards) */}
      {profileOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#1E293B]/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label="Hồ sơ học tập của em"
          onClick={() => setProfileOpen(false)}
          data-testid="student-learning-profile-modal"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-3xl bg-[#FFFDF7] border-[3px] border-[#5C3A21] shadow-2xl p-5 sm:p-6 text-[#3B2314] flex flex-col gap-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-400 border-2 border-[#5C3A21] flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5 text-[#3B2314]" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display font-extrabold text-lg sm:text-xl leading-tight truncate">
                    Hồ sơ học tập của {session.fullName}
                  </h3>
                  <p className="text-xs font-bold text-[#7C4D27]">
                    Bí kíp cá nhân hóa từ Thử thách Khởi hành Đảo Tỉ Lệ
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                aria-label="Đóng hồ sơ học tập"
                data-testid="close-learning-profile-btn"
                className="w-9 h-9 rounded-xl bg-amber-50 hover:bg-amber-100 border-2 border-[#D6B28D] text-[#5C3A21] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingProfile ? (
              <div className="py-10 flex items-center justify-center gap-2 text-sm font-bold text-[#7C4D27]">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Đang mở hồ sơ học tập...</span>
              </div>
            ) : diagnosticRecord?.ai_report ? (
              <>
                <div
                  className={`rounded-2xl border-2 p-4 flex flex-col sm:flex-row sm:items-center gap-4 ${
                    COMPETENCY_META[diagnosticRecord.ai_report.competency_level].cardClass
                  }`}
                >
                  <div className="w-14 h-14 rounded-2xl bg-white/85 border-2 border-current/20 flex flex-col items-center justify-center shrink-0 mx-auto sm:mx-0">
                    <span className="text-[10px] font-extrabold opacity-75 leading-none">
                      MỨC
                    </span>
                    <span className="font-display font-extrabold text-2xl leading-none mt-0.5 tabular-nums">
                      {diagnosticRecord.ai_report.competency_level}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1 text-center sm:text-left">
                    <div className="font-display font-extrabold text-lg">
                      {diagnosticRecord.ai_report.competency_title}
                    </div>
                    <p className="text-sm font-semibold opacity-95 mt-0.5 leading-relaxed">
                      {diagnosticRecord.ai_report.student_greeting}
                    </p>
                    <p className="text-xs font-extrabold opacity-85 mt-1.5">
                      Lộ trình Trò 1 đang gợi ý:{' '}
                      {getStartLevelVietnameseLabel(
                        diagnosticRecord.ai_report.recommended_game1_start_level
                      )}
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <h4 className="font-display font-extrabold text-base text-[#2C1A0E]">
                    Thẻ bí kíp AS Learning của em
                  </h4>
                  <AsLearningCards
                    cards={diagnosticRecord.ai_report.as_learning_cards}
                    interactive
                    compact
                  />
                </div>
              </>
            ) : (
              <div className="rounded-2xl border-2 border-[#EEDCC6] bg-[#FFFBF2] p-5 text-center space-y-1.5">
                <p className="font-display font-extrabold text-base text-[#3B2314]">
                  Em đã hoàn thành Thử thách Khởi hành rồi!
                </p>
                <p className="text-xs sm:text-sm font-semibold text-[#7C4D27]">
                  Thầy/cô có thể xem chi tiết và tạo thêm thẻ bí kíp AI cho em trong Bảng điều khiển Giáo viên nhé.
                </p>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                className="tactile-btn h-10 px-6 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#3B2314] border-2 border-[#5C3A21] font-display font-extrabold text-sm cursor-pointer"
              >
                Quay lại Bản đồ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
