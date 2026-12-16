import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Languages,
  Loader2,
  MessageSquareText,
  RotateCcw,
  Send,
  Square,
  Volume2,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import {
  Button,
  Card,
  Skeleton,
  useToast,
  type ShopLanguage,
} from '../design-system';
import { getDateLocale, useTranslation } from '../i18n';
import {
  askBusinessAdvisorApi,
  synthesizeSpeechApi,
  translateTextApi,
  type AdvisorHistoryTurn,
} from '../services/api';
import { playBase64Audio, type ActiveAudioHandle } from '../utils/audioPlayer';

export interface AdvisorPageProps {
  sarvamConfigured: boolean;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  language: ShopLanguage;
  translated?: boolean;
  fallbackUsed?: boolean;
  apiError?: string;
  createdAt: string;
}

const LANGUAGE_CHOICES: { id: ShopLanguage; label: string; shortLabel: string }[] = [
  { id: 'mr', label: 'मराठी', shortLabel: 'मराठी' },
  { id: 'hi', label: 'हिन्दी', shortLabel: 'हिन्दी' },
  { id: 'en', label: 'English', shortLabel: 'EN' },
];

function getLanguageName(lang: ShopLanguage): string {
  if (lang === 'mr') return 'मराठी';
  if (lang === 'hi') return 'हिन्दी';
  return 'English';
}

