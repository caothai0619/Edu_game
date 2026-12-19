import { useCallback, useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import {
  clearStudentSession,
  loadStudentSession,
  saveStudentSession,
  type StudentSession,
} from './lib/islandLogic';
import { clearLegacySharedGameStorage } from './game/game1SyncLogic';
import {
  hasCompletedActiveDiagnosticTest,
  refreshStudentSession,
  signOutTeacher,
} from './lib/supabaseService';
import { LoginPortal } from './components/LoginPortal';
import { IslandMapView } from './components/IslandMapView';
import { TeacherDashboard } from './components/TeacherDashboard';
import { Game1Kitchen } from './components/Game1Kitchen';
import { EntryDiagnosticTest } from './components/EntryDiagnosticTest';

type AppRoute =
  | 'login'
  | 'diagnostic_check'
  | 'diagnostic_test'
  | 'island_map'
  | 'game1'
  | 'teacher_dashboard';

function shouldAutostartGame1(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('autostart') === '1';
}

export default function App() {
  const [studentSession, setStudentSession] = useState<StudentSession | null>(() =>
    loadStudentSession()
  );
  const [teacherUser, setTeacherUser] = useState<{ id: string; email: string } | null>(null);
  const [route, setRoute] = useState<AppRoute>(() => {
    if (shouldAutostartGame1()) return 'game1';
    return loadStudentSession() ? 'diagnostic_check' : 'login';
  });

  // Clear legacy shared game/chat storage & restore Supabase Teacher Auth session on mount
  useEffect(() => {
    clearLegacySharedGameStorage();
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const user = data.session?.user;
      if (user && !shouldAutostartGame1()) {
        setTeacherUser({ id: user.id, email: user.email ?? 'Giáo viên' });
        setRoute('teacher_dashboard');
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (session?.user) {
        setTeacherUser({ id: session.user.id, email: session.user.email ?? 'Giáo viên' });
      } else {
        setTeacherUser(null);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  // Refresh student's latest total_stars and unlocked_games directly from Supabase when on Island Map
  useEffect(() => {
    if (route !== 'island_map' || !studentSession) return;
    let active = true;

    refreshStudentSession(studentSession.studentId, studentSession.classId)
      .then((fresh) => {
        if (!active || !fresh) return;
        saveStudentSession(fresh);
        setStudentSession(fresh);
      })
      .catch(() => {
        // Keep current session if temporarily offline
      });

    return () => {
      active = false;
    };
  }, [route, studentSession?.studentId, studentSession?.classId]);

  // Check whether logged-in student already completed an active diagnostic test
  useEffect(() => {
    if (route !== 'diagnostic_check' || !studentSession) return;
    let active = true;

    hasCompletedActiveDiagnosticTest(studentSession.studentId)
      .then((done) => {
        if (!active) return;
        setRoute(done ? 'island_map' : 'diagnostic_test');
      })
      .catch(() => {
        if (!active) return;
        setRoute('diagnostic_test');
      });

    return () => {
      active = false;
    };
  }, [route, studentSession?.studentId]);

  const handleStudentLoginSuccess = useCallback((session: StudentSession) => {
    clearLegacySharedGameStorage();
    saveStudentSession(session);
    setStudentSession(session);
    setRoute('diagnostic_check');
  }, []);

  const handleTeacherLoginSuccess = useCallback((teacher: { id: string; email: string }) => {
    clearLegacySharedGameStorage();
    clearStudentSession();
    setStudentSession(null);
    setTeacherUser(teacher);
    setRoute('teacher_dashboard');
  }, []);

  const handleStudentLogout = useCallback(() => {
    clearLegacySharedGameStorage();
    clearStudentSession();
    setStudentSession(null);
    setRoute('login');
  }, []);

  const handleTeacherLogout = useCallback(async () => {
    try {
      await signOutTeacher();
    } catch {
      // Clear local route even if network sign-out fails
    }
    setTeacherUser(null);
    setRoute('login');
  }, []);

  const handleStudentTotalStarsChange = useCallback((totalStars: number) => {
    if (!Number.isFinite(totalStars) || totalStars < 0) return;
    const rounded = Math.round(totalStars);
    setStudentSession((prev) => {
      if (!prev) return prev;
      const synced: StudentSession = { ...prev, totalStars: rounded };
      saveStudentSession(synced);
      return synced;
    });
  }, []);

  if (route === 'game1') {
    return (
      <div className="h-screen w-full overflow-hidden">
        <Game1Kitchen
          key={studentSession?.studentId ?? 'guest'}
          student={studentSession}
          autoStartPlaying
          onTotalStarsChange={handleStudentTotalStarsChange}
          onBackToMap={() => {
            setRoute(studentSession ? 'island_map' : 'login');
          }}
        />
      </div>
    );
  }

  if (route === 'teacher_dashboard' && teacherUser) {
    return (
      <TeacherDashboard
        teacher={teacherUser}
        onLogout={handleTeacherLogout}
      />
    );
  }

  if (route === 'diagnostic_check' && studentSession) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-[#FBF7F0] text-[#3B2314] px-4 text-center">
        <div className="w-10 h-10 rounded-full border-4 border-amber-200 border-t-amber-600 animate-spin mb-3" />
        <p className="font-display font-extrabold text-lg">Đang kiểm tra hành trình Đảo Tỉ Lệ...</p>
      </div>
    );
  }

  if (route === 'diagnostic_test' && studentSession) {
    return (
      <EntryDiagnosticTest
        key={studentSession.studentId}
        student={studentSession}
        onComplete={(updatedStartLevel) => {
          if (updatedStartLevel) {
            setStudentSession((prev) => {
              if (!prev) return prev;
              const synced: StudentSession = {
                ...prev,
                assignedStartLevel: updatedStartLevel,
              };
              saveStudentSession(synced);
              return synced;
            });
          }
          setRoute('island_map');
        }}
        onLogout={handleStudentLogout}
      />
    );
  }

  if (route === 'island_map' && studentSession) {
    return (
      <IslandMapView
        session={studentSession}
        onEnterGame1={() => setRoute('game1')}
        onLogout={handleStudentLogout}
      />
    );
  }

  return (
    <LoginPortal
      onStudentLoginSuccess={handleStudentLoginSuccess}
      onTeacherLoginSuccess={handleTeacherLoginSuccess}
    />
  );
}
