/// <reference lib="webworker" />

import { precacheAndRoute, PrecacheEntry } from 'workbox-precaching';
import { StaleWhileRevalidate, CacheFirst, NetworkFirst } from 'workbox-strategies';
import { registerRoute, setCatchHandler, RouteHandlerCallback, RouteHandlerCallbackOptions } from 'workbox-routing';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { BackgroundSyncPlugin } from 'workbox-background-sync';

// Declare self as ServiceWorkerGlobalScope
declare const self: ServiceWorkerGlobalScope;

// Precaching
const precacheManifest: (string | PrecacheEntry)[] = self.__WB_MANIFEST || [];
precacheAndRoute(precacheManifest);

// Cache configuration interfaces
interface CacheStrategyConfig {
  cacheName: string;
  plugins?: any[];
  networkTimeoutSeconds?: number;
}

// Custom cache strategies with TypeScript
class CustomCacheFirst extends CacheFirst {
  constructor(config: CacheStrategyConfig) {
    super({
      cacheName: config.cacheName,
      plugins: [
        new CacheableResponsePlugin({
          statuses: [0, 200],
        }),
        new ExpirationPlugin({
          maxEntries: config.plugins?.[0]?.maxEntries || 60,
          maxAgeSeconds: config.plugins?.[0]?.maxAgeSeconds || 30 * 24 * 60 * 60,
        }),
        ...(config.plugins || []),
      ],
    });
  }
}

// Cache static assets
registerRoute(
  ({ request }: RouteHandlerCallbackOptions): boolean => 
    request.destination === 'script' || 
    request.destination === 'style',
  new StaleWhileRevalidate({
    cacheName: 'static-assets-v1',
  })
);

// Cache images
registerRoute(
  ({ request }: RouteHandlerCallbackOptions): boolean => 
    request.destination === 'image',
  new CustomCacheFirst({
    cacheName: 'images-v1',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 100,
        maxAgeSeconds: 30 * 24 * 60 * 60, // 30 days
      }),
    ],
  })
);

// Cache API calls with network-first strategy
registerRoute(
  ({ url }: RouteHandlerCallbackOptions): boolean => 
    url.pathname.startsWith('/api/'),
  new NetworkFirst({
    cacheName: 'api-cache-v1',
    networkTimeoutSeconds: 3,
    plugins: [
      new CacheableResponsePlugin({
        statuses: [200, 304],
      }),
      new ExpirationPlugin({
        maxEntries: 100,
        maxAgeSeconds: 5 * 60, // 5 minutes
      }),
    ],
  })
);

// Cache Google Fonts
registerRoute(
  ({ url }: RouteHandlerCallbackOptions): boolean =>
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com',
  new StaleWhileRevalidate({
    cacheName: 'google-fonts-v1',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 20,
        maxAgeSeconds: 60 * 24 * 60 * 60, // 60 days
      }),
    ],
  })
);

// Background sync for failed requests
const bgSyncPlugin = new BackgroundSyncPlugin('apiQueue', {
  maxRetentionTime: 24 * 60, // Retry for up to 24 hours
});

// Cache POST requests with background sync
registerRoute(
  ({ url, request }: RouteHandlerCallbackOptions): boolean =>
    url.pathname.startsWith('/api/') && request.method === 'POST',
  new NetworkFirst({
    cacheName: 'api-posts-v1',
    plugins: [bgSyncPlugin],
  })
);

// Offline fallback
setCatchHandler(async ({ event }: RouteHandlerCallbackOptions): Promise<Response> => {
  const request = event.request;
  
  if (request.destination === 'document') {
    return caches.match('/offline.html') as Promise<Response>;
  }
  
  if (request.destination === 'image') {
    const cache = await caches.open('images-v1');
    const cachedResponse = await cache.match('/offline-image.png');
    if (cachedResponse) {
      return cachedResponse;
    }
  }
  
  return Response.error();
});

