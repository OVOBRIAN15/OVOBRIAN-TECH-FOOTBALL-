import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
  type PrecacheEntry,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst } from 'workbox-strategies';

interface SwPushEvent extends Event {
  data?: {
    json: () => unknown;
    text: () => string;
  } | null;
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SwNotificationClickEvent extends Event {
  notification: Notification & { data?: Record<string, unknown> };
  action?: string;
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SwWindowClient {
  url: string;
  focused: boolean;
  focus: () => Promise<SwWindowClient>;
  postMessage: (message: unknown) => void;
}

interface SwClients {
  matchAll: (options?: {
    type?: 'window' | 'worker' | 'sharedworker' | 'all';
    includeUncontrolled?: boolean;
  }) => Promise<SwWindowClient[]>;
  openWindow: (url: string) => Promise<SwWindowClient | null>;
}

interface SwRegistration extends ServiceWorkerRegistration {
  showNotification: (title: string, options?: NotificationOptions & { renotify?: boolean }) => Promise<void>;
}

interface CustomSwScope {
  __WB_MANIFEST?: Array<PrecacheEntry | string>;
  skipWaiting: () => Promise<void>;
  registration: SwRegistration;
  clients: SwClients;
  location: Location;
  addEventListener: (type: string, listener: (event: any) => void) => void;
}

const sw = self as unknown as CustomSwScope;

void sw.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();

const wbManifest = (self as unknown as CustomSwScope).__WB_MANIFEST;
const manifestEntries = Array.isArray(wbManifest) ? wbManifest : [];
precacheAndRoute(manifestEntries);

const hasPrecachedIndex = manifestEntries.some((entry) => {
  const url = typeof entry === 'string' ? entry : entry.url;
  return url === 'index.html' || url === '/index.html';
});

if (hasPrecachedIndex) {
  registerRoute(
    new NavigationRoute(createHandlerBoundToURL('index.html'), {
      denylist: [/^\/api\//],
    }),
  );
} else {
  registerRoute(
    new NavigationRoute(
      new NetworkFirst({
        cacheName: 'ovobrian-pages-cache',
        networkTimeoutSeconds: 4,
        plugins: [new CacheableResponsePlugin({ statuses: [0, 200] })],
      }),
      { denylist: [/^\/api\//] },
    ),
  );
}

registerRoute(
  /^https:\/\/fonts\.googleapis\.com\/.*/i,
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  }),
);

registerRoute(
  /^https:\/\/fonts\.gstatic\.com\/.*/i,
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  }),
);

registerRoute(
  /\/api\/(football|app|notifications|booking-codes|push)\/.*/i,
  new NetworkFirst({
    cacheName: 'ovobrian-api-cache',
    networkTimeoutSeconds: 4,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 90, maxAgeSeconds: 60 * 60 * 24 * 3 }),
    ],
  }),
);

// Background Web Push handler — fires even when the app & browser tabs are closed
sw.addEventListener('push', (event: SwPushEvent) => {
  let payload: {
    title?: string;
    body?: string;
    tag?: string;
    url?: string;
    actionRoute?: string;
    kind?: string;
    matchKey?: string;
    eventId?: string;
  } = {};

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = parsed as typeof payload;
      }
    } catch {
      const rawText = event.data.text();
      if (rawText) {
        payload = { body: rawText };
      }
    }
  }

  const isGoalAlert =
    payload.kind === 'goal' ||
    payload.kind === 'own_goal' ||
    payload.kind === 'penalty' ||
    payload.kind === 'var_cancelled';

  const title = payload.title || 'OVOBRIAN TECH FOOTBALL — Daily Recap';
  const body =
    payload.body ||
    'Daily prediction performance & matchday insights are ready. Tap to view today’s results.';
  const tag = payload.tag || `ovobrian-push-${new Date().toISOString().slice(0, 10)}`;
  const targetUrl = payload.url || '/';

  const options: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag,
    renotify: true,
    ...(isGoalAlert ? { vibrate: [220, 100, 220] } : {}),
    data: {
      url: targetUrl,
      actionRoute: payload.actionRoute || (isGoalAlert ? 'live-tracker' : 'winning-history'),
      matchKey: payload.matchKey || '',
      eventId: payload.eventId || '',
    },
  };

  event.waitUntil(sw.registration.showNotification(title, options));
});

// Notification click handler — focuses an open window or opens the app
sw.addEventListener('notificationclick', (event: SwNotificationClickEvent) => {
  event.notification.close();
  const targetPath = String(event.notification?.data?.url || '/');
  const actionRoute = String(event.notification?.data?.actionRoute || '');

  event.waitUntil(
    (async () => {
      const allClients = await sw.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of allClients) {
        if ('focus' in client) {
          const focused = await client.focus();
          focused.postMessage({
            type: 'OVOBRIAN_NOTIFICATION_CLICK',
            actionRoute,
          });
          return;
        }
      }
      const absoluteUrl = new URL(targetPath, sw.location.origin).href;
      await sw.clients.openWindow(absoluteUrl);
    })(),
  );
});

// Periodic background sync fallback when supported by the browser/OS
sw.addEventListener('periodicsync', (event: any) => {
  if (event?.tag !== 'ovobrian-daily-recap') return;
  event.waitUntil(
    (async () => {
      try {
        const res = await fetch('/api/notifications/daily-performance', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          latest?: {
            id?: string;
            title?: string;
            message?: string;
            summaryMessage?: string;
            dateKey?: string;
            actionRoute?: string;
          } | null;
        };
        const latest = data?.latest;
        if (!latest?.id || !latest?.title) return;
        await sw.registration.showNotification(latest.title, {
          body:
            latest.message ||
            latest.summaryMessage ||
            'Daily VIP & Free win/loss recaps are ready.',
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: `ovobrian-daily-${latest.id}`,
          data: { url: '/', actionRoute: latest.actionRoute || 'winning-history' },
        });
      } catch {
        // Ignore offline periodic sync failures
      }
    })(),
  );
});
