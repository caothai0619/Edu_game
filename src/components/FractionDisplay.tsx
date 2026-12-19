import type { Fraction } from '../game/types';

interface FractionDisplayProps {
  fraction: Fraction;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  showWholeIfInteger?: boolean;
}

const SIZE_CLASSES = {
  xs: { num: 'text-xs leading-none', bar: 'w-4 h-[1.5px] my-[1px]' },
  sm: { num: 'text-sm leading-none', bar: 'w-5 h-[2px] my-[2px]' },
  md: { num: 'text-lg leading-none', bar: 'w-6 h-[2.5px] my-[2px]' },
  lg: { num: 'text-2xl leading-none', bar: 'w-8 h-[3px] my-[3px]' },
  xl: { num: 'text-3xl leading-none', bar: 'w-10 h-[3.5px] my-[3px]' },
};

export function FractionDisplay({
  fraction,
  size = 'md',
  className = '',
  showWholeIfInteger = false,
}: FractionDisplayProps) {
  const cfg = SIZE_CLASSES[size];

  if (showWholeIfInteger && fraction.num > 0 && fraction.num % fraction.den === 0) {
    return (
      <span className={`inline-flex items-center font-display font-extrabold tabular-nums ${cfg.num} ${className}`}>
        {fraction.num / fraction.den}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex flex-col items-center justify-center font-display font-extrabold tabular-nums align-middle ${className}`}
      aria-label={`${fraction.num} phần ${fraction.den}`}
    >
      <span className={cfg.num}>{fraction.num}</span>
      <span className={`block rounded-full bg-current ${cfg.bar}`} aria-hidden="true" />
      <span className={cfg.num}>{fraction.den}</span>
    </span>
  );
}
