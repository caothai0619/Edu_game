import { supabase } from './supabase';
import {
  buildDefaultAssignedStartLevel,
  buildDefaultUnlockedGames,
  normalizeAssignedStartLevel,
  normalizeClassCode,
  toUnlockedGamesMap,
  type AssignedStartLevelMap,
  type ClassRecord,
  type GameId,
  type StudentRecord,
  type StudentSession,
  type UnlockedGamesValue,
} from './islandLogic';
import {
  buildNextStartLevelPayload,
  type Game1StartLevel,
} from './teacherAnalytics';
import {
  mapAiChatLogRowToEntry,
  sumTotalStarsFromProgressRows,
  type AiChatLogRow,
  type GameProgressRow,
} from '../game/game1SyncLogic';
import type { AiChatLogEntry, TutorCategory } from '../game/aiTutor';
import type { DiagnosticTestInsertPayload } from './diagnosticEngine';
import type {
  CompetencyLevel,
  DiagnosticAiReport,
  DiagnosticTestRecord,
} from './diagnosticReport';

const CLASSES_COLUMNS =
  'id, teacher_id, class_code, class_name, unlocked_games, created_at';

const STUDENTS_COLUMNS =
  'id, class_id, full_name, pin_code, total_stars, unlocked_games_override, assigned_start_level, created_at';

const GAME_PROGRESS_COLUMNS =
  'student_id, game_id, order_id, level_tier, completed, first_try_correct, wrong_attempts, stars_earned, updated_at';

const AI_CHAT_LOGS_COLUMNS =
  'id, student_id, game_id, order_id, sender, message, category, created_at';

function mapClassRow(row: Record<string, unknown>): ClassRecord {
  return {
    id: String(row.id ?? ''),
    teacher_id: row.teacher_id ? String(row.teacher_id) : null,
    class_code: String(row.class_code ?? '').toUpperCase(),
    class_name: String(row.class_name ?? ''),
    unlocked_games: (row.unlocked_games as UnlockedGamesValue) ?? buildDefaultUnlockedGames(),
    created_at: row.created_at ? String(row.created_at) : undefined,
  };
}

function mapStudentRow(row: Record<string, unknown>): StudentRecord {
  const rawStars = Number(row.total_stars ?? 0);
  return {
    id: String(row.id ?? ''),
    class_id: String(row.class_id ?? ''),
    full_name: String(row.full_name ?? ''),
    pin_code: row.pin_code !== null && row.pin_code !== undefined ? String(row.pin_code) : '',
    total_stars: Number.isFinite(rawStars) ? rawStars : 0,
    unlocked_games_override: (row.unlocked_games_override as UnlockedGamesValue) ?? null,
    assigned_start_level: normalizeAssignedStartLevel(row.assigned_start_level),
    created_at: row.created_at ? String(row.created_at) : undefined,
  };
}

export function buildStudentSession(
  student: StudentRecord,
  classRecord: ClassRecord
): StudentSession {
  return {
    studentId: student.id,
    fullName: student.full_name,
    classId: classRecord.id,
    className: classRecord.class_name,
    classCode: classRecord.class_code,
    totalStars: Number.isFinite(student.total_stars) ? student.total_stars : 0,
    classUnlockedGames: classRecord.unlocked_games ?? buildDefaultUnlockedGames(),
    studentUnlockedOverride: student.unlocked_games_override ?? null,
    assignedStartLevel: normalizeAssignedStartLevel(student.assigned_start_level),
  };
}

// ============================================================================
// DIRECT FRONTEND SUPABASE QUERIES FOR STUDENTS
// ============================================================================

export async function findClassByCode(classCode: string): Promise<ClassRecord | null> {
  const cleanCode = classCode.trim();
  if (!cleanCode) return null;

  const { data, error } = await supabase
    .from('classes')
    .select(CLASSES_COLUMNS)
    .ilike('class_code', cleanCode)
    .limit(1);

  if (error) throw error;
  const row = data?.[0];
  return row ? mapClassRow(row as Record<string, unknown>) : null;
}

