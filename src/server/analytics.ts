import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { AnalyticsReport, Compression, LoadSample, ModelLoad, RequestSums, Section } from '../shared/analytics.js';
import type { RunEvent } from '../shared/types.js';
import { statistics, type Statistics } from './statistics.js';

/** One answer in the chat, or the work of agents on one request. */
export interface RequestResult extends Omit<RequestSums, 'requests' | 'section'> {
  tools: number;
  ending: 'done' | 'stopped' | 'failed';
}

const TABLES = `
  CREATE TABLE IF NOT EXISTS loads (
    id INTEGER PRIMARY KEY, model_id TEXT NOT NULL REFERENCES models (id), at TEXT NOT NULL, seconds REAL NOT NULL, context_tokens INTEGER NOT NULL,
    card_gb REAL, ram_gb REAL NOT NULL, ssd_gb REAL NOT NULL, limits_power INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS requests (
    id INTEGER PRIMARY KEY, model_id TEXT NOT NULL REFERENCES models (id), section TEXT NOT NULL CHECK (section IN ('chat', 'agents')), at TEXT NOT NULL,
    first_seconds REAL, seconds REAL, tokens_per_second REAL, tokens_read INTEGER NOT NULL, tokens_reused INTEGER NOT NULL, tokens_written INTEGER NOT NULL,
    tools INTEGER NOT NULL, ending TEXT NOT NULL CHECK (ending IN ('done', 'stopped', 'failed'))
  );
  CREATE INDEX IF NOT EXISTS requests_by_time ON requests (at);
  CREATE TABLE IF NOT EXISTS compressions (
    id INTEGER PRIMARY KEY, model_id TEXT NOT NULL REFERENCES models (id), section TEXT NOT NULL CHECK (section IN ('chat', 'agents')), at TEXT NOT NULL,
    tokens_before INTEGER NOT NULL, tokens_after INTEGER NOT NULL, seconds REAL NOT NULL
  );
  CREATE INDEX IF NOT EXISTS compressions_by_time ON compressions (at);
  CREATE TABLE IF NOT EXISTS samples (id INTEGER PRIMARY KEY, at TEXT NOT NULL, card_memory REAL, card_busy REAL, ram REAL NOT NULL, processor REAL NOT NULL);
  CREATE INDEX IF NOT EXISTS samples_by_time ON samples (at);`;

/** Only finished answers say how long one takes. The tokens of the others were read and written all the same. */
const SUMS = `count(*) AS requests, avg(CASE WHEN ending = 'done' THEN first_seconds END) AS firstSeconds, avg(CASE WHEN ending = 'done' THEN seconds END) AS seconds,
  avg(tokens_per_second) AS tokensPerSecond, sum(tokens_written) AS tokensWritten, sum(tokens_read) AS tokensRead, sum(tokens_reused) AS tokensReused`;
/** An empty text stands for everything. Models that are not on this computer stay out, if the list of those that are is given. */
const CHOSEN_MODEL = `(:modelId = '' OR model_id = :modelId) AND (:installed = '' OR model_id IN (SELECT value FROM json_each(nullif(:installed, ''))))`;
const CHOSEN = `at >= :since AND (:section = '' OR section = :section) AND ${CHOSEN_MODEL}`;

const maybe = z.number().nullable().transform((value) => value ?? undefined);
const section = z.enum(['chat', 'agents']);
const sums = { section, requests: z.number(), firstSeconds: maybe, seconds: maybe, tokensPerSecond: maybe, tokensWritten: z.number(), tokensRead: z.number(), tokensReused: z.number() };
const daySchema = z.object({ day: z.string(), ...sums });
const modelSchema = z.object({ modelId: z.string(), ...sums });
const compressionSchema = z.object({ modelId: z.string(), section, at: z.string(), before: z.number(), after: z.number(), seconds: z.number() });
const loadSchema = z.object({ modelId: z.string(), at: z.string(), seconds: z.number(), contextTokens: z.number(), cardGb: maybe, ramGb: z.number(), ssdGb: z.number(), limitsPower: z.number().transform(Boolean) });
const sampleSchema = z.object({ at: z.string(), cardMemory: maybe, cardBusy: maybe, ram: z.number(), processor: z.number() });

const DAY_MS = 86_400_000;
/** The load is written every half a minute, so it is the only thing here that would grow without an end. */
const KEEP_SAMPLES_DAYS = 90;
const MOST_POINTS = 240;
const LEAST_POINT_SECONDS = 30;
const MOST_LOADS = 12;
const MOST_COMPRESSIONS = 60;

