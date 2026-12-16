import type { HTMLAttributes, ReactNode } from 'react';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md' | 'lg';
  radius?: 'md' | 'lg';
  tone?: 'default' | 'navy' | 'subtle';
  interactive?: boolean;
  children: ReactNode;
}

const PADDING_CLASSES = {
  none: '',
  sm: 'p-4',
  md: 'p-5 sm:p-6',
  lg: 'p-6 sm:p-7',
};

const RADIUS_CLASSES = {
  md: 'rounded-[20px]',
  lg: 'rounded-[24px]',
};

const TONE_CLASSES = {
  default:
    'bg-white dark:bg-[#162033] border border-[#E2E8F0] dark:border-[#263449] shadow-[0_1px_2px_rgba(16,24,40,0.03),0_4px_16px_rgba(16,24,40,0.03)] dark:shadow-none',
  navy:
    'bg-[#101828] dark:bg-[#162033] text-white border border-[#1D2939] dark:border-[#29384D] shadow-[0_8px_24px_rgba(16,24,40,0.14)] dark:shadow-none',
  subtle:
    'bg-[#F1F5F9]/80 dark:bg-[#1D2939]/70 border border-[#E2E8F0]/80 dark:border-[#263449]',
};

export function Card({
  padding = 'md',
  radius = 'lg',
  tone = 'default',
  interactive = false,
  className = '',
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={[
        RADIUS_CLASSES[radius],
        PADDING_CLASSES[padding],
        TONE_CLASSES[tone],
        interactive
          ? 'transition-[transform,border-color,box-shadow] duration-150 ease-out hover:border-[#CBD5E1] dark:hover:border-[#364966] hover:shadow-[0_4px_12px_rgba(16,24,40,0.06),0_12px_28px_rgba(16,24,40,0.06)] active:scale-[0.99] motion-reduce:active:scale-100'
          : '',
        className,
      ].join(' ')}
      {...props}
    >
      {children}
    </div>
  );
}
