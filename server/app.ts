import express, { type Express } from 'express';
import { configRouter } from './routes/config.ts';
import { authRouter } from './routes/auth.ts';
import { shopRouter } from './routes/shop.ts';
import { inventoryRouter } from './routes/inventory.ts';
import { ledgerRouter } from './routes/ledger.ts';
import { transactionsRouter } from './routes/transactions.ts';
import { voiceRouter } from './routes/voice.ts';
import { advisorRouter } from './routes/advisor.ts';
import { khataRouter } from './routes/khata.ts';
import { reportsRouter } from './routes/reports.ts';
import { insightsRouter } from './routes/insights.ts';

export function createExpressApp(): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use('/api', configRouter);
  app.use('/api', authRouter);
  app.use('/api', shopRouter);
  app.use('/api', inventoryRouter);
  app.use('/api', ledgerRouter);
  app.use('/api', transactionsRouter);
  app.use('/api', voiceRouter);
  app.use('/api', advisorRouter);
  app.use('/api', khataRouter);
  app.use('/api', reportsRouter);
  app.use('/api', insightsRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  return app;
}
