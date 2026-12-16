export interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = '' }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`animate-skeleton rounded-xl bg-slate-200/80 dark:bg-[#223047] ${className}`}
    />
  );
}

export function SkeletonCard({ className = '' }: { className?: string }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading content"
      className={`rounded-[24px] border border-[#E2E8F0] dark:border-[#263449] bg-white dark:bg-[#162033] p-5 sm:p-6 ${className}`}
    >
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-9 w-9 rounded-xl" />
      </div>
      <Skeleton className="mt-4 h-8 w-36" />
      <Skeleton className="mt-3 h-3.5 w-44" />
    </div>
  );
}

export function SkeletonRow({ className = '' }: { className?: string }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading row"
      className={`flex items-center justify-between gap-4 py-3.5 ${className}`}
    >
      <div className="flex items-center gap-3.5 min-w-0 flex-1">
        <Skeleton className="h-10 w-10 rounded-xl shrink-0" />
        <div className="space-y-2 flex-1 max-w-[240px]">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </div>
      <Skeleton className="h-5 w-16 shrink-0" />
    </div>
  );
}