// Install event
self.addEventListener('install', (event: ExtendableEvent): void => {
  console.log('Service Worker installing...');
  
  event.waitUntil(
    (async (): Promise<void> => {
      const cache = await caches.open('core-v1');
      await cache.addAll([
        '/',
        '/index.html',
        '/offline.html',
        '/manifest.json',
      ]);
      self.skipWaiting();
    })()
  );
});

// Activate event
self.addEventListener('activate', (event: ExtendableEvent): void => {
  console.log('Service Worker activating...');
  
  event.waitUntil(
    (async (): Promise<void> => {
      // Clean up old caches
      const cacheKeys = await caches.keys();
      await Promise.all(
        cacheKeys.map((key: string): Promise<boolean> => {
          if (!key.includes('-v1')) {
            console.log('Deleting old cache:', key);
            return caches.delete(key);
          }
          return Promise.resolve(false);
        })
      );
      
      await self.clients.claim();
      
      // Send ready message to all clients
      const clients = await self.clients.matchAll();
      clients.forEach((client: Client): void => {
        client.postMessage({
          type: 'SW_READY',
          payload: { version: '1.0.0' }
        });
      });
    })()
  );
});

// Message handler
self.addEventListener('message', (event: ExtendableMessageEvent): void => {
  const message: ServiceWorkerMessage = event.data;
  
  switch (message.type) {
    case 'SKIP_WAITING':
      self.skipWaiting();
      break;
      
    case 'CACHE_UPDATED':
      console.log('Cache update requested:', message.payload);
      break;
      
    default:
      console.log('Unknown message type:', message.type);
  }
});

// Push notification handler
self.addEventListener('push', (event: PushEvent): void => {
  let data: PushNotificationData = {
    title: 'New Notification',
    body: 'You have a new message',
    url: '/'
  };
  
  if (event.data) {
    try {
      data = {
        ...data,
        ...event.data.json()
      };
    } catch (error) {
      console.error('Error parsing push data:', error);
    }
  }
  
  const options: NotificationOptions = {
    body: data.body,
    icon: data.icon || '/icon-192x192.png',
    badge: data.badge || '/badge-72x72.png',
    vibrate: data.vibrate || [200, 100, 200],
    data: {
      url: data.url || '/'
    },
    actions: [
      {
        action: 'open',
        title: 'Open App'
      },
      {
        action: 'dismiss',
        title: 'Dismiss'
      }
    ]
  };
  
  event.waitUntil(
    self.registration.showNotification(data.title, options)
  );
});

// Notification click handler
self.addEventListener('notificationclick', (event: NotificationEvent): void => {
  event.notification.close();
  
  const urlToOpen = new URL(
    event.notification.data?.url || '/',
    self.location.origin
  ).href;
  
  event.waitUntil(
    (async (): Promise<void> => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true
      });
      
      let foundClient: WindowClient | null = null;
      
      for (const client of windowClients) {
        const clientUrl = new URL(client.url);
        if (clientUrl.pathname === urlToOpen && 'focus' in client) {
          foundClient = client as WindowClient;
          break;
        }
      }
      
      if (foundClient) {
        await foundClient.focus();
      } else {
        await self.clients.openWindow(urlToOpen);
      }
    })()
  );
});

// Background sync handler
self.addEventListener('sync', (event: SyncEvent): void => {
  if (event.tag === 'apiQueue') {
    event.waitUntil(syncPendingRequests());
  }
});

async function syncPendingRequests(): Promise<void> {
  const cache = await caches.open('pending-requests');
  const requests = await cache.keys();
  
  for (const request of requests) {
    try {
      const response = await fetch(request);
      if (response.ok) {
        await cache.delete(request);
        console.log('Synced request:', request.url);
      }
    } catch (error) {
      console.error('Failed to sync request:', request.url, error);
    }
  }
}

// Periodic sync (if supported)
if ('periodicSync' in self.registration) {
  self.addEventListener('periodicsync', (event: any): void => {
    if (event.tag === 'update-cache') {
      event.waitUntil(updateCache());
    }
  });
}

async function updateCache(): Promise<void> {
  // Update frequently changing resources
  console.log('Updating cache periodically...');
}