import express, { Router } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { createProduct, listProducts } from '../services/inventoryService.ts';
import { listKhataCustomers, recordCreditPayment } from '../services/khataService.ts';
import {
  buildVoiceConfirmationSpeech,
  processTextCommandPipeline,
  processVoicePipeline,
  synthesizeSpeechWithBulbul,
  translateTextWithSarvam,
  type SupportedShopLanguage,
  type VoiceLanguageHint,
} from '../services/sarvamService.ts';
import { AppError, requireOwnedShop, roundMoney, roundStock } from '../services/shopHelper.ts';
import {
  createExpense,
  createPurchase,
  createSale,
} from '../services/transactionService.ts';

export const voiceRouter = Router();

const rawAudioMiddleware = express.raw({
  type: ['audio/*', 'application/octet-stream'],
  limit: '10mb',
});

function parseLanguageHint(headerValue: string | undefined): VoiceLanguageHint {
  const normalized = (headerValue ?? 'auto').trim().toLowerCase();
  if (normalized === 'mr' || normalized === 'hi' || normalized === 'en') {
    return normalized;
  }
  return 'auto';
}

function handleVoiceError(res: express.Response, err: unknown, fallbackMessage: string) {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      fallbackToManual: true,
    });
    return;
  }
  res.status(500).json({
    error: fallbackMessage,
    code: 'VOICE_PIPELINE_ERROR',
    fallbackToManual: true,
  });
}

/**
 * POST /api/voice/process
 * Accepts raw audio blob from browser MediaRecorder, runs Sarvam Saaras STT
 * followed by Sarvam-105B strict JSON extraction, validates the output,
 * and returns editable transaction drafts (or a clarifying question) WITHOUT saving.
 */
voiceRouter.post(
  '/voice/process',
  requireAuth,
  rawAudioMiddleware,
  async (req: AuthenticatedRequest, res) => {
    try {
      const auth = req.auth!;
      const shop = await requireOwnedShop(auth.supabase, auth.user.id);

      const audioBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (audioBuffer.length === 0) {
        throw new AppError(
          400,
          'No audio data was received. Please tap the microphone, speak clearly, and try again.',
          'MISSING_AUDIO'
        );
      }

      const languageHint = parseLanguageHint(req.header('x-voice-language'));
      const uiLangHeader = req.header('x-ui-language')?.trim().toLowerCase();
      const preferredLanguage: SupportedShopLanguage =
        uiLangHeader === 'mr' || uiLangHeader === 'hi' || uiLangHeader === 'en'
          ? uiLangHeader
          : shop.preferred_language;
      const previousContext = req.header('x-voice-context')
        ? decodeURIComponent(req.header('x-voice-context') ?? '').slice(0, 300)
        : undefined;

      const [inventory, khata] = await Promise.all([
        listProducts(auth.supabase, shop.id, {}),
        listKhataCustomers(auth.supabase, shop.id),
      ]);

      const result = await processVoicePipeline({
        audioBuffer,
        contentType: req.header('content-type'),
        languageHint,
        preferredLanguage,
        products: inventory.products,
        customers: khata.customers,
        currency: shop.currency,
        previousContext,
      });

      res.json(result);
    } catch (err) {
      handleVoiceError(
        res,
        err,
        'Could not process your voice recording right now. Please use the manual entry form below.'
      );
    }
  }
);

/**
 * POST /api/voice/text
 * Accepts a typed Marathi, Hindi, or English command and runs it through the
 * exact same Sarvam-105B extraction & confirmation pipeline as voice.
 */
voiceRouter.post('/voice/text', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const auth = req.auth!;
    const shop = await requireOwnedShop(auth.supabase, auth.user.id);

    const body = (req.body ?? {}) as Record<string, unknown>;
    const command = typeof body.command === 'string' ? body.command.trim() : '';
    const languageHint = parseLanguageHint(
      typeof body.languageHint === 'string' ? body.languageHint : undefined
    );
    const rawPreferred =
      typeof body.preferredLanguage === 'string' ? body.preferredLanguage.trim().toLowerCase() : '';
    const preferredLanguage: SupportedShopLanguage =
      rawPreferred === 'mr' || rawPreferred === 'hi' || rawPreferred === 'en'
        ? rawPreferred
        : shop.preferred_language;
    const previousContext =
      typeof body.previousContext === 'string' && body.previousContext.trim()
        ? body.previousContext.trim().slice(0, 300)
        : undefined;

    const [inventory, khata] = await Promise.all([
      listProducts(auth.supabase, shop.id, {}),
      listKhataCustomers(auth.supabase, shop.id),
    ]);

    const result = await processTextCommandPipeline({
      command,
      languageHint,
      preferredLanguage,
      products: inventory.products,
      customers: khata.customers,
      currency: shop.currency,
      previousContext,
    });

    res.json(result);
  } catch (err) {
    handleVoiceError(
      res,
      err,
      'Could not understand your typed command right now. Please try again or use the manual entry form.'
    );
  }
});

