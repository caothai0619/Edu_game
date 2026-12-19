import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultAssignedStartLevel,
  buildDefaultUnlockedGames,
  formatSupabaseError,
  ISLAND_GAMES,
  isValidClassCode,
  isValidPin,
  normalizeAssignedStartLevel,
  normalizeClassCode,
  resolveGameUnlocked,
  verifyStudentPin,
} from './islandLogic';

test('ISLAND_GAMES defines all 4 games in exact curriculum order', () => {
  assert.equal(ISLAND_GAMES.length, 4);
  assert.deepEqual(
    ISLAND_GAMES.map((g) => g.id),
    ['game1', 'game2', 'game3', 'game4']
  );
  assert.equal(ISLAND_GAMES[0].title, 'Quán Ăn Siêu Tốc');
  assert.equal(ISLAND_GAMES[1].title, 'Phiêu Lưu Xây Cầu');
  assert.equal(ISLAND_GAMES[2].title, 'Đường Đua Tỉ Lệ');
  assert.equal(ISLAND_GAMES[3].title, 'Xưởng Pha Chế Dây Chuyền');
});

test('normalizeClassCode and isValidClassCode handle case-insensitivity and whitespace', () => {
  assert.equal(normalizeClassCode('  4a1 '), '4A1');
  assert.equal(normalizeClassCode('lop 4b'), 'LOP4B');
  assert.equal(isValidClassCode('4a1'), true);
  assert.equal(isValidClassCode('4A_2026'), true);
  assert.equal(isValidClassCode(' '), false);
  assert.equal(isValidClassCode('A'), false);
});

test('isValidPin and verifyStudentPin enforce strict 4-digit PIN checks', () => {
  assert.equal(isValidPin('1234'), true);
  assert.equal(isValidPin('0007'), true);
  assert.equal(isValidPin('123'), false);
  assert.equal(isValidPin('12a4'), false);
  assert.equal(verifyStudentPin('2468', '2468'), true);
  assert.equal(verifyStudentPin('2468', 2468), true);
  assert.equal(verifyStudentPin('2469', '2468'), false);
  assert.equal(verifyStudentPin('246', '246'), false);
});

test('resolveGameUnlocked prioritizes student override over class unlock state', () => {
  const classState = { game1: true, game2: false, game3: true, game4: false };

  // No override -> uses class state
  assert.equal(resolveGameUnlocked('game1', classState, null), true);
  assert.equal(resolveGameUnlocked('game2', classState, null), false);
  assert.equal(resolveGameUnlocked('game3', classState, undefined), true);

  // Student override true overrides class false
  assert.equal(resolveGameUnlocked('game2', classState, { game2: true }), true);

  // Student override false overrides class true
  assert.equal(resolveGameUnlocked('game1', classState, { game1: false }), false);

  // Explicit null in override falls back to class state
  assert.equal(resolveGameUnlocked('game3', classState, { game3: null }), true);
  assert.equal(resolveGameUnlocked('game2', classState, { game2: null }), false);

  // Array format for class unlocked_games works cleanly
  assert.equal(resolveGameUnlocked('game1', ['game1', 'game4'], null), true);
  assert.equal(resolveGameUnlocked('game4', ['game1', 'game4'], null), true);
  assert.equal(resolveGameUnlocked('game2', ['game1', 'game4'], null), false);

  // Missing both -> game1 defaults open, game2-4 default locked
  assert.equal(resolveGameUnlocked('game1', null, null), true);
  assert.equal(resolveGameUnlocked('game2', null, null), false);
});

test('formatSupabaseError produces friendly Vietnamese messages', () => {
  assert.match(formatSupabaseError({ code: '42501', message: 'permission denied' }), /RLS\/GRANT/);
  assert.match(formatSupabaseError({ code: '23505', message: 'duplicate key' }), /đã tồn tại/);
  assert.match(formatSupabaseError({ message: 'Invalid login credentials' }), /Email hoặc mật khẩu/);
});

test('default Supabase jsonb payloads match exact schema defaults', () => {
  assert.deepEqual(buildDefaultUnlockedGames(), {
    game1: true,
    game2: false,
    game3: false,
    game4: false,
  });
  assert.deepEqual(buildDefaultAssignedStartLevel(), {
    game1: 1,
    game2: 1,
    game3: 1,
    game4: 1,
  });
  assert.deepEqual(normalizeAssignedStartLevel({ game1: 3, game2: 0, game3: '2' }), {
    game1: 3,
    game2: 1,
    game3: 2,
    game4: 1,
  });
});