const pendingSyncByStudent = new Map<string, Promise<unknown>>();

export async function refreshStudentSession(
  studentId: string,
  classId: string
): Promise<StudentSession | null> {
  const pending = pendingSyncByStudent.get(studentId);
  if (pending) {
    await pending.catch(() => undefined);
  }

  const [studentRes, classRes] = await Promise.all([
    supabase
      .from('students')
      .select(
        'id, class_id, full_name, total_stars, unlocked_games_override, assigned_start_level, created_at'
      )
      .eq('id', studentId)
      .eq('class_id', classId)
      .limit(1),
    supabase.from('classes').select(CLASSES_COLUMNS).eq('id', classId).limit(1),
  ]);

  if (studentRes.error || classRes.error) return null;
  const studentRow = studentRes.data?.[0];
  const classRow = classRes.data?.[0];
  if (!studentRow || !classRow) return null;

  return buildStudentSession(
    mapStudentRow(studentRow as Record<string, unknown>),
    mapClassRow(classRow as Record<string, unknown>)
  );
}

// ============================================================================
// PER-STUDENT GAME 1 PROGRESS & AI CHAT LOGS (2-WAY SUPABASE SYNC)
// ============================================================================

export async function fetchStudentGame1Progress(
  studentId: string
): Promise<GameProgressRow[]> {
  if (!studentId) return [];
  const pending = pendingSyncByStudent.get(studentId);
  if (pending) {
    await pending.catch(() => undefined);
  }

  const { data, error } = await supabase
    .from('game_progress')
    .select(GAME_PROGRESS_COLUMNS)
    .eq('student_id', studentId)
    .eq('game_id', 'game1');

  if (error) {
    console.error('fetchStudentGame1Progress error:', error.message);
    return [];
  }

  return (data ?? []).map((raw) => {
    const rec = raw as Record<string, unknown>;
    return {
      student_id: String(rec.student_id ?? studentId),
      game_id: 'game1' as const,
      order_id: Number(rec.order_id ?? 0),
      level_tier: (rec.level_tier as GameProgressRow['level_tier']) ?? 'nhan_biet',
      completed: Boolean(rec.completed),
      first_try_correct: Boolean(rec.first_try_correct),
      wrong_attempts: Number(rec.wrong_attempts ?? 0) || 0,
      stars_earned: Number(rec.stars_earned ?? 0) || 0,
      updated_at: rec.updated_at ? String(rec.updated_at) : new Date().toISOString(),
    };
  });
}

export async function fetchStudentTotalStarsFromProgress(
  studentId: string
): Promise<{ totalStars: number; hasRows: boolean } | null> {
  if (!studentId) return null;
  const pending = pendingSyncByStudent.get(studentId);
  if (pending) {
    await pending.catch(() => undefined);
  }

  const { data, error } = await supabase
    .from('game_progress')
    .select('stars_earned')
    .eq('student_id', studentId);

  if (error) {
    console.error('fetchStudentTotalStarsFromProgress error:', error.message);
    return null;
  }

  const rows = (data ?? []) as Array<{ stars_earned?: number | null }>;
  return {
    totalStars: sumTotalStarsFromProgressRows(rows),
    hasRows: rows.length > 0,
  };
}

