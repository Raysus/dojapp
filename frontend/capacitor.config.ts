import type { CapacitorConfig } from '@capacitor/cli';

// Mixed content only for LAN/HTTP debug. Production builds talk HTTPS.
const allowMixed =
  process.env.CAP_ALLOW_MIXED_CONTENT === 'true' ||
  process.env.VITE_ALLOW_MIXED_CONTENT === 'true';

// Release APK: CAP_SERVER_URL=https://dojirapp.cl
// The shell then loads the live site, so a web deploy updates the phone
// without a new store build. Leave it unset for a bundled debug APK on LAN.
const remoteUrl = process.env.CAP_SERVER_URL?.trim();
let remoteHost = '';
try {
  if (remoteUrl) remoteHost = new URL(remoteUrl).host;
} catch {
  remoteHost = '';
}

const config: CapacitorConfig = {
  appId: 'com.dojapp.app',
  appName: 'Dojirapp',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    hostname: 'localhost',
    errorPath: 'offline.html',
    ...(remoteUrl
      ? {
          url: remoteUrl,
          cleartext: remoteUrl.startsWith('http://'),
          allowNavigation: remoteHost ? [remoteHost] : [],
        }
      : {}),
  },
  android: {
    allowMixedContent: allowMixed,
  },
  ios: {
    contentInset: 'automatic',
    scheme: 'Dojirapp',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#070806',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
  },
};

export default config;
