import type { Express } from 'express';
import { z } from 'zod';
import type { Mission } from '../../shared/agents.js';
import type { Chat } from '../../shared/types.js';
import type { ActionLog } from '../actionLog.js';
import { assertHarmless, type Missions } from '../agents/missions.js';
import { UndoPoints } from '../agents/undo.js';
import type { ChatStore } from '../chats/chatStore.js';
import { HttpError } from '../httpError.js';

interface Options {
  chats: ChatStore;
  missions: Missions;
  log: ActionLog;
  findChat: (id: unknown) => Promise<Chat>;
  checkFolder: (folder: string) => Promise<string>;
  /** Throws if the model is not ready or busy. */
  requireFreeModel: () => void;
}

const KEEP_ALIVE_MS = 25_000;
const goal = z.string().trim().min(1).max(20_000);

/** Agents mode: starting work, watching it, and going back to before it. */
export function addAgentRoutes(app: Express, { chats, missions, log, findChat, checkFolder, requireFreeModel }: Options): void {
  const findMission = async (id: unknown): Promise<Chat & { mission: Mission }> => {
    const chat = await findChat(id);
    if (!chat.mission) throw new HttpError(404, 'Mission not found');
    return { ...chat, mission: chat.mission };
  };

  app.post('/api/agents', async (req, res) => {
    const input = z.object({ goal, folder: z.string().min(1), check: z.string().trim().max(500).default('') }).parse(req.body);
    if (input.check) assertHarmless(input.check);
    const folder = await checkFolder(input.folder);
    requireFreeModel();
    const chat = await chats.create(folder);
    chat.title = input.goal.replace(/\s+/g, ' ').slice(0, 60);
    chat.mission = { goal: input.goal, state: 'working', round: 0, ...(input.check ? { check: input.check } : {}) };
    await chats.save(chat);
    requireFreeModel(); // creating it took a moment
    missions.start(chat, input.goal);
    res.status(201).json(chat);
  });

  /** Goes on, with a correction or an answer of the user. */
  app.post('/api/agents/:id/messages', async (req, res) => {
    const { text } = z.object({ text: goal }).parse(req.body);
    const chat = await findMission(req.params.id);
    requireFreeModel();
    missions.start(chat, text);
    res.status(202).end();
  });

  /** Streams what the agents do, one JSON event per line. Closing the page does not stop them. */
  app.get('/api/agents/:id/events', (req, res) => {
    res.setHeader('Content-Type', 'application/x-ndjson');
    const stop = missions.watch(req.params.id, (event) => {
      res.write(`${JSON.stringify(event)}\n`);
      if (event.type === 'done') res.end();
    });
    if (!stop) {
      res.end();
      return;
    }
    const timer = setInterval(() => res.write('\n'), KEEP_ALIVE_MS);
    res.on('close', () => {
      clearInterval(timer);
      stop();
    });
  });

  app.get('/api/agents/log', async (_req, res) => void res.json(await log.latest(200)));
  app.get('/api/agents/:id/undo', async (req, res) => {
    const { id, folder } = await findMission(req.params.id);
    res.json(await new UndoPoints(id, folder).list());
  });
  app.post('/api/agents/:id/undo', async (req, res) => {
    const { point } = z.object({ point: z.string() }).parse(req.body);
    const { id, folder } = await findMission(req.params.id);
    if (missions.activeId === id) throw new HttpError(409, 'Stop the agents first');
    await new UndoPoints(id, folder).restore(point);
    res.status(204).end();
  });
}
