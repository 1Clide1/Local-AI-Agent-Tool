import type { ComponentProps } from 'react';

/** Text as it is. It scrolls, so it can be reached with the keyboard. */
export function Pre({ label = 'Text', ...props }: ComponentProps<'pre'> & { label?: string }) {
  // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
  return <pre tabIndex={0} role="region" aria-label={label} {...props} />;
}
