export type GameId = 'game1' | 'game2' | 'game3' | 'game4';

export type UnlockedGamesMap = Partial<Record<GameId, boolean | null>>;
export type UnlockedGamesValue = UnlockedGamesMap | string[] | null | undefined;
export type AssignedStartLevelMap = Record<GameId, number>;

export interface ClassRecord {
  id: string;
  teacher_id: string | null;
  class_code: string;
  class_name: string;
  unlocked_games: UnlockedGamesValue;
  created_at?: string;
}

export interface StudentRecord {
  id: string;
  class_id: string;
  full_name: string;
  pin_code: string;
  total_stars: number;
  unlocked_games_override: UnlockedGamesValue;
  assigned_start_level: AssignedStartLevelMap;
  created_at?: string;
}

/**
 * Stored in client session without sensitive pin_code.
 */
export interface StudentSession {
  studentId: string;
  fullName: string;
  classId: string;
  className: string;
  classCode: string;
  totalStars: number;
  classUnlockedGames: UnlockedGamesValue;
  studentUnlockedOverride: UnlockedGamesValue;
  assignedStartLevel?: AssignedStartLevelMap;
}

export interface IslandGameMeta {
  id: GameId;
  orderIndex: number;
  title: string;
  topics: string;
  shortTag: string;
  image: string;
  accentBg: string;
  accentBorder: string;
  playable: boolean;
}

export const ISLAND_GAMES: IslandGameMeta[] = [
  {
    id: 'game1',
    orderIndex: 1,
    title: 'Quán Ăn Siêu Tốc',
    topics: 'Khái niệm, Phép chia, Cộng – Trừ phân số',
    shortTag: 'Trạm 1 · Tiệm Bánh & Pha Chế',
    image: '/src/assets/images/pizzeria_window_bg_1796995533832.jpg',
    accentBg: 'bg-amber-500',
    accentBorder: 'border-[#8D5524]',
    playable: true,
  },
  {
    id: 'game2',
    orderIndex: 2,
    title: 'Phiêu Lưu Xây Cầu',
    topics: 'Quy đồng, Trừ, Nhân diện tích',
    shortTag: 'Trạm 2 · Hẻm Núi Thác Nước',
    image: '/src/assets/images/loc_bridge_adventure_1797581212183.jpg',
    accentBg: 'bg-emerald-600',
    accentBorder: 'border-emerald-900',
    playable: false,
  },
  {
    id: 'game3',
    orderIndex: 3,
    title: 'Đường Đua Tỉ Lệ',
    topics: 'Rút gọn, So sánh, Phân số đảo ngược',
    shortTag: 'Trạm 3 · Vịnh Biển Nắng Vàng',
    image: '/src/assets/images/loc_ratio_racetrack_1797581212205.jpg',
    accentBg: 'bg-sky-600',
    accentBorder: 'border-sky-900',
    playable: false,
  },
  {
    id: 'game4',
    orderIndex: 4,
    title: 'Xưởng Pha Chế Dây Chuyền',
    topics: 'Nhân, Chia, Tìm phân số của một số',
    shortTag: 'Trạm 4 · Xưởng Cam & Dâu',
    image: '/src/assets/images/loc_juice_factory_1797581213352.jpg',
    accentBg: 'bg-orange-500',
    accentBorder: 'border-orange-900',
    playable: false,
  },
];

export const STUDENT_SESSION_STORAGE_KEY = 'daotile_student_session_v1';

export function buildDefaultUnlockedGames(): Record<GameId, boolean> {
  return {
    game1: true,
    game2: false,
    game3: false,
    game4: false,
  };
}

export function buildDefaultAssignedStartLevel(): AssignedStartLevelMap {
  return {
    game1: 1,
    game2: 1,
    game3: 1,
    game4: 1,
  };
}

export function normalizeAssignedStartLevel(raw: unknown): AssignedStartLevelMap {
  const defaults = buildDefaultAssignedStartLevel();
  if (!raw || typeof raw !== 'object') return defaults;
  const rec = raw as Record<string, unknown>;
  const readLevel = (key: GameId): number => {
    const val = Number(rec[key]);
    return Number.isInteger(val) && val >= 1 ? val : defaults[key];
  };
  return {
    game1: readLevel('game1'),
    game2: readLevel('game2'),
    game3: readLevel('game3'),
    game4: readLevel('game4'),
  };
}

export function normalizeClassCode(raw: string): string {
  return raw.trim().replace(/\s+/g, '').toUpperCase();
}

export function isValidClassCode(raw: string): boolean {
  const normalized = normalizeClassCode(raw);
  return /^[A-Z0-9_-]{2,20}$/.test(normalized);
}

export function isValidPin(pin: string): boolean {
  return /^\d{4}$/.test(pin.trim());
}

