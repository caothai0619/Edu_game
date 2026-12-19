import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BATTERY_FALLBACK_MESSAGE,
  buildLiveKitchenContext,
  getRecentHistoryForApi,
  parseTutorResponse,
  type AiChatLogEntry,
} from './aiTutor';
import { getOrderById } from './orders';

test('parseTutorResponse strips leading hidden category tags cleanly and preserves category', () => {
  const r1 = parseTutorResponse('[GOI_Y] Bạn đếm thử bánh đang chia mấy phần nhé!');
  assert.equal(r1.category, 'GOI_Y');
  assert.equal(r1.text, 'Bạn đếm thử bánh đang chia mấy phần nhé!');

  const r2 = parseTutorResponse('  [KIEN_THUC]: Tử số là số phần đã lấy trên đĩa đó bạn!');
  assert.equal(r2.category, 'KIEN_THUC');
  assert.equal(r2.text, 'Tử số là số phần đã lấy trên đĩa đó bạn!');

  const r3 = parseTutorResponse('[NGOAI_LE] Hôm nay trời đẹp lắm, nhưng mình quay lại bếp nhé!');
  assert.equal(r3.category, 'NGOAI_LE');
  assert.equal(r3.text, 'Hôm nay trời đẹp lắm, nhưng mình quay lại bếp nhé!');

  const r4 = parseTutorResponse('**[GIAO_TIEP]** Chúng mình nói chuyện nhẹ nhàng để gian bếp vui vẻ nhé!');
  assert.equal(r4.category, 'GIAO_TIEP');
  assert.equal(r4.text, 'Chúng mình nói chuyện nhẹ nhàng để gian bếp vui vẻ nhé!');

  const fallback = parseTutorResponse('Không có thẻ phân loại');
  assert.equal(fallback.category, 'GOI_Y');
  assert.equal(fallback.text, 'Không có thẻ phân loại');
});

test('getRecentHistoryForApi limits to at most 6 recent valid messages and filters fallback errors', () => {
  const logs: AiChatLogEntry[] = Array.from({ length: 10 }).map((_, idx) => ({
    id: `m-${idx}`,
    orderId: 1,
    timestamp: new Date(1700000000000 + idx * 1000).toISOString(),
    sender: idx % 2 === 0 ? 'student' : 'robot',
    text: idx === 7 ? BATTERY_FALLBACK_MESSAGE : `Tin nhắn ${idx}`,
    category: idx % 2 === 0 ? null : 'GOI_Y',
  }));

  const recent = getRecentHistoryForApi(logs, 6);
  assert.equal(recent.length, 6);
  assert.equal(recent.some((m) => m.text === BATTERY_FALLBACK_MESSAGE), false);
  assert.equal(recent[recent.length - 1].text, 'Tin nhắn 9');
  assert.equal(recent[recent.length - 1].role, 'assistant');
  assert.equal(recent[recent.length - 2].role, 'user');
});

test('buildLiveKitchenContext captures real-time pizza, mixed slices, juice, and wrong attempts', () => {
  const order1 = getOrderById(1);
  const ctx1 = buildLiveKitchenContext({
    order: order1,
    pizza: {
      currentBoardCuts: 4,
      boardCutsList: [4],
      plateSlices: [
        { num: 1, den: 4 },
        { num: 1, den: 4 },
      ],
    },
    wrongCountOnOrder: 2,
    lastWrongReason: 'too_little',
  });
  assert.match(ctx1, /Đơn 1\/9/);
  assert.match(ctx1, /Bánh 1: 4 phần/);
  assert.match(ctx1, /đã gắp 2 miếng lên khay/);
  assert.match(ctx1, /2 lần/);

  const order4 = getOrderById(4);
  const ctx4 = buildLiveKitchenContext({
    order: order4,
    pizza: {
      currentBoardCuts: 4,
      boardCutsList: [2, 4, 4],
      plateSlices: [
        { num: 1, den: 2 },
        { num: 1, den: 4 },
      ],
    },
    wrongCountOnOrder: 0,
  });
  assert.match(ctx4, /1\/2 \+ 1\/4/);

  const order6 = getOrderById(6);
  const ctx6 = buildLiveKitchenContext({
    order: order6,
    juice: {
      pitcherAmount: { num: 6, den: 8 },
      drainedAmount: { num: 1, den: 8 },
      subCupDen: 8,
    },
    wrongCountOnOrder: 0,
  });
  assert.match(ctx6, /Đơn 6\/9/);
  assert.match(ctx6, /6\/8 lít/);
  assert.match(ctx6, /vạch \/8/);
  assert.match(ctx6, /1\/8 lít/);
});
