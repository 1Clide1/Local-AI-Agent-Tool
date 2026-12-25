import { useId, type ReactNode } from 'react';

/** Something that does not work on this computer: grey, with a red line and a short reason when the mouse or the keyboard is on it. */
export function Unavailable({ reason, children }: { reason: string; children: ReactNode }) {
  const id = useId();
  return (
    // Without the focus, nobody with a keyboard or a phone could read the reason.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <span className="unavailable" tabIndex={0} aria-describedby={id} aria-disabled="true">
      <span className="what" inert>{children}</span>
      <span className="reason" role="tooltip" id={id}>{reason}</span>
    </span>
  );
}
