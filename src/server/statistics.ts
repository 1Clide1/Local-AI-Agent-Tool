import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { add, provenIn, type ModelStatistics, type Reliability } from '../shared/reliability.js';
import { DATA_DIR } from './config.js';

/** One goal that agents reached, or got stuck with. What it was about stays in its chat. */
export interface GoalResult {
  modelId: string;
  sizeGb: number;
  isRight: boolean;
  /** Several files of a program were written or changed. */
  isCoding: boolean;
  rounds: number;
  minutes: number;
  tokensPerSecond?: number;
}

const TABLES = `
  CREATE TABLE IF NOT EXISTS models (id TEXT PRIMARY KEY, size_gb REAL);
  CREATE TABLE IF NOT EXISTS goals (
    id INTEGER PRIMARY KEY,
    model_id TEXT NOT NULL REFERENCES models (id),
    at TEXT NOT NULL,
    is_right INTEGER NOT NULL,
    is_coding INTEGER NOT NULL,
    rounds INTEGER,
    minutes REAL,
    tokens_per_second REAL
  );
  CREATE INDEX IF NOT EXISTS goals_by_model ON goals (model_id);
  CREATE TABLE IF NOT EXISTS tests (
    id INTEGER PRIMARY KEY,
    model_id TEXT NOT NULL REFERENCES models (id),
    at TEXT NOT NULL,
    job TEXT NOT NULL,
    is_right INTEGER NOT NULL,
    seconds REAL
  );
  CREATE INDEX IF NOT EXISTS tests_by_model ON tests (model_id, job);
  CREATE TABLE IF NOT EXISTS downloads (repo TEXT PRIMARY KEY, file TEXT NOT NULL, bytes INTEGER NOT NULL, at TEXT NOT NULL);`;

/** A model that was downloaded here once. It stays known, so that the app can recommend it again. */
export interface KnownModel { repo: string; file: string; bytes: number }
const knownSchema = z.object({ repo: z.string(), file: z.string(), bytes: z.number() });

/**
 * `latest` counts every job once, with its newest result. The others count every time that it was done. The long coding session has a list
 * of its own: hardly any model gets it right, so it says nothing about the small jobs.
 */
const LONG_JOB = 'pacman';
const TESTS = `
  SELECT model_id AS id, count(*) AS tries, sum(is_right) AS reached, max(at) AS testedAt,
    sum(id IN (SELECT max(id) FROM tests GROUP BY model_id, job)) AS latest,
    sum(is_right AND id IN (SELECT max(id) FROM tests GROUP BY model_id, job)) AS latestRight
  FROM tests WHERE job <> '${LONG_JOB}' GROUP BY model_id`;
const testSchema = z.object({ id: z.string(), tries: z.number(), reached: z.number(), testedAt: z.string(), latest: z.number(), latestRight: z.number() });

const SUMMARY = `
  SELECT m.id, m.size_gb AS sizeGb, count(g.id) AS tries, coalesce(sum(g.is_right), 0) AS reached,
    coalesce(sum(g.is_coding), 0) AS codingTries, coalesce(sum(g.is_coding AND g.is_right), 0) AS codingReached,
    avg(CASE WHEN g.is_coding AND g.is_right THEN g.minutes END) AS codingMinutes, avg(g.tokens_per_second) AS speed, max(g.at) AS lastAt
  FROM models m LEFT JOIN goals g ON g.model_id = m.id GROUP BY m.id ORDER BY codingReached DESC, reached DESC, m.id`;
const rowSchema = z.object({
  id: z.string(), sizeGb: z.number().nullable(), tries: z.number(), reached: z.number(), codingTries: z.number(), codingReached: z.number(),
  codingMinutes: z.number().nullable(), speed: z.number().nullable(), lastAt: z.string().nullable(),
});
const oldSchema = z.record(z.string(), z.object({ right: z.number(), of: z.number() }));

/**
 * How every model did on this computer. It is kept in a database of its own, so that it also stays when a model is deleted, and nobody has
 * to download and try the same one again.
 */
export class Statistics {
  private opened?: DatabaseSync;
  /** Asked for every model with every status, so it is not read again each time. */
  private sums?: Map<string, Reliability>;

  constructor(private readonly folder = DATA_DIR) {}

  /** The open database. The analytics keep their numbers in the same one. */
  get db(): DatabaseSync {
    if (this.opened) return this.opened;
    mkdirSync(this.folder, { recursive: true });
    const file = path.join(this.folder, 'statistics.db');
    const isNew = !existsSync(file);
    const db = new DatabaseSync(file, { timeout: 2_000 });
    try {
      db.exec(TABLES);
    } catch (error) {
      // Otherwise the broken file stays locked, and nobody could remove it.
      db.close();
      throw error;
    }
    this.opened = db;
    if (isNew) this.takeOver();
    return db;
  }

  /** Before there was a database, only two numbers for each model were kept. */
  private takeOver(): void {
    const file = path.join(this.folder, 'track-record.json');
    if (!existsSync(file)) return;
    const old = oldSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
    if (!old.success) return;
    for (const [modelId, { right, of }] of Object.entries(old.data)) {
      for (let i = 0; i < of; i++) this.write({ modelId, isRight: i < right, isCoding: false });
    }
  }

