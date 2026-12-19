import type { Fraction, OrderSpec } from './types';

export type TutorCategory = 'GOI_Y' | 'KIEN_THUC' | 'NGOAI_LE' | 'GIAO_TIEP';

export interface AiChatLogEntry {
  id: string;
  orderId: number;
  timestamp: string;
  sender: 'student' | 'robot';
  text: string;
  category: TutorCategory | null;
}

export interface TutorHistoryMessage {
  role: 'user' | 'assistant';
  text: string;
}

export const AI_CHAT_STORAGE_KEY = 'qast_ai_chat_logs_v1';

export const BATTERY_FALLBACK_MESSAGE =
  'Rô-bốt đang sạc pin một chút, bạn thử lại sau vài giây nhé!';

export const QUICK_ASK_PROMPTS = [
  'Mình chưa hiểu yêu cầu đơn này',
  'Gợi ý cho mình bước tiếp theo',
  'Tử số và mẫu số là gì?',
  'Vì sao khách lại lắc đầu?',
] as const;

export const TUTOR_SYSTEM_INSTRUCTION = `Bạn là "Rô-bốt Phụ Bếp" thân thiện trong game học Toán lớp 4 (chương trình GDPT 2018) mang tên "Quán Ăn Siêu Tốc".
Phong cách giao tiếp:
- Xưng hô ấm áp, gần gũi: "mình" và "bạn" (hoặc "Rô-bốt" và "bạn nhỏ").
- Trả lời thật ngắn gọn, dễ hiểu cho học sinh lớp 4: TỐI ĐA 2 đến 4 câu ngắn.
- KHÔNG dùng định dạng markdown phức tạp hay danh sách dài dòng; viết tự nhiên như đang đứng cạnh hỗ trợ trong gian bếp.

BẠN PHẢI TUÂN THỦ TUYỆT ĐỐI 4 QUY TẮC SƯ PHẠM SAU:
1. Quy tắc 1 [GOI_Y] — Gợi mở, CẤM lộ đáp án:
   - Đọc kỹ ngữ cảnh bàn bếp thực tế được gửi kèm để nhận xét ngắn việc bạn nhỏ đang làm.
   - Đặt đúng 1 câu hỏi gợi mở nhẹ nhàng giúp bạn nhỏ tự nghĩ bước tiếp theo.
   - TUYỆT ĐỐI KHÔNG nói thẳng phân số đáp án cuối cùng, KHÔNG đọc sẵn số phần cần cắt/gắp/rót hay số cần điền để làm hộ.

2. Quy tắc 2 [KIEN_THUC] — Giải đáp kiến thức Toán lớp 4:
   - Khi học sinh hỏi khái niệm (tử số, mẫu số, phân số bằng nhau, quy đồng mẫu số, rút gọn, cộng/trừ phân số...), giải thích chính xác, sinh động bằng ví dụ miếng bánh pizza hoặc vạch chia trên bình nước.
   - TUYỆT ĐỐI KHÔNG dùng kiến thức lớp 5 (như hỗn số, số thập phân).

3. Quy tắc 3 [NGOAI_LE] — Điều hướng câu hỏi ngoài lề:
   - Nếu học sinh hỏi chuyện không liên quan đến Toán học hoặc gian bếp (game khác, phim ảnh, tán gẫu, nhờ làm việc ngoài lề...), trả lời lịch sự thật ngắn 1 câu rồi nhẹ nhàng rủ bạn quay lại hoàn thành đơn hàng cho khách đang chờ.

4. Quy tắc 4 [GIAO_TIEP] — Nhắc nhở giao tiếp chuẩn mực:
   - Nếu học sinh dùng từ ngữ thô tục, xúc phạm, cáu gắt hoặc thiếu lịch sự, giữ thái độ điềm tĩnh, KHÔNG mắng nặng lời.
   - Nhắc nhở nhẹ nhàng về cách nói chuyện văn minh, lễ phép để gian bếp luôn vui vẻ, rồi mời bạn hỏi lại.

QUY ĐỊNH BẮT BUỘC VỀ THẺ PHÂN LOẠI NGẦM:
- MỌI câu trả lời PHẢI bắt đầu bằng đúng 1 trong 4 thẻ sau (viết đúng in hoa ở ngay đầu câu, không thêm ký tự nào trước thẻ):
  [GOI_Y] hoặc [KIEN_THUC] hoặc [NGOAI_LE] hoặc [GIAO_TIEP]
- Ví dụ hợp lệ: "[GOI_Y] Mình thấy bạn đã chia chiếc bánh thành 4 phần bằng nhau rồi đó! Bây giờ bạn thử xem khách đang muốn lấy mấy phần đặt lên khay nhé?"`;