export function AdvisorPage({ sarvamConfigured }: AdvisorPageProps) {
  const { accessToken, shop } = useAuth();
  const { language: appLanguage, t } = useTranslation();
  const { toast } = useToast();

  const [replyLanguage, setReplyLanguage] = useState<ShopLanguage>(appLanguage);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [sending, setSending] = useState(false);

  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const activeAudioRef = useRef<ActiveAudioHandle | null>(null);

  const [translatingKey, setTranslatingKey] = useState<string | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setReplyLanguage(appLanguage);
  }, [appLanguage]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  const stopActiveAudio = useCallback(() => {
    activeAudioRef.current?.stop();
    activeAudioRef.current = null;
    setPlayingAudioId(null);
    setLoadingAudioId(null);
  }, []);

  useEffect(() => {
    return () => {
      activeAudioRef.current?.stop();
      activeAudioRef.current = null;
    };
  }, []);

  const sendQuestion = useCallback(
    async (questionText: string) => {
      const clean = questionText.trim();
      if (!clean || !accessToken || sending) return;

      stopActiveAudio();

      const timeLocale = getDateLocale(appLanguage);
      const userMessage: ChatMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        content: clean,
        language: replyLanguage,
        createdAt: new Date().toLocaleTimeString(timeLocale, {
          hour: 'numeric',
          minute: '2-digit',
        }),
      };

      const historyPayload: AdvisorHistoryTurn[] = messages.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      setMessages((prev) => [...prev, userMessage]);
      setInputValue('');
      setSending(true);

      try {
        const res = await askBusinessAdvisorApi(accessToken, {
          question: clean,
          preferredLanguage: replyLanguage,
          history: historyPayload,
        });

        const advisorMessage: ChatMessage = {
          id: `advisor-${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          language: res.language,
          translated: res.translated,
          fallbackUsed: res.fallbackUsed,
          apiError: res.apiError,
          createdAt: new Date().toLocaleTimeString(timeLocale, {
            hour: 'numeric',
            minute: '2-digit',
          }),
        };

        setMessages((prev) => [...prev, advisorMessage]);
      } catch (err) {
        const errorText = err instanceof Error ? err.message : t.advisor.chatErrorToast;
        setMessages((prev) => [
          ...prev,
          {
            id: `advisor-err-${Date.now()}`,
            role: 'assistant',
            content: t.advisor.chatErrorToast,
            language: appLanguage,
            fallbackUsed: true,
            apiError: errorText,
            createdAt: new Date().toLocaleTimeString(timeLocale, {
              hour: 'numeric',
              minute: '2-digit',
            }),
          },
        ]);
      } finally {
        setSending(false);
      }
    },
    [accessToken, appLanguage, messages, replyLanguage, sending, stopActiveAudio, t.advisor.chatErrorToast]
  );

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(inputValue);
  };

  const handleSpeakMessage = async (msg: ChatMessage) => {
    if (!accessToken) return;

    if (playingAudioId === msg.id) {
      stopActiveAudio();
      return;
    }

    stopActiveAudio();
    setLoadingAudioId(msg.id);

    try {
      const audio = await synthesizeSpeechApi(accessToken, {
        text: msg.content,
        language: msg.language,
      });

      setLoadingAudioId(null);
      setPlayingAudioId(msg.id);

      activeAudioRef.current = playBase64Audio(audio.audioBase64, audio.mimeType, {
        onEnded: () => {
          activeAudioRef.current = null;
          setPlayingAudioId(null);
        },
        onError: () => {
          activeAudioRef.current = null;
          setPlayingAudioId(null);
          toast({
            variant: 'warning',
            title: t.advisor.voiceErrorToast,
            description: t.advisor.textOnlyFallback,
          });
        },
      });
    } catch (err) {
      setLoadingAudioId(null);
      setPlayingAudioId(null);
      toast({
        variant: 'warning',
        title: t.advisor.voiceErrorToast,
        description: err instanceof Error ? err.message : t.advisor.textOnlyFallback,
      });
    }
  };

  const handleTranslateMessage = async (
    msg: ChatMessage,
    targetLanguage: ShopLanguage
  ) => {
    if (!accessToken || msg.language === targetLanguage) return;

    const key = `${msg.id}:${targetLanguage}`;
    setTranslatingKey(key);

    try {
      const res = await translateTextApi(accessToken, {
        text: msg.content,
        sourceLanguage: msg.language,
        targetLanguage,
      });

      if (playingAudioId === msg.id) {
        stopActiveAudio();
      }

      setMessages((prev) =>
        prev.map((item) =>
          item.id === msg.id
            ? {
                ...item,
                content: res.translatedText,
                language: targetLanguage,
                translated: true,
              }
            : item
        )
      );
    } catch (err) {
      toast({
        variant: 'warning',
        title: t.advisor.translateErrorToast,
        description: err instanceof Error ? err.message : t.common.tryAgain,
      });
    } finally {
      setTranslatingKey(null);
    }
  };

  const handleClearChat = () => {
    stopActiveAudio();
    setMessages([]);
  };

  const ownerFirstName = (shop?.owner_name ?? 'Owner').trim().split(/\s+/)[0] || 'Owner';

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5 pb-6">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl sm:text-[32px] font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
            {t.advisor.title}
          </h2>
          <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">
            {t.advisor.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label={t.advisor.replyLanguageLabel}
            className="inline-flex rounded-xl bg-[#F1F5F9] p-1 dark:bg-[#0B1220]"
          >
            {LANGUAGE_CHOICES.map((opt) => {
              const active = replyLanguage === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setReplyLanguage(opt.id)}
                  className={`min-h-[38px] rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#101828] text-white shadow-xs dark:bg-[#10B981] dark:text-[#101828]'
                      : 'text-[#64748B] hover:text-[#101828] dark:text-[#94A3B8] dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {messages.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<RotateCcw className="h-4 w-4" />}
              onClick={handleClearChat}
            >
              {t.advisor.clearChat}
            </Button>
          )}
        </div>
      </section>

      {!sarvamConfigured && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950/35 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <p className="leading-relaxed">{t.advisor.textOnlyFallback}</p>
        </div>
      )}

      <Card padding="lg" className="flex min-h-[540px] flex-col justify-between gap-5">
        <div className="flex-1 space-y-5 overflow-y-auto pr-1">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center py-6 text-center sm:py-10">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#10B981]/12 text-[#047857] dark:text-[#34D399]">
                <MessageSquareText className="h-7 w-7" aria-hidden="true" />
              </div>

              <h3 className="mt-4 text-xl font-extrabold tracking-tight text-[#101828] dark:text-[#F8FAFC]">
                {t.advisor.emptyTitle} ({ownerFirstName}) 👋
              </h3>
              <p className="mt-1.5 max-w-lg text-sm leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                {t.advisor.emptyBody} ({getLanguageName(replyLanguage)})
              </p>

              <div className="mt-6 grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2">
                {t.advisor.suggestions.map((question) => (
                  <button
                    key={question}
                    type="button"
                    disabled={sending}
                    onClick={() => void sendQuestion(question)}
                    className="flex min-h-[48px] items-center justify-between gap-2 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-left text-sm font-semibold text-[#101828] transition-all hover:border-[#10B981] hover:bg-white dark:border-[#263449] dark:bg-[#0B1220] dark:text-[#F8FAFC] dark:hover:border-[#10B981] dark:hover:bg-[#162033]"
                  >
                    <span>{question}</span>
                    <Send
                      className="h-3.5 w-3.5 shrink-0 text-[#64748B] dark:text-[#94A3B8]"
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                const isLoadingAudio = loadingAudioId === msg.id;
                const isPlayingAudio = playingAudioId === msg.id;

                if (isUser) {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#101828] px-4 py-3 text-white sm:max-w-[72%] dark:bg-[#10B981] dark:text-[#101828]">
                        <p className="text-[15px] font-medium leading-relaxed whitespace-pre-wrap">
                          {msg.content}
                        </p>
                        <p className="mt-1 text-right text-xs opacity-70 tabular-nums">
                          {msg.createdAt}
                        </p>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={msg.id} className="flex justify-start">
                    <div className="w-full max-w-[92%] space-y-3 rounded-2xl rounded-bl-md border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:max-w-[82%] dark:border-[#263449] dark:bg-[#0B1220]">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
                        <span className="font-semibold text-[#101828] dark:text-[#F8FAFC]">
                          {t.advisor.title}
                          {msg.translated ? ` · ${t.advisor.translatedBadge}` : ''}
                        </span>
                        <span className="tabular-nums">
                          {getLanguageName(msg.language)} · {msg.createdAt}
                        </span>
                      </div>

                      {msg.apiError && (
                        <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                          <span>{msg.apiError}</span>
                        </div>
                      )}

                      <p className="text-[15px] leading-relaxed text-[#1E293B] whitespace-pre-line dark:text-[#F8FAFC]">
                        {msg.content}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3 dark:border-[#263449]">
                        <button
                          type="button"
                          onClick={() => void handleSpeakMessage(msg)}
                          disabled={isLoadingAudio}
                          aria-label={isPlayingAudio ? t.advisor.stopAudio : t.advisor.listen}
                          className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                            isPlayingAudio
                              ? 'bg-[#10B981] text-white'
                              : 'border border-[#E2E8F0] bg-white text-[#101828] hover:border-[#10B981] dark:border-[#263449] dark:bg-[#162033] dark:text-[#F8FAFC] dark:hover:border-[#10B981]'
                          }`}
                        >
                          {isLoadingAudio ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                              <span>{t.advisor.loadingAudio}</span>
                            </>
                          ) : isPlayingAudio ? (
                            <>
                              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                              <span>{t.advisor.stopAudio}</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                              <span>{t.advisor.listen}</span>
                            </>
                          )}
                        </button>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                            <Languages className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t.advisor.translateTo}:</span>
                          </span>
                          {LANGUAGE_CHOICES.filter((l) => l.id !== msg.language).map((langOpt) => {
                            const key = `${msg.id}:${langOpt.id}`;
                            const isTranslating = translatingKey === key;
                            return (
                              <button
                                key={langOpt.id}
                                type="button"
                                disabled={translatingKey !== null}
                                onClick={() => void handleTranslateMessage(msg, langOpt.id)}
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs font-semibold text-[#1E293B] transition-colors hover:border-[#10B981] disabled:opacity-50 dark:border-[#263449] dark:bg-[#162033] dark:text-[#E2E8F0] dark:hover:border-[#10B981]"
                              >
                                {isTranslating ? (
                                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                                ) : null}
                                <span>{langOpt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {sending && (
                <div className="flex justify-start">
                  <div className="w-full max-w-[78%] space-y-2.5 rounded-2xl rounded-bl-md border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:border-[#263449] dark:bg-[#0B1220]">
                    <p className="text-xs font-semibold text-[#64748B] dark:text-[#94A3B8]">
                      {t.advisor.thinking}
                    </p>
                    <Skeleton className="h-4 w-11/12" />
                    <Skeleton className="h-4 w-3/4" />
                  </div>
                </div>
              )}

              <div ref={threadEndRef} />
            </div>
          )}
        </div>

        {messages.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {t.advisor.suggestions.map((q) => (
              <button
                key={q}
                type="button"
                disabled={sending}
                onClick={() => void sendQuestion(q)}
                className="min-h-[38px] shrink-0 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-xs font-semibold text-[#1E293B] whitespace-nowrap transition-colors hover:border-[#10B981] disabled:opacity-50 dark:border-[#263449] dark:bg-[#0B1220] dark:text-[#E2E8F0] dark:hover:border-[#10B981]"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={handleFormSubmit}
          className="flex items-center gap-2.5 border-t border-[#E2E8F0] pt-4 dark:border-[#263449]"
        >
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            disabled={sending}
            maxLength={600}
            placeholder={t.advisor.inputPlaceholder}
            aria-label={t.advisor.title}
            className="min-h-[48px] flex-1 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 text-[15px] text-[#101828] placeholder:text-[#64748B] outline-none transition-colors focus:border-[#10B981] focus:bg-white focus:ring-2 focus:ring-[#10B981]/20 disabled:opacity-60 dark:border-[#263449] dark:bg-[#0B1220] dark:text-[#F8FAFC] dark:placeholder:text-[#94A3B8] dark:focus:bg-[#101828]"
          />
          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={sending}
            disabled={!inputValue.trim() || sending}
            leftIcon={<Send className="h-4 w-4" />}
          >
            {t.advisor.sendButton}
          </Button>
        </form>
      </Card>
    </div>
  );
}
