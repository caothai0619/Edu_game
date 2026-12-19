import type { GameId } from '../lib/islandLogic';

export type CognitiveLevel = 1 | 2 | 3;
export type OptionKey = 'A' | 'B' | 'C' | 'D';

export interface DiagnosticOption {
  key: OptionKey;
  label: string;
}

export type DiagnosticVisual =
  | { type: 'fraction_bar'; total: number; filled: number; color: string; label?: string }
  | { type: 'fraction_circle'; total: number; filled: number; color: string; label?: string }
  | { type: 'rectangle_area'; widthLabel: string; heightLabel: string; unit?: string }
  | { type: 'pizza_story'; total: number; part1: number; part2: number; label1: string; label2: string }
  | { type: 'orange_group'; total: number; numerator: number; denominator: number };

export interface DiagnosticQuestion {
  question_id: string;
  game_id: GameId;
  knowledge_unit: string;
  cognitive_level: CognitiveLevel;
  min_time_sec: number;
  target_time_sec: number;
  prompt: string;
  tts_text: string;
  visual?: DiagnosticVisual;
  options: DiagnosticOption[];
  correct_option: OptionKey;
  error_mapping: Partial<Record<OptionKey, string>>;
}

export interface VerificationQuestion extends DiagnosticQuestion {
  parent_question_id: string;
}

export const DIAGNOSTIC_TOPIC = 'Phân số và các phép tính với phân số';

