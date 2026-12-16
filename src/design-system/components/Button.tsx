import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#10B981] text-white hover:bg-[#059669] active:bg-[#047857] shadow-[0_2px_10px_rgba(16,185,129,0.22)] focus-visible:outline-[#10B981]',
  secondary:
    'bg-[#101828] text-white hover:bg-[#1D2939] dark:bg-[#F8FAFC] dark:text-[#101828] dark:hover:bg-[#E2E8F0] focus-visible:outline-[#101828] dark:focus-visible:outline-white',
  outline:
    'border border-[#E2E8F0] bg-white text-[#101828] hover:bg-[#F8FAFC] hover:border-[#CBD5E1] dark:border-[#263449] dark:bg-[#162033] dark:text-[#F8FAFC] dark:hover:bg-[#1D2939] focus-visible:outline-[#10B981]',
  ghost:
    'bg-transparent text-[#1E293B] hover:bg-slate-100 dark:text-[#E2E8F0] dark:hover:bg-[#1D2939] focus-visible:outline-[#10B981]',
  danger:
    'bg-red-600 text-white hover:bg-red-700 active:bg-red-800 focus-visible:outline-red-600',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] sm:min-h-[40px] px-4 py-2 text-sm rounded-[14px] gap-2',
  md: 'min-h-[44px] px-5 py-2.5 text-[15px] rounded-[14px] gap-2',
  lg: 'min-h-[52px] px-6 py-3 text-base rounded-2xl gap-2.5',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    leftIcon,
    rightIcon,
    fullWidth = false,
    disabled,
    className = '',
    children,
    type = 'button',
    ...props
  },
  ref
) {
  const isDisabled = disabled || loading;

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      className={[
        'inline-flex items-center justify-center font-semibold whitespace-nowrap shrink-0 select-none',
        'transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-out',
        'active:scale-[0.98] motion-reduce:active:scale-100',
        'focus-visible:outline-2 focus-visible:outline-offset-2',
        'disabled:opacity-55 disabled:cursor-not-allowed disabled:active:scale-100',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth ? 'w-full' : '',
        className,
      ].join(' ')}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
      ) : leftIcon ? (
        <span className="inline-flex shrink-0" aria-hidden="true">
          {leftIcon}
        </span>
      ) : null}
      <span>{children}</span>
      {!loading && rightIcon ? (
        <span className="inline-flex shrink-0" aria-hidden="true">
          {rightIcon}
        </span>
      ) : null}
    </button>
  );
});
