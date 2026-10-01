/** Canonical path back to a professor's selected dojo panel. */
export function professorDojoPath(dojoId: string): string {
  return `/professor/dojos/${dojoId}`;
}

/** The "Escuela" tab, where every school tool is opened from. */
export function schoolBack(dojoId: string | undefined): { to: string; label: string } {
  return dojoId
    ? { to: `${professorDojoPath(dojoId)}/herramientas`, label: 'Escuela' }
    : { to: '/professor', label: 'Escuelas' };
}
