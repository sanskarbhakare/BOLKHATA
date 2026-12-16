import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Square, Volume2 } from 'lucide-react';
import { Button, Modal, Skeleton, type ShopLanguage } from '../../design-system';
import { useTranslation } from '../../i18n';
import {
  generateEndOfDaySummaryApi,
  type EndOfDaySummaryResponse,
} from '../../services/api';
import { playBase64Audio, type ActiveAudioHandle } from '../../utils/audioPlayer';
import { formatCurrency } from '../../utils/format';

export interface EndOfDaySummaryModalProps {
  open: boolean;
  onClose: () => void;
  accessToken: string | null;
  currency: string;
}

export function EndOfDaySummaryModal({
  open,
  onClose,
  accessToken,
  currency,
}: EndOfDaySummaryModalProps) {
  const { language, t } = useTranslation();
  const [selectedLang, setSelectedLang] = useState<ShopLanguage>(language);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<EndOfDaySummaryResponse | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const audioHandleRef = useRef<ActiveAudioHandle | null>(null);

  const stopAudio = useCallback(() => {
    audioHandleRef.current?.stop();
    audioHandleRef.current = null;
    setIsPlaying(false);
  }, []);

  const playSummaryAudio = useCallback(
    (audioBase64: string, mimeType: string) => {
      stopAudio();
      setIsPlaying(true);
      audioHandleRef.current = playBase64Audio(audioBase64, mimeType, {
        onEnded: () => {
          audioHandleRef.current = null;
          setIsPlaying(false);
        },
        onError: () => {
          audioHandleRef.current = null;
          setIsPlaying(false);
        },
      });
    },
    [stopAudio]
  );

  const loadSummary = useCallback(
    async (lang: ShopLanguage, autoPlay: boolean) => {
      if (!accessToken) return;
      stopAudio();
      setLoading(true);
      setError(null);
      try {
        const res = await generateEndOfDaySummaryApi(accessToken, {
          language: lang,
          includeAudio: true,
        });
        setSummary(res);
        if (autoPlay && res.audioBase64 && res.audioMimeType) {
          playSummaryAudio(res.audioBase64, res.audioMimeType);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : t.common.somethingWentWrong);
      } finally {
        setLoading(false);
      }
    },
    [accessToken, playSummaryAudio, stopAudio, t.common.somethingWentWrong]
  );

  useEffect(() => {
    if (open) {
      setSelectedLang(language);
      void loadSummary(language, true);
    } else {
      stopAudio();
    }
  }, [open, language, loadSummary, stopAudio]);

  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, [stopAudio]);

  const handleLanguageChange = (nextLang: ShopLanguage) => {
    setSelectedLang(nextLang);
    void loadSummary(nextLang, true);
  };

  const handleTogglePlayback = () => {
    if (isPlaying) {
      stopAudio();
      return;
    }
    if (summary?.audioBase64 && summary.audioMimeType) {
      playSummaryAudio(summary.audioBase64, summary.audioMimeType);
      return;
    }
    void loadSummary(selectedLang, true);
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        stopAudio();
        onClose();
      }}
      title={t.insights.eodModalTitle}
      description={t.insights.eodModalSubtitle}
      maxWidthClass="max-w-xl"
      footer={
        <>
          <Button
            variant="ghost"
            onClick={() => {
              stopAudio();
              onClose();
            }}
          >
            {t.common.close}
          </Button>
          <Button
            variant="primary"
            disabled={loading || !summary}
            leftIcon={
              isPlaying ? (
                <Square className="h-4 w-4 fill-current" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )
            }
            onClick={handleTogglePlayback}
          >
            {isPlaying ? t.insights.eodStop : t.insights.eodListen}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Language selector for reading/listening */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'mr', label: 'मराठी' },
              { id: 'hi', label: 'हिन्दी' },
              { id: 'en', label: 'English' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={loading}
              onClick={() => handleLanguageChange(opt.id)}
              className={`min-h-[38px] rounded-xl px-3 text-xs font-semibold transition-colors ${
                selectedLang === opt.id
                  ? 'bg-[#101828] text-white dark:bg-[#10B981] dark:text-[#101828]'
                  : 'border border-slate-200 bg-white text-[#1E293B] hover:border-slate-300 dark:border-slate-700 dark:bg-[#101828] dark:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-50 p-3.5 text-sm text-rose-900 dark:bg-rose-950/35 dark:text-rose-100"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {loading && (
          <div className="space-y-3 py-2">
            <p className="text-xs font-semibold text-[#64748B] dark:text-slate-400">
              {t.insights.eodLoading}
            </p>
            <Skeleton className="h-24 w-full" />
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          </div>
        )}

        {!loading && summary && (
          <>
            {/* Spoken text displayed clearly on screen */}
            <div className="rounded-2xl border border-[#10B981]/30 bg-emerald-50/50 p-4 dark:border-[#10B981]/25 dark:bg-[#101828]">
              <p className="text-[15px] font-medium leading-relaxed text-[#101828] dark:text-slate-100">
                {summary.text}
              </p>
            </div>

            {summary.audioError && (
              <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                {summary.audioError || t.insights.eodTextOnlyNotice}
              </p>
            )}

            {/* Backend figures grid */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <div className="rounded-xl border border-[#E2E8F0] dark:border-[#263449] bg-[#F8FAFC] dark:bg-[#101828] p-3">
                <p className="text-xs font-semibold text-[#64748B] dark:text-slate-400">
                  {t.insights.eodMetrics.sales}
                </p>
                <p className="mt-1 text-base font-extrabold tabular-nums text-[#101828] dark:text-white">
                  {formatCurrency(summary.metrics.todaySales, currency)}
                </p>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] dark:border-[#263449] bg-[#F8FAFC] dark:bg-[#101828] p-3">
                <p className="text-xs font-semibold text-[#64748B] dark:text-slate-400">
                  {t.insights.eodMetrics.profit}
                </p>
                <p className="mt-1 text-base font-extrabold tabular-nums text-[#059669] dark:text-[#34D399]">
                  {formatCurrency(summary.metrics.estimatedGrossProfit, currency)}
                </p>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] dark:border-[#263449] bg-[#F8FAFC] dark:bg-[#101828] p-3">
                <p className="text-xs font-semibold text-[#64748B] dark:text-slate-400">
                  {t.insights.eodMetrics.purchases}
                </p>
                <p className="mt-1 text-base font-extrabold tabular-nums text-[#101828] dark:text-white">
                  {formatCurrency(summary.metrics.todayPurchases, currency)}
                </p>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] dark:border-[#263449] bg-[#F8FAFC] dark:bg-[#101828] p-3">
                <p className="text-xs font-semibold text-[#64748B] dark:text-slate-400">
                  {t.insights.eodMetrics.expenses}
                </p>
                <p className="mt-1 text-base font-extrabold tabular-nums text-[#101828] dark:text-white">
                  {formatCurrency(summary.metrics.todayExpenses, currency)}
                </p>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] dark:border-[#263449] bg-[#F8FAFC] dark:bg-[#101828] p-3">
                <p className="text-xs font-semibold text-[#64748B] dark:text-slate-400">
                  {t.insights.eodMetrics.pendingKhata}
                </p>
                <p className="mt-1 text-base font-extrabold tabular-nums text-amber-700 dark:text-amber-400">
                  {formatCurrency(summary.metrics.pendingKhataTotal, currency)}
                </p>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] dark:border-[#263449] bg-[#F8FAFC] dark:bg-[#101828] p-3">
                <p className="text-xs font-semibold text-[#64748B] dark:text-slate-400">
                  {t.insights.eodMetrics.restockItems}
                </p>
                <p className="mt-1 text-base font-extrabold tabular-nums text-[#101828] dark:text-white">
                  {summary.metrics.restockNowCount}
                </p>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
