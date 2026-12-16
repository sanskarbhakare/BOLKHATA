import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  BookUser,
  Check,
  CheckCircle2,
  HelpCircle,
  History,
  KeyRound,
  Keyboard,
  Mic,
  MicOff,
  PackagePlus,
  PenLine,
  Receipt,
  RotateCcw,
  Send,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Square,
  Trash2,
  TrendingUp,
  Undo2,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { ManualTransactionModal } from '../components/transactions/ManualTransactionModal';
import { Button, Card, Input, Modal, Skeleton, useToast } from '../design-system';
import { interpolate, useTranslation } from '../i18n';
import {
  confirmVoiceTransactions,
  fetchKhataApi,
  fetchProducts,
  processTextCommandApi,
  processVoiceAudio,
  synthesizeSpeechApi,
  undoLastTransactionApi,
  VoiceApiError,
  type CustomerRecord,
  type ProductItem,
  type VoiceConfirmTransactionInput,
  type VoiceFieldUncertainty,
  type VoiceLanguageHint,
  type VoiceProcessResponse,
  type VoiceTransactionType,
  type VoiceUncertaintyField,
} from '../services/api';
import { playBase64Audio, type ActiveAudioHandle } from '../utils/audioPlayer';
import { formatCurrency } from '../utils/format';

export interface VoiceAssistantPageProps {
  sarvamConfigured: boolean;
  onTransactionSaved: (summary: { title: string; subtitle: string }) => void;
  onInventoryChanged: () => void;
}

type VoiceStage = 'idle' | 'listening' | 'understanding' | 'clarify' | 'confirm' | 'saving';

type ProductResolutionMode = 'matched' | 'unresolved' | 'existing' | 'new_product' | 'general';

type VoiceErrorKind =
  | 'mic_blocked'
  | 'mic_unsupported'
  | 'offline'
  | 'sarvam_key_missing'
  | 'sarvam_api'
  | 'empty_speech';

interface VoiceErrorState {
  kind: VoiceErrorKind;
  detail?: string;
}

interface EditableVoiceTransaction {
  id: string;
  type: VoiceTransactionType;
  productId: string;
  itemName: string;
  quantity: string;
  unit: string;
  amount: string;
  paymentMethod: string;
  category: string;
  supplierName: string;
  customerId: string;
  customerName: string;
  notes: string;
  uncertainties: VoiceFieldUncertainty[];
  checkedFields: Partial<Record<VoiceUncertaintyField, boolean>>;
  productResolution: ProductResolutionMode;
  newProductBuyPrice: string;
  newProductSellPrice: string;
  newProductOpeningStock: string;
}

const MAX_RECORDING_SECONDS = 28;

const EXPENSE_CATEGORIES = [
  'Electricity',
  'Rent',
  'Staff Salary',
  'Transport & Delivery',
  'Tea & Snacks',
  'Packaging',
  'Maintenance',
  'Miscellaneous',
];

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatDetectedLanguage(code: string | null): string {
  if (!code) return '';
  const lower = code.toLowerCase();
  if (lower.startsWith('mr')) return 'Marathi';
  if (lower.startsWith('hi')) return 'Hindi';
  if (lower.startsWith('en')) return 'English';
  if (lower === 'mixed') return 'Mixed language';
  return code;
}

function classifyVoiceError(err: unknown, sarvamConfigured: boolean): VoiceErrorState {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { kind: 'offline' };
  }
  if (err instanceof VoiceApiError) {
    if (err.code === 'NETWORK_OFFLINE') {
      return { kind: 'offline', detail: err.message };
    }
    if (err.code === 'SARVAM_NOT_CONFIGURED' || !sarvamConfigured) {
      return { kind: 'sarvam_key_missing', detail: err.message };
    }
    if (err.code === 'EMPTY_TRANSCRIPT') {
      return { kind: 'empty_speech', detail: err.message };
    }
    return { kind: 'sarvam_api', detail: err.message };
  }
  if (err instanceof Error) {
    const lower = err.message.toLowerCase();
    if (lower.includes('network') || lower.includes('failed to fetch') || lower.includes('offline')) {
      return { kind: 'offline', detail: err.message };
    }
    if (lower.includes('sarvam_api_key') || lower.includes('not configured')) {
      return { kind: 'sarvam_key_missing', detail: err.message };
    }
    return { kind: 'sarvam_api', detail: err.message };
  }
  return { kind: 'sarvam_api' };
}

function getDraftUnresolvedFields(draft: EditableVoiceTransaction): VoiceUncertaintyField[] {
  const unresolved: VoiceUncertaintyField[] = [];
  const amt = Number(draft.amount);
  const qty = Number(draft.quantity);
  const needsQty = draft.type === 'sale' || draft.type === 'purchase';
  const customerRequired =
    draft.type === 'credit_payment' ||
    (draft.type === 'sale' && draft.paymentMethod === 'credit');

  const amountUncertain = draft.uncertainties.some((u) => u.field === 'amount');
  if (!Number.isFinite(amt) || amt <= 0 || (amountUncertain && !draft.checkedFields.amount)) {
    unresolved.push('amount');
  }

  if (needsQty) {
    const qtyUncertain = draft.uncertainties.some((u) => u.field === 'quantity');
    if (!Number.isFinite(qty) || qty <= 0 || (qtyUncertain && !draft.checkedFields.quantity)) {
      unresolved.push('quantity');
    }

    const productUncertain = draft.uncertainties.some((u) => u.field === 'product');
    if (productUncertain) {
      if (draft.productResolution === 'unresolved') {
        unresolved.push('product');
      } else if (draft.productResolution === 'existing' && !draft.productId) {
        unresolved.push('product');
      } else if (draft.productResolution === 'new_product') {
        const buy = Number(draft.newProductBuyPrice);
        const sell = Number(draft.newProductSellPrice);
        const stock = Number(draft.newProductOpeningStock);
        const validNewProduct =
          draft.itemName.trim().length >= 2 &&
          Number.isFinite(buy) &&
          buy >= 0 &&
          Number.isFinite(sell) &&
          sell >= 0 &&
          Number.isFinite(stock) &&
          stock >= 0 &&
          (draft.type !== 'sale' || stock >= (Number.isFinite(qty) ? qty : 0));
        if (!validNewProduct) {
          unresolved.push('product');
        }
      }
    }
  }

  const customerUncertain = draft.uncertainties.some((u) => u.field === 'customer');
  if (
    (customerRequired && draft.customerName.trim().length < 2) ||
    (customerUncertain && !draft.checkedFields.customer)
  ) {
    unresolved.push('customer');
  }

  return unresolved;
}

