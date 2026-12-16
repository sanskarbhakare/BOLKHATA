import { useEffect, useRef, useState } from 'react';
import { animate, useReducedMotion } from 'motion/react';
import { formatCurrency } from '../../utils/format';

export interface AnimatedNumberProps {
  value: number;
  format?: 'currency' | 'integer';
  currency?: string;
  className?: string;
}

/**
 * Smoothly animates numeric transitions on the dashboard whenever live backend
 * metrics refresh, strictly honoring prefers-reduced-motion and tabular numerals.
 */
export function AnimatedNumber({
  value,
  format = 'currency',
  currency = 'INR',
  className = '',
}: AnimatedNumberProps) {
  const prefersReducedMotion = useReducedMotion();
  const [displayValue, setDisplayValue] = useState<number>(value);
  const previousRef = useRef<number>(value);

  useEffect(() => {
    const startValue = previousRef.current;
    previousRef.current = value;

    if (prefersReducedMotion || startValue === value) {
      setDisplayValue(value);
      return;
    }

    const controls = animate(startValue, value, {
      duration: 0.45,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => {
        setDisplayValue(format === 'integer' ? Math.round(latest) : latest);
      },
      onComplete: () => {
        setDisplayValue(value);
      },
    });

    return () => {
      controls.stop();
    };
  }, [value, format, prefersReducedMotion]);

  const formatted =
    format === 'integer'
      ? Math.round(displayValue).toLocaleString('en-IN')
      : formatCurrency(Math.round(displayValue * 100) / 100, currency);

  return <span className={`tabular-nums ${className}`}>{formatted}</span>;
}
