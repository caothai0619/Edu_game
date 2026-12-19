import { useEffect, useRef, useState } from 'react';
import { Send, Square, Volume2, X } from 'lucide-react';
import type { OrderSpec } from '../game/types';
import { QUICK_ASK_PROMPTS, type AiChatLogEntry } from '../game/aiTutor';

interface AiTutorDrawerProps {
  open: boolean;
  order: OrderSpec;
  messages: AiChatLogEntry[];
  isTyping: boolean;
  onClose: () => void;
  onSendToAI: (text: string) => void;
}

export function AiTutorDrawer({
  open,
  order,
  messages,
  isTyping,
  onClose,
  onSendToAI,
}: AiTutorDrawerProps) {
  const [draft, setDraft] = useState('');
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const visibleMessages = messages.filter((m) => m.orderId === order.id);

  // Stop speech when drawer closes or unmounts
  useEffect(() => {
    if (!open && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setSpeakingMsgId(null);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Auto-scroll to latest message
  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [open, visibleMessages.length, isTyping]);

  const handleSpeak = (msgId: string, text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;

    if (speakingMsgId === msgId) {
      synth.cancel();
      setSpeakingMsgId(null);
      return;
    }

    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'vi-VN';
    utterance.rate = 0.98;

    const voices = synth.getVoices();
    const viVoice = voices.find((v) => v.lang.toLowerCase().startsWith('vi'));
    if (viVoice) {
      utterance.voice = viVoice;
    }

    utterance.onend = () => {
      setSpeakingMsgId((curr) => (curr === msgId ? null : curr));
    };
    utterance.onerror = () => {
      setSpeakingMsgId((curr) => (curr === msgId ? null : curr));
    };

    setSpeakingMsgId(msgId);
    synth.speak(utterance);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || isTyping) return;
    setDraft('');
    onSendToAI(trimmed);
  };

  const handleQuickAsk = (promptText: string) => {
    if (isTyping) return;
    onSendToAI(promptText);
  };

  if (!open) return null;

  return (
    <aside
      role="dialog"
      aria-label="Khung trò chuyện Gia sư Rô-bốt Phụ Bếp AI"
      data-testid="ai-tutor-drawer"
      className="fixed top-0 right-0 z-50 h-[100dvh] w-[min(92vw,340px)] bg-[#FFFBF2] border-l-[4px] border-[#5C3A21] shadow-[-10px_0_28px_rgba(43,26,18,0.28)] flex flex-col overflow-hidden"
    >
      {/* Warm Kitchen Drawer Header */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2.5 bg-gradient-to-r from-[#FDE68A] via-[#FEF3C7] to-[#FDE68A] border-b-[3px] border-[#8D5524]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-[#38BDF8] border-2 border-[#1E293B] flex items-center justify-center shrink-0 shadow-sm">
            <svg viewBox="0 0 60 54" className="w-8 h-7" aria-hidden="true">
              <path d="M 16 14 C 12 6 22 2 30 5 C 38 2 48 6 44 14 Z" fill="#FFFDF7" stroke="#3B2314" strokeWidth="2.4" />
              <rect x="10" y="15" width="40" height="30" rx="10" fill="#38BDF8" stroke="#1E293B" strokeWidth="2.8" />
              <rect x="16" y="21" width="28" height="17" rx="5" fill="#0F172A" />
              <circle cx="24" cy="29.5" r="3.4" fill="#FDE047" />
              <circle cx="36" cy="29.5" r="3.4" fill="#FDE047" />
            </svg>
          </div>
          <div className="min-w-0">
            <h2 className="font-display font-extrabold text-base text-[#3B2314] leading-tight truncate">
              Rô-bốt Phụ Bếp
            </h2>
            <p className="text-[11px] font-bold text-[#8B5A2B] truncate">
              Đơn {order.id}/9 · {order.shiftLabel}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng khung trò chuyện Rô-bốt"
          data-testid="close-tutor-drawer-btn"
          className="tactile-btn w-10 h-10 rounded-2xl bg-[#FFFDF7] hover:bg-rose-50 text-[#5C3A21] hover:text-rose-700 border-2 border-[#8D5524] flex items-center justify-center cursor-pointer shadow-[0_2px_0_#8D5524] shrink-0"
        >
          <X className="w-5 h-5 stroke-[3]" />
        </button>
      </div>

      {/* Chat Messages Scroll Area */}
      <div
        className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-3 bg-[#FFF8EB]/75"
        data-testid="ai-tutor-messages"
      >
        {/* Friendly intro greeting for current order */}
        <div className="flex items-start gap-2">
          <div className="bg-white border-2 border-[#D6B28D] rounded-2xl rounded-tl-md px-3 py-2 shadow-sm max-w-[88%]">
            <p className="text-xs sm:text-[13px] font-bold text-[#3B2314] leading-relaxed">
              Chào bạn nhỏ! Mình là Rô-bốt Phụ Bếp. Bạn cần mình gợi ý bước tiếp theo hay giải thích phân số ở Đơn {order.id} thì cứ bấm nút bên dưới hoặc nhắn cho mình nhé!
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              handleSpeak(
                `welcome-${order.id}`,
                `Chào bạn nhỏ! Mình là Rô-bốt Phụ Bếp. Bạn cần mình gợi ý bước tiếp theo hay giải thích phân số ở Đơn ${order.id} thì cứ bấm nút bên dưới hoặc nhắn cho mình nhé!`
              )
            }
            aria-label="Đọc to lời chào của Rô-bốt"
            data-testid="tutor-speak-welcome"
            className={`mt-1 w-7 h-7 rounded-xl border-2 flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
              speakingMsgId === `welcome-${order.id}`
                ? 'bg-amber-400 border-[#78350F] text-[#3B2314]'
                : 'bg-white border-[#D6B28D] text-[#7C4D27] hover:bg-amber-50'
            }`}
          >
            {speakingMsgId === `welcome-${order.id}` ? (
              <Square className="w-3 h-3 fill-current" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Dynamic Student & Robot Messages */}
        {visibleMessages.map((msg) => {
          const isStudent = msg.sender === 'student';
          const isSpeaking = speakingMsgId === msg.id;

          if (isStudent) {
            return (
              <div
                key={msg.id}
                className="flex justify-end"
                data-testid="tutor-msg-student"
              >
                <div className="bg-amber-400 border-2 border-[#8D5524] rounded-2xl rounded-tr-md px-3 py-2 shadow-sm max-w-[85%]">
                  <p className="text-xs sm:text-[13px] font-extrabold text-[#3B2314] leading-snug break-words">
                    {msg.text}
                  </p>
                </div>
              </div>
            );
          }

          return (
            <div
              key={msg.id}
              className="flex items-start gap-2"
              data-testid="tutor-msg-robot"
              data-category={msg.category ?? 'GOI_Y'}
            >
              <div className="bg-white border-2 border-sky-300 rounded-2xl rounded-tl-md px-3 py-2 shadow-sm max-w-[86%]">
                <p className="text-xs sm:text-[13px] font-bold text-[#1E293B] leading-relaxed break-words">
                  {msg.text}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleSpeak(msg.id, msg.text)}
                aria-label={isSpeaking ? 'Dừng đọc giọng nói' : 'Đọc to câu trả lời của Rô-bốt'}
                data-testid="tutor-speak-btn"
                className={`mt-1 w-7 h-7 rounded-xl border-2 flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                  isSpeaking
                    ? 'bg-sky-400 border-[#0369A1] text-white'
                    : 'bg-white border-[#D6B28D] text-[#7C4D27] hover:bg-sky-50'
                }`}
              >
                {isSpeaking ? (
                  <Square className="w-3 h-3 fill-current" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          );
        })}

        {/* Typing Indicator ("...") */}
        {isTyping && (
          <div
            className="flex items-center gap-2"
            data-testid="tutor-typing-indicator"
            role="status"
            aria-label="Rô-bốt đang trả lời"
          >
            <div className="bg-white border-2 border-sky-300 rounded-2xl rounded-tl-md px-3.5 py-2.5 shadow-sm inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-sky-500 animate-bounce [animation-delay:-0.24s]" />
              <span className="w-2 h-2 rounded-full bg-sky-500 animate-bounce [animation-delay:-0.12s]" />
              <span className="w-2 h-2 rounded-full bg-sky-500 animate-bounce" />
            </div>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* 4 Quick-Ask Prompt Buttons (Directly above text input) */}
      <div className="shrink-0 px-3 pt-2 pb-1.5 bg-[#FFFDF7] border-t-2 border-[#E7D3BC]">
        <div
          className="grid grid-cols-1 gap-1.5"
          data-testid="tutor-quick-prompts"
        >
          {QUICK_ASK_PROMPTS.map((promptText, idx) => (
            <button
              key={promptText}
              type="button"
              disabled={isTyping}
              onClick={() => handleQuickAsk(promptText)}
              data-testid={`tutor-quick-btn-${idx}`}
              className="text-left px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 active:bg-amber-200 disabled:opacity-50 border-2 border-[#D6B28D] font-display font-bold text-xs text-[#5C3A21] cursor-pointer transition-colors leading-snug"
            >
              {promptText}
            </button>
          ))}
        </div>
      </div>

      {/* Free-Text Input + Send Button */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 p-2.5 bg-[#FEF3C7]/85 border-t-2 border-[#D6B28D] flex items-center gap-2"
      >
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={isTyping}
          maxLength={400}
          placeholder="Nhập câu hỏi cho Rô-bốt..."
          aria-label="Nhập câu hỏi cho Rô-bốt Phụ Bếp"
          data-testid="tutor-chat-input"
          className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-white border-2 border-[#8D5524] font-sans font-bold text-xs sm:text-sm text-[#3B2314] placeholder:text-[#A47953] focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={isTyping || draft.trim().length === 0}
          aria-label="Gửi tin nhắn"
          data-testid="tutor-send-btn"
          className="tactile-btn h-10 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-45 text-white border-2 border-emerald-800 font-display font-extrabold text-xs sm:text-sm inline-flex items-center gap-1 cursor-pointer shadow-[0_2px_0_#14532D] shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Gửi</span>
        </button>
      </form>
    </aside>
  );
}
