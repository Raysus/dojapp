/** Check digit of a RUT body (módulo 11). */
function checkDigit(body: string): string {
  let sum = 0;
  let factor = 2;
  for (let i = body.length - 1; i >= 0; i--) {
    sum += Number(body[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const rest = 11 - (sum % 11);
  if (rest === 11) return '0';
  if (rest === 10) return 'K';
  return String(rest);
}

/** "12.345.678-k" → "12345678-K"; null when the format or the check digit is wrong. */
export function normalizeRut(input: string | null | undefined): string | null {
  const clean = (input ?? '').replace(/[.\s-]/g, '').toUpperCase();
  const match = /^(\d{7,8})([\dK])$/.exec(clean);
  if (!match) return null;
  const [, body, dv] = match;
  return checkDigit(body) === dv ? `${body}-${dv}` : null;
}

/** "12345678-K" → "12.345.678-K" */
export function formatRut(rut: string): string {
  const [body, dv] = rut.split('-');
  return `${body.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${dv}`;
}
