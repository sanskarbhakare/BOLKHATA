import { Router } from 'express';
import { getPublicConfigStatus } from '../../config/env.ts';

export const configRouter = Router();

configRouter.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'dukaan-ai-backend',
    timestamp: new Date().toISOString(),
  });
});

configRouter.get('/config/status', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(getPublicConfigStatus());
});
