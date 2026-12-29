import path from 'node:path';
import express, { type Express } from 'express';
import { z } from 'zod';
import { nextGoal, type Mission } from '../../shared/agents.js';
import type { Chat } from '../../shared/types.js';
import type { ActionLog } from '../actionLog.js';
import { assertHarmless, type Missions } from '../agents/missions.js';
import { answerFor, isDefaultPlace, placeFor, proofOf } from '../agents/goTo.js';
import { followUp as askNext, keepAnswer } from '../agents/talk.js';
import { UndoPoints } from '../agents/undo.js';
import type { WaitingLine } from '../agents/waitingLine.js';
import type { LlamaServer } from '../llama/llamaServer.js';
import type { ChatStore } from '../chats/chatStore.js';
import { errorText } from '../../shared/errors.js';
import { ownAttachments } from '../agents/attached.js';
import { saveUpload } from '../chats/uploads.js';
import { HttpError } from '../httpError.js';
import { keyRing } from '../keys.js';

interface Options {
  chats: ChatStore;
  missions: Missions;
  log: ActionLog;
  findChat: (id: unknown) => Promise<Chat>;
  checkFolder: (folder: string) => Promise<string>;
  line: WaitingLine;
  llama: LlamaServer;
  /** Loads the model of the agents ahead, because the next request will need it. */
  prepare: () => void;
  /** The model for this goal runs already. */
  hasModel: (mission?: Mission) => Promise<boolean>;
  /** Neither a chat nor other agents use the graphics card. */
  isIdle: () => boolean;
}

const KEEP_ALIVE_MS = 25_000;
const goal = z.string().trim().min(1).max(20_000);
const attachments = z.array(z.object({ name: z.string(), path: z.string(), size: z.number() })).max(60).default([]);

/** Agents mode: starting work, watching it, and going back to before it. */
export function addAgentRoutes(app: Express, { chats, missions, log, line, findChat, checkFolder, isIdle, hasModel, llama, prepare }: Options): void {
  /** Starts at once, or as soon as the model is loaded and free. The page shows meanwhile what it waits for. */
  const begin = async (chat: Chat & { mission: Mission }, text: string): Promise<void> => {
    const isNext = isIdle() && line.length === 0;
    if (isNext && (await hasModel(chat.mission))) {
      missions.start(chat, text);
      return;
    }
    Object.assign(chat.mission, { state: 'waiting', waitsWith: text, aliveAt: Date.now(), note: isNext ? `Got it: "${text.slice(0, 200)}"\n\nThe model is being loaded, which can take up to a minute. Then I start.` : undefined, next: undefined, followUp: undefined });
    await chats.save(chat);
    line.add(chat.id, text);
    void line.next();
  };
  /** Goes to the folder that the user names. Returns true if that was all, so that no model has to be loaded for it. */
  const go = async (chat: Chat & { mission: Mission }, text: string, isNew: boolean, isOpen: boolean): Promise<boolean> => {
    const place = await placeFor(text, chat.folder, isNew && isDefaultPlace(chat.folder));
    if (!place) return false;
    if (place.kind === 'go') {
      if (path.resolve(place.folder) !== path.resolve(chat.folder)) Object.assign(chat, { folder: place.folder, sessionId: undefined });
      // The goal before is still open, so it goes on there.
      if (!place.isAll || isOpen) {
        chat.mission.proof = await proofOf(place.folder);
        return false;
      }
    }
    const { answer, followUp: usual, next } = await answerFor(place, text);
    // The facts come from the disk, and the words from the model if it runs.
    const isReady = isIdle() && (await hasModel());
    const followUp = isReady ? await askNext(llama, { goal: text, note: answer, messages: chat.messages }, AbortSignal.timeout(8_000), usual) : usual;
    chat.messages.push({ role: 'user', parts: [{ type: 'text', text }] }, { role: 'assistant', parts: [{ type: 'text', text: answer }] });
    Object.assign(chat.mission, { state: place.kind === 'go' ? 'done' : 'needs-you', note: undefined, followUp, next, ...(isOpen ? {} : { isClaimed: true }) });
    chat.updatedAt = Date.now();
    await chats.save(chat);
    if (!isReady && isIdle()) prepare();
    return true;
  };
  const findMission = async (id: unknown): Promise<Chat & { mission: Mission }> => {
    const chat = await findChat(id);
    if (!chat.mission) throw new HttpError(404, 'Mission not found');
    return { ...chat, mission: chat.mission };
  };

  /** Files for agents that do not exist yet. They start with this ID. */
  app.post('/api/agents/:id/files', express.raw({ type: () => true, limit: '200mb' }), async (req, res) => {
    const id = z.uuid().parse(req.params.id);
    if (!Buffer.isBuffer(req.body)) throw new HttpError(400, 'The file is empty');
    const saved = await saveUpload(id, z.string().max(300).default('file').parse(req.query.name), req.body, true).catch((error: unknown) => {
      throw new HttpError(422, errorText(error));
    });
    res.status(201).json(saved);
  });

  app.post('/api/agents', async (req, res) => {
    const input = z.object({ goal, folder: z.string().min(1), check: z.string().trim().max(500).default(''), id: z.uuid().optional(), attachments }).parse(req.body);
    if (input.check) assertHarmless(input.check);
    const folder = await checkFolder(input.folder);
    const mission: Mission = { goal: input.goal, state: 'working', round: 0, ...(input.id && input.attachments.length > 0 ? { attached: ownAttachments(input.id, input.attachments) } : {}), ...(input.check ? { check: input.check } : {}) };
    const created = await chats.create(folder, input.id);
    mission.goal = keyRing.hide(created.id, input.goal);
    const chat = Object.assign(created, { title: mission.goal.replace(/\s+/g, ' ').slice(0, 60), mission });
    await chats.save(chat);
    if (!(await go(chat, mission.goal, true, false))) await begin(chat, mission.goal);
    res.status(201).json(chat);
  });

  /** Goes on, with a correction or an answer of the user. Agents that work right now hear it after their next step. */
  app.post('/api/agents/:id/messages', async (req, res) => {
    const { text: said, attachments: files } = z.object({ text: goal, attachments }).parse(req.body);
    const text = keyRing.hide(req.params.id, said);
    if (missions.activeId === req.params.id) {
      const { folder } = await findChat(req.params.id);
      const place = await placeFor(text, folder, false);
      missions.say(text, place?.kind === 'go' ? place.folder : undefined);
      res.status(202).end();
      return;
    }
    const found = await findMission(req.params.id);
    keepAnswer(found);
    const chat = { ...found, mission: nextGoal(found.mission, text) };
    const isSameGoal = chat.mission.goal === found.mission.goal && chat.mission.round === found.mission.round;
    chat.mission.attached = files.length > 0 ? ownAttachments(chat.id, files) : undefined;
    if (!(await go(chat, text, false, isSameGoal && chat.messages.length > 0))) await begin(chat, text);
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
