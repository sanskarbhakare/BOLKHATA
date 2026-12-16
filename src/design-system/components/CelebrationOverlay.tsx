import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check } from 'lucide-react';

export interface CelebrationOverlayProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
}

const CONFETTI_PARTICLES = [
  { x: -72, y: -56, rotate: -32, color: '#10B981' },
  { x: 74, y: -50, rotate: 28, color: '#10B981' },
  { x: -90, y: 12, rotate: -65, color: '#F59E0B' },
  { x: 92, y: 18, rotate: 52, color: '#F59E0B' },
  { x: -46, y: -82, rotate: -18, color: '#101828' },
  { x: 48, y: -84, rotate: 24, color: '#38BDF8' },
  { x: -58, y: 64, rotate: -40, color: '#10B981' },
  { x: 60, y: 62, rotate: 45, color: '#10B981' },
];

export function CelebrationOverlay({
  visible,
  title = 'Saved!',
  subtitle = 'Transaction recorded',
}: CelebrationOverlayProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <AnimatePresence>
      {visible ? (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.88, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: -6 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="relative flex flex-col items-center rounded-[24px] border border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#162033] px-8 py-6 text-center shadow-[0_24px_60px_rgba(16,24,40,0.2)]"
          >
            {!prefersReducedMotion
              ? CONFETTI_PARTICLES.map((particle, idx) => (
                  <motion.span
                    key={idx}
                    aria-hidden="true"
                    initial={{ x: 0, y: 0, opacity: 1, scale: 0.6, rotate: 0 }}
                    animate={{
                      x: particle.x,
                      y: particle.y,
                      opacity: 0,
                      scale: 1,
                      rotate: particle.rotate,
                    }}
                    transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute top-12 left-1/2 h-2.5 w-2.5 rounded-[3px]"
                    style={{ backgroundColor: particle.color }}
                  />
                ))
              : null}

            <motion.div
              initial={prefersReducedMotion ? { scale: 1 } : { scale: 0.5 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              className="flex h-14 w-14 items-center justify-center rounded-full bg-[#10B981] text-white shadow-[0_10px_24px_rgba(16,185,129,0.35)]"
            >
              <Check className="h-7 w-7 stroke-[2.75]" aria-hidden="true" />
            </motion.div>

            <p className="mt-3.5 text-lg font-bold text-[#101828] dark:text-[#F8FAFC]">
              {title}
            </p>
            <p className="mt-0.5 text-sm text-[#64748B] dark:text-[#94A3B8]">
              {subtitle}
            </p>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