export async function upsertGame1OrderProgressAndSyncStars(
  payload: GameProgressRow
): Promise<{ totalStars: number | null }> {
  if (!payload.student_id) return { totalStars: null };

  const task = (async (): Promise<{ totalStars: number | null }> => {
    const { error: upsertErr } = await supabase
      .from('game_progress')
      .upsert(payload, { onConflict: 'student_id,game_id,order_id' });

    if (upsertErr) {
      console.error('upsertGame1OrderProgress error:', upsertErr.message);
      return { totalStars: null };
    }

    const { data: allProgressRows, error: sumErr } = await supabase
      .from('game_progress')
      .select('stars_earned')
      .eq('student_id', payload.student_id);

    if (sumErr) {
      console.error('sum game_progress stars error:', sumErr.message);
      return { totalStars: null };
    }

    const totalStars = sumTotalStarsFromProgressRows(
      (allProgressRows ?? []) as Array<{ stars_earned?: number | null }>
    );

    const { error: studentUpdateErr } = await supabase
      .from('students')
      .update({ total_stars: totalStars })
      .eq('id', payload.student_id);

    if (studentUpdateErr) {
      console.error('update students.total_stars error:', studentUpdateErr.message);
    }

    return { totalStars };
  })();

  pendingSyncByStudent.set(payload.student_id, task);
  try {
    return await task;
  } finally {
    if (pendingSyncByStudent.get(payload.student_id) === task) {
      pendingSyncByStudent.delete(payload.student_id);
    }
  }
}

export async function fetchStudentGame1ChatLogs(
  studentId: string
): Promise<AiChatLogEntry[]> {
  if (!studentId) return [];
  const { data, error } = await supabase
    .from('ai_chat_logs')
    .select(AI_CHAT_LOGS_COLUMNS)
    .eq('student_id', studentId)
    .eq('game_id', 'game1')
    .order('created_at', { ascending: true });

  if (error) {
    console.error('fetchStudentGame1ChatLogs error:', error.message);
    return [];
  }

  return (data ?? []).map((row) =>
    mapAiChatLogRowToEntry(row as unknown as AiChatLogRow)
  );
}

export async function insertStudentAiChatLog(params: {
  studentId: string;
  orderId: number;
  sender: 'student' | 'robot';
  message: string;
  category: TutorCategory | null;
}): Promise<void> {
  if (!params.studentId || !params.message.trim()) return;

  const { error } = await supabase.from('ai_chat_logs').insert({
    student_id: params.studentId,
    game_id: 'game1',
    order_id: params.orderId,
    sender: params.sender,
    message: params.message,
    category: params.sender === 'student' ? null : params.category,
  });

  if (error) {
    console.error('insertStudentAiChatLog error:', error.message);
  }
}

// ============================================================================
// SHARED & TEACHER SUPABASE OPERATIONS
// ============================================================================

export async function fetchStudentsByClassId(classId: string): Promise<StudentRecord[]> {
  const { data, error } = await supabase
    .from('students')
    .select(STUDENTS_COLUMNS)
    .eq('class_id', classId)
    .order('full_name', { ascending: true });

  if (error) throw error;
  return (data ?? []).map((row) => mapStudentRow(row as Record<string, unknown>));
}

export async function signInTeacher(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw error;
  return data;
}

export async function signOutTeacher() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function fetchTeacherClasses(teacherId: string): Promise<ClassRecord[]> {
  const { data, error } = await supabase
    .from('classes')
    .select(CLASSES_COLUMNS)
    .eq('teacher_id', teacherId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []).map((row) => mapClassRow(row as Record<string, unknown>));
}

export async function createTeacherClass(params: {
  className: string;
  classCode: string;
  teacherId: string;
}): Promise<ClassRecord> {
  const cleanClassName = params.className.trim().slice(0, 80);
  const cleanClassCode = normalizeClassCode(params.classCode);

  const { data, error } = await supabase
    .from('classes')
    .insert({
      teacher_id: params.teacherId,
      class_code: cleanClassCode,
      class_name: cleanClassName,
      unlocked_games: buildDefaultUnlockedGames(),
    })
    .select(CLASSES_COLUMNS)
    .single();

  if (error) throw error;
  return mapClassRow(data as Record<string, unknown>);
}

export async function updateClassUnlockedGames(
  classId: string,
  unlockedGames: Record<GameId, boolean>
): Promise<ClassRecord> {
  const { data, error } = await supabase
    .from('classes')
    .update({ unlocked_games: unlockedGames })
    .eq('id', classId)
    .select(CLASSES_COLUMNS)
    .single();

  if (error) throw error;
  return mapClassRow(data as Record<string, unknown>);
}

