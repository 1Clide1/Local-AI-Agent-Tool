import type { Express } from 'express';
import { z } from 'zod';
import type { AnalyticsReport } from '../../shared/analytics.js';
import type { Analytics } from '../analytics.js';
import { loadSettings } from '../config.js';
import type { Memory } from '../memory/memory.js';

const filterSchema = z.object({ days: z.coerce.number().int().min(1).max(3_650).default(30), section: z.enum(['chat', 'agents']).optional(), model: z.string().max(300).optional() });

/** The numbers for the analytics in the settings. */
export function addAnalyticsRoutes(app: Express, { analytics, memory }: { analytics: Analytics; memory: Memory }): void {
  app.get('/api/analytics', (req, res) => {
    const { days, section, model } = filterSchema.parse(req.query);
    const report: AnalyticsReport = { ...analytics.report({ days, section, modelId: model }), memory: { isOn: loadSettings().memory, ...memory.counts() } };
    res.json(report);
  });
  app.delete('/api/analytics', (_req, res) => {
    analytics.clear();
    res.status(204).end();
  });
}
