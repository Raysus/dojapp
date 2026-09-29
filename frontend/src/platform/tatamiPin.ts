const KEY = 'dojirapp.tatami.pin';

export function readTatamiPin(): string | null {
  if (typeof sessionStorage === 'undefined') return null;
  const value = sessionStorage.getItem(KEY);
  return value && /^\d{4}$/.test(value) ? value : null;
}

export function saveTatamiPin(pin: string): void {
  sessionStorage.setItem(KEY, pin);
}

export function tatamiPinMatches(pin: string): boolean {
  return readTatamiPin() === pin;
}
