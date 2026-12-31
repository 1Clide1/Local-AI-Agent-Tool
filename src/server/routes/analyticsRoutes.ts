import type { Express } from 'express';
import { z } from 'zod';
import type { AnalyticsReport } from '../../shared/analytics.js';
import type { Analytics } from '../analytics.js';
import { loadSettings } from '../config.js';
import { analyticsPdf, longCodingPdf } from '../longPdf.js';
import type { Model } from '../llama/models.js';
import type { Memory } from '../memory/memory.js';
import type { Statistics } from '../statistics.js';

const filterSchema = z.object({ days: z.coerce.number().int().min(1).max(3_650).default(30), section: z.enum(['chat', 'agents']).optional(), model: z.string().max(300).optional() });

interface Options {
  analytics: Analytics;
  memory: Memory;
  statistics: Statistics;
  listModels: () => Promise<Pick<Model, 'id'>[]>;
}

/** The numbers for the analytics in the settings. Models that are not on this computer stay out, and are back when they are downloaded again. */
export function addAnalyticsRoutes(app: Express, { analytics, memory, statistics, listModels }: Options): void {
  const longCoding = (installed: string[]) => statistics.latestOf('pacman').filter(({ modelId }) => installed.includes(modelId));
  const reportOf = async (query: unknown): Promise<AnalyticsReport> => {
    const { days, section, model } = filterSchema.parse(query);
    const installed = (await listModels()).map(({ id }) => id);
    return { ...analytics.report({ days, section, modelId: model, installed }), memory: { isOn: loadSettings().memory, ...memory.counts() }, longCoding: longCoding(installed) };
  };
  app.get('/api/analytics', async (req, res) => {
    res.json(await reportOf(req.query));
  });
  app.get('/api/analytics/long-coding.pdf', async (_req, res) => {
    const pdf = longCodingPdf(longCoding((await listModels()).map(({ id }) => id)));
    res.setHeader('content-type', 'application/pdf');
    res.setHeader('content-disposition', 'attachment; filename="long-coding-session.pdf"');
    res.send(pdf);
  });
  app.get('/api/analytics/report.pdf', async (req, res) => {
    const pdf = analyticsPdf(await reportOf(req.query));
    res.setHeader('content-type', 'application/pdf');
    res.setHeader('content-disposition', 'attachment; filename="analytics.pdf"');
    res.send(pdf);
  });
  app.delete('/api/analytics', (_req, res) => {
    analytics.clear();
    res.status(204).end();
  });
}
