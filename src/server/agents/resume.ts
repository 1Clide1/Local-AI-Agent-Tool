import type { ChatStore } from '../chats/chatStore.js';

/** Work that is interrupted again so soon after it went on by itself may be the reason. Then the user decides. */
const TOO_SOON_MS = 10 * 60_000;
/** What lies longer is forgotten, or not wanted any more. The page still offers it. */
const MOST_AWAY_MS = 24 * 60 * 60_000;
export const AFTER_CLOSE = 'The app was closed in the middle of the work. Look at what the last step left behind, and then go on.';

/**
 * Goals that the end of the app interrupted, in the order in which they go on: first the one that was worked on, then those that waited.
 * They are marked as waiting, so this is called once, before anything else starts.
 */
export async function takeInterrupted(chats: ChatStore, now = Date.now()): Promise<{ id: string; text: string }[]> {
  const open = (await chats.list()).filter((c) => c.missionState === 'working' || c.missionState === 'waiting');
  open.sort((a, b) => Number(b.missionState === 'working') - Number(a.missionState === 'working') || a.updatedAt - b.updatedAt);
  const taken: { id: string; text: string }[] = [];
  for (const { id } of open) {
    const chat = await chats.get(id);
    if (!chat?.mission || chat.mission.isTest || now - (chat.mission.resumedAt ?? 0) < TOO_SOON_MS || now - (chat.mission.aliveAt ?? 0) > MOST_AWAY_MS) continue;
    const text = chat.mission.state === 'waiting' && chat.mission.waitsWith ? chat.mission.waitsWith : chat.messages.length === 0 ? chat.mission.goal : AFTER_CLOSE;
    Object.assign(chat.mission, { state: 'waiting', waitsWith: text, resumedAt: now, aliveAt: now, note: 'The app was closed in the middle of the work. I go on by myself as soon as the model is loaded.' });
    await chats.save(chat);
    taken.push({ id, text });
  }
  return taken;
}
