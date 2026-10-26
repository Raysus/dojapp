import { useState } from 'react';

/** Reset query/form state before committing a render for a different selection.
 * The guarded same-component update follows React's derived-state pattern;
 * requests remain in effects and late responses still need their own cleanup.
 */
export function useSelectionReset(selection: readonly unknown[], reset: () => void) {
  const [previous, setPrevious] = useState<readonly unknown[] | null>(null);
  if (
    previous === null ||
    previous.length !== selection.length ||
    previous.some((value, index) => !Object.is(value, selection[index]))
  ) {
    setPrevious(selection);
    reset();
  }
}
