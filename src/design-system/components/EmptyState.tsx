import type { ReactNode } from 'react';

export interface EmptyStateProps {
  emoji?: string;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  emoji,
  title,
  description,
  action,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={`mx-auto flex max-w-md flex-col items-center justify-center py-10 px-4 text-center ${className}`}
    >
      {emoji ? (
        <span className="text-4xl leading-none" role="img" aria-hidden="true">
          {emoji}
        </span>
      ) : null}
      <h3 className="mt-3.5 text-lg font-bold text-[#101828] dark:text-[#F8FAFC]">
        {title}
      </h3>
      <p className="mt-1.5 text-sm leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
