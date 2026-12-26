import { turnText } from '../shared/turn.js';
import type { Status } from '../shared/types.js';

/** Says whose turn it is, above the message box of both sections. */
export function TurnLine({ status, id }: { status: Status | undefined; id: string }) {
  const turn = status?.turn;
  if (turn?.id !== id) return null;
  return <p className={`turn small ${turn.phase}`} role="status"><span aria-hidden="true" />{turnText(turn)}</p>;
}