export function VoiceAssistantPage({
  sarvamConfigured,
  onTransactionSaved,
  onInventoryChanged,
}: VoiceAssistantPageProps) {
  const navigate = useNavigate();
  const { accessToken, shop } = useAuth();
  const { language, t } = useTranslation();
  const { toast } = useToast();
  const prefersReducedMotion = useReducedMotion();
  const currency = shop?.currency ?? 'INR';

  const languageOptions: { id: VoiceLanguageHint; label: string }[] = [
    { id: 'auto', label: t.voice.languageHints.auto },
    { id: 'mr', label: t.voice.languageHints.mr },
    { id: 'hi', label: t.voice.languageHints.hi },
    { id: 'en', label: t.voice.languageHints.en },
  ];

  const [stage, setStage] = useState<VoiceStage>('idle');
  const [languageHint, setLanguageHint] = useState<VoiceLanguageHint>('auto');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const [transcript, setTranscript] = useState('');
  const [activeInputSource, setActiveInputSource] = useState<'voice' | 'typed'>('voice');
  const [transcriptNumbers, setTranscriptNumbers] = useState<number[]>([]);
  const [detectedLanguage, setDetectedLanguage] = useState<string | null>(null);
  const [summaryNote, setSummaryNote] = useState('');
  const [drafts, setDrafts] = useState<EditableVoiceTransaction[]>([]);

  // Typed command box + clarifying question state
  const [typedCommand, setTypedCommand] = useState('');
  const [clarificationQuestion, setClarificationQuestion] = useState<string | null>(null);
  const [clarificationReply, setClarificationReply] = useState('');
  const [pendingContext, setPendingContext] = useState<string | undefined>(undefined);

  // Undo last entry modal state
  const [undoConfirmOpen, setUndoConfirmOpen] = useState(false);
  const [undoing, setUndoing] = useState(false);

  // Structured plain-language error state + manual form fallback
  const [voiceError, setVoiceError] = useState<VoiceErrorState | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualFallbackNotice, setManualFallbackNotice] = useState<string | null>(null);

  const [products, setProducts] = useState<ProductItem[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);

  const typedInputRef = useRef<HTMLTextAreaElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const cancelledRecordingRef = useRef(false);
  const activeConfirmationAudioRef = useRef<ActiveAudioHandle | null>(null);
  const pendingContextRef = useRef<string | undefined>(undefined);
  const micStartedAtRef = useRef<string | null>(null);

  const loadShopContext = useCallback(async () => {
    if (!accessToken) return;
    try {
      const [prodRes, khataRes] = await Promise.all([
        fetchProducts(accessToken),
        fetchKhataApi(accessToken).catch(() => null),
      ]);
      setProducts(prodRes.products);
      if (khataRes) {
        setCustomers(khataRes.customers);
      }
    } catch {
      // Keep current context if refresh fails
    }
  }, [accessToken]);

  useEffect(() => {
    void loadShopContext();
  }, [loadShopContext]);

  const stopMediaResources = useCallback(() => {
    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      cancelledRecordingRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore cleanup stop errors
        }
      }
      stopMediaResources();
      activeConfirmationAudioRef.current?.stop();
      activeConfirmationAudioRef.current = null;
    };
  }, [stopMediaResources]);

  const focusTypedBox = useCallback(() => {
    typedInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => {
      typedInputRef.current?.focus();
    }, 180);
  }, []);

  const openManualForm = useCallback((notice?: string) => {
    setManualFallbackNotice(notice ?? null);
    setManualOpen(true);
  }, []);

  const applyExtractionResult = useCallback(
    (result: VoiceProcessResponse, fallbackSource: 'voice' | 'typed') => {
      setVoiceError(null);
      setConfirmError(null);
      setTranscript(result.transcript);
      setActiveInputSource(result.inputSource ?? fallbackSource);
      setTranscriptNumbers(result.transcriptNumbers ?? []);
      setDetectedLanguage(result.detectedLanguage);
      setSummaryNote(result.summary);

      if (result.needsClarification && result.clarificationQuestion && result.transactions.length === 0) {
        setClarificationQuestion(result.clarificationQuestion);
        setClarificationReply('');
        setPendingContext(result.transcript);
        pendingContextRef.current = result.transcript;
        setDrafts([]);
        setStage('clarify');
        return;
      }

      setClarificationQuestion(null);
      setClarificationReply('');
      setPendingContext(undefined);
      pendingContextRef.current = undefined;

      setDrafts(
        result.transactions.map((tx) => {
          const uncertainties = Array.isArray(tx.uncertainties) ? tx.uncertainties : [];
          const hasUnknownProduct =
            Boolean(tx.is_unknown_product) ||
            uncertainties.some((u) => u.field === 'product' && u.reason === 'unknown_product');

          const safeQty = tx.quantity > 0 ? tx.quantity : 1;
          const unitRate =
            tx.unit_price > 0
              ? tx.unit_price
              : tx.amount > 0
                ? Math.round((tx.amount / safeQty) * 100) / 100
                : 0;
          const defaultSell = tx.type === 'sale' ? unitRate : Math.round(unitRate * 1.15 * 100) / 100;
          const defaultBuy = tx.type === 'purchase' ? unitRate : Math.round(unitRate * 0.85 * 100) / 100;
          const defaultOpeningStock =
            tx.type === 'sale' ? Math.max(10, Math.ceil(safeQty)) : 0;

          return {
            id: tx.id,
            type: tx.type,
            productId: tx.product_id ?? '',
            itemName: tx.item_name,
            quantity: String(tx.quantity),
            unit: tx.unit,
            amount: tx.amount > 0 ? String(tx.amount) : '',
            paymentMethod: tx.payment_method,
            category: tx.category ?? 'Miscellaneous',
            supplierName: tx.supplier_name ?? 'Local Supplier',
            customerId: tx.customer_id ?? '',
            customerName: tx.customer_name ?? '',
            notes: tx.notes ?? '',
            uncertainties,
            checkedFields: {},
            productResolution: hasUnknownProduct
              ? 'unresolved'
              : tx.product_id
                ? 'matched'
                : 'general',
            newProductBuyPrice: defaultBuy > 0 ? String(defaultBuy) : '0',
            newProductSellPrice: defaultSell > 0 ? String(defaultSell) : '0',
            newProductOpeningStock: String(defaultOpeningStock),
          };
        })
      );
      setStage('confirm');
    },
    []
  );

  const submitRecordedAudio = useCallback(
    async (audioBlob: Blob) => {
      if (!accessToken) return;

      if (audioBlob.size < 400) {
        setStage('idle');
        setVoiceError({ kind: 'empty_speech' });
        return;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setStage('idle');
        setVoiceError({ kind: 'offline' });
        return;
      }

      setStage('understanding');
      setVoiceError(null);
      setConfirmError(null);

      try {
        const result = await processVoiceAudio(
          accessToken,
          audioBlob,
          languageHint,
          pendingContextRef.current,
          language
        );
        applyExtractionResult(result, 'voice');
      } catch (err) {
        setStage('idle');
        setVoiceError(classifyVoiceError(err, sarvamConfigured));
      }
    },
    [accessToken, languageHint, language, sarvamConfigured, applyExtractionResult]
  );

  const submitTypedCommand = useCallback(
    async (rawText: string, contextOverride?: string) => {
      if (!accessToken) return;
      const trimmed = rawText.trim();
      if (trimmed.length < 2) {
        setVoiceError({ kind: 'empty_speech' });
        return;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setVoiceError({ kind: 'offline' });
        return;
      }

      if (!sarvamConfigured) {
        setVoiceError({ kind: 'sarvam_key_missing' });
        return;
      }

      if (!contextOverride) {
        micStartedAtRef.current = null;
      }
      setStage('understanding');
      setVoiceError(null);
      setConfirmError(null);

      try {
        const result = await processTextCommandApi(accessToken, {
          command: trimmed,
          languageHint,
          previousContext: contextOverride,
          preferredLanguage: language,
        });
        setTypedCommand('');
        applyExtractionResult(result, 'typed');
      } catch (err) {
        setStage(contextOverride ? 'clarify' : 'idle');
        setVoiceError(classifyVoiceError(err, sarvamConfigured));
      }
    },
    [accessToken, sarvamConfigured, languageHint, language, applyExtractionResult]
  );

  const handleUndoLastEntry = async () => {
    if (!accessToken) return;
    setUndoing(true);
    try {
      const res = await undoLastTransactionApi(accessToken);
      setUndoConfirmOpen(false);
      toast({
        variant: 'success',
        title: t.voice.undoSuccessToast,
        description: res.message,
      });
      onInventoryChanged();
      void loadShopContext();
    } catch (err) {
      toast({
        variant: 'error',
        title: t.common.somethingWentWrong,
        description: err instanceof Error ? err.message : t.common.tryAgain,
      });
    } finally {
      setUndoing(false);
    }
  };

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  }, []);

  const startRecording = useCallback(async () => {
    setVoiceError(null);
    setConfirmError(null);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setVoiceError({ kind: 'offline' });
      return;
    }

    if (!sarvamConfigured) {
      setVoiceError({ kind: 'sarvam_key_missing' });
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setVoiceError({ kind: 'mic_unsupported' });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      cancelledRecordingRef.current = false;

      const preferredMime = pickSupportedMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const wasCancelled = cancelledRecordingRef.current;
        const mimeType = recorder.mimeType || preferredMime || 'audio/webm';
        const recordedBlob = new Blob(audioChunksRef.current, { type: mimeType });
        stopMediaResources();

        if (wasCancelled) {
          setStage('idle');
          setElapsedSeconds(0);
          return;
        }

        void submitRecordedAudio(recordedBlob);
      };

      recorder.onerror = () => {
        stopMediaResources();
        setStage('idle');
        setVoiceError({ kind: 'mic_unsupported' });
      };

      if (stage !== 'clarify') {
        micStartedAtRef.current = new Date().toISOString();
        setTranscript('');
        setTranscriptNumbers([]);
        setDetectedLanguage(null);
        setSummaryNote('');
        setClarificationQuestion(null);
        setPendingContext(undefined);
        pendingContextRef.current = undefined;
      } else if (!micStartedAtRef.current) {
        micStartedAtRef.current = new Date().toISOString();
      }
      setDrafts([]);
      setElapsedSeconds(0);
      setStage('listening');

      recorder.start(250);

      timerIntervalRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORDING_SECONDS) {
            if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
              mediaRecorderRef.current.stop();
            }
            return MAX_RECORDING_SECONDS;
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      stopMediaResources();
      setStage('idle');
      const isDenied =
        err instanceof DOMException &&
        (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
      setVoiceError({
        kind: isDenied ? 'mic_blocked' : 'mic_unsupported',
      });
    }
  }, [sarvamConfigured, stage, stopMediaResources, submitRecordedAudio]);

  const handleMicToggle = () => {
    if (stage === 'understanding' || stage === 'saving') return;
    if (stage === 'listening') {
      stopRecording();
      return;
    }
    void startRecording();
  };

  const handleCancelAll = () => {
    if (stage === 'listening') {
      cancelledRecordingRef.current = true;
      stopRecording();
    }
    setTranscript('');
    setTranscriptNumbers([]);
    setDetectedLanguage(null);
    setSummaryNote('');
    setClarificationQuestion(null);
    setClarificationReply('');
    setPendingContext(undefined);
    pendingContextRef.current = undefined;
    micStartedAtRef.current = null;
    setDrafts([]);
    setVoiceError(null);
    setConfirmError(null);
    setElapsedSeconds(0);
    setStage('idle');
  };

  const updateDraft = (
    id: string,
    patch: Partial<EditableVoiceTransaction>,
    markCheckedField?: VoiceUncertaintyField
  ) => {
    setDrafts((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const next: EditableVoiceTransaction = {
          ...item,
          ...patch,
          checkedFields: markCheckedField
            ? { ...item.checkedFields, [markCheckedField]: true }
            : patch.checkedFields ?? item.checkedFields,
        };
        if (patch.type && patch.type !== item.type) {
          next.paymentMethod = 'cash';
          if (patch.type === 'expense' || patch.type === 'credit_payment') {
            next.productId = '';
            next.productResolution = 'general';
            next.quantity = '1';
            next.unit = 'entry';
            if (patch.type === 'expense' && !next.category) next.category = 'Miscellaneous';
            if (patch.type === 'credit_payment' && !next.itemName) {
              next.itemName = 'Udhaar payment received';
            }
          } else {
            if (next.unit === 'entry') next.unit = 'pcs';
            if (patch.type === 'purchase' && !next.supplierName) {
              next.supplierName = 'Local Supplier';
            }
          }
        }
        return next;
      })
    );
  };

  const markFieldChecked = (draftId: string, field: VoiceUncertaintyField) => {
    setDrafts((prev) =>
      prev.map((item) =>
        item.id === draftId
          ? {
              ...item,
              checkedFields: { ...item.checkedFields, [field]: true },
            }
          : item
      )
    );
  };

  const handleDraftProductSelect = (draftId: string, productId: string) => {
    const product = products.find((p) => p.id === productId);
    setDrafts((prev) =>
      prev.map((item) => {
        if (item.id !== draftId) return item;
        if (!product) {
          return {
            ...item,
            productId: '',
            productResolution: 'general',
            checkedFields: { ...item.checkedFields, product: true },
          };
        }
        const qty = Number(item.quantity) || 1;
        const currentAmt = Number(item.amount) || 0;
        const suggestedUnitRate =
          item.type === 'sale' ? product.selling_price : product.purchase_price;
        const nextAmount =
          currentAmt > 0
            ? item.amount
            : suggestedUnitRate > 0
              ? String(Math.round(qty * suggestedUnitRate * 100) / 100)
              : item.amount;

        return {
          ...item,
          productId: product.id,
          itemName: product.name,
          unit: product.unit,
          amount: nextAmount,
          productResolution: 'existing',
          checkedFields: {
            ...item.checkedFields,
            product: true,
            ...(Number(nextAmount) > 0 && currentAmt <= 0 ? { amount: true } : {}),
          },
        };
      })
    );
  };

  const removeDraft = (id: string) => {
    setDrafts((prev) => {
      const remaining = prev.filter((d) => d.id !== id);
      if (remaining.length === 0) {
        setStage('idle');
      }
      return remaining;
    });
  };

  const unresolvedSummary = useMemo(() => {
    let totalFields = 0;
    let hasStockBlocker = false;
    const perDraft = new Map<string, VoiceUncertaintyField[]>();

    for (const draft of drafts) {
      const fields = getDraftUnresolvedFields(draft);
      perDraft.set(draft.id, fields);
      totalFields += fields.length;

      if (draft.type === 'sale' && draft.productId) {
        const linked = products.find((p) => p.id === draft.productId);
        const qty = Number(draft.quantity) || 0;
        if (linked && qty > linked.available_stock) {
          hasStockBlocker = true;
        }
      }
    }

    return { totalFields, hasStockBlocker, perDraft };
  }, [drafts, products]);

  const handleConfirmSave = async () => {
    if (!accessToken || drafts.length === 0) return;
    if (unresolvedSummary.totalFields > 0) return;

    setConfirmError(null);
    setVoiceError(null);

    const payloadTransactions: VoiceConfirmTransactionInput[] = [];
    for (const draft of drafts) {
      const amt = Number(draft.amount);
      const qty =
        draft.type === 'expense' || draft.type === 'credit_payment'
          ? 1
          : Number(draft.quantity);
      const resolvedItemName =
        draft.type === 'credit_payment'
          ? draft.itemName.trim() || `Udhaar payment from ${draft.customerName.trim() || 'Customer'}`
          : draft.itemName.trim();

      if (resolvedItemName.length < 2) {
        setConfirmError(t.voice.emptyConfirmError);
        return;
      }
      if (!Number.isFinite(amt) || amt <= 0) {
        setConfirmError(t.voice.trust.reasons.missing_amount);
        return;
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        setConfirmError(t.voice.trust.reasons.quantity_mismatch);
        return;
      }
      const needsCustomer =
        draft.type === 'credit_payment' ||
        (draft.type === 'sale' && draft.paymentMethod === 'credit');
      if (needsCustomer && draft.customerName.trim().length < 2) {
        setConfirmError(t.voice.trust.reasons.missing_customer);
        return;
      }

      const matchedCustomer = customers.find(
        (c) => c.name.trim().toLowerCase() === draft.customerName.trim().toLowerCase()
      );

      const isAddingNewProduct =
        (draft.type === 'sale' || draft.type === 'purchase') &&
        draft.productResolution === 'new_product';

      payloadTransactions.push({
        type: draft.type,
        productId:
          draft.type === 'expense' || draft.type === 'credit_payment' || isAddingNewProduct
            ? null
            : draft.productId || null,
        newProduct: isAddingNewProduct
          ? {
              name: resolvedItemName,
              category: 'Groceries',
              unit: draft.unit.trim() || 'pcs',
              purchasePrice: Math.max(0, Number(draft.newProductBuyPrice) || 0),
              sellingPrice: Math.max(0, Number(draft.newProductSellPrice) || 0),
              openingStock: Math.max(0, Number(draft.newProductOpeningStock) || 0),
            }
          : null,
        itemName: resolvedItemName,
        quantity: qty,
        unit: draft.unit.trim() || 'pcs',
        amount: amt,
        paymentMethod: draft.paymentMethod,
        category: draft.type === 'expense' ? draft.category || 'Miscellaneous' : undefined,
        supplierName:
          draft.type === 'purchase' ? draft.supplierName.trim() || 'Local Supplier' : undefined,
        customerId: matchedCustomer?.id ?? (draft.customerId || null),
        customerName: draft.customerName.trim() || null,
        notes: draft.notes.trim() || undefined,
      });
    }

    setStage('saving');
    try {
      const response = await confirmVoiceTransactions(accessToken, {
        transcript,
        inputSource: activeInputSource,
        startedAt: activeInputSource === 'voice' ? micStartedAtRef.current : null,
        transactions: payloadTransactions,
        language,
      });

      const speedSuffix =
        typeof response.voiceDurationMs === 'number' && response.voiceDurationMs > 0
          ? ` · ${(response.voiceDurationMs / 1000).toFixed(1)}s`
          : '';

      toast({
        variant: 'success',
        title: t.voice.savedBannerTitle,
        description: `${formatCurrency(response.totalAmount, currency)}${speedSuffix} · ${t.voice.savedBannerSubtitle}`,
      });

      onTransactionSaved({
        title: t.voice.savedBannerTitle,
        subtitle: `${formatCurrency(response.totalAmount, currency)}${speedSuffix} · ${t.voice.savedBannerSubtitle}`,
      });
      onInventoryChanged();
      void loadShopContext();

      // Speak a short confirmation using Sarvam Bulbul TTS in the active selected language
      if (sarvamConfigured && response.confirmationSpeechText) {
        const speechLang = response.confirmationLanguage ?? language;
        void synthesizeSpeechApi(accessToken, {
          text: response.confirmationSpeechText,
          language: speechLang,
        })
          .then((audio) => {
            activeConfirmationAudioRef.current?.stop();
            activeConfirmationAudioRef.current = playBase64Audio(
              audio.audioBase64,
              audio.mimeType,
              {
                onEnded: () => {
                  activeConfirmationAudioRef.current = null;
                },
                onError: () => {
                  activeConfirmationAudioRef.current = null;
                },
              }
            );
          })
          .catch(() => {
            // Silent text-only fallback: confirmation toast & celebration are already shown
          });
      }

      setTranscript('');
      setTranscriptNumbers([]);
      setDetectedLanguage(null);
      setSummaryNote('');
      setClarificationQuestion(null);
      setClarificationReply('');
      setPendingContext(undefined);
      pendingContextRef.current = undefined;
      micStartedAtRef.current = null;
      setDrafts([]);
      setElapsedSeconds(0);
      setStage('idle');
    } catch (err) {
      setStage('confirm');
      if (err instanceof VoiceApiError && err.code === 'NETWORK_OFFLINE') {
        setVoiceError({ kind: 'offline' });
      } else {
        const message = err instanceof Error ? err.message : t.common.somethingWentWrong;
        setConfirmError(message);
        toast({
          variant: 'error',
          title: t.common.somethingWentWrong,
          description: message,
        });
      }
    }
  };

  const statusHeading =
    stage === 'listening'
      ? t.voice.states.recording
      : stage === 'understanding'
        ? t.voice.states.understanding
        : stage === 'clarify'
          ? t.voice.states.clarifying
          : stage === 'confirm'
            ? t.voice.states.ready
            : stage === 'saving'
              ? t.voice.states.saving
              : t.voice.states.idle;

  const statusSubtitle =
    stage === 'listening'
      ? `${t.voice.subtitle} · ${formatTimer(elapsedSeconds)} / ${formatTimer(MAX_RECORDING_SECONDS)}`
      : stage === 'understanding'
        ? t.voice.states.understanding
        : stage === 'clarify'
          ? t.voice.clarifyingTitle
          : stage === 'confirm'
            ? t.voice.reviewSubtitle
            : stage === 'saving'
              ? t.voice.states.saving
              : t.voice.subtitle;

  const totalConfirmAmount = drafts.reduce((sum, d) => sum + (Number(d.amount) || 0), 0);

  const errorCopy = useMemo(() => {
    if (!voiceError) return null;
    switch (voiceError.kind) {
      case 'mic_blocked':
        return {
          icon: MicOff,
          title: t.voice.errors.micBlockedTitle,
          body: t.voice.errors.micBlockedBody,
          nextStep: t.voice.errors.micBlockedNext,
          showSettings: false,
        };
      case 'mic_unsupported':
        return {
          icon: MicOff,
          title: t.voice.errors.micUnsupportedTitle,
          body: t.voice.errors.micUnsupportedBody,
          nextStep: t.voice.errors.micUnsupportedNext,
          showSettings: false,
        };
      case 'offline':
        return {
          icon: WifiOff,
          title: t.voice.errors.offlineTitle,
          body: t.voice.errors.offlineBody,
          nextStep: t.voice.errors.offlineNext,
          showSettings: false,
        };
      case 'sarvam_key_missing':
        return {
          icon: KeyRound,
          title: t.voice.errors.sarvamKeyMissingTitle,
          body: t.voice.errors.sarvamKeyMissingBody,
          nextStep: t.voice.errors.sarvamKeyMissingNext,
          showSettings: true,
        };
      case 'empty_speech':
        return {
          icon: AlertCircle,
          title: t.voice.errors.emptySpeechTitle,
          body: t.voice.errors.emptySpeechBody,
          nextStep: t.voice.errors.emptySpeechNext,
          showSettings: false,
        };
      case 'sarvam_api':
      default:
        return {
          icon: AlertTriangle,
          title: t.voice.errors.sarvamApiTitle,
          body: voiceError.detail || t.voice.errors.sarvamApiBody,
          nextStep: t.voice.errors.sarvamApiNext,
          showSettings: false,
        };
    }
  }, [voiceError, t.voice.errors]);

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-6 sm:space-y-6 sm:pb-8">
      {/* Header row with History, Undo last entry + Manual entry */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-2xl font-extrabold tracking-tight text-[#101828] sm:text-3xl dark:text-white">
            {t.voice.title}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-[#64748B] dark:text-slate-400">
            {t.voice.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<History className="h-4 w-4" />}
            onClick={() => navigate('/history')}
          >
            {t.voice.viewHistory}
          </Button>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Undo2 className="h-4 w-4" />}
            onClick={() => setUndoConfirmOpen(true)}
            disabled={stage === 'listening' || stage === 'understanding' || stage === 'saving'}
          >
            {t.common.undoLast}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<PenLine className="h-4 w-4" />}
            onClick={() => openManualForm()}
          >
            {t.voice.manualFallbackTitle}
          </Button>
        </div>
      </div>

      {/* Language hint selector (44px+ tap targets) */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-[#64748B] dark:text-slate-400">
          {t.voice.languageHintLabel}:
        </span>
        {languageOptions.map((opt) => {
          const active = languageHint === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={stage === 'listening' || stage === 'understanding' || stage === 'saving'}
              onClick={() => setLanguageHint(opt.id)}
              className={`min-h-[44px] rounded-xl px-3.5 text-sm font-semibold transition-all duration-150 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 disabled:opacity-50 ${
                active
                  ? 'bg-[#101828] text-white shadow-sm dark:bg-[#10B981] dark:text-[#101828]'
                  : 'border border-slate-200 bg-white text-[#1E293B] hover:border-slate-300 dark:border-slate-700 dark:bg-[#162033] dark:text-slate-200 dark:hover:border-slate-600'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* 1 & 2. CENTREPIECE: Very large thumb-friendly pulsing microphone button + always-visible Typed Command Box */}
      <Card padding="lg" className="relative overflow-hidden">
        <div className="grid grid-cols-1 items-center gap-6 py-1 md:grid-cols-12">
          {/* Mic + Status (status sits above on mobile so the giant mic rests in the comfortable thumb zone) */}
          <div className="flex flex-col items-center text-center md:col-span-6">
            <h3
              aria-live="polite"
              className="text-2xl font-extrabold tracking-tight text-[#101828] dark:text-white md:order-2 md:mt-2"
            >
              {statusHeading}
            </h3>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-[#64748B] dark:text-slate-400 md:order-3 md:mt-1.5">
              {statusSubtitle}
            </p>

            <div className="relative mt-4 flex h-44 w-44 items-center justify-center sm:h-48 sm:w-48 md:order-1 md:mt-0">
              {stage === 'listening' && !prefersReducedMotion && (
                <>
                  <motion.span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-full bg-[#10B981]/25"
                    initial={{ scale: 0.85, opacity: 0.7 }}
                    animate={{ scale: 1.42, opacity: 0 }}
                    transition={{ duration: 1.5, repeat: Infinity, ease: 'easeOut' }}
                  />
                  <motion.span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-2 rounded-full bg-[#10B981]/30"
                    initial={{ scale: 0.9, opacity: 0.8 }}
                    animate={{ scale: 1.24, opacity: 0 }}
                    transition={{ duration: 1.5, delay: 0.45, repeat: Infinity, ease: 'easeOut' }}
                  />
                </>
              )}

              {stage === 'listening' && prefersReducedMotion && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-1 rounded-full border-4 border-[#10B981]/45"
                />
              )}

              <motion.button
                type="button"
                onClick={handleMicToggle}
                disabled={stage === 'understanding' || stage === 'saving'}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.93 }}
                aria-label={stage === 'listening' ? t.voice.micLabelStop : t.voice.micLabelStart}
                className={`relative z-10 flex h-32 w-32 items-center justify-center rounded-full shadow-[0_18px_40px_-10px_rgba(16,185,129,0.5)] transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#10B981]/40 disabled:cursor-not-allowed disabled:opacity-60 sm:h-36 sm:w-36 ${
                  stage === 'listening'
                    ? 'bg-[#059669] text-white shadow-[#10B981]/45 hover:bg-[#047857]'
                    : stage === 'understanding' || stage === 'saving'
                      ? 'bg-[#101828] text-white shadow-none dark:bg-slate-800'
                      : 'bg-[#10B981] text-white hover:bg-[#059669]'
                }`}
              >
                {stage === 'listening' ? (
                  <Square className="h-11 w-11 fill-current" />
                ) : stage === 'understanding' || stage === 'saving' ? (
                  <span className="h-11 w-11 animate-spin rounded-full border-4 border-white/25 border-t-[#10B981] motion-reduce:animate-none" />
                ) : (
                  <Mic className="h-14 w-14" />
                )}
              </motion.button>
            </div>

            {stage === 'listening' && (
              <div className="mt-4 flex items-center gap-3 md:order-4">
                <Button
                  variant="primary"
                  size="md"
                  leftIcon={<Square className="h-4 w-4 fill-current" />}
                  onClick={stopRecording}
                >
                  {t.voice.micLabelStop}
                </Button>
                <Button variant="ghost" size="md" onClick={handleCancelAll}>
                  {t.common.cancel}
                </Button>
              </div>
            )}
          </div>

          {/* Typed Command Box always visible for noisy places */}
          <div className="border-t border-[#E2E8F0] pt-5 dark:border-[#263449] md:col-span-6 md:border-l md:border-t-0 md:pl-6 md:pt-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitTypedCommand(typedCommand);
              }}
              className="space-y-3"
            >
              <div>
                <p className="text-sm font-bold text-[#101828] dark:text-white">
                  {t.voice.typedBoxTitle}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-[#64748B] dark:text-slate-400">
                  {t.voice.trust.neverAutoSavedNote}
                </p>
              </div>

              <textarea
                ref={typedInputRef}
                rows={3}
                value={typedCommand}
                disabled={stage === 'listening' || stage === 'understanding' || stage === 'saving'}
                onChange={(e) => setTypedCommand(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void submitTypedCommand(typedCommand);
                  }
                }}
                placeholder={t.voice.typedBoxPlaceholder}
                className="w-full resize-none rounded-2xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 text-[15px] leading-relaxed text-[#101828] placeholder:text-[#94A3B8] outline-none transition-colors focus:border-[#10B981] focus:bg-white focus:ring-2 focus:ring-[#10B981]/20 disabled:opacity-60 dark:border-slate-700 dark:bg-[#101828] dark:text-white dark:focus:bg-[#101828]"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[#64748B] dark:text-slate-400">
                  साखर, तांदूळ, kilo, gram, पाचशे, दो सौ…
                </span>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={
                    typedCommand.trim().length < 2 ||
                    stage === 'listening' ||
                    stage === 'understanding' ||
                    stage === 'saving'
                  }
                  loading={stage === 'understanding'}
                  leftIcon={<Send className="h-4 w-4" />}
                >
                  {t.voice.typedBoxSubmit}
                </Button>
              </div>
            </form>
          </div>
        </div>

        {stage === 'idle' && !sarvamConfigured && !voiceError && (
          <div className="mt-5 flex w-full items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-50 px-4 py-3 text-left text-sm text-amber-900 dark:bg-amber-950/35 dark:text-amber-200">
            <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="font-semibold">{t.voice.errors.sarvamKeyMissingTitle}</p>
              <p className="mt-0.5 text-xs leading-relaxed opacity-90">
                {t.voice.errors.sarvamKeyMissingBody}{' '}
                <button
                  type="button"
                  onClick={() => openManualForm(t.voice.errors.sarvamKeyMissingBody)}
                  className="font-semibold underline underline-offset-2"
                >
                  {t.voice.errors.useManualCta}
                </button>
              </p>
            </div>
          </div>
        )}
      </Card>

      {/* Specific, plain-language error recovery card with explicit Next Step + Typed & Manual fallbacks */}
      {errorCopy && (
        <div
          role="alert"
          className="space-y-3 rounded-2xl border border-rose-500/30 bg-rose-50 p-5 text-rose-950 dark:border-rose-500/30 dark:bg-rose-950/35 dark:text-rose-100"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-700 dark:text-rose-300">
                <errorCopy.icon className="h-5 w-5" />
              </span>
              <div className="space-y-1">
                <h4 className="text-base font-bold text-rose-950 dark:text-white">
                  {errorCopy.title}
                </h4>
                <p className="text-sm leading-relaxed text-rose-900/90 dark:text-rose-100/90">
                  {errorCopy.body}
                </p>
                <p className="pt-1 text-sm font-semibold text-rose-950 dark:text-rose-200">
                  <span className="opacity-75">{t.voice.errors.nextStepLabel}: </span>
                  {errorCopy.nextStep}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setVoiceError(null)}
              aria-label={t.common.close}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Keyboard className="h-4 w-4" />}
              onClick={focusTypedBox}
            >
              {t.voice.errors.useTypedCta}
            </Button>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<PenLine className="h-4 w-4" />}
              onClick={() => openManualForm(errorCopy.body)}
            >
              {t.voice.errors.useManualCta}
            </Button>
            {errorCopy.showSettings && (
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Settings className="h-4 w-4" />}
                onClick={() => navigate('/settings')}
              >
                {t.voice.errors.openSettingsCta}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Save/confirm error banner */}
      {confirmError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-50 p-4 text-sm text-rose-900 dark:bg-rose-950/40 dark:text-rose-100"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
            <p className="leading-relaxed">{confirmError}</p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<PenLine className="h-4 w-4" />}
            onClick={() => openManualForm(confirmError)}
          >
            {t.voice.errors.useManualCta}
          </Button>
        </div>
      )}

      {/* Loading skeleton while Sarvam Saaras + Sarvam-105B are processing */}
      {stage === 'understanding' && (
        <div className="space-y-4">
          <Card padding="md">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="mt-3 h-6 w-11/12" />
          </Card>
          <Card padding="lg" className="space-y-4">
            <Skeleton className="h-5 w-48" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          </Card>
        </div>
      )}

      {/* CLARIFYING QUESTION CARD (when zero transactions could be extracted) */}
      {stage === 'clarify' && clarificationQuestion && (
        <Card
          padding="lg"
          className="space-y-4 border-amber-500/40 bg-amber-50/50 dark:border-amber-500/30 dark:bg-amber-950/20"
        >
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-700 dark:text-amber-300">
              <HelpCircle className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                {t.voice.clarifyingTitle}
              </p>
              {transcript && (
                <p className="mt-1 text-sm text-[#64748B] dark:text-slate-400">
                  {t.voice.whatIHeard}: “{transcript}”
                </p>
              )}
              <p className="mt-2 text-lg font-bold text-[#101828] dark:text-white">
                {clarificationQuestion}
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitTypedCommand(clarificationReply, pendingContext ?? transcript);
            }}
            className="flex flex-col gap-2.5 sm:flex-row"
          >
            <div className="flex-1">
              <Input
                placeholder={t.voice.clarifyingPlaceholder}
                value={clarificationReply}
                onChange={(e) => setClarificationReply(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="submit"
                variant="primary"
                disabled={clarificationReply.trim().length < 1}
                leftIcon={<Send className="h-4 w-4" />}
              >
                {t.voice.clarifyingSubmit}
              </Button>
              <Button
                type="button"
                variant="outline"
                leftIcon={<Mic className="h-4 w-4" />}
                onClick={() => void startRecording()}
              >
                {t.common.speak}
              </Button>
              <Button
                type="button"
                variant="secondary"
                leftIcon={<PenLine className="h-4 w-4" />}
                onClick={() => openManualForm(clarificationQuestion)}
              >
                {t.voice.errors.useManualCta}
              </Button>
              <Button type="button" variant="ghost" onClick={handleCancelAll}>
                {t.common.cancel}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* 3. "WHAT I HEARD" TRANSCRIPT CARD */}
      {transcript && (stage === 'confirm' || stage === 'saving') && (
        <Card padding="md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[#10B981]">
              {t.voice.whatIHeard}
            </p>
            <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
              {activeInputSource === 'voice' ? t.history.sources.voice : t.history.sources.typed}
              {detectedLanguage ? ` · ${formatDetectedLanguage(detectedLanguage)}` : ''}
              {transcriptNumbers.length > 0
                ? ` · ${t.voice.trust.heardNumbersLabel}: ${transcriptNumbers.join(', ')}`
                : ''}
            </p>
          </div>
          <p className="mt-2 text-lg font-semibold leading-relaxed text-[#101828] dark:text-white">
            “{transcript}”
          </p>
          {summaryNote && (
            <p className="mt-1.5 text-sm text-[#64748B] dark:text-slate-400">{summaryNote}</p>
          )}
        </Card>
      )}

      {/* Shared Khata customer datalist for autocomplete */}
      <datalist id="voice-khata-customers">
        {customers.map((c) => (
          <option key={c.id} value={c.name} />
        ))}
      </datalist>

      {/* 4. EXTRACTED TRANSACTION DETAILS (EDITABLE CARD(S) WITH UNCERTAINTY VERIFICATION) */}
      {drafts.length > 0 && (stage === 'confirm' || stage === 'saving') && (
        <div className="space-y-4">
          {/* Mandatory verification banner when any uncertain value needs checking */}
          {unresolvedSummary.totalFields > 0 && (
            <div
              role="status"
              className="flex items-start gap-3 rounded-2xl border border-amber-500/45 bg-amber-50 p-4 text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/30 dark:text-amber-100"
            >
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <p className="text-sm font-bold">{t.voice.trust.reviewBannerTitle}</p>
                <p className="mt-0.5 text-xs leading-relaxed opacity-90">
                  {t.voice.trust.reviewBannerBody}
                </p>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#101828] dark:text-white">
              {t.voice.reviewTitle} ({drafts.length})
            </h3>
            <span className="text-sm font-semibold tabular-nums text-[#64748B] dark:text-slate-400">
              {t.common.total}: {formatCurrency(totalConfirmAmount, currency)}
            </span>
          </div>

          {drafts.map((draft, index) => {
            const linkedProduct = products.find((p) => p.id === draft.productId) ?? null;
            const requestedQty = Number(draft.quantity) || 0;
            const stockInsufficient =
              draft.type === 'sale' &&
              linkedProduct !== null &&
              requestedQty > linkedProduct.available_stock;
            const showCustomerField = draft.type === 'credit_payment' || draft.type === 'sale';
            const customerRequired =
              draft.type === 'credit_payment' ||
              (draft.type === 'sale' && draft.paymentMethod === 'credit');

            const unresolvedFields = unresolvedSummary.perDraft.get(draft.id) ?? [];
            const amountUncertainty = draft.uncertainties.find((u) => u.field === 'amount');
            const qtyUncertainty = draft.uncertainties.find((u) => u.field === 'quantity');
            const productUncertainty = draft.uncertainties.find((u) => u.field === 'product');
            const customerUncertainty = draft.uncertainties.find((u) => u.field === 'customer');

            const amountNeedsCheck = unresolvedFields.includes('amount');
            const qtyNeedsCheck = unresolvedFields.includes('quantity');
            const productNeedsCheck = unresolvedFields.includes('product');
            const customerNeedsCheck = unresolvedFields.includes('customer');

            const isNewProductStockShort =
              draft.productResolution === 'new_product' &&
              draft.type === 'sale' &&
              (Number(draft.newProductOpeningStock) || 0) < requestedQty;

            return (
              <Card
                key={draft.id}
                padding="lg"
                className={`space-y-4 ${
                  unresolvedFields.length > 0
                    ? 'border-amber-500/45 dark:border-amber-500/35'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F8FAFC] text-sm font-bold text-[#101828] dark:bg-[#101828] dark:text-white">
                      {index + 1}
                    </span>
                    <span className="text-sm font-bold text-[#101828] dark:text-white">
                      {draft.type === 'sale'
                        ? draft.paymentMethod === 'credit'
                          ? t.voice.txTypes.udhaar_sale
                          : t.voice.txTypes.sale
                        : draft.type === 'purchase'
                          ? t.voice.txTypes.purchase
                          : draft.type === 'credit_payment'
                            ? t.voice.txTypes.udhaar_payment
                            : t.voice.txTypes.expense}
                    </span>
                    {unresolvedFields.length === 0 && draft.uncertainties.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#10B981]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t.voice.trust.checkedLabel}
                      </span>
                    )}
                  </div>

                  {drafts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeDraft(draft.id)}
                      disabled={stage === 'saving'}
                      aria-label={`${t.common.delete} ${index + 1}`}
                      className="flex min-h-[40px] items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                      {t.common.delete}
                    </button>
                  )}
                </div>

                {/* Editable Type selector */}
                <div className="grid grid-cols-2 gap-2 rounded-2xl bg-[#F8FAFC] p-1.5 sm:grid-cols-4 dark:bg-[#101828]">
                  {(
                    [
                      { id: 'sale', label: t.voice.txTypes.sale, icon: TrendingUp },
                      { id: 'credit_payment', label: t.voice.txTypes.udhaar_payment, icon: BookUser },
                      { id: 'purchase', label: t.voice.txTypes.purchase, icon: ShoppingBag },
                      { id: 'expense', label: t.voice.txTypes.expense, icon: Receipt },
                    ] as const
                  ).map(({ id, label, icon: Icon }) => {
                    const active = draft.type === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        disabled={stage === 'saving'}
                        onClick={() => updateDraft(draft.id, { type: id })}
                        className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition-all sm:text-sm ${
                          active
                            ? 'bg-[#101828] text-white shadow-sm dark:bg-[#10B981] dark:text-[#101828]'
                            : 'text-[#64748B] hover:text-[#101828] dark:text-slate-400 dark:hover:text-white'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* UNKNOWN PRODUCT 3-WAY RESOLUTION PANEL */}
                {(draft.type === 'sale' || draft.type === 'purchase') && productUncertainty && (
                  <div
                    className={`space-y-3 rounded-2xl border p-4 ${
                      productNeedsCheck
                        ? 'border-amber-500/50 bg-amber-50/70 dark:border-amber-500/40 dark:bg-amber-950/25'
                        : 'border-[#10B981]/40 bg-emerald-50/50 dark:border-[#10B981]/35 dark:bg-emerald-950/20'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {productNeedsCheck ? (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      ) : (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-[#101828] dark:text-white">
                          {interpolate(t.voice.unknownProduct.title, { item: draft.itemName })}
                        </p>
                        <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-300">
                          {t.voice.trust.reasons[productUncertainty.reason]}
                        </p>
                      </div>
                    </div>

                    {/* 3 explicit action buttons */}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <button
                        type="button"
                        disabled={stage === 'saving' || products.length === 0}
                        onClick={() =>
                          updateDraft(draft.id, {
                            productResolution: 'existing',
                          })
                        }
                        className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-all disabled:opacity-50 ${
                          draft.productResolution === 'existing'
                            ? 'border-[#101828] bg-[#101828] text-white dark:border-[#10B981] dark:bg-[#10B981] dark:text-[#101828]'
                            : 'border-slate-200 bg-white text-[#1E293B] hover:border-slate-300 dark:border-slate-700 dark:bg-[#162033] dark:text-slate-200'
                        }`}
                      >
                        <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
                        <span>{t.voice.unknownProduct.pickExisting}</span>
                      </button>

                      <button
                        type="button"
                        disabled={stage === 'saving'}
                        onClick={() =>
                          updateDraft(draft.id, {
                            productId: '',
                            productResolution: 'new_product',
                          })
                        }
                        className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-all ${
                          draft.productResolution === 'new_product'
                            ? 'border-[#101828] bg-[#101828] text-white dark:border-[#10B981] dark:bg-[#10B981] dark:text-[#101828]'
                            : 'border-slate-200 bg-white text-[#1E293B] hover:border-slate-300 dark:border-slate-700 dark:bg-[#162033] dark:text-slate-200'
                        }`}
                      >
                        <PackagePlus className="h-3.5 w-3.5 shrink-0" />
                        <span>{t.voice.unknownProduct.addNew}</span>
                      </button>

                      <button
                        type="button"
                        disabled={stage === 'saving'}
                        onClick={() =>
                          updateDraft(
                            draft.id,
                            {
                              productId: '',
                              productResolution: 'general',
                            },
                            'product'
                          )
                        }
                        className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-all ${
                          draft.productResolution === 'general'
                            ? 'border-[#101828] bg-[#101828] text-white dark:border-[#10B981] dark:bg-[#10B981] dark:text-[#101828]'
                            : 'border-slate-200 bg-white text-[#1E293B] hover:border-slate-300 dark:border-slate-700 dark:bg-[#162033] dark:text-slate-200'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5 shrink-0" />
                        <span>{t.voice.unknownProduct.recordGeneral}</span>
                      </button>
                    </div>

                    {/* Option 1: Pick existing product */}
                    {(draft.productResolution === 'existing' ||
                      (draft.productResolution === 'unresolved' &&
                        (productUncertainty.suggestedProducts?.length ?? 0) > 0)) &&
                      products.length > 0 && (
                        <div className="space-y-2.5 pt-1">
                          {productUncertainty.suggestedProducts &&
                            productUncertainty.suggestedProducts.length > 0 && (
                              <div className="flex flex-wrap gap-2">
                                {productUncertainty.suggestedProducts.map((sp) => (
                                  <button
                                    key={sp.id}
                                    type="button"
                                    onClick={() => handleDraftProductSelect(draft.id, sp.id)}
                                    className={`min-h-[40px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                                      draft.productId === sp.id
                                        ? 'border-[#10B981] bg-[#10B981]/15 text-[#047857] dark:text-[#34D399]'
                                        : 'border-slate-200 bg-white text-[#1E293B] hover:border-[#10B981] dark:border-slate-700 dark:bg-[#101828] dark:text-slate-100'
                                    }`}
                                  >
                                    {sp.name} · {sp.available_stock} {sp.unit}
                                  </button>
                                ))}
                              </div>
                            )}

                          {draft.productResolution === 'existing' && (
                            <select
                              value={draft.productId}
                              disabled={stage === 'saving'}
                              onChange={(e) => handleDraftProductSelect(draft.id, e.target.value)}
                              className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-[#1E293B] outline-none transition-colors focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 dark:border-slate-700 dark:bg-[#101828] dark:text-slate-100"
                            >
                              <option value="">
                                {t.voice.unknownProduct.selectExistingPlaceholder}
                              </option>
                              {products.map((prod) => (
                                <option key={prod.id} value={prod.id}>
                                  {prod.name} — {prod.available_stock} {prod.unit}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      )}

                    {/* Option 2: Add as new product inline */}
                    {draft.productResolution === 'new_product' && (
                      <div className="space-y-2.5 pt-1">
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                          <Input
                            label={`${t.voice.unknownProduct.buyPrice} (${currency})`}
                            type="number"
                            step="any"
                            min="0"
                            value={draft.newProductBuyPrice}
                            disabled={stage === 'saving'}
                            onChange={(e) =>
                              updateDraft(draft.id, { newProductBuyPrice: e.target.value }, 'product')
                            }
                          />
                          <Input
                            label={`${t.voice.unknownProduct.sellPrice} (${currency})`}
                            type="number"
                            step="any"
                            min="0"
                            value={draft.newProductSellPrice}
                            disabled={stage === 'saving'}
                            onChange={(e) =>
                              updateDraft(draft.id, { newProductSellPrice: e.target.value }, 'product')
                            }
                          />
                          <Input
                            label={`${t.voice.unknownProduct.openingStock} (${draft.unit || 'pcs'})`}
                            type="number"
                            step="any"
                            min={draft.type === 'sale' ? String(requestedQty || 0) : '0'}
                            value={draft.newProductOpeningStock}
                            disabled={stage === 'saving'}
                            onChange={(e) =>
                              updateDraft(
                                draft.id,
                                { newProductOpeningStock: e.target.value },
                                'product'
                              )
                            }
                          />
                        </div>
                        {isNewProductStockShort ? (
                          <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                            {t.voice.unknownProduct.openingStock} ≥ {requestedQty} {draft.unit}
                          </p>
                        ) : (
                          <p className="text-xs font-medium text-[#047857] dark:text-[#34D399]">
                            {t.voice.unknownProduct.newProductConfirmed}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Option 3: Record as general item confirmation note */}
                    {draft.productResolution === 'general' && (
                      <p className="text-xs font-medium text-[#047857] dark:text-[#34D399]">
                        {t.voice.unknownProduct.generalConfirmed}
                      </p>
                    )}
                  </div>
                )}

                {/* Standard inventory product selector (when product is NOT in unknown-product flow) */}
                {(draft.type === 'sale' || draft.type === 'purchase') &&
                  !productUncertainty &&
                  products.length > 0 && (
                    <div className="space-y-1.5">
                      <label className="block text-sm font-semibold text-[#1E293B] dark:text-slate-200">
                        {t.voice.fields.matchedProduct}
                      </label>
                      <select
                        value={draft.productId}
                        disabled={stage === 'saving'}
                        onChange={(e) => handleDraftProductSelect(draft.id, e.target.value)}
                        className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-[#1E293B] outline-none transition-colors focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 dark:border-slate-700 dark:bg-[#101828] dark:text-slate-100"
                      >
                        <option value="">{t.ledger.fields.customItem}</option>
                        {products.map((prod) => (
                          <option key={prod.id} value={prod.id}>
                            {prod.name} — {prod.available_stock} {prod.unit}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                {/* Core editable fields: Item/Customer, Quantity, Amount */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  {draft.type === 'credit_payment' ? (
                    <div
                      className={`sm:col-span-7 ${
                        customerNeedsCheck
                          ? 'rounded-2xl border border-amber-500/50 bg-amber-50/60 p-3 dark:border-amber-500/40 dark:bg-amber-950/20'
                          : ''
                      }`}
                    >
                      <Input
                        label={t.voice.fields.customerName}
                        list="voice-khata-customers"
                        value={draft.customerName}
                        disabled={stage === 'saving'}
                        onChange={(e) =>
                          updateDraft(
                            draft.id,
                            { customerName: e.target.value, customerId: '' },
                            e.target.value.trim().length >= 2 ? 'customer' : undefined
                          )
                        }
                        placeholder={t.ledger.fields.customerPlaceholder}
                      />
                      {customerNeedsCheck && (
                        <div className="mt-2 space-y-2">
                          <p className="flex items-start gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>
                              {customerUncertainty
                                ? t.voice.trust.reasons[customerUncertainty.reason]
                                : t.voice.trust.reasons.missing_customer}
                            </span>
                          </p>
                          {customerUncertainty?.suggestedCustomers &&
                            customerUncertainty.suggestedCustomers.length > 0 && (
                              <div className="space-y-1.5">
                                <p className="text-xs text-[#64748B] dark:text-slate-300">
                                  {t.voice.trust.pickCustomerLabel}
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {customerUncertainty.suggestedCustomers.map((sc) => (
                                    <button
                                      key={sc.id}
                                      type="button"
                                      onClick={() =>
                                        updateDraft(
                                          draft.id,
                                          { customerId: sc.id, customerName: sc.name },
                                          'customer'
                                        )
                                      }
                                      className="min-h-[38px] rounded-xl border border-amber-500/40 bg-white px-3 text-xs font-semibold text-[#101828] hover:border-[#10B981] dark:bg-[#101828] dark:text-white"
                                    >
                                      {sc.name} · {formatCurrency(sc.credit_balance, currency)}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          {draft.customerName.trim().length >= 2 && (
                            <button
                              type="button"
                              onClick={() => markFieldChecked(draft.id, 'customer')}
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-amber-600 px-3 text-xs font-semibold text-white hover:bg-amber-700"
                            >
                              <Check className="h-3.5 w-3.5" />
                              {t.voice.trust.markChecked}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className={draft.type === 'expense' ? 'sm:col-span-7' : 'sm:col-span-5'}>
                      <Input
                        label={
                          draft.type === 'expense'
                            ? t.ledger.fields.expenseDescription
                            : t.voice.fields.item
                        }
                        value={draft.itemName}
                        disabled={stage === 'saving'}
                        onChange={(e) => updateDraft(draft.id, { itemName: e.target.value })}
                        placeholder={t.ledger.fields.itemNamePlaceholder}
                      />
                    </div>
                  )}

                  {(draft.type === 'sale' || draft.type === 'purchase') && (
                    <div
                      className={`sm:col-span-3 ${
                        qtyNeedsCheck
                          ? 'rounded-2xl border border-amber-500/50 bg-amber-50/60 p-3 dark:border-amber-500/40 dark:bg-amber-950/20'
                          : ''
                      }`}
                    >
                      <Input
                        label={`${t.voice.fields.quantity} (${draft.unit || 'pcs'})`}
                        type="number"
                        step="any"
                        min="0.01"
                        value={draft.quantity}
                        disabled={stage === 'saving'}
                        onChange={(e) =>
                          updateDraft(
                            draft.id,
                            { quantity: e.target.value },
                            Number(e.target.value) > 0 ? 'quantity' : undefined
                          )
                        }
                      />
                      {qtyNeedsCheck && (
                        <div className="mt-2 space-y-1.5">
                          <p className="flex items-start gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>
                              {qtyUncertainty
                                ? t.voice.trust.reasons[qtyUncertainty.reason]
                                : t.voice.trust.needsCheckLabel}
                            </span>
                          </p>
                          {Number(draft.quantity) > 0 && (
                            <button
                              type="button"
                              onClick={() => markFieldChecked(draft.id, 'quantity')}
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-amber-600 px-3 text-xs font-semibold text-white hover:bg-amber-700"
                            >
                              <Check className="h-3.5 w-3.5" />
                              {t.voice.trust.markChecked}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div
                    className={`${
                      draft.type === 'expense' || draft.type === 'credit_payment'
                        ? 'sm:col-span-5'
                        : 'sm:col-span-4'
                    } ${
                      amountNeedsCheck
                        ? 'rounded-2xl border border-amber-500/50 bg-amber-50/60 p-3 dark:border-amber-500/40 dark:bg-amber-950/20'
                        : ''
                    }`}
                  >
                    <Input
                      label={`${t.voice.fields.amount} (${currency})`}
                      type="number"
                      step="any"
                      min="0.01"
                      value={draft.amount}
                      disabled={stage === 'saving'}
                      onChange={(e) =>
                        updateDraft(
                          draft.id,
                          { amount: e.target.value },
                          Number(e.target.value) > 0 ? 'amount' : undefined
                        )
                      }
                    />
                    {amountNeedsCheck && (
                      <div className="mt-2 space-y-1.5">
                        <p className="flex items-start gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>
                            {amountUncertainty
                              ? t.voice.trust.reasons[amountUncertainty.reason]
                              : t.voice.trust.reasons.missing_amount}
                          </span>
                        </p>
                        {Number(draft.amount) > 0 && (
                          <button
                            type="button"
                            onClick={() => markFieldChecked(draft.id, 'amount')}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-amber-600 px-3 text-xs font-semibold text-white hover:bg-amber-700"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {t.voice.trust.markChecked}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Secondary details: customer / supplier / category + payment method */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {showCustomerField && draft.type !== 'credit_payment' && (
                    <div
                      className={
                        customerNeedsCheck
                          ? 'rounded-2xl border border-amber-500/50 bg-amber-50/60 p-3 dark:border-amber-500/40 dark:bg-amber-950/20'
                          : ''
                      }
                    >
                      <Input
                        label={
                          customerRequired
                            ? `${t.voice.fields.customerName} (${t.common.required})`
                            : `${t.voice.fields.customerName} (${t.common.optional})`
                        }
                        list="voice-khata-customers"
                        value={draft.customerName}
                        disabled={stage === 'saving'}
                        onChange={(e) =>
                          updateDraft(
                            draft.id,
                            { customerName: e.target.value, customerId: '' },
                            e.target.value.trim().length >= 2 ? 'customer' : undefined
                          )
                        }
                        placeholder={t.ledger.fields.customerPlaceholder}
                      />
                      {customerNeedsCheck && (
                        <div className="mt-2 space-y-2">
                          <p className="flex items-start gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>
                              {customerUncertainty
                                ? t.voice.trust.reasons[customerUncertainty.reason]
                                : t.voice.trust.reasons.missing_customer}
                            </span>
                          </p>
                          {customerUncertainty?.suggestedCustomers &&
                            customerUncertainty.suggestedCustomers.length > 0 && (
                              <div className="space-y-1.5">
                                <p className="text-xs text-[#64748B] dark:text-slate-300">
                                  {t.voice.trust.pickCustomerLabel}
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {customerUncertainty.suggestedCustomers.map((sc) => (
                                    <button
                                      key={sc.id}
                                      type="button"
                                      onClick={() =>
                                        updateDraft(
                                          draft.id,
                                          { customerId: sc.id, customerName: sc.name },
                                          'customer'
                                        )
                                      }
                                      className="min-h-[38px] rounded-xl border border-amber-500/40 bg-white px-3 text-xs font-semibold text-[#101828] hover:border-[#10B981] dark:bg-[#101828] dark:text-white"
                                    >
                                      {sc.name} · {formatCurrency(sc.credit_balance, currency)}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          {draft.customerName.trim().length >= 2 && (
                            <button
                              type="button"
                              onClick={() => markFieldChecked(draft.id, 'customer')}
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-amber-600 px-3 text-xs font-semibold text-white hover:bg-amber-700"
                            >
                              <Check className="h-3.5 w-3.5" />
                              {t.voice.trust.markChecked}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {draft.type === 'credit_payment' && (
                    <Input
                      label={`${t.voice.fields.notes} (${t.common.optional})`}
                      value={draft.notes}
                      disabled={stage === 'saving'}
                      onChange={(e) => updateDraft(draft.id, { notes: e.target.value })}
                    />
                  )}

                  {draft.type === 'purchase' && (
                    <Input
                      label={t.voice.fields.supplierName}
                      value={draft.supplierName}
                      disabled={stage === 'saving'}
                      onChange={(e) => updateDraft(draft.id, { supplierName: e.target.value })}
                      placeholder={t.ledger.fields.supplierPlaceholder}
                    />
                  )}

                  {draft.type === 'expense' && (
                    <div className="space-y-1.5">
                      <label className="block text-sm font-semibold text-[#1E293B] dark:text-slate-200">
                        {t.voice.fields.category}
                      </label>
                      <select
                        value={draft.category}
                        disabled={stage === 'saving'}
                        onChange={(e) => updateDraft(draft.id, { category: e.target.value })}
                        className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-[#1E293B] outline-none transition-colors focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 dark:border-slate-700 dark:bg-[#101828] dark:text-slate-100"
                      >
                        {!EXPENSE_CATEGORIES.includes(draft.category) && draft.category && (
                          <option value={draft.category}>{draft.category}</option>
                        )}
                        {EXPENSE_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="block text-sm font-semibold text-[#1E293B] dark:text-slate-200">
                      {t.voice.fields.paymentMethod}
                    </label>
                    <select
                      value={draft.paymentMethod}
                      disabled={stage === 'saving'}
                      onChange={(e) => updateDraft(draft.id, { paymentMethod: e.target.value })}
                      className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-[#1E293B] outline-none transition-colors focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 dark:border-slate-700 dark:bg-[#101828] dark:text-slate-100"
                    >
                      <option value="cash">{t.common.paymentMethods.cash}</option>
                      <option value="upi">{t.common.paymentMethods.upi}</option>
                      {draft.type === 'sale' && (
                        <>
                          <option value="card">{t.common.paymentMethods.card}</option>
                          <option value="credit">{t.common.paymentMethods.credit}</option>
                        </>
                      )}
                      {draft.type === 'purchase' && (
                        <>
                          <option value="bank_transfer">
                            {t.common.paymentMethods.bank_transfer}
                          </option>
                          <option value="credit">{t.common.paymentMethods.credit}</option>
                        </>
                      )}
                      {(draft.type === 'expense' || draft.type === 'credit_payment') && (
                        <>
                          <option value="card">{t.common.paymentMethods.card}</option>
                          <option value="bank_transfer">
                            {t.common.paymentMethods.bank_transfer}
                          </option>
                        </>
                      )}
                    </select>
                  </div>
                </div>

                {/* Live stock warning if user is selling more than available stock */}
                {stockInsufficient && linkedProduct && (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    <p>
                      {linkedProduct.name}: {linkedProduct.available_stock} {linkedProduct.unit}{' '}
                      {t.dashboard.lowStockWatchlist.leftLabel}
                    </p>
                  </div>
                )}
              </Card>
            );
          })}

          {/* Locked-confirm guidance when uncertainties remain */}
          {unresolvedSummary.totalFields > 0 && (
            <p className="flex items-center justify-center gap-2 text-center text-sm font-semibold text-amber-700 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {interpolate(t.voice.trust.confirmLockedHint, {
                  count: unresolvedSummary.totalFields,
                })}
              </span>
            </p>
          )}

          {/* 5 & 6. CONFIRM BUTTON AND CANCEL BUTTON */}
          <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
            <Button
              variant="primary"
              size="lg"
              fullWidth
              loading={stage === 'saving'}
              disabled={
                stage === 'saving' ||
                unresolvedSummary.totalFields > 0 ||
                unresolvedSummary.hasStockBlocker
              }
              leftIcon={<Check className="h-5 w-5" />}
              onClick={() => void handleConfirmSave()}
            >
              {drafts.length === 1
                ? `${t.voice.confirmAndSave} (${formatCurrency(totalConfirmAmount, currency)})`
                : `${interpolate(t.voice.confirmAll, { count: drafts.length })} (${formatCurrency(totalConfirmAmount, currency)})`}
            </Button>

            <Button
              variant="secondary"
              size="lg"
              disabled={stage === 'saving'}
              leftIcon={<X className="h-5 w-5" />}
              onClick={handleCancelAll}
              className="sm:w-44"
            >
              {t.common.cancel}
            </Button>
          </div>

          <div className="flex flex-col items-center gap-1 text-center">
            <p className="inline-flex items-center gap-1.5 text-xs text-[#64748B] dark:text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
              <span>{t.voice.trust.neverAutoSavedNote}</span>
            </p>
            <button
              type="button"
              disabled={stage === 'saving'}
              onClick={() => void startRecording()}
              className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[#64748B] transition-colors hover:text-[#101828] dark:text-slate-400 dark:hover:text-white"
            >
              <RotateCcw className="h-4 w-4" />
              {t.voice.micLabelStart}
            </button>
          </div>
        </div>
      )}

      {/* Helpful examples when idle so shopkeepers can tap to fill or speak */}
      {stage === 'idle' && (
        <Card padding="md">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
            {t.voice.examplesTitle}
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {t.voice.examples.map((sampleText, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setTypedCommand(sampleText);
                  focusTypedBox();
                }}
                className="rounded-2xl bg-[#F8FAFC] p-3.5 text-left transition-colors hover:bg-slate-100 dark:bg-[#101828] dark:hover:bg-[#1D2939]"
              >
                <p className="text-sm font-medium leading-snug text-[#1E293B] dark:text-slate-200">
                  “{sampleText}”
                </p>
              </button>
            ))}
          </div>
        </Card>
      )}

      {/* Undo last entry confirmation modal */}
      <Modal
        open={undoConfirmOpen}
        onClose={() => setUndoConfirmOpen(false)}
        title={t.common.confirmUndoTitle}
        description={t.ledger.deleteConfirmBody}
        footer={
          <>
            <Button variant="ghost" onClick={() => setUndoConfirmOpen(false)} disabled={undoing}>
              {t.common.cancel}
            </Button>
            <Button
              variant="danger"
              loading={undoing}
              leftIcon={<Undo2 className="h-4 w-4" />}
              onClick={() => void handleUndoLastEntry()}
            >
              {t.common.yesUndo}
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-[#475569] dark:text-slate-300">
          {t.ledger.deleteConfirmBody}
        </p>
      </Modal>

      {/* Manual Entry Fallback Modal */}
      <ManualTransactionModal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        products={products}
        fallbackNotice={manualFallbackNotice}
        onSaved={(summary) => {
          onTransactionSaved(summary);
          onInventoryChanged();
          void loadShopContext();
        }}
      />
    </div>
  );
}