export async function toggleClassGameUnlock(
  classId: string,
  currentUnlocked: UnlockedGamesValue,
  gameId: GameId
): Promise<ClassRecord> {
  const nextMap = toUnlockedGamesMap(currentUnlocked);
  nextMap[gameId] = !nextMap[gameId];
  return updateClassUnlockedGames(classId, nextMap);
}

export async function createStudentInClass(params: {
  classId: string;
  fullName: string;
  pinCode: string;
}): Promise<StudentRecord> {
  const cleanFullName = params.fullName.trim().slice(0, 80);
  const cleanPinCode = params.pinCode.trim();

  const { data, error } = await supabase
    .from('students')
    .insert({
      class_id: params.classId,
      full_name: cleanFullName,
      pin_code: cleanPinCode,
      total_stars: 0,
      unlocked_games_override: null,
      assigned_start_level: buildDefaultAssignedStartLevel(),
    })
    .select(STUDENTS_COLUMNS)
    .single();

  if (error) throw error;
  return mapStudentRow(data as Record<string, unknown>);
}

export async function fetchClassGame1Progress(
  studentIds: string[]
): Promise<GameProgressRow[]> {
  if (studentIds.length === 0) return [];

  const { data, error } = await supabase
    .from('game_progress')
    .select(GAME_PROGRESS_COLUMNS)
    .in('student_id', studentIds)
    .eq('game_id', 'game1');

  if (error) throw error;

  return (data ?? []).map((raw) => {
    const rec = raw as Record<string, unknown>;
    return {
      student_id: String(rec.student_id ?? ''),
      game_id: 'game1' as const,
      order_id: Number(rec.order_id ?? 0),
      level_tier: (rec.level_tier as GameProgressRow['level_tier']) ?? 'nhan_biet',
      completed: Boolean(rec.completed),
      first_try_correct: Boolean(rec.first_try_correct),
      wrong_attempts: Number(rec.wrong_attempts ?? 0) || 0,
      stars_earned: Number(rec.stars_earned ?? 0) || 0,
      updated_at: rec.updated_at ? String(rec.updated_at) : '',
    };
  });
}

export async function fetchClassGame1ChatLogs(
  studentIds: string[]
): Promise<AiChatLogRow[]> {
  if (studentIds.length === 0) return [];

  const { data, error } = await supabase
    .from('ai_chat_logs')
    .select(AI_CHAT_LOGS_COLUMNS)
    .in('student_id', studentIds)
    .eq('game_id', 'game1')
    .order('created_at', { ascending: true });

  if (error) throw error;

  return (data ?? []).map((raw) => {
    const rec = raw as Record<string, unknown>;
    return {
      id: String(rec.id ?? ''),
      student_id: String(rec.student_id ?? ''),
      game_id: 'game1' as const,
      order_id: Number(rec.order_id ?? 1) || 1,
      sender: rec.sender === 'robot' ? 'robot' : 'student',
      message: String(rec.message ?? ''),
      category: (rec.category as TutorCategory | null) ?? null,
      created_at: rec.created_at ? String(rec.created_at) : undefined,
    };
  });
}

export async function updateStudentStartLevel(
  studentId: string,
  currentStartLevel: AssignedStartLevelMap | undefined | null,
  game1Level: Game1StartLevel
): Promise<StudentRecord> {
  const nextStartLevel = buildNextStartLevelPayload(currentStartLevel, game1Level);

  const { data, error } = await supabase
    .from('students')
    .update({ assigned_start_level: nextStartLevel })
    .eq('id', studentId)
    .select(STUDENTS_COLUMNS)
    .single();

  if (error) throw error;
  return mapStudentRow(data as Record<string, unknown>);
}

