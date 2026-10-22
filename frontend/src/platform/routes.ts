/** Canonical path back to a professor's selected dojo panel. */
export function professorDojoPath(dojoId: string): string {
  return `/professor/dojos/${dojoId}`;
}

/** The grouped tools directory in the sensei's "Más" area. */
export function schoolBack(dojoId: string | undefined): { to: string; label: string } {
  return dojoId
    ? { to: `${professorDojoPath(dojoId)}/herramientas`, label: 'Herramientas' }
    : { to: '/professor', label: 'Escuelas' };
}
