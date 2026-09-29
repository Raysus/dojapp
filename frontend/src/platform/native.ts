import { Capacitor } from '@capacitor/core';

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

export function getPlatform(): string {
  return Capacitor.getPlatform();
}

/** Native shell or a home-screen install. Both use the phone chrome, without the web header. */
export function isPhoneShell(): boolean {
  if (isNativeApp()) return true;
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia !== 'function') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
}