export const DIAGNOSTIC_QUESTIONS: DiagnosticQuestion[] = [
  // ========================================================================
  // TRÒ 1 (game1) — Quán Ăn Siêu Tốc
  // ========================================================================
  {
    question_id: 'Q01',
    game_id: 'game1',
    knowledge_unit: 'Khái niệm phân số',
    cognitive_level: 1,
    min_time_sec: 5,
    target_time_sec: 20,
    prompt: 'Hình bên được chia thành các phần bằng nhau. Phân số chỉ phần được tô màu là gì?',
    tts_text: 'Hình bên được chia thành 5 phần bằng nhau, tô màu 3 phần. Phân số chỉ phần được tô màu là gì?',
    visual: { type: 'fraction_bar', total: 5, filled: 3, color: '#F97316', label: 'Hình chữ nhật chia đều' },
    options: [
      { key: 'A', label: '3/5' },
      { key: 'B', label: '5/3' },
      { key: 'C', label: '3/2' },
      { key: 'D', label: '2/5' },
    ],
    correct_option: 'A',
    error_mapping: {
      B: 'Đảo ngược tử số và mẫu số (viết tổng số phần lên trên).',
      C: 'So sánh phần tô màu với phần chưa tô thay vì tổng số phần bằng nhau.',
      D: 'Đếm nhầm số phần chưa tô màu.',
    },
  },
  {
    question_id: 'Q02',
    game_id: 'game1',
    knowledge_unit: 'Cộng, trừ hai phân số cùng mẫu',
    cognitive_level: 2,
    min_time_sec: 7,
    target_time_sec: 30,
    prompt: 'Tính kết quả của phép cộng: 3/8 + 2/8 = ?',
    tts_text: 'Tính kết quả của phép cộng: ba phần tám cộng hai phần tám bằng bao nhiêu?',
    options: [
      { key: 'A', label: '5/16' },
      { key: 'B', label: '5/8' },
      { key: 'C', label: '6/8' },
      { key: 'D', label: '1/8' },
    ],
    correct_option: 'B',
    error_mapping: {
      A: 'Cộng cả mẫu số với mẫu số (lẽ ra giữ nguyên mẫu số chung).',
      C: 'Nhân hai tử số thay vì cộng hai tử số.',
      D: 'Nhầm dấu cộng thành phép trừ (3 - 2 = 1).',
    },
  },
  {
    question_id: 'Q03',
    game_id: 'game1',
    knowledge_unit: 'Bài toán lời văn cộng trừ phân số cùng mẫu',
    cognitive_level: 3,
    min_time_sec: 12,
    target_time_sec: 50,
    prompt: 'Một chiếc bánh pizza nguyên, sáng bán 2/5 cái, chiều bán 1/5 cái. Hỏi còn lại mấy phần cái bánh?',
    tts_text: 'Một chiếc bánh pizza nguyên, sáng bán hai phần năm cái, chiều bán một phần năm cái. Hỏi còn lại mấy phần cái bánh?',
    visual: {
      type: 'pizza_story',
      total: 5,
      part1: 2,
      part2: 1,
      label1: 'Sáng bán 2/5',
      label2: 'Chiều bán 1/5',
    },
    options: [
      { key: 'A', label: '3/5' },
      { key: 'B', label: '3/10' },
      { key: 'C', label: '2/5' },
      { key: 'D', label: '4/5' },
    ],
    correct_option: 'C',
    error_mapping: {
      A: 'Mới tính tổng phần bánh đã bán (2/5 + 1/5 = 3/5), quên lấy 1 trừ đi.',
      B: 'Cộng cả tử số lẫn mẫu số của hai lần bán.',
      D: 'Trừ thiếu một phần bánh đã bán (chỉ trừ 1/5).',
    },
  },

  // ========================================================================
  // TRÒ 2 (game2) — Phiêu Lưu Xây Cầu
  // ========================================================================
  {
    question_id: 'Q04',
    game_id: 'game2',
    knowledge_unit: 'Quy đồng / phân số bằng nhau',
    cognitive_level: 1,
    min_time_sec: 5,
    target_time_sec: 20,
    prompt: 'Phân số nào bằng phân số 2/3 và có mẫu số là 9?',
    tts_text: 'Phân số nào bằng phân số hai phần ba và có mẫu số là chín?',
    options: [
      { key: 'A', label: '2/9' },
      { key: 'B', label: '5/9' },
      { key: 'C', label: '4/9' },
      { key: 'D', label: '6/9' },
    ],
    correct_option: 'D',
    error_mapping: {
      A: 'Đổi mẫu số sang 9 nhưng quên nhân tử số với cùng số 3.',
      B: 'Cộng thêm 3 vào cả tử và mẫu thay vì nhân cùng một số.',
      C: 'Nhân tử số sai hệ số (nhân 2 thay vì nhân 3).',
    },
  },
  {
    question_id: 'Q05',
    game_id: 'game2',
    knowledge_unit: 'Trừ hai phân số khác mẫu',
    cognitive_level: 2,
    min_time_sec: 8,
    target_time_sec: 35,
    prompt: 'Tính kết quả phép trừ: 3/4 − 1/8 = ?',
    tts_text: 'Tính kết quả phép trừ: ba phần tư trừ một phần tám bằng bao nhiêu?',
    options: [
      { key: 'A', label: '2/4' },
      { key: 'B', label: '2/8' },
      { key: 'C', label: '5/8' },
      { key: 'D', label: '7/8' },
    ],
    correct_option: 'C',
    error_mapping: {
      A: 'Trừ thẳng tử cho tử và mẫu cho mẫu không quy đồng.',
      B: 'Đổi mẫu sang 8 nhưng quên quy đồng tử số (giữ nguyên 3 thay vì đổi thành 6).',
      D: 'Nhầm phép trừ thành phép cộng (6/8 + 1/8 = 7/8).',
    },
  },
  {
    question_id: 'Q06',
    game_id: 'game2',
    knowledge_unit: 'Diện tích hình chữ nhật với phân số',
    cognitive_level: 3,
    min_time_sec: 12,
    target_time_sec: 55,
    prompt: 'Một tấm ván cầu hình chữ nhật dài 3/4 m, rộng 1/2 m. Diện tích tấm ván cầu là bao nhiêu?',
    tts_text: 'Một tấm ván cầu hình chữ nhật dài ba phần tư mét, rộng một phần hai mét. Diện tích tấm ván cầu là bao nhiêu?',
    visual: { type: 'rectangle_area', widthLabel: '3/4 m', heightLabel: '1/2 m' },
    options: [
      { key: 'A', label: '4/6 m²' },
      { key: 'B', label: '3/8 m²' },
      { key: 'C', label: '3/6 m²' },
      { key: 'D', label: '5/4 m²' },
    ],
    correct_option: 'B',
    error_mapping: {
      A: 'Cộng tử với tử, cộng mẫu với mẫu thay vì nhân hai phân số.',
      C: 'Nhân đúng tử số nhưng cộng hai mẫu số (4 + 2 = 6).',
      D: 'Tính nhầm sang phép cộng hai cạnh thay vì tính diện tích.',
    },
  },

  // ========================================================================
  // TRÒ 3 (game3) — Đường Đua Tỉ Lệ
  // ========================================================================
  {
    question_id: 'Q07',
    game_id: 'game3',
    knowledge_unit: 'Rút gọn phân số',
    cognitive_level: 1,
    min_time_sec: 5,
    target_time_sec: 20,
    prompt: 'Rút gọn phân số 6/9 đến phân số tối giản ta được:',
    tts_text: 'Rút gọn phân số sáu phần chín đến phân số tối giản ta được kết quả nào?',
    options: [
      { key: 'A', label: '2/3' },
      { key: 'B', label: '3/9' },
      { key: 'C', label: '3/4' },
      { key: 'D', label: '6/9' },
    ],
    correct_option: 'A',
    error_mapping: {
      B: 'Chỉ chia tử số cho 2 mà quên chia mẫu số.',
      C: 'Chia tử số và mẫu số cho hai số khác nhau hoặc trừ sai.',
      D: 'Cho rằng phân số 6/9 không rút gọn được (chưa nhận ra cùng chia hết cho 3).',
    },
  },
  {
    question_id: 'Q08',
    game_id: 'game3',
    knowledge_unit: 'So sánh hai phân số khác mẫu',
    cognitive_level: 2,
    min_time_sec: 8,
    target_time_sec: 35,
    prompt: 'So sánh hai phân số 2/3 và 5/6:',
    tts_text: 'So sánh hai phân số hai phần ba và năm phần sáu. Chọn dấu đúng.',
    options: [
      { key: 'A', label: '2/3 > 5/6' },
      { key: 'B', label: '2/3 = 5/6' },
      { key: 'C', label: '2/3 < 5/6' },
      { key: 'D', label: 'Không so sánh được' },
    ],
    correct_option: 'C',
    error_mapping: {
      A: 'Chỉ nhìn mẫu số bé hơn (3 < 6) mà kết luận phân số lớn hơn, chưa quy đồng.',
      B: 'Ước lượng sai rằng 2/3 bằng 5/6 (lẽ ra 2/3 = 4/6).',
      D: 'Chưa biết cách quy đồng mẫu số để so sánh hai phân số khác mẫu.',
    },
  },
  {
    question_id: 'Q09',
    game_id: 'game3',
    knowledge_unit: 'Rút gọn và phân số đảo ngược',
    cognitive_level: 3,
    min_time_sec: 12,
    target_time_sec: 50,
    prompt: 'Rút gọn phân số 4/6 về tối giản, rồi tìm phân số đảo ngược của kết quả đó:',
    tts_text: 'Rút gọn phân số bốn phần sáu về tối giản, rồi tìm phân số đảo ngược của kết quả đó.',
    options: [
      { key: 'A', label: '2/3' },
      { key: 'B', label: '6/4' },
      { key: 'C', label: '4/6' },
      { key: 'D', label: '3/2' },
    ],
    correct_option: 'D',
    error_mapping: {
      A: 'Đã rút gọn đúng thành 2/3 nhưng quên bước đảo ngược.',
      B: 'Đã đảo ngược thành 6/4 nhưng quên rút gọn về tối giản.',
      C: 'Chưa thực hiện cả hai bước rút gọn và đảo ngược.',
    },
  },

  // ========================================================================
  // TRÒ 4 (game4) — Xưởng Pha Chế Dây Chuyền
  // ========================================================================
  {
    question_id: 'Q10',
    game_id: 'game4',
    knowledge_unit: 'Nhân hai phân số',
    cognitive_level: 1,
    min_time_sec: 6,
    target_time_sec: 25,
    prompt: 'Tính kết quả phép nhân: 2/5 × 3/7 = ?',
    tts_text: 'Tính kết quả phép nhân: hai phần năm nhân ba phần bảy bằng bao nhiêu?',
    options: [
      { key: 'A', label: '5/12' },
      { key: 'B', label: '6/35' },
      { key: 'C', label: '14/15' },
      { key: 'D', label: '6/12' },
    ],
    correct_option: 'B',
    error_mapping: {
      A: 'Cộng cả tử số lẫn mẫu số thay vì nhân.',
      C: 'Nhân chéo giống như quy tắc chia phân số (2×7 / 5×3).',
      D: 'Nhân đúng tử số nhưng cộng hai mẫu số (5 + 7 = 12).',
    },
  },
  {
    question_id: 'Q11',
    game_id: 'game4',
    knowledge_unit: 'Chia hai phân số',
    cognitive_level: 2,
    min_time_sec: 8,
    target_time_sec: 35,
    prompt: 'Tính kết quả phép chia: 2/3 : 3/5 = ?',
    tts_text: 'Tính kết quả phép chia: hai phần ba chia ba phần năm bằng bao nhiêu?',
    options: [
      { key: 'A', label: '6/15' },
      { key: 'B', label: '9/10' },
      { key: 'C', label: '5/8' },
      { key: 'D', label: '10/9' },
    ],
    correct_option: 'D',
    error_mapping: {
      A: 'Nhân thẳng tử với tử, mẫu với mẫu mà quên đảo ngược phân số thứ hai.',
      B: 'Đảo ngược nhầm phân số thứ nhất thay vì phân số thứ hai.',
      C: 'Cộng thẳng tử với tử và mẫu với mẫu.',
    },
  },
  {
    question_id: 'Q12',
    game_id: 'game4',
    knowledge_unit: 'Tìm phân số của một số',
    cognitive_level: 3,
    min_time_sec: 15,
    target_time_sec: 60,
    prompt: 'Kho có 24 quả cam, xưởng lấy 3/4 số cam để ép nước. Hỏi xưởng đã lấy bao nhiêu quả cam?',
    tts_text: 'Kho có 24 quả cam, xưởng lấy ba phần tư số cam để ép nước. Hỏi xưởng đã lấy bao nhiêu quả cam?',
    visual: { type: 'orange_group', total: 24, numerator: 3, denominator: 4 },
    options: [
      { key: 'A', label: '18 quả' },
      { key: 'B', label: '32 quả' },
      { key: 'C', label: '6 quả' },
      { key: 'D', label: '8 quả' },
    ],
    correct_option: 'A',
    error_mapping: {
      B: 'Nhầm sang dạng chia cho 3/4 (24 × 4 : 3 = 32 quả).',
      C: 'Mới chia cho mẫu số 4 (24 : 4 = 6), quên nhân với tử số 3.',
      D: 'Chia nhầm tổng số cam cho tử số 3 (24 : 3 = 8).',
    },
  },
];

