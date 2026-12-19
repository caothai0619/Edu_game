import type { DiagnosticVisual as DiagnosticVisualSpec } from '../data/diagnosticQuestions';

/**
 * Renders crisp inline fractions inside plain Vietnamese prose (e.g. "3/5", "3/4 + 1/8").
 * Leaves units and plain numbers untouched.
 */
export function renderMathText(text: string) {
  const parts = text.split(/(\b\d+\/\d+\b)/g);
  return parts.map((part, idx) => {
    const match = part.match(/^(\d+)\/(\d+)$/);
    if (!match) {
      return <span key={idx}>{part}</span>;
    }
    return (
      <span
        key={idx}
        className="inline-flex flex-col items-center justify-center align-middle mx-1 leading-none font-mono font-bold text-[0.9em]"
        aria-label={`${match[1]} phần ${match[2]}`}
      >
        <span className="border-b-2 border-current px-1 pb-[1px]">{match[1]}</span>
        <span className="px-1 pt-[2px]">{match[2]}</span>
      </span>
    );
  });
}

export function DiagnosticVisual({ visual }: { visual: DiagnosticVisualSpec }) {
  if (visual.type === 'fraction_bar') {
    const width = 320;
    const height = 84;
    const padX = 16;
    const barW = width - padX * 2;
    const barH = 54;
    const segW = barW / visual.total;

    return (
      <div className="flex flex-col items-center justify-center py-2">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full max-w-[340px] h-auto"
          role="img"
          aria-label={`Hình chia ${visual.total} phần bằng nhau, tô màu ${visual.filled} phần`}
        >
          {Array.from({ length: visual.total }, (_, i) => {
            const x = padX + i * segW;
            const isFilled = i < visual.filled;
            return (
              <rect
                key={i}
                x={x}
                y={14}
                width={segW}
                height={barH}
                fill={isFilled ? visual.color : '#FFFDF7'}
                stroke="#3B2314"
                strokeWidth="3"
              />
            );
          })}
          {/* Outer crisp rounded border */}
          <rect
            x={padX}
            y={14}
            width={barW}
            height={barH}
            fill="none"
            stroke="#3B2314"
            strokeWidth="3.5"
            rx="4"
          />
        </svg>
        <p className="text-xs font-bold text-[#7C4D27] mt-1">
          Các phần có kích thước bằng nhau
        </p>
      </div>
    );
  }

  if (visual.type === 'fraction_circle') {
    const cx = 80;
    const cy = 80;
    const r = 64;
    const sliceAngle = (2 * Math.PI) / visual.total;

    const buildSlicePath = (index: number) => {
      const start = index * sliceAngle - Math.PI / 2;
      const end = start + sliceAngle;
      const x1 = cx + r * Math.cos(start);
      const y1 = cy + r * Math.sin(start);
      const x2 = cx + r * Math.cos(end);
      const y2 = cy + r * Math.sin(end);
      const largeArc = sliceAngle > Math.PI ? 1 : 0;
      return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
    };

    return (
      <div className="flex flex-col items-center justify-center py-1">
        <svg
          viewBox="0 0 160 160"
          className="w-36 h-36 sm:w-40 sm:h-40"
          role="img"
          aria-label={`Hình tròn chia ${visual.total} phần bằng nhau, tô màu ${visual.filled} phần`}
        >
          {Array.from({ length: visual.total }, (_, i) => (
            <path
              key={i}
              d={buildSlicePath(i)}
              fill={i < visual.filled ? visual.color : '#FFFDF7'}
              stroke="#3B2314"
              strokeWidth="3"
              strokeLinejoin="round"
            />
          ))}
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="#3B2314" strokeWidth="3.5" />
        </svg>
        <p className="text-xs font-bold text-[#7C4D27] mt-1">
          Hình tròn chia đều {visual.total} phần
        </p>
      </div>
    );
  }

  if (visual.type === 'pizza_story') {
    const cx = 74;
    const cy = 74;
    const r = 58;
    const sliceAngle = (2 * Math.PI) / visual.total;

    const buildSlicePath = (index: number) => {
      const start = index * sliceAngle - Math.PI / 2;
      const end = start + sliceAngle;
      const x1 = cx + r * Math.cos(start);
      const y1 = cy + r * Math.sin(start);
      const x2 = cx + r * Math.cos(end);
      const y2 = cy + r * Math.sin(end);
      const largeArc = sliceAngle > Math.PI ? 1 : 0;
      return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
    };

    const remaining = Math.max(0, visual.total - visual.part1 - visual.part2);

    return (
      <div className="flex flex-col sm:flex-row items-center justify-center gap-4 py-1">
        <svg
          viewBox="0 0 148 148"
          className="w-32 h-32 sm:w-36 sm:h-36 shrink-0"
          role="img"
          aria-label={`Bánh chia ${visual.total} phần: đã dùng ${visual.part1 + visual.part2} phần, còn lại ${remaining} phần`}
        >
          {Array.from({ length: visual.total }, (_, i) => {
            let fill = '#FDE68A'; // remaining warm cheese
            if (i < visual.part1) fill = '#FB923C';
            else if (i < visual.part1 + visual.part2) fill = '#F43F5E';
            return (
              <path
                key={i}
                d={buildSlicePath(i)}
                fill={fill}
                stroke="#3B2314"
                strokeWidth="2.8"
                strokeLinejoin="round"
              />
            );
          })}
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="#3B2314" strokeWidth="3.5" />
        </svg>

        <div className="flex flex-col gap-1.5 text-xs sm:text-sm font-bold text-[#3B2314]">
          <div className="flex items-center gap-2">
            <span className="w-3.5 h-3.5 rounded bg-[#FB923C] border border-[#3B2314] shrink-0" />
            <span>{visual.label1}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3.5 h-3.5 rounded bg-[#F43F5E] border border-[#3B2314] shrink-0" />
            <span>{visual.label2}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3.5 h-3.5 rounded bg-[#FDE68A] border border-[#3B2314] shrink-0" />
            <span>Phần còn lại = ?</span>
          </div>
        </div>
      </div>
    );
  }

  if (visual.type === 'rectangle_area') {
    return (
      <div className="flex flex-col items-center justify-center py-2">
        <svg
          viewBox="0 0 310 138"
          className="w-full max-w-[320px] h-auto"
          role="img"
          aria-label={`Hình chữ nhật dài ${visual.widthLabel}, rộng ${visual.heightLabel}`}
        >
          <rect
            x={72}
            y={34}
            width={196}
            height={78}
            rx="6"
            fill="#F5D5A7"
            stroke="#5C3A21"
            strokeWidth="3.5"
          />
          <line x1={72} y1={54} x2={268} y2={54} stroke="#D9A15F" strokeWidth="1.5" strokeDasharray="6 6" />
          <line x1={72} y1={74} x2={268} y2={74} stroke="#D9A15F" strokeWidth="1.5" strokeDasharray="6 6" />
          <line x1={72} y1={94} x2={268} y2={94} stroke="#D9A15F" strokeWidth="1.5" strokeDasharray="6 6" />
          <text
            x={170}
            y={22}
            textAnchor="middle"
            className="fill-[#3B2314] font-display font-extrabold text-[15px]"
          >
            Dài: {visual.widthLabel}
          </text>
          <text
            x={34}
            y={78}
            textAnchor="middle"
            className="fill-[#3B2314] font-display font-extrabold text-[14px]"
          >
            {visual.heightLabel}
          </text>
          <text
            x={170}
            y={79}
            textAnchor="middle"
            className="fill-[#5C3A21] font-display font-extrabold text-[16px]"
          >
            Diện tích = ?
          </text>
        </svg>
      </div>
    );
  }

  // orange_group
  const cols = visual.denominator;
  const rows = Math.max(1, Math.ceil(visual.total / cols));
  const dotR = 9;
  const gapX = 28;
  const gapY = 24;
  const svgW = Math.max(220, cols * gapX + 48);
  const svgH = rows * gapY + 34;
  const startX = (svgW - (cols - 1) * gapX) / 2;

  return (
    <div className="flex flex-col items-center justify-center py-1">
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="w-full max-w-[290px] h-auto"
        role="img"
        aria-label={`Tất cả ${visual.total} quả được chia đều thành ${visual.denominator} cột`}
      >
        {/* Subtle dashed highlight around the numerator columns */}
        <rect
          x={startX - 15}
          y={10}
          width={(visual.numerator - 1) * gapX + 30}
          height={(rows - 1) * gapY + 30}
          rx="10"
          fill="#FEF3C7"
          stroke="#F59E0B"
          strokeWidth="2"
          strokeDasharray="5 4"
        />
        {Array.from({ length: visual.total }, (_, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const cx = startX + col * gapX;
          const cy = 25 + row * gapY;
          const highlighted = col < visual.numerator;
          return (
            <circle
              key={idx}
              cx={cx}
              cy={cy}
              r={dotR}
              fill={highlighted ? '#FB923C' : '#FDE68A'}
              stroke={highlighted ? '#9A3412' : '#92400E'}
              strokeWidth="2"
            />
          );
        })}
      </svg>
      <p className="text-xs font-bold text-[#7C4D27] mt-0.5 tabular-nums">
        {visual.total} quả chia đều thành {visual.denominator} nhóm bằng nhau (lấy {visual.numerator} nhóm)
      </p>
    </div>
  );
}
