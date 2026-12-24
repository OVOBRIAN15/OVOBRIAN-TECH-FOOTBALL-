import type { CapacitorConfig } from '@capacitor/cli';

const DEFAULT_SERVER_URL =
  'https://ais-pre-hcyniriwciad3rn42ytahk-248617596319.europe-west2.run.app';

const env =
  (
    globalThis as {
      process?: { env?: Record<string, string | undefined> };
    }
  ).process?.env ?? {};

const rawServerUrl = env.CAPACITOR_SERVER_URL?.trim();
const serverUrl = rawServerUrl || DEFAULT_SERVER_URL;

let serverHostname = '';
try {
  serverHostname = new URL(serverUrl).hostname;
} catch {
  serverHostname = new URL(DEFAULT_SERVER_URL).hostname;
}

const allowNavigation = Array.from(
  new Set([
    serverHostname,
    '*.run.app',
    '*.firebaseapp.com',
    '*.googleapis.com',
    '*.google.com',
  ]),
);

const config: CapacitorConfig = {
  appId: 'com.ovobriantech.football',
  appName: 'OVOBRIAN TECH FOOTBALL',
  webDir: 'dist',
  backgroundColor: '#080808',
  server: {
    url: serverUrl,
    cleartext: serverUrl.startsWith('http://'),
    androidScheme: 'https',
    allowNavigation,
  },
  android: {
    backgroundColor: '#080808',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: env.CAPACITOR_DEBUG_WEBVIEW === 'true',
  },
};

export default config;
