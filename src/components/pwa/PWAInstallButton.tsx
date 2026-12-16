import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useTranslation } from '../../i18n';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
  onAfterAction?: () => void;
}

export function PWAInstallButton({
  variant = 'compact',
  onAfterAction,
}: PWAInstallButtonProps) {
  const { canInstall, isIOS, isInstalled, install } = usePWAInstall();
  const { t } = useTranslation();
  const prefersReducedMotion = useReducedMotion();
  const [showIOSModal, setShowIOSModal] = useState(false);

  if (isInstalled || (!canInstall && !isIOS)) {
    return null;
  }

  const handleClick = async () => {
    if (canInstall) {
      await install();
      onAfterAction?.();
    } else if (isIOS) {
      setShowIOSModal(true);
    }
  };

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 px-3.5 text-sm font-semibold text-[#065F46] transition-transform duration-150 hover:bg-[#10B981]/15 active:scale-[0.97] motion-reduce:active:scale-100 dark:border-[#10B981]/35 dark:bg-[#10B981]/15 dark:text-[#6EE7B7]"
          aria-label={t.pwa.installApp}
        >
          <Download className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">{t.pwa.installShort}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="flex w-full items-center gap-3 rounded-[18px] border border-[#10B981]/25 bg-[#10B981]/10 px-4 py-3.5 text-left transition-transform duration-150 hover:bg-[#10B981]/15 active:scale-[0.98] motion-reduce:active:scale-100 dark:border-[#10B981]/30 dark:bg-[#10B981]/12"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#10B981] text-white shadow-[0_8px_18px_-8px_rgba(16,185,129,0.55)]">
            <Smartphone className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-[#065F46] dark:text-[#6EE7B7]">
              {t.pwa.installApp}
            </span>
            <span className="mt-0.5 block text-xs leading-relaxed text-[#047857]/85 dark:text-[#A7F3D0]/80">
              {t.pwa.installHint}
            </span>
          </span>
          <Download className="h-4 w-4 shrink-0 text-[#059669] dark:text-[#6EE7B7]" />
        </button>
      )}

      <AnimatePresence>
        {showIOSModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-[70] flex items-end justify-center bg-[#101828]/55 p-4 backdrop-blur-xs sm:items-center"
            onClick={() => setShowIOSModal(false)}
          >
            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-[24px] border border-slate-200/90 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#182235]"
              role="dialog"
              aria-modal="true"
              aria-label={t.pwa.iosGuideTitle}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#10B981]/15 text-[#059669] dark:text-[#34D399]">
                    <Share className="h-5 w-5" />
                  </span>
                  <h3 className="text-base font-bold text-[#101828] dark:text-white">
                    {t.pwa.iosGuideTitle}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSModal(false)}
                  aria-label={t.common.close}
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {t.pwa.iosGuideIntro}
              </p>

              <ol className="mt-4 space-y-3 text-sm leading-relaxed text-[#1E293B] dark:text-slate-100">
                <li className="flex items-start gap-3 rounded-2xl bg-slate-50 p-3.5 dark:bg-white/5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#101828] text-xs font-bold text-white dark:bg-[#10B981] dark:text-[#101828]">
                    1
                  </span>
                  <span>{t.pwa.iosGuideStep1}</span>
                </li>
                <li className="flex items-start gap-3 rounded-2xl bg-slate-50 p-3.5 dark:bg-white/5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#101828] text-xs font-bold text-white dark:bg-[#10B981] dark:text-[#101828]">
                    2
                  </span>
                  <span>{t.pwa.iosGuideStep2}</span>
                </li>
              </ol>

              <button
                type="button"
                onClick={() => {
                  setShowIOSModal(false);
                  onAfterAction?.();
                }}
                className="mt-5 flex h-12 w-full items-center justify-center rounded-2xl bg-[#101828] text-sm font-bold text-white transition-transform duration-150 hover:bg-[#1E293B] active:scale-[0.98] dark:bg-[#10B981] dark:text-[#101828]"
              >
                {t.pwa.iosGuideGotIt}
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
