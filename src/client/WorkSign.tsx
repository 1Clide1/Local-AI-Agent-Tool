/** Who is at work. Chat and Agents have a sign of their own. */
export type Worker = 'chat' | 'agents';

/**
 * Shows that a model works. Chat: a thought that takes shape, one form that hops and changes. Agents: a workshop, three tiles that take
 * turns with the one free place. Moved by styles.css alone, so it takes nothing from the model, and it stands still in a finished form when
 * animations rest.
 */
export function WorkSign({ worker, large = false }: { worker: Worker; large?: boolean }) {
  return (
    <span className={`work-sign ${worker}${large ? ' large' : ''}`} aria-hidden="true">
      <i /><i /><i />
    </span>
  );
}
