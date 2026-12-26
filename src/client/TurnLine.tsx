import { turnNow, turnText } from '../shared/turn.js';
import type { Status } from '../shared/types.js';

/** Says whose turn it is, above the message box of both sections. */
export function TurnLine({ status, id, isWorking }: { status: Status | undefined; id: string; isWorking: boolean }) {
  if (status?.turn?.id !== id) return null;
  const turn = turnNow(status.turn, isWorking);
  return <p className={`turn small ${turn.phase}`} role="status"><span aria-hidden="true" />{turnText(turn)}</p>;
}
