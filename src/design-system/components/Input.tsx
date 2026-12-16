import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  leftAddon?: ReactNode;
  rightAddon?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    label,
    helperText,
    error,
    leftAddon,
    rightAddon,
    id,
    className = '',
    ...props
  },
  ref
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const helperId = `${inputId}-help`;

  return (
    <div className="flex flex-col gap-1.5">
      {label ? (
        <label
          htmlFor={inputId}
          className="text-sm font-semibold text-[#101828] dark:text-[#F8FAFC]"
        >
          {label}
        </label>
      ) : null}

      <div
        className={[
          'flex min-h-[48px] items-center rounded-[14px] border bg-white dark:bg-[#101828] transition-[border-color,box-shadow] duration-150',
          error
            ? 'border-red-500 focus-within:border-red-600 focus-within:ring-2 focus-within:ring-red-500/20'
            : 'border-[#CBD5E1] dark:border-[#29384D] focus-within:border-[#10B981] focus-within:ring-2 focus-within:ring-[#10B981]/20',
        ].join(' ')}
      >
        {leftAddon ? (
          <span className="pl-3.5 text-[#64748B] dark:text-[#94A3B8] shrink-0">
            {leftAddon}
          </span>
        ) : null}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={Boolean(error)}
          aria-describedby={helperText || error ? helperId : undefined}
          className={[
            'w-full min-h-[46px] bg-transparent px-3.5 py-2.5 text-[15px] text-[#101828] dark:text-[#F8FAFC] placeholder:text-[#64748B]/80 dark:placeholder:text-[#94A3B8]/70 focus:outline-none',
            leftAddon ? 'pl-2.5' : '',
            rightAddon ? 'pr-2.5' : '',
            className,
          ].join(' ')}
          {...props}
        />
        {rightAddon ? (
          <span className="pr-3.5 text-[#64748B] dark:text-[#94A3B8] shrink-0">
            {rightAddon}
          </span>
        ) : null}
      </div>

      {error ? (
        <p id={helperId} className="flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : helperText ? (
        <p id={helperId} className="text-xs text-[#64748B] dark:text-[#94A3B8]">
          {helperText}
        </p>
      ) : null}
    </div>
  );
});
