import { useState } from 'react';
import { CheckCircle2, Compass, Lightbulb } from 'lucide-react';
import { ISLAND_GAMES } from '../lib/islandLogic';
import type { AsLearningCard } from '../lib/diagnosticReport';

export interface AsLearningCardsProps {
  cards: AsLearningCard[];
  interactive?: boolean;
  compact?: boolean;
}

const GAME_NAME_MAP = new Map(ISLAND_GAMES.map((g) => [g.id, g.title]));

export function AsLearningCards({
  cards,
  interactive = true,
  compact = false,
}: AsLearningCardsProps) {
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});

  if (!cards || cards.length === 0) return null;

  const toggleChecked = (id: string) => {
    if (!interactive) return;
    setCheckedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div
      className={`grid grid-cols-1 ${
        cards.length === 2 ? 'sm:grid-cols-2' : 'md:grid-cols-3'
      } gap-3`}
      data-testid="as-learning-cards-grid"
    >
      {cards.map((card) => {
        const isChecked = Boolean(checkedIds[card.id]);
        const stationTitle = GAME_NAME_MAP.get(card.game_id) ?? 'Đảo Tỉ Lệ';

        return (
          <article
            key={card.id}
            data-testid={`as-learning-card-${card.id}`}
            className={`rounded-2xl border-2 transition-colors flex flex-col justify-between ${
              compact ? 'p-3.5 gap-2.5' : 'p-4 gap-3'
            } ${
              isChecked
                ? 'bg-emerald-50/70 border-emerald-400'
                : 'bg-[#FFFDF7] border-[#DEC6A4]'
            }`}
          >
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-extrabold text-amber-800 bg-amber-100 border border-amber-300 rounded-md px-2 py-0.5 leading-snug">
                  {card.status_label}
                </span>
                <Lightbulb
                  className={`w-4 h-4 shrink-0 ${
                    isChecked ? 'text-emerald-600' : 'text-amber-500'
                  }`}
                />
              </div>

              <h4 className="font-display font-extrabold text-sm sm:text-base text-[#2C1A0E] leading-snug">
                {card.title}
              </h4>

              <p className="text-xs sm:text-[13px] font-semibold text-[#5C3A21] leading-relaxed">
                {card.encouragement}
              </p>

              <div className="rounded-xl bg-white/90 border border-[#EEDCC6] p-2.5 text-xs font-bold text-[#3B2314] leading-snug">
                <span className="text-amber-700">Mẹo áp dụng: </span>
                {card.micro_action}
              </div>
            </div>

            <div className="pt-1 flex items-center justify-between gap-2 border-t border-[#EFE1CE]">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#7C4D27] truncate">
                <Compass className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{stationTitle}</span>
              </span>

              {interactive && (
                <button
                  type="button"
                  onClick={() => toggleChecked(card.id)}
                  data-testid={`as-card-ack-${card.id}`}
                  className={`h-7 px-2.5 rounded-lg text-[11px] font-display font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0 border ${
                    isChecked
                      ? 'bg-emerald-600 border-emerald-700 text-white'
                      : 'bg-white border-[#D6B28D] text-[#5C3A21] hover:bg-amber-50'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{isChecked ? 'Em đã nhớ' : 'Hiểu rồi'}</span>
                </button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