// ============================================================================
// 12 CÂU HỎI PHỤ KIỂM CHỨNG TƯƠNG ĐƯƠNG (VERIFICATION_BANK)
// Dùng khi học sinh trả lời đúng nhưng quá nhanh (< min_time_sec)
// ============================================================================
export const VERIFICATION_BANK: VerificationQuestion[] = [
  {
    question_id: 'V01',
    parent_question_id: 'Q01',
    game_id: 'game1',
    knowledge_unit: 'Khái niệm phân số',
    cognitive_level: 1,
    min_time_sec: 5,
    target_time_sec: 20,
    prompt: 'Hình tròn bên chia thành 6 phần bằng nhau, tô màu 2 phần. Phân số chỉ phần tô màu là gì?',
    tts_text: 'Hình tròn bên chia thành 6 phần bằng nhau, tô màu 2 phần. Phân số chỉ phần tô màu là gì?',
    visual: { type: 'fraction_circle', total: 6, filled: 2, color: '#0EA5E9', label: 'Hình tròn chia 6 phần' },
    options: [
      { key: 'A', label: '6/2' },
      { key: 'B', label: '2/6' },
      { key: 'C', label: '4/6' },
      { key: 'D', label: '2/4' },
    ],
    correct_option: 'B',
    error_mapping: {
      A: 'Đảo ngược tử số và mẫu số.',
      C: 'Đếm nhầm số phần chưa tô màu.',
      D: 'So sánh phần tô màu với phần chưa tô thay vì tổng 6 phần.',
    },
  },
  {
    question_id: 'V02',
    parent_question_id: 'Q02',
    game_id: 'game1',
    knowledge_unit: 'Cộng, trừ hai phân số cùng mẫu',
    cognitive_level: 2,
    min_time_sec: 7,
    target_time_sec: 30,
    prompt: 'Tính kết quả phép cộng: 2/7 + 3/7 = ?',
    tts_text: 'Tính kết quả phép cộng: hai phần bảy cộng ba phần bảy bằng bao nhiêu?',
    options: [
      { key: 'A', label: '5/14' },
      { key: 'B', label: '1/7' },
      { key: 'C', label: '5/7' },
      { key: 'D', label: '6/7' },
    ],
    correct_option: 'C',
    error_mapping: {
      A: 'Cộng cả mẫu số với mẫu số.',
      B: 'Nhầm phép cộng thành phép trừ.',
      D: 'Nhân hai tử số thay vì cộng.',
    },
  },
  {
    question_id: 'V03',
    parent_question_id: 'Q03',
    game_id: 'game1',
    knowledge_unit: 'Bài toán lời văn cộng trừ phân số cùng mẫu',
    cognitive_level: 3,
    min_time_sec: 12,
    target_time_sec: 50,
    prompt: 'Một khay bánh nguyên, Lan ăn 1/6 khay, Minh ăn 2/6 khay. Hỏi còn lại mấy phần khay bánh?',
    tts_text: 'Một khay bánh nguyên, Lan ăn một phần sáu khay, Minh ăn hai phần sáu khay. Hỏi còn lại mấy phần khay bánh?',
    visual: {
      type: 'pizza_story',
      total: 6,
      part1: 1,
      part2: 2,
      label1: 'Lan ăn 1/6',
      label2: 'Minh ăn 2/6',
    },
    options: [
      { key: 'A', label: '3/6' },
      { key: 'B', label: '3/12' },
      { key: 'C', label: '5/6' },
      { key: 'D', label: '4/6' },
    ],
    correct_option: 'A',
    error_mapping: {
      B: 'Cộng cả mẫu số khi tính phần đã ăn.',
      C: 'Mới trừ 1/6 của Lan, quên trừ phần Minh ăn.',
      D: 'Mới trừ 2/6 của Minh, quên trừ phần Lan ăn.',
    },
  },
  {
    question_id: 'V04',
    parent_question_id: 'Q04',
    game_id: 'game2',
    knowledge_unit: 'Quy đồng / phân số bằng nhau',
    cognitive_level: 1,
    min_time_sec: 5,
    target_time_sec: 20,
    prompt: 'Phân số nào bằng phân số 3/4 và có mẫu số là 12?',
    tts_text: 'Phân số nào bằng phân số ba phần tư và có mẫu số là mười hai?',
    options: [
      { key: 'A', label: '3/12' },
      { key: 'B', label: '11/12' },
      { key: 'C', label: '9/12' },
      { key: 'D', label: '6/12' },
    ],
    correct_option: 'C',
    error_mapping: {
      A: 'Đổi mẫu số sang 12 nhưng quên nhân tử số với 3.',
      B: 'Cộng thêm 8 vào cả tử số và mẫu số.',
      D: 'Nhân tử số với 2 thay vì 3.',
    },
  },
  {
    question_id: 'V05',
    parent_question_id: 'Q05',
    game_id: 'game2',
    knowledge_unit: 'Trừ hai phân số khác mẫu',
    cognitive_level: 2,
    min_time_sec: 8,
    target_time_sec: 35,
    prompt: 'Tính kết quả phép trừ: 5/6 − 1/3 = ?',
    tts_text: 'Tính kết quả phép trừ: năm phần sáu trừ một phần ba bằng bao nhiêu?',
    options: [
      { key: 'A', label: '4/3' },
      { key: 'B', label: '3/6' },
      { key: 'C', label: '4/6' },
      { key: 'D', label: '7/6' },
    ],
    correct_option: 'B',
    error_mapping: {
      A: 'Trừ tử cho tử, mẫu cho mẫu không quy đồng.',
      C: 'Đổi mẫu sang 6 nhưng quên nhân tử số 1 với 2.',
      D: 'Nhầm phép trừ thành phép cộng.',
    },
  },
  {
    question_id: 'V06',
    parent_question_id: 'Q06',
    game_id: 'game2',
    knowledge_unit: 'Diện tích hình chữ nhật với phân số',
    cognitive_level: 3,
    min_time_sec: 12,
    target_time_sec: 55,
    prompt: 'Mảnh gỗ hình chữ nhật dài 2/3 m, rộng 1/5 m. Diện tích mảnh gỗ là bao nhiêu?',
    tts_text: 'Mảnh gỗ hình chữ nhật dài hai phần ba mét, rộng một phần năm mét. Diện tích mảnh gỗ là bao nhiêu?',
    visual: { type: 'rectangle_area', widthLabel: '2/3 m', heightLabel: '1/5 m' },
    options: [
      { key: 'A', label: '3/8 m²' },
      { key: 'B', label: '2/8 m²' },
      { key: 'C', label: '13/15 m²' },
      { key: 'D', label: '2/15 m²' },
    ],
    correct_option: 'D',
    error_mapping: {
      A: 'Cộng tử với tử và cộng mẫu với mẫu.',
      B: 'Nhân tử số nhưng cộng mẫu số.',
      C: 'Cộng hai cạnh thay vì tính diện tích.',
    },
  },
  {
    question_id: 'V07',
    parent_question_id: 'Q07',
    game_id: 'game3',
    knowledge_unit: 'Rút gọn phân số',
    cognitive_level: 1,
    min_time_sec: 5,
    target_time_sec: 20,
    prompt: 'Rút gọn phân số 8/12 đến phân số tối giản ta được:',
    tts_text: 'Rút gọn phân số tám phần mười hai đến phân số tối giản ta được kết quả nào?',
    options: [
      { key: 'A', label: '4/12' },
      { key: 'B', label: '2/3' },
      { key: 'C', label: '4/6' },
      { key: 'D', label: '3/4' },
    ],
    correct_option: 'B',
    error_mapping: {
      A: 'Chỉ chia tử số mà quên chia mẫu số.',
      C: 'Chưa rút gọn đến tối giản (vẫn còn chia được cho 2).',
      D: 'Chia tử và mẫu không cùng một số.',
    },
  },
  {
    question_id: 'V08',
    parent_question_id: 'Q08',
    game_id: 'game3',
    knowledge_unit: 'So sánh hai phân số khác mẫu',
    cognitive_level: 2,
    min_time_sec: 8,
    target_time_sec: 35,
    prompt: 'So sánh hai phân số 3/4 và 5/8:',
    tts_text: 'So sánh hai phân số ba phần tư và năm phần tám. Chọn dấu đúng.',
    options: [
      { key: 'A', label: '3/4 > 5/8' },
      { key: 'B', label: '3/4 < 5/8' },
      { key: 'C', label: '3/4 = 5/8' },
      { key: 'D', label: 'Không so sánh được' },
    ],
    correct_option: 'A',
    error_mapping: {
      B: 'Chỉ nhìn tử số 3 < 5 mà chưa quy đồng về mẫu 8 (3/4 = 6/8).',
      C: 'Ước lượng sai rằng hai phân số bằng nhau.',
      D: 'Chưa biết quy đồng mẫu số để so sánh.',
    },
  },
  {
    question_id: 'V09',
    parent_question_id: 'Q09',
    game_id: 'game3',
    knowledge_unit: 'Rút gọn và phân số đảo ngược',
    cognitive_level: 3,
    min_time_sec: 12,
    target_time_sec: 50,
    prompt: 'Rút gọn phân số 6/10 về tối giản, rồi tìm phân số đảo ngược của kết quả đó:',
    tts_text: 'Rút gọn phân số sáu phần mười về tối giản, rồi tìm phân số đảo ngược của kết quả đó.',
    options: [
      { key: 'A', label: '3/5' },
      { key: 'B', label: '10/6' },
      { key: 'C', label: '5/3' },
      { key: 'D', label: '6/10' },
    ],
    correct_option: 'C',
    error_mapping: {
      A: 'Rút gọn đúng 3/5 nhưng quên đảo ngược.',
      B: 'Đảo ngược thành 10/6 nhưng quên rút gọn.',
      D: 'Chưa thực hiện rút gọn và đảo ngược.',
    },
  },
  {
    question_id: 'V10',
    parent_question_id: 'Q10',
    game_id: 'game4',
    knowledge_unit: 'Nhân hai phân số',
    cognitive_level: 1,
    min_time_sec: 6,
    target_time_sec: 25,
    prompt: 'Tính kết quả phép nhân: 3/4 × 2/5 = ?',
    tts_text: 'Tính kết quả phép nhân: ba phần tư nhân hai phần năm bằng bao nhiêu?',
    options: [
      { key: 'A', label: '5/9' },
      { key: 'B', label: '15/8' },
      { key: 'C', label: '6/9' },
      { key: 'D', label: '6/20' },
    ],
    correct_option: 'D',
    error_mapping: {
      A: 'Cộng cả tử số và mẫu số thay vì nhân.',
      B: 'Nhân chéo giống như quy tắc chia phân số.',
      C: 'Nhân tử số nhưng cộng hai mẫu số.',
    },
  },
  {
    question_id: 'V11',
    parent_question_id: 'Q11',
    game_id: 'game4',
    knowledge_unit: 'Chia hai phân số',
    cognitive_level: 2,
    min_time_sec: 8,
    target_time_sec: 35,
    prompt: 'Tính kết quả phép chia: 3/4 : 2/5 = ?',
    tts_text: 'Tính kết quả phép chia: ba phần tư chia hai phần năm bằng bao nhiêu?',
    options: [
      { key: 'A', label: '6/20' },
      { key: 'B', label: '15/8' },
      { key: 'C', label: '8/15' },
      { key: 'D', label: '5/9' },
    ],
    correct_option: 'B',
    error_mapping: {
      A: 'Nhân thẳng mà quên đảo ngược phân số thứ hai.',
      C: 'Đảo ngược nhầm phân số thứ nhất.',
      D: 'Cộng thẳng tử với tử, mẫu với mẫu.',
    },
  },
  {
    question_id: 'V12',
    parent_question_id: 'Q12',
    game_id: 'game4',
    knowledge_unit: 'Tìm phân số của một số',
    cognitive_level: 3,
    min_time_sec: 15,
    target_time_sec: 60,
    prompt: 'Giỏ có 20 quả dâu, xưởng lấy 2/5 số dâu để xay sinh tố. Hỏi xưởng đã lấy bao nhiêu quả dâu?',
    tts_text: 'Giỏ có 20 quả dâu, xưởng lấy hai phần năm số dâu để xay sinh tố. Hỏi xưởng đã lấy bao nhiêu quả dâu?',
    visual: { type: 'orange_group', total: 20, numerator: 2, denominator: 5 },
    options: [
      { key: 'A', label: '4 quả' },
      { key: 'B', label: '10 quả' },
      { key: 'C', label: '50 quả' },
      { key: 'D', label: '8 quả' },
    ],
    correct_option: 'D',
    error_mapping: {
      A: 'Mới chia cho 5 (20 : 5 = 4), quên nhân với tử số 2.',
      B: 'Chia nhầm cho tử số 2 (20 : 2 = 10).',
      C: 'Nhầm sang dạng chia cho 2/5 (20 × 5 : 2 = 50 quả).',
    },
  },
];

export function getVerificationQuestionFor(parentQuestionId: string): VerificationQuestion | null {
  return VERIFICATION_BANK.find((item) => item.parent_question_id === parentQuestionId) ?? null;
}
