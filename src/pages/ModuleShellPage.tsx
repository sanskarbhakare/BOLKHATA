import { useState } from 'react';
import { Mic } from 'lucide-react';
import {
  Button,
  Card,
  SkeletonRow,
  useTheme,
} from '../design-system';
import type { AppRouteConfig } from '../navigation/routes';

export interface ModuleShellPageProps {
  route: AppRouteConfig;
  onOpenVoice: () => void;
}

export function ModuleShellPage({ route, onOpenVoice }: ModuleShellPageProps) {
  const { language } = useTheme();
  const [previewLoading, setPreviewLoading] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
            {route.label}
          </h2>
          <p className="mt-1 text-[15px] text-[#64748B] dark:text-[#94A3B8]">
            {route.headline}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPreviewLoading((prev) => !prev)}
          >
            {previewLoading ? 'Show empty state' : 'Preview loading'}
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Mic className="h-4 w-4" />}
            onClick={onOpenVoice}
          >
            {route.primaryActionLabel}
          </Button>
        </div>
      </div>

      {previewLoading ? (
        <Card padding="lg">
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#263449]">
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
          </div>
        </Card>
      ) : (
        <Card padding="lg" className="py-12 sm:py-16">
          <div className="mx-auto flex max-w-lg flex-col items-center text-center">
            <span className="text-4xl leading-none" role="img" aria-label={route.label}>
              {route.emptyEmoji}
            </span>

            <h3 className="mt-5 text-xl font-bold tracking-tight text-[#101828] dark:text-[#F8FAFC] text-balance">
              No {route.label.toLowerCase()} records yet
            </h3>

            <p className="mt-2 text-[15px] leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
              {route.description}
            </p>

            <div className="mt-6 w-full rounded-[16px] bg-[#F8FAFC] dark:bg-[#101828] border border-[#E2E8F0] dark:border-[#263449] px-4 py-3.5 text-sm text-[#1E293B] dark:text-[#CBD5E1]">
              <span className="block text-xs font-semibold text-[#64748B] dark:text-[#94A3B8] mb-1">
                Try saying in your language
              </span>
              {route.voicePrompt[language]}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Button
                variant="primary"
                leftIcon={<Mic className="h-4 w-4" />}
                onClick={onOpenVoice}
              >
                {route.primaryActionLabel}
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