interface NewProductInlineInput {
  name: string;
  category?: string;
  unit?: string;
  purchasePrice?: number;
  sellingPrice?: number;
  openingStock?: number;
}

interface ConfirmVoiceTransactionInput {
  type: 'sale' | 'purchase' | 'expense' | 'credit_payment';
  productId?: string | null;
  newProduct?: NewProductInlineInput | null;
  itemName: string;
  quantity: number;
  unit?: string;
  amount: number;
  paymentMethod?: string;
  category?: string;
  supplierName?: string;
  customerId?: string | null;
  customerName?: string | null;
  notes?: string;
}

/**
 * POST /api/voice/confirm
 * Persists user-confirmed & edited voice/typed transactions into Supabase
 * via the authoritative sale/purchase/expense/khata services.
 * All totals, stock updates, and Khata balances are computed strictly on the backend.
 */
voiceRouter.post('/voice/confirm', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const auth = req.auth!;
    const shop = await requireOwnedShop(auth.supabase, auth.user.id);

    const body = (req.body ?? {}) as {
      transcript?: unknown;
      transactions?: unknown;
      language?: unknown;
      inputSource?: unknown;
      startedAt?: unknown;
    };

    const activeLanguage: SupportedShopLanguage =
      typeof body.language === 'string' &&
      (body.language === 'mr' || body.language === 'hi' || body.language === 'en')
        ? body.language
        : shop.preferred_language;

    const auditSource: 'voice' | 'typed' =
      typeof body.inputSource === 'string' && body.inputSource.trim().toLowerCase() === 'typed'
        ? 'typed'
        : 'voice';

    const rawStartedAtMs =
      auditSource === 'voice' && typeof body.startedAt === 'string'
        ? Date.parse(body.startedAt.trim())
        : NaN;
    const savedAtMs = Date.now();
    const rawElapsedMs = Number.isFinite(rawStartedAtMs) ? savedAtMs - rawStartedAtMs : NaN;
    const voiceStartedAt =
      Number.isFinite(rawStartedAtMs) && rawElapsedMs >= 100 && rawElapsedMs <= 900_000
        ? new Date(rawStartedAtMs).toISOString()
        : null;
    const voiceDurationMs =
      voiceStartedAt !== null ? Math.round(rawElapsedMs) : null;

    if (!Array.isArray(body.transactions) || body.transactions.length === 0) {
      throw new AppError(400, 'There are no transactions selected to confirm.');
    }

    if (body.transactions.length > 20) {
      throw new AppError(400, 'You can confirm up to 20 transactions at once.');
    }

    const originalTranscript =
      typeof body.transcript === 'string' && body.transcript.trim()
        ? body.transcript.trim().slice(0, 400)
        : null;

    const transcriptNote = originalTranscript
      ? `${auditSource === 'typed' ? 'Typed' : 'Voice'}: ${originalTranscript.slice(0, 140)}`
      : '';

    const normalizedEntries: ConfirmVoiceTransactionInput[] = [];
    const cumulativeSaleQtyByProduct = new Map<string, number>();

    for (let i = 0; i < body.transactions.length; i += 1) {
      const raw = (body.transactions[i] ?? {}) as Record<string, unknown>;
      const type = typeof raw.type === 'string' ? raw.type.trim().toLowerCase() : '';
      if (
        type !== 'sale' &&
        type !== 'purchase' &&
        type !== 'expense' &&
        type !== 'credit_payment'
      ) {
        throw new AppError(
          400,
          `Entry #${i + 1} must be a sale, purchase, expense, or udhaar payment.`
        );
      }

      const customerId =
        typeof raw.customerId === 'string' && raw.customerId.trim()
          ? raw.customerId.trim()
          : typeof raw.customer_id === 'string' && raw.customer_id.trim()
            ? raw.customer_id.trim()
            : null;
      const customerName =
        typeof raw.customerName === 'string' && raw.customerName.trim()
          ? raw.customerName.trim().slice(0, 80)
          : typeof raw.customer_name === 'string' && raw.customer_name.trim()
            ? raw.customer_name.trim().slice(0, 80)
            : null;

      const paymentMethod =
        typeof raw.paymentMethod === 'string'
          ? raw.paymentMethod
          : typeof raw.payment_method === 'string'
            ? raw.payment_method
            : 'cash';

      if ((type === 'credit_payment' || (type === 'sale' && paymentMethod === 'credit')) && !customerId && !customerName) {
        throw new AppError(
          400,
          `Please enter the customer name for Udhaar entry #${i + 1}.`
        );
      }

      const itemName =
        typeof raw.itemName === 'string'
          ? raw.itemName.trim().slice(0, 100)
          : typeof raw.item_name === 'string'
            ? raw.item_name.trim().slice(0, 100)
            : type === 'credit_payment'
              ? `Udhaar payment from ${customerName ?? 'Customer'}`
              : '';
      if (itemName.length < 2) {
        throw new AppError(400, `Please enter an item or description for entry #${i + 1}.`);
      }

      const amount = roundMoney(Number(raw.amount));
      if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
        throw new AppError(400, `Please enter a valid amount greater than 0 for "${itemName}".`);
      }

      const quantity =
        type === 'expense' || type === 'credit_payment'
          ? 1
          : roundStock(Number(raw.quantity ?? 1));
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 100_000) {
        throw new AppError(400, `Please enter a valid quantity greater than 0 for "${itemName}".`);
      }

      const rawPid =
        typeof raw.productId === 'string' && raw.productId.trim()
          ? raw.productId.trim()
          : typeof raw.product_id === 'string' && raw.product_id.trim()
            ? raw.product_id.trim()
            : null;
      const productId = type === 'sale' || type === 'purchase' ? rawPid : null;

      let newProduct: NewProductInlineInput | null = null;
      if (
        (type === 'sale' || type === 'purchase') &&
        !productId &&
        raw.newProduct &&
        typeof raw.newProduct === 'object' &&
        !Array.isArray(raw.newProduct)
      ) {
        const np = raw.newProduct as Record<string, unknown>;
        const npName =
          typeof np.name === 'string' && np.name.trim().length >= 2
            ? np.name.trim().slice(0, 100)
            : itemName;
        const unitRateEstimate = roundMoney(amount / quantity);
        const purchasePrice =
          np.purchasePrice !== undefined && np.purchasePrice !== ''
            ? roundMoney(Number(np.purchasePrice))
            : type === 'purchase'
              ? unitRateEstimate
              : roundMoney(unitRateEstimate * 0.85);
        const sellingPrice =
          np.sellingPrice !== undefined && np.sellingPrice !== ''
            ? roundMoney(Number(np.sellingPrice))
            : type === 'sale'
              ? unitRateEstimate
              : roundMoney(unitRateEstimate * 1.15);
        const openingStock =
          np.openingStock !== undefined && np.openingStock !== ''
            ? roundStock(Number(np.openingStock))
            : type === 'sale'
              ? quantity
              : 0;

        if (!Number.isFinite(purchasePrice) || purchasePrice < 0) {
          throw new AppError(400, `Invalid purchase price for new product "${npName}".`);
        }
        if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
          throw new AppError(400, `Invalid selling price for new product "${npName}".`);
        }
        if (!Number.isFinite(openingStock) || openingStock < 0) {
          throw new AppError(400, `Invalid opening stock for new product "${npName}".`);
        }
        if (type === 'sale' && openingStock < quantity) {
          throw new AppError(
            400,
            `Opening stock for new product "${npName}" must be at least ${quantity} to complete this sale.`
          );
        }

        newProduct = {
          name: npName,
          category:
            typeof np.category === 'string' && np.category.trim()
              ? np.category.trim().slice(0, 50)
              : 'General',
          unit:
            typeof np.unit === 'string' && np.unit.trim()
              ? np.unit.trim().slice(0, 20)
              : typeof raw.unit === 'string' && raw.unit.trim()
                ? raw.unit.trim().slice(0, 20)
                : 'pcs',
          purchasePrice,
          sellingPrice,
          openingStock,
        };
      }

      if (type === 'sale' && productId) {
        cumulativeSaleQtyByProduct.set(
          productId,
          roundStock((cumulativeSaleQtyByProduct.get(productId) ?? 0) + quantity)
        );
      }

      normalizedEntries.push({
        type,
        productId,
        newProduct,
        itemName,
        quantity,
        unit:
          typeof raw.unit === 'string' && raw.unit.trim() ? raw.unit.trim().slice(0, 20) : 'pcs',
        amount,
        paymentMethod,
        category:
          typeof raw.category === 'string' && raw.category.trim()
            ? raw.category.trim().slice(0, 60)
            : 'Miscellaneous',
        supplierName:
          typeof raw.supplierName === 'string' && raw.supplierName.trim()
            ? raw.supplierName.trim().slice(0, 100)
            : typeof raw.supplier_name === 'string' && raw.supplier_name.trim()
              ? raw.supplier_name.trim().slice(0, 100)
              : 'Local Supplier',
        customerId,
        customerName,
        notes: typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 200) : '',
      });
    }

    if (cumulativeSaleQtyByProduct.size > 0) {
      const pids = Array.from(cumulativeSaleQtyByProduct.keys());
      const { data: products, error: prodErr } = await auth.supabase
        .from('products')
        .select('id, name, unit, available_stock')
        .eq('shop_id', shop.id)
        .in('id', pids);

      if (prodErr) {
        throw new AppError(500, 'Could not verify inventory stock before saving.');
      }

      const prodMap = new Map<
        string,
        { name: string; unit: string; available_stock: number }
      >();
      for (const p of products ?? []) {
        prodMap.set(String(p.id), {
          name: String(p.name),
          unit: String(p.unit),
          available_stock: roundStock(Number(p.available_stock ?? 0)),
        });
      }

      for (const [pid, totalQty] of cumulativeSaleQtyByProduct.entries()) {
        const prod = prodMap.get(pid);
        if (!prod) {
          throw new AppError(
            404,
            'One of the selected inventory products could not be found in your shop.'
          );
        }
        if (roundStock(prod.available_stock - totalQty) < 0) {
          throw new AppError(
            400,
            `Not enough stock for ${prod.name}. Available: ${prod.available_stock} ${prod.unit}, requested: ${totalQty} ${prod.unit}.`
          );
        }
      }
    }

    const savedResults: Array<{
      id: string;
      type: 'sale' | 'purchase' | 'expense' | 'credit_payment';
      itemName: string;
      amount: number;
    }> = [];

    for (const entry of normalizedEntries) {
      const unitRate = roundMoney(entry.amount / entry.quantity);
      const combinedNotes = entry.notes || transcriptNote;

      // If shopkeeper chose "Add as a new product", create it in inventory first
      let resolvedProductId = entry.productId ?? null;
      if (!resolvedProductId && entry.newProduct && (entry.type === 'sale' || entry.type === 'purchase')) {
        const createdProd = await createProduct(auth.supabase, shop.id, {
          name: entry.newProduct.name,
          category: entry.newProduct.category ?? 'General',
          unit: entry.newProduct.unit ?? entry.unit ?? 'pcs',
          purchasePrice: entry.newProduct.purchasePrice ?? unitRate,
          sellingPrice: entry.newProduct.sellingPrice ?? unitRate,
          availableStock: entry.newProduct.openingStock ?? (entry.type === 'sale' ? entry.quantity : 0),
          lowStockThreshold: 5,
          aliases: [],
        });
        resolvedProductId = createdProd.id;
      }

      if (entry.type === 'sale') {
        const sale = await createSale(
          auth.supabase,
          shop.id,
          {
            items: [
              resolvedProductId
                ? {
                    productId: resolvedProductId,
                    quantity: entry.quantity,
                    unitPrice: unitRate,
                  }
                : {
                    name: entry.itemName,
                    unit: entry.unit ?? 'pcs',
                    quantity: entry.quantity,
                    unitPrice: unitRate,
                  },
            ],
            discount: 0,
            paymentMethod: entry.paymentMethod ?? 'cash',
            customerId: entry.customerId,
            customerName: entry.customerName,
            source: auditSource === 'voice' ? 'voice' : 'manual',
            auditSource,
            originalTranscript,
            voiceStartedAt,
            voiceDurationMs,
            notes: combinedNotes,
          },
          shop.preferred_language
        );

        savedResults.push({
          id: sale.id,
          type: 'sale',
          itemName: entry.itemName,
          amount: sale.total_amount,
        });
      } else if (entry.type === 'purchase') {
        const purchase = await createPurchase(
          auth.supabase,
          shop.id,
          {
            supplierName: entry.supplierName || 'Local Supplier',
            items: [
              resolvedProductId
                ? {
                    productId: resolvedProductId,
                    quantity: entry.quantity,
                    unitCost: unitRate,
                  }
                : {
                    name: entry.itemName,
                    unit: entry.unit ?? 'pcs',
                    quantity: entry.quantity,
                    unitCost: unitRate,
                  },
            ],
            paymentMethod: entry.paymentMethod ?? 'cash',
            auditSource,
            originalTranscript,
            voiceStartedAt,
            voiceDurationMs,
            notes: combinedNotes,
          },
          shop.preferred_language
        );

        savedResults.push({
          id: purchase.id,
          type: 'purchase',
          itemName: entry.itemName,
          amount: purchase.total_amount,
        });
      } else if (entry.type === 'credit_payment') {
        const payment = await recordCreditPayment(
          auth.supabase,
          shop.id,
          {
            customerId: entry.customerId,
            customerName: entry.customerName,
            amount: entry.amount,
            paymentMethod: entry.paymentMethod ?? 'cash',
            source: auditSource,
            originalTranscript,
            voiceStartedAt,
            voiceDurationMs,
            notes: combinedNotes,
          },
          shop.preferred_language
        );

        savedResults.push({
          id: payment.transactionId,
          type: 'credit_payment',
          itemName: `Udhaar payment (${payment.customer.name})`,
          amount: payment.amount,
        });
      } else {
        const expense = await createExpense(
          auth.supabase,
          shop.id,
          {
            category: entry.category || 'Miscellaneous',
            description: entry.itemName,
            amount: entry.amount,
            paymentMethod: entry.paymentMethod ?? 'cash',
            auditSource,
            originalTranscript,
            voiceStartedAt,
            voiceDurationMs,
          },
          shop.preferred_language
        );

        savedResults.push({
          id: expense.id,
          type: 'expense',
          itemName: entry.itemName,
          amount: expense.amount,
        });
      }
    }

    const totalSavedAmount = roundMoney(
      savedResults.reduce((sum, item) => sum + item.amount, 0)
    );

    const confirmationSpeechText = buildVoiceConfirmationSpeech({
      savedCount: savedResults.length,
      totalAmount: totalSavedAmount,
      currency: shop.currency,
      language: activeLanguage,
    });

    res.status(201).json({
      savedCount: savedResults.length,
      totalAmount: totalSavedAmount,
      results: savedResults,
      voiceDurationMs,
      confirmationSpeechText,
      confirmationLanguage: activeLanguage,
      message:
        savedResults.length === 1
          ? 'Transaction saved and records updated.'
          : `${savedResults.length} transactions saved and records updated.`,
    });
  } catch (err) {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    res.status(500).json({ error: 'Could not save confirmed transactions right now.' });
  }
});