export function verifyStudentPin(enteredPin: string, storedPin: string | number | null | undefined): boolean {
  const cleanEntered = enteredPin.trim();
  const cleanStored = storedPin === null || storedPin === undefined ? '' : String(storedPin).trim();
  if (!isValidPin(cleanEntered) || cleanStored.length === 0) {
    return false;
  }
  return cleanEntered === cleanStored;
}

function readUnlockFromValue(source: UnlockedGamesValue, gameId: GameId): boolean | undefined {
  if (!source) return undefined;
  if (Array.isArray(source)) {
    return source.includes(gameId);
  }
  if (typeof source === 'object') {
    const val = (source as Record<string, unknown>)[gameId];
    if (typeof val === 'boolean') {
      return val;
    }
  }
  return undefined;
}

/**
 * Resolves whether a game is unlocked for a student using strict priority:
 * 1. `students.unlocked_games_override` if an explicit boolean is set for `gameId`
 * 2. Otherwise `classes.unlocked_games`
 * 3. Fallback default: `game1` open, `game2`–`game4` locked
 */
export function resolveGameUnlocked(
  gameId: GameId,
  classUnlockedGames: UnlockedGamesValue,
  studentOverride: UnlockedGamesValue
): boolean {
  const overrideVal = readUnlockFromValue(studentOverride, gameId);
  if (typeof overrideVal === 'boolean') {
    return overrideVal;
  }

  const classVal = readUnlockFromValue(classUnlockedGames, gameId);
  if (typeof classVal === 'boolean') {
    return classVal;
  }

  return gameId === 'game1';
}

export function toUnlockedGamesMap(source: UnlockedGamesValue): Record<GameId, boolean> {
  return {
    game1: resolveGameUnlocked('game1', source, null),
    game2: resolveGameUnlocked('game2', source, null),
    game3: resolveGameUnlocked('game3', source, null),
    game4: resolveGameUnlocked('game4', source, null),
  };
}

export function formatSupabaseError(err: unknown, fallback = 'Không thể kết nối máy chủ, vui lòng thử lại.'): string {
  if (!err || typeof err !== 'object') return fallback;
  const rec = err as { code?: string; message?: string };
  const code = rec.code ?? '';
  const msg = (rec.message ?? '').toLowerCase();

  if (code === '42501' || msg.includes('permission denied') || msg.includes('row-level security')) {
    return 'Cơ sở dữ liệu chưa mở quyền truy cập (RLS/GRANT) cho bảng này trên Supabase. Thầy/cô vui lòng kiểm tra lại quyền bảng classes và students.';
  }
  if (code === '23505' || msg.includes('duplicate key')) {
    return 'Mã lớp này đã tồn tại rồi. Vui lòng chọn một Mã lớp khác nhé!';
  }
  if (msg.includes('invalid login credentials')) {
    return 'Email hoặc mật khẩu chưa chính xác. Thầy/cô vui lòng kiểm tra lại nhé!';
  }
  if (msg.includes('email not confirmed')) {
    return 'Tài khoản email này chưa được xác nhận trên Supabase Auth.';
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'Mạng đang chập chờn, chưa kết nối được tới Đảo Tỉ Lệ. Vui lòng thử lại sau vài giây!';
  }
  return rec.message ? rec.message : fallback;
}

export function saveStudentSession(session: StudentSession): void {
  try {
    const safeCopy: StudentSession = {
      studentId: session.studentId,
      fullName: session.fullName,
      classId: session.classId,
      className: session.className,
      classCode: session.classCode,
      totalStars: Number.isFinite(session.totalStars) ? session.totalStars : 0,
      classUnlockedGames: session.classUnlockedGames ?? null,
      studentUnlockedOverride: session.studentUnlockedOverride ?? null,
      assignedStartLevel: normalizeAssignedStartLevel(session.assignedStartLevel),
    };
    localStorage.setItem(STUDENT_SESSION_STORAGE_KEY, JSON.stringify(safeCopy));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadStudentSession(): StudentSession | null {
  try {
    const raw = localStorage.getItem(STUDENT_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StudentSession>;
    if (!parsed || typeof parsed.studentId !== 'string' || typeof parsed.fullName !== 'string') {
      return null;
    }
    return {
      studentId: parsed.studentId,
      fullName: parsed.fullName,
      classId: typeof parsed.classId === 'string' ? parsed.classId : '',
      className: typeof parsed.className === 'string' ? parsed.className : '',
      classCode: typeof parsed.classCode === 'string' ? parsed.classCode : '',
      totalStars: typeof parsed.totalStars === 'number' && Number.isFinite(parsed.totalStars) ? parsed.totalStars : 0,
      classUnlockedGames: parsed.classUnlockedGames ?? null,
      studentUnlockedOverride: parsed.studentUnlockedOverride ?? null,
      assignedStartLevel: normalizeAssignedStartLevel(parsed.assignedStartLevel),
    };
  } catch {
    return null;
  }
}

export function clearStudentSession(): void {
  try {
    localStorage.removeItem(STUDENT_SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
