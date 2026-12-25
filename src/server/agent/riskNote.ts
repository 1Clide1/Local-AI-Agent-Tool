import { FINANCE_RISK, isAboutTrading } from '../../shared/finance.js';
import type { ChatMessage } from '../../shared/types.js';
import type { Run } from './run.js';

/** Tells the user once in every chat what can go wrong when trading comes up. It blocks nothing. */
export function noteTradingRisk(text: string, messages: ChatMessage[], run: Pick<Run, 'emit'>): void {
  if (!isAboutTrading(text)) return;
  if (messages.some((m) => m.parts.some((p) => p.type === 'notice' && p.text === FINANCE_RISK))) return;
  run.emit({ type: 'notice', text: FINANCE_RISK });
}