export async function updateStudentUnlockedOverride(
  studentId: string,
  overrideValue: UnlockedGamesValue
): Promise<StudentRecord> {
  const payloadValue = overrideValue === undefined ? null : overrideValue;

  const { data, error } = await supabase
    .from('students')
    .update({ unlocked_games_override: payloadValue })
    .eq('id', studentId)
    .select(STUDENTS_COLUMNS)
    .single();

  if (error) throw error;
  return mapStudentRow(data as Record<string, unknown>);
}

export async function deleteStudentById(studentId: string): Promise<void> {
  // Clean up child rows first in case FK constraints do not have ON DELETE CASCADE
  await supabase.from('ai_chat_logs').delete().eq('student_id', studentId);
  await supabase.from('game_progress').delete().eq('student_id', studentId);

  const { error } = await supabase.from('students').delete().eq('id', studentId);
  if (error) throw error;
}

// ============================================================================
// ENTRY DIAGNOSTIC TEST (`diagnostic_tests` TABLE)
// ============================================================================

export async function hasCompletedActiveDiagnosticTest(
  studentId: string
): Promise<boolean> {
  if (!studentId) return true;

  const { data, error } = await supabase
    .from('diagnostic_tests')
    .select('id')
    .eq('student_id', studentId)
    .eq('is_active', true)
    .eq('completed', true)
    .limit(1);

  if (error) {
    console.error('hasCompletedActiveDiagnosticTest error:', error.message);
    return false;
  }

  return Array.isArray(data) && data.length > 0;
}

export async function insertDiagnosticTestResult(
  payload: DiagnosticTestInsertPayload
): Promise<{ id: string }> {
  const { data, error } = await supabase
    .from('diagnostic_tests')
    .insert({
      student_id: payload.student_id,
      topic: payload.topic,
      raw_responses: payload.raw_responses,
      telemetry_labeled: payload.telemetry_labeled,
      verification_results: payload.verification_results,
      status_summary: payload.status_summary,
      completed: true,
      is_active: true,
    })
    .select('id')
    .single();

  if (error) throw error;
  return { id: String((data as { id?: unknown } | null)?.id ?? '') };
}

const DIAGNOSTIC_TESTS_COLUMNS =
  'id, student_id, topic, raw_responses, telemetry_labeled, verification_results, status_summary, competency_level, ai_report, completed, is_active, created_at, updated_at';