export interface Filter {
  days: number;
  section?: Section | undefined;
  modelId?: string | undefined;
  /** The models on this computer. Without them, those that were deleted count too. */
  installed?: string[] | undefined;
}

/**
 * How the app does its work on this computer, for the analytics in the settings. It only keeps numbers and names of models, never what
 * somebody wrote. It shares the database with the statistics of the models, so that there is one file to keep or to delete.
 */
export class Analytics {
  private ready?: DatabaseSync;
  private tidiedAt = 0;

  constructor(private readonly store: Pick<Statistics, 'db' | 'knows'> = statistics, private readonly now: () => Date = () => new Date()) {}

  private get db(): DatabaseSync {
    const { db } = this.store;
    if (this.ready !== db) {
      db.exec(TABLES);
      this.ready = db;
    }
    return db;
  }

  /** The app goes on without these numbers if the database does not work. */
  private safely<T>(work: () => T, otherwise: T): T {
    try {
      return work();
    } catch (error) {
      console.warn('The analytics could not be saved or read:', error);
      return otherwise;
    }
  }

  private get time(): string {
    return this.now().toISOString();
  }

  addLoad({ modelId, seconds, contextTokens, cardGb, ramGb, ssdGb, limitsPower }: Omit<ModelLoad, 'at'>): void {
    this.safely(() => {
      this.store.knows(modelId);
      this.db.prepare('INSERT INTO loads (model_id, at, seconds, context_tokens, card_gb, ram_gb, ssd_gb, limits_power) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(modelId, this.time, seconds, contextTokens, cardGb ?? null, ramGb, ssdGb, Number(limitsPower));
    }, undefined);
  }

  addRequest({ modelId, section: place, firstSeconds, seconds, tokensPerSecond, tokensRead, tokensReused, tokensWritten, tools, ending }: RequestResult & { modelId: string; section: Section }): void {
    this.safely(() => {
      this.store.knows(modelId);
      this.db.prepare('INSERT INTO requests (model_id, section, at, first_seconds, seconds, tokens_per_second, tokens_read, tokens_reused, tokens_written, tools, ending) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(modelId, place, this.time, firstSeconds ?? null, seconds ?? null, tokensPerSecond ?? null, tokensRead, tokensReused, tokensWritten, tools, ending);
    }, undefined);
  }

  addCompression({ modelId, section: place, before, after, seconds }: Omit<Compression, 'at'>): void {
    this.safely(() => {
      this.store.knows(modelId);
      this.db.prepare('INSERT INTO compressions (model_id, section, at, tokens_before, tokens_after, seconds) VALUES (?, ?, ?, ?, ?, ?)').run(modelId, place, this.time, before, after, seconds);
    }, undefined);
  }

  addSample({ cardMemory, cardBusy, ram, processor }: Omit<LoadSample, 'at'>): void {
    this.safely(() => {
      const now = this.now().getTime();
      // Every change waits for the drive, so this does not happen with each reading.
      if (now - this.tidiedAt > DAY_MS) {
        this.db.prepare('DELETE FROM samples WHERE at < ?').run(new Date(now - KEEP_SAMPLES_DAYS * DAY_MS).toISOString());
        this.tidiedAt = now;
      }
      this.db.prepare('INSERT INTO samples (at, card_memory, card_busy, ram, processor) VALUES (?, ?, ?, ?, ?)').run(this.time, cardMemory ?? null, cardBusy ?? null, ram, processor);
    }, undefined);
  }

  report({ days, section: place, modelId = '', installed: ids }: Filter): Omit<AnalyticsReport, 'memory' | 'longCoding'> {
    const since = new Date(this.now().getTime() - days * DAY_MS).toISOString();
    const installed = ids ? JSON.stringify(ids) : '';
    const chosen = { since, section: place ?? '', modelId, installed };
    return this.safely(() => {
      const { db } = this;
      const span = z.object({ first: z.string().nullable(), last: z.string().nullable() }).parse(db.prepare('SELECT min(at) AS first, max(at) AS last FROM samples WHERE at >= ?').get(since));
      const seconds = Math.max(LEAST_POINT_SECONDS, Math.ceil((Date.parse(span.last ?? since) - Date.parse(span.first ?? since)) / 1000 / MOST_POINTS));
      return {
        loads: db.prepare(`SELECT model_id AS modelId, at, seconds, context_tokens AS contextTokens, card_gb AS cardGb, ram_gb AS ramGb, ssd_gb AS ssdGb, limits_power AS limitsPower
          FROM loads WHERE ${CHOSEN_MODEL} ORDER BY id DESC LIMIT ${MOST_LOADS}`).all({ modelId, installed }).map((row) => loadSchema.parse(row)),
        days: db.prepare(`SELECT date(at, 'localtime') AS day, section, ${SUMS} FROM requests WHERE ${CHOSEN} GROUP BY day, section ORDER BY day, section`).all(chosen).map((row) => daySchema.parse(row)),
        models: db.prepare(`SELECT model_id AS modelId, section, ${SUMS} FROM requests WHERE ${CHOSEN} GROUP BY model_id, section ORDER BY requests DESC, model_id`).all(chosen).map((row) => modelSchema.parse(row)),
        compressions: db.prepare(`SELECT model_id AS modelId, section, at, tokens_before AS before, tokens_after AS after, seconds FROM compressions WHERE ${CHOSEN} ORDER BY id DESC LIMIT ${MOST_COMPRESSIONS}`)
          .all(chosen).map((row) => compressionSchema.parse(row)).toReversed(),
        samples: db.prepare(`SELECT min(at) AS at, avg(card_memory) AS cardMemory, avg(card_busy) AS cardBusy, avg(ram) AS ram, avg(processor) AS processor
          FROM samples WHERE at >= ? GROUP BY CAST(strftime('%s', at) AS INTEGER) / ${seconds} ORDER BY at`).all(since).map((row) => sampleSchema.parse(row)),
      };
    }, { loads: [], days: [], models: [], compressions: [], samples: [] });
  }

  /** Deletes all numbers of the analytics. How the models did with goals and tests is something else, and stays. */
  clear(): void {
    this.safely(() => this.db.exec('DELETE FROM loads; DELETE FROM requests; DELETE FROM compressions; DELETE FROM samples;'), undefined);
  }
}

/** Follows one request from the user until its end, and works out the numbers about it. */
export class RequestWatch {
  private readonly startedAt: number;
  private firstAt?: number;
  private waitedMs = 0;
  private readonly asked = new Map<string, number>();
  private waitsSince = 0;
  /** The SDK repeats the numbers of a step with each of its parts. */
  private readonly steps = new Map<string, { read: number; reused: number; written: number }>();
  private readonly speeds: number[] = [];
  private tools = 0;
  private hasFailed = false;

  constructor(private readonly now: () => number = Date.now) {
    this.startedAt = now();
  }

  see(event: RunEvent): void {
    const at = this.now();
    if (['text', 'thinking', 'tool', 'answer'].includes(event.type)) this.firstAt ??= at;
    if (event.type === 'tool') this.tools++;
    if (event.type === 'error') this.hasFailed = true;
    if (event.type === 'usage' && event.step) this.steps.set(event.step.id, event.step);
    if (event.type === 'prompt') {
      if (this.asked.size === 0) this.waitsSince = at;
      this.asked.set(event.prompt.id, at);
    }
    if (event.type === 'prompt_closed' && this.asked.delete(event.id) && this.asked.size === 0) this.waitedMs += at - this.waitsSince;
  }

  /** The engine says after every step how quickly it wrote. */
  hearSpeed(tokensPerSecond: number): void {
    this.speeds.push(tokensPerSecond);
  }

  /** Undefined if no model did anything, for example because the app answered by itself. */
  end(wasStopped: boolean): RequestResult | undefined {
    if (this.steps.size === 0 && !this.hasFailed) return undefined;
    const waited = this.waitedMs + (this.asked.size > 0 ? this.now() - this.waitsSince : 0);
    const sum = (key: 'read' | 'reused' | 'written') => [...this.steps.values()].reduce((all, step) => all + step[key], 0);
    return {
      ...(this.firstAt === undefined ? {} : { firstSeconds: (this.firstAt - this.startedAt) / 1000 }),
      seconds: (this.now() - this.startedAt - waited) / 1000,
      ...(this.speeds.length === 0 ? {} : { tokensPerSecond: this.speeds.reduce((all, speed) => all + speed, 0) / this.speeds.length }),
      tokensRead: sum('read'), tokensReused: sum('reused'), tokensWritten: sum('written'), tools: this.tools,
      ending: wasStopped ? 'stopped' : this.hasFailed ? 'failed' : 'done',
    };
  }
}

export const analytics = new Analytics();
