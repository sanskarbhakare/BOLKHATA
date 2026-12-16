import { AlertTriangle, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../i18n';

export interface SarvamKeyBannerProps {
  visible: boolean;
}

export function SarvamKeyBanner({ visible }: SarvamKeyBannerProps) {
  const { t } = useTranslation();

  if (!visible) return null;

  return (
    <div
      role="status"
      className="mb-5 flex flex-col gap-3 rounded-[20px] border border-amber-300/90 dark:border-amber-500/35 bg-amber-50/90 dark:bg-amber-950/35 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
    >
      <div className="flex items-start gap-3 min-w-0">
        <AlertTriangle
          className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400"
          aria-hidden="true"
        />
        <div className="min-w-0">
          <p className="text-sm font-bold text-[#101828] dark:text-[#F8FAFC]">
            {t.nav.sarvamBanner.title}
          </p>
          <p className="mt-0.5 text-sm leading-relaxed text-[#475569] dark:text-[#CBD5E1]">
            {t.nav.sarvamBanner.description}
          </p>
        </div>
      </div>

      <Link
        to="/settings"
        className="inline-flex min-h-[44px] sm:min-h-[40px] shrink-0 items-center justify-center gap-1.5 self-start sm:self-center rounded-[12px] border border-amber-400/70 dark:border-amber-500/40 bg-white dark:bg-[#162033] px-4 py-2 text-sm font-semibold text-[#101828] dark:text-[#F8FAFC] whitespace-nowrap transition-colors hover:bg-amber-100/60 dark:hover:bg-[#1D2939] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981]"
      >
        <span>{t.nav.sarvamBanner.settingsCta}</span>
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </div>
  );
}