const SUPPORTED_LANGUAGES = new Set<SupportedShopLanguage>(['mr', 'hi', 'en']);

voiceRouter.post('/voice/tts', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) {
      throw new AppError(400, 'No text provided for speech playback.', 'EMPTY_TTS_TEXT');
    }

    const language: SupportedShopLanguage =
      typeof body.language === 'string' &&
      SUPPORTED_LANGUAGES.has(body.language as SupportedShopLanguage)
        ? (body.language as SupportedShopLanguage)
        : 'en';

    const audio = await synthesizeSpeechWithBulbul({ text, language });
    res.json(audio);
  } catch (err) {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
        fallbackToText: true,
      });
      return;
    }
    res.status(500).json({
      error: 'Voice playback is unavailable right now. Showing text reply instead.',
      code: 'TTS_ERROR',
      fallbackToText: true,
    });
  }
});

voiceRouter.post('/voice/translate', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) {
      throw new AppError(400, 'No text provided to translate.', 'EMPTY_TRANSLATE_TEXT');
    }

    const targetLanguage =
      typeof body.targetLanguage === 'string' &&
      SUPPORTED_LANGUAGES.has(body.targetLanguage as SupportedShopLanguage)
        ? (body.targetLanguage as SupportedShopLanguage)
        : null;

    if (!targetLanguage) {
      throw new AppError(400, 'Target language must be Marathi (mr), Hindi (hi), or English (en).');
    }

    const sourceLanguage: SupportedShopLanguage | 'auto' =
      typeof body.sourceLanguage === 'string' &&
      SUPPORTED_LANGUAGES.has(body.sourceLanguage as SupportedShopLanguage)
        ? (body.sourceLanguage as SupportedShopLanguage)
        : 'auto';

    const result = await translateTextWithSarvam({
      text,
      sourceLanguage,
      targetLanguage,
    });

    res.json(result);
  } catch (err) {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
        fallbackToText: true,
      });
      return;
    }
    res.status(500).json({
      error: 'Translation is unavailable right now. Keeping original text.',
      code: 'TRANSLATE_ERROR',
      fallbackToText: true,
    });
  }
});
