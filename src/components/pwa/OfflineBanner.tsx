import { useEffect, useRef } from 'react';
import { WifiOff } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useTranslation } from '../../i18n';
import { useToast } from '../../design-system';

export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  const { t } = useTranslation();
  const { toast } = useToast();
  const prefersReducedMotion = useReducedMotion();
  const wasOfflineRef = useRef(false);

  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
    } else if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      toast({
        variant: 'success',
        title: t.pwa.backOnlineToast,
      });
    }
  }, [isOnline, toast, t.pwa.backOnlineToast]);

  return (
    <AnimatePresence>
      {!isOnline && (
        <motion.div
          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
          transition={{ duration: 0.2 }}
          role="status"
          aria-live="polite"
          className="mb-4 flex items-start gap-3 rounded-[18px] border border-[#F59E0B]/35 bg-[#FFFBEB] px-4 py-3.5 text-[#92400E] shadow-[0_8px_24px_-14px_rgba(245,158,11,0.45)] dark:border-[#F59E0B]/35 dark:bg-[#F59E0B]/12 dark:text-[#FDE68A]"
        >
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F59E0B]/15 text-[#B45309] dark:text-[#FBBF24]">
            <WifiOff className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold leading-snug">{t.pwa.offlineTitle}</p>
            <p className="mt-1 text-xs leading-relaxed opacity-90 sm:text-[13px]">
              {t.pwa.offlineBody}
            </p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
