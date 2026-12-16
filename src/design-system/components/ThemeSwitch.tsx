import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../ThemeContext';

export interface ThemeSwitchProps {
  compact?: boolean;
  className?: string;
}

export function ThemeSwitch({ compact = false, className = '' }: ThemeSwitchProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  if (compact) {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#162033] text-[#101828] dark:text-[#F8FAFC] transition-[transform,background-color,border-color] duration-150 hover:bg-slate-50 dark:hover:bg-[#1D2939] active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981] ${className}`}
      >
        {isDark ? (
          <Sun className="h-5 w-5 text-amber-400" aria-hidden="true" />
        ) : (
          <Moon className="h-5 w-5 text-[#101828]" aria-hidden="true" />
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      role="switch"
      aria-checked={isDark}
      aria-label="Toggle dark mode"
      className={`inline-flex min-h-[44px] items-center justify-between gap-3 rounded-[14px] border border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#162033] px-3.5 py-2 text-sm font-semibold text-[#101828] dark:text-[#F8FAFC] transition-[transform,background-color,border-color] duration-150 hover:bg-slate-50 dark:hover:bg-[#1D2939] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981] ${className}`}
    >
      <span className="flex items-center gap-2 whitespace-nowrap">
        {isDark ? (
          <Moon className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
        ) : (
          <Sun className="h-4 w-4 text-amber-500" aria-hidden="true" />
        )}
        <span>{isDark ? 'Dark mode' : 'Light mode'}</span>
      </span>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-150 ${
          isDark ? 'bg-[#10B981]' : 'bg-slate-200'
        }`}
      >
        <span
          className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition-transform duration-150 ${
            isDark ? 'translate-x-5.5' : 'translate-x-1'
          }`}
        />
      </span>
    </button>
  );
}