  /** Every other table points at a model. */
  knows(modelId: string, sizeGb?: number): void {
    this.db.prepare('INSERT INTO models (id, size_gb) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET size_gb = coalesce(excluded.size_gb, size_gb)').run(modelId, sizeGb ?? null);
  }

  /** Keeps how a model did in one job of its test. */
  addTest({ modelId, sizeGb, job, isRight, seconds }: { modelId: string; sizeGb?: number; job: string; isRight: boolean; seconds: number }): void {
    try {
      this.knows(modelId, sizeGb);
      this.db.prepare('INSERT INTO tests (model_id, at, job, is_right, seconds) VALUES (?, ?, ?, ?, ?)').run(modelId, new Date().toISOString(), job, Number(isRight), seconds);
      this.sums = undefined;
    } catch (error) {
      console.warn('Could not save the test of a model:', error);
    }
  }

  addDownload({ repo, file, bytes }: KnownModel): void {
    try {
      this.db.prepare('INSERT INTO downloads (repo, file, bytes, at) VALUES (?, ?, ?, ?) ON CONFLICT (repo) DO UPDATE SET file = excluded.file, bytes = excluded.bytes, at = excluded.at').run(repo, file, bytes, new Date().toISOString());
    } catch (error) {
      console.warn('Could not remember a downloaded model:', error);
    }
  }

  downloads(): KnownModel[] {
    try {
      return this.db.prepare('SELECT repo, file, bytes FROM downloads ORDER BY at DESC').all().map((row) => knownSchema.parse(row));
    } catch (error) {
      console.warn('Could not read the downloaded models:', error);
      return [];
    }
  }

  private write({ modelId, sizeGb, isRight, isCoding, rounds, minutes, tokensPerSecond }: Pick<GoalResult, 'modelId' | 'isRight' | 'isCoding'> & Partial<GoalResult>): void {
    this.knows(modelId, sizeGb);
    this.db.prepare('INSERT INTO goals (model_id, at, is_right, is_coding, rounds, minutes, tokens_per_second) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(modelId, new Date().toISOString(), Number(isRight), Number(isCoding), rounds ?? null, minutes ?? null, tokensPerSecond ?? null);
  }

  /** Keeps one result. Without a working database, the app goes on without statistics. */
  add(result: GoalResult): void {
    try {
      this.write(result);
      this.sums = undefined;
    } catch (error) {
      console.warn('Could not save the statistics of a model:', error);
    }
  }

  /** How often a model reached its goals here. */
  reliabilityOf(id: string): Reliability {
    this.sums ??= new Map(this.all().map(({ id: name, coding, other }) => [name, add(add(coding, other), this.tested.get(name) ?? { right: 0, of: 0 })]));
    return this.sums.get(id) ?? { right: 0, of: 0 };
  }

  /** The newest result of one job, for every model that has done it. */
  latestOf(job: string): { modelId: string; isRight: boolean; seconds: number; at: string }[] {
    if (!this.opened && !existsSync(path.join(this.folder, 'statistics.db'))) return [];
    try {
      return this.db.prepare('SELECT model_id AS modelId, is_right AS isRight, seconds, at FROM tests WHERE job = ? AND id IN (SELECT max(id) FROM tests WHERE job = ? GROUP BY model_id) ORDER BY model_id').all(job, job)
        .map((row) => {
          const { modelId, isRight, seconds, at } = row as { modelId: string; isRight: number; seconds: number; at: string };
          return { modelId, isRight: isRight === 1, seconds, at };
        });
    } catch (error) {
      console.warn('Could not read the long coding tests:', error);
      return [];
    }
  }

  /** All results of tests, also older ones of the same job. */
  private tested = new Map<string, Reliability>();

  /** Every model that ever worked on a goal or a test here, the best at coding first. */
  all(): ModelStatistics[] {
    // Looking something up does not have to make a file.
    if (!this.opened && !['statistics.db', 'track-record.json'].some((name) => existsSync(path.join(this.folder, name)))) return [];
    try {
      const tests = new Map(this.db.prepare(TESTS).all().map((row) => testSchema.parse(row)).map((row) => [row.id, row]));
      this.tested = new Map([...tests].map(([id, { reached, tries }]) => [id, { right: reached, of: tries }]));
      return this.db.prepare(SUMMARY).all().map((row) => {
        const { id, sizeGb, tries, reached, codingTries, codingReached, codingMinutes, speed, lastAt } = rowSchema.parse(row);
        const test = tests.get(id);
        const at = [lastAt, test?.testedAt].filter((time) => time !== null && time !== undefined).toSorted().at(-1);
        return {
          id, tests: { right: test?.latestRight ?? 0, of: test?.latest ?? 0 }, coding: { right: codingReached, of: codingTries }, other: { right: reached - codingReached, of: tries - codingTries },
          ...(sizeGb === null ? {} : { sizeGb }), ...(codingMinutes === null ? {} : { codingMinutes: Math.round(codingMinutes) }),
          ...(speed === null ? {} : { tokensPerSecond: Math.round(speed) }), ...(at === undefined ? {} : { lastAt: at }),
        };
      });
    } catch (error) {
      console.warn('Could not read the statistics of the models:', error);
      return [];
    }
  }

  close(): void {
    this.opened?.close();
    this.opened = undefined;
  }
}

export const statistics = new Statistics();

/** What was measured before, and how the model did with the goals on this computer. */
export const reliabilityOf = (id: string): Reliability => add(provenIn(id), statistics.reliabilityOf(id));
