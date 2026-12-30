import type { Express } from 'express';
import { z } from 'zod';
import type { AnalyticsReport } from '../../shared/analytics.js';
import type { Analytics } from '../analytics.js';
import { loadSettings } from '../config.js';
import { analyticsPdf, longCodingPdf } from '../longPdf.js';
import type { Memory } from '../memory/memory.js';
import type { Statistics } from '../statistics.js';

const filterSchema = z.object({ days: z.coerce.number().int().min(1).max(3_650).default(30), section: z.enum(['chat', 'agents']).optional(), model: z.string().max(300).optional() });

/** The numbers for the analytics in the settings. */
export function addAnalyticsRoutes(app: Express, { analytics, memory, statistics }: { analytics: Analytics; memory: Memory; statistics: Statistics }): void {
  app.get('/api/analytics', (req, res) => {
    const { days, section, model } = filterSchema.parse(req.query);
    const report: AnalyticsReport = { ...analytics.report({ days, section, modelId: model }), memory: { isOn: loadSettings().memory, ...memory.counts() }, longCoding: statistics.latestOf('pacman') };
    res.json(report);
  });
  app.get('/api/analytics/long-coding.pdf', (_req, res) => {
    const pdf = longCodingPdf(statistics.latestOf('pacman'));
    res.setHeader('content-type', 'application/pdf');
    res.setHeader('content-disposition', 'attachment; filename="long-coding-session.pdf"');
    res.send(pdf);
  });
  app.get('/api/analytics/report.pdf', (req, res) => {
    const { days, section, model } = filterSchema.parse(req.query);
    const report: AnalyticsReport = { ...analytics.report({ days, section, modelId: model }), memory: { isOn: loadSettings().memory, ...memory.counts() }, longCoding: statistics.latestOf('pacman') };
    const pdf = analyticsPdf(report);
    res.setHeader('content-type', 'application/pdf');
    res.setHeader('content-disposition', 'attachment; filename="analytics.pdf"');
    res.send(pdf);
  });
  app.delete('/api/analytics', (_req, res) => {
    analytics.clear();
    res.status(204).end();
  });
}