function mapDiagnosticTestRow(row: Record<string, unknown>): DiagnosticTestRecord {
  const rawLevel = Number(row.competency_level);
  const competencyLevel: CompetencyLevel | null =
    rawLevel === 1 || rawLevel === 2 || rawLevel === 3 ? rawLevel : null;

  return {
    id: String(row.id ?? ''),
    student_id: String(row.student_id ?? ''),
    topic: String(row.topic ?? ''),
    raw_responses: Array.isArray(row.raw_responses) ? row.raw_responses : [],
    telemetry_labeled: Array.isArray(row.telemetry_labeled)
      ? (row.telemetry_labeled as DiagnosticTestRecord['telemetry_labeled'])
      : [],
    verification_results: Array.isArray(row.verification_results)
      ? (row.verification_results as DiagnosticTestRecord['verification_results'])
      : [],
    status_summary: (row.status_summary ?? {
      MASTERED: 0,
      SLOW_MASTERY: 0,
      SUSPECTED_GUESS: 0,
      COGNITIVE_STRUGGLE: 0,
      CARELESS_RUSH: 0,
    }) as DiagnosticTestRecord['status_summary'],
    competency_level: competencyLevel,
    ai_report:
      row.ai_report && typeof row.ai_report === 'object'
        ? (row.ai_report as DiagnosticAiReport)
        : null,
    completed: Boolean(row.completed),
    is_active: Boolean(row.is_active),
    created_at: row.created_at ? String(row.created_at) : undefined,
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export async function updateDiagnosticTestAiReport(params: {
  diagnosticId: string;
  competencyLevel: CompetencyLevel;
  aiReport: DiagnosticAiReport;
}): Promise<DiagnosticTestRecord> {
  const { data, error } = await supabase
    .from('diagnostic_tests')
    .update({
      competency_level: params.competencyLevel,
      ai_report: params.aiReport,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.diagnosticId)
    .select(DIAGNOSTIC_TESTS_COLUMNS)
    .single();

  if (error) throw error;
  return mapDiagnosticTestRow(data as Record<string, unknown>);
}

export async function fetchLatestStudentDiagnosticTest(
  studentId: string
): Promise<DiagnosticTestRecord | null> {
  if (!studentId) return null;

  const { data, error } = await supabase
    .from('diagnostic_tests')
    .select(DIAGNOSTIC_TESTS_COLUMNS)
    .eq('student_id', studentId)
    .eq('is_active', true)
    .eq('completed', true)
    .order('created_at', { ascending: false })
    .limit(1);

  if (error) {
    console.error('fetchLatestStudentDiagnosticTest error:', error.message);
    return null;
  }

  const row = data?.[0];
  return row ? mapDiagnosticTestRow(row as Record<string, unknown>) : null;
}

export async function fetchClassDiagnosticTests(
  studentIds: string[]
): Promise<Record<string, DiagnosticTestRecord>> {
  const result: Record<string, DiagnosticTestRecord> = {};
  if (studentIds.length === 0) return result;

  const { data, error } = await supabase
    .from('diagnostic_tests')
    .select(DIAGNOSTIC_TESTS_COLUMNS)
    .in('student_id', studentIds)
    .eq('is_active', true)
    .eq('completed', true)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('fetchClassDiagnosticTests error:', error.message);
    return result;
  }

  for (const raw of data ?? []) {
    const mapped = mapDiagnosticTestRow(raw as Record<string, unknown>);
    if (!result[mapped.student_id]) {
      result[mapped.student_id] = mapped;
    }
  }
  return result;
}

export async function applyDiagnosticRoutingToStudent(params: {
  studentId: string;
  currentStartLevel: AssignedStartLevelMap | null | undefined;
  recommendedStartLevels: Record<GameId, 1 | 2 | 3>;
  recommendedUnlocks?: Record<GameId, boolean>;
}): Promise<StudentRecord> {
  const current = normalizeAssignedStartLevel(params.currentStartLevel);
  const nextStartLevel: AssignedStartLevelMap = {
    game1: params.recommendedStartLevels.game1 ?? current.game1,
    game2: params.recommendedStartLevels.game2 ?? current.game2,
    game3: params.recommendedStartLevels.game3 ?? current.game3,
    game4: params.recommendedStartLevels.game4 ?? current.game4,
  };

  const updateBody: Record<string, unknown> = {
    assigned_start_level: nextStartLevel,
  };
  if (params.recommendedUnlocks) {
    updateBody.unlocked_games_override = {
      game1: true,
      game2: Boolean(params.recommendedUnlocks.game2),
      game3: Boolean(params.recommendedUnlocks.game3),
      game4: Boolean(params.recommendedUnlocks.game4),
    };
  }

  const { data, error } = await supabase
    .from('students')
    .update(updateBody)
    .eq('id', params.studentId)
    .select(STUDENTS_COLUMNS)
    .single();

  if (error) throw error;
  return mapStudentRow(data as Record<string, unknown>);
}

export async function requestAiDiagnosticReport(params: {
  studentName: string;
  topic: string;
  telemetryLabeled: DiagnosticTestRecord['telemetry_labeled'];
  verificationResults: DiagnosticTestRecord['verification_results'];
  statusSummary: DiagnosticTestRecord['status_summary'];
}): Promise<DiagnosticAiReport> {
  const res = await fetch('/api/diagnostic-report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const data = (await res.json().catch(() => ({}))) as {
    report?: DiagnosticAiReport;
    message?: string;
    error?: string;
  };

  if (!res.ok || !data.report) {
    throw new Error(
      data.message || 'Chưa thể tạo báo cáo phân tích AI Tầng 2 lúc này. Vui lòng thử lại nhé!'
    );
  }

  return data.report;
}