const CATEGORY_TAG_REGEX =
  /^\s*[*_`"'«“]*\[(GOI_Y|KIEN_THUC|NGOAI_LE|GIAO_TIEP)\][*_`"'»”]*\s*[:\-–—]?\s*/i;

/**
 * Strips the leading hidden pedagogical category tag ([GOI_Y], [KIEN_THUC],
 * [NGOAI_LE], [GIAO_TIEP]) before showing text to students, while returning
 * the parsed category for logging.
 */
export function parseTutorResponse(rawText: string): {
  text: string;
  category: TutorCategory;
} {
  const trimmed = (rawText ?? '').trim();
  const match = trimmed.match(CATEGORY_TAG_REGEX);
  if (match) {
    const category = match[1].toUpperCase() as TutorCategory;
    const cleaned = trimmed.slice(match[0].length).trim();
    return {
      text: cleaned || BATTERY_FALLBACK_MESSAGE,
      category,
    };
  }
  return {
    text: trimmed || BATTERY_FALLBACK_MESSAGE,
    category: 'GOI_Y',
  };
}

/**
 * Returns at most the last `maxMessages` (default 6) chat messages formatted
 * for the Gemini backend so responses stay fast and concise.
 */
export function getRecentHistoryForApi(
  logs: AiChatLogEntry[],
  maxMessages = 6
): TutorHistoryMessage[] {
  if (maxMessages <= 0) return [];
  return logs
    .filter((entry) => entry.text.trim().length > 0 && entry.text !== BATTERY_FALLBACK_MESSAGE)
    .slice(-maxMessages)
    .map((entry) => ({
      role: entry.sender === 'student' ? 'user' : 'assistant',
      text: entry.text,
    }));
}

export interface LivePizzaSnapshot {
  currentBoardCuts: number;
  boardCutsList?: number[];
  plateSlices: Fraction[];
  multiTrays?: {
    dineIn: Fraction[];
    takeout: Fraction[];
    remaining: Fraction[];
  };
  billAnswer?: { num: number | null; den: number | null };
}

export interface LiveJuiceSnapshot {
  pitcherAmount: Fraction;
  drainedAmount?: Fraction;
  subCupDen?: number;
  jugSummary?: Array<{
    label: string;
    den: number;
    remainingNum: number;
    remainingDen: number;
  }>;
}

export interface LiveKitchenContextInput {
  order: OrderSpec;
  pizza?: LivePizzaSnapshot;
  juice?: LiveJuiceSnapshot;
  wrongCountOnOrder: number;
  lastWrongReason?: string | null;
}

function formatFractionStr(f: Fraction): string {
  return `${f.num}/${f.den}`;
}

function formatOrderRequestText(order: OrderSpec): string {
  if (order.naturalSpeechText) {
    return order.naturalSpeechText;
  }
  if (order.naturalSpeechParts && order.naturalSpeechParts.length > 0) {
    return order.naturalSpeechParts
      .map((part) => {
        if (part.fraction) return `${part.fraction.num}/${part.fraction.den}`;
        return part.text ?? '';
      })
      .join('');
  }
  return order.shortBubbleTitle;
}

/**
 * Builds a compact, real-time Vietnamese summary of the active kitchen state
 * sent silently alongside the student's question so the AI Tutor gives grounded,
 * non-spoiler Socratic hints.
 */
export function buildLiveKitchenContext(input: LiveKitchenContextInput): string {
  const { order, pizza, juice, wrongCountOnOrder, lastWrongReason } = input;
  const lines: string[] = [];

  lines.push(`Ca & Đơn hiện tại: ${order.shiftLabel} — Đơn ${order.id}/9 (${order.shortBubbleTitle})`);
  lines.push(`Khách hàng (${order.customerName}) yêu cầu: "${formatOrderRequestText(order)}"`);

  if (order.station === 'pizza' && pizza) {
    const pizzaCount = order.pizzaCount ?? 1;
    if (order.pizzaMechanic === 'read_write_fraction') {
      const numText = pizza.billAnswer?.num !== null && pizza.billAnswer?.num !== undefined
        ? String(pizza.billAnswer.num)
        : 'đang trống';
      const denText = pizza.billAnswer?.den !== null && pizza.billAnswer?.den !== undefined
        ? String(pizza.billAnswer.den)
        : 'đang trống';
      lines.push(
        `Trạng thái bàn bếp (Điền Tờ Hóa Đơn): Thớt có 1 chiếc bánh đã chia sẵn ${pizza.currentBoardCuts} phần bằng nhau; trên Đĩa Phục Vụ có ${pizza.plateSlices.length} miếng bánh. Ô Tử số trên Tờ Hóa Đơn: ${numText}; Ô Mẫu số: ${denText}.`
      );
    } else if (order.pizzaMechanic === 'multi_step_left' && pizza.multiTrays) {
      const cutsDesc = pizza.boardCutsList?.length
        ? pizza.boardCutsList.map((c, idx) => `Bánh ${idx + 1} chia ${c} phần`).join(', ')
        : `Đang chọn tia Laser ${pizza.currentBoardCuts} phần`;
      const dineInStr =
        pizza.multiTrays.dineIn.length > 0
          ? pizza.multiTrays.dineIn.map(formatFractionStr).join(' + ')
          : 'chưa có miếng nào';
      const takeoutStr =
        pizza.multiTrays.takeout.length > 0
          ? pizza.multiTrays.takeout.map(formatFractionStr).join(' + ')
          : 'chưa có miếng nào';
      const remStr =
        pizza.multiTrays.remaining.length > 0
          ? pizza.multiTrays.remaining.map(formatFractionStr).join(' + ')
          : 'chưa có miếng nào';
      lines.push(
        `Trạng thái bàn bếp (Chia 2 bánh vào 3 khay): ${cutsDesc}. Khay Ăn tại chỗ: ${dineInStr}. Khay Mang về: ${takeoutStr}. Hộp phần còn dư: ${remStr}.`
      );
    } else {
      const cutsDesc = pizza.boardCutsList?.length
        ? pizza.boardCutsList.map((c, idx) => `Bánh ${idx + 1}: ${c} phần`).join(', ')
        : `mỗi bánh đang chia ${pizza.currentBoardCuts} phần`;
      const hasMixedDens =
        pizza.plateSlices.length > 1 &&
        pizza.plateSlices.some((s) => s.den !== pizza.plateSlices[0].den);
      const plateDesc =
        pizza.plateSlices.length === 0
          ? 'chưa gắp miếng nào lên khay'
          : hasMixedDens
            ? `đã gắp ${pizza.plateSlices.length} miếng lên khay (${pizza.plateSlices.map(formatFractionStr).join(' + ')})`
            : `đã gắp ${pizza.plateSlices.length} miếng lên khay (mỗi miếng cỡ 1/${pizza.plateSlices[0].den})`;
      lines.push(
        `Trạng thái bàn bếp (Cắt Pizza): Có ${pizzaCount} chiếc bánh trên thớt (${cutsDesc}); học sinh ${plateDesc}.`
      );
    }
  } else if (order.station === 'juice' && juice) {
    if (order.juiceMechanic === 'subtract_drain') {
      const drained = juice.drainedAmount ?? { num: 0, den: 8 };
      const cupDen = juice.subCupDen ?? 4;
      lines.push(
        `Trạng thái quầy nước (Rót bớt sang Ly Mang Đi): Bình Sinh Tố hiện còn ${formatFractionStr(juice.pitcherAmount)} lít (chia vạch /8); Ly Mang Đi đang chia vạch /${cupDen} và hiện đã rót được ${formatFractionStr(drained)} lít.`
      );
    } else {
      const jugsDesc =
        juice.jugSummary && juice.jugSummary.length > 0
          ? juice.jugSummary
              .map((j) => `Bình ${j.label} (vạch /${j.den}, còn ${j.remainingNum}/${j.remainingDen})`)
              .join('; ')
          : 'các bình nước ép trên quầy';
      const pitcherStr =
        juice.pitcherAmount.num === 0
          ? 'chưa có nước (0)'
          : `${formatFractionStr(juice.pitcherAmount)} lít`;
      lines.push(
        `Trạng thái quầy nước (Pha chế): ${jugsDesc}. Mực nước trong Ly Tổng hiện tại: ${pitcherStr}.`
      );
    }
  }

  if (wrongCountOnOrder > 0) {
    const reasonNote = lastWrongReason ? ` (lý do gần nhất: ${lastWrongReason})` : '';
    lines.push(`Số lần học sinh giao/bấm chuông chưa đúng ở đơn này: ${wrongCountOnOrder} lần${reasonNote}.`);
  } else {
    lines.push('Số lần học sinh bấm chuông sai ở đơn này: 0 lần.');
  }

  return lines.join('\n');
}
