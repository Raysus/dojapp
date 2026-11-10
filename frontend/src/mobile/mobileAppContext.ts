import { createContext, useContext } from 'react'
import { Browser } from '@capacitor/browser'
import { isNativeApp } from '../platform/native'

export type ShellUpdate = {
  version: string
  notes: string
  apkUrl: string
  versionCode: number
}

export type MobileAppValue = {
  openInstallGuide: () => void
  installSuggested?: boolean
  dismissInstallSuggestion?: () => void
  shellVersion: string | null
  shellUpdate: ShellUpdate | null
  checkingUpdate: boolean
  updateMessage: string | null
  checkForUpdate: (manual?: boolean) => Promise<void>
  dismissShellUpdate: () => void
  webUpdateReady: boolean
  applyWebUpdate: () => void
}

export const MobileAppContext = createContext<MobileAppValue | null>(null)

export function useMobileApp() {
  return useContext(MobileAppContext)
}

export async function openAndroidPackage(url: string) {
  if (isNativeApp()) {
    await Browser.open({ url })
    return
  }
  window.location.assign(url)
}
