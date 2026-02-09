declare module 'workbox-webpack-plugin' {
  export class InjectManifest {
    constructor(config: {
      swSrc: string;
      swDest: string;
      exclude?: RegExp[];
      include?: Array<string | RegExp>;
      maximumFileSizeToCacheInBytes?: number;
    });
  }
}

// Extend ServiceWorkerGlobalScope
interface ServiceWorkerGlobalScope {
  __WB_MANIFEST: Array<string | { url: string; revision?: string }>;
  skipWaiting(): void;
  clients: {
    claim(): Promise<void>;
    matchAll(options?: { includeUncontrolled?: boolean; type?: string }): Promise<Client[]>;
    openWindow(url: string): Promise<WindowClient | null>;
  };
}

// Extend ServiceWorkerRegistration
interface ServiceWorkerRegistration {
  readonly installing: ServiceWorker | null;
  readonly waiting: ServiceWorker | null;
  readonly active: ServiceWorker | null;
  update(): Promise<void>;
}

// Extend ServiceWorker
interface ServiceWorker {
  readonly state: ServiceWorkerState;
  postMessage(message: any, transfer?: Transferable[]): void;
}

// Message types
type ServiceWorkerMessageType = 
  | 'SKIP_WAITING'
  | 'CACHE_UPDATED'
  | 'BACKGROUND_SYNC'
  | 'PUSH_RECEIVED';

interface ServiceWorkerMessage {
  type: ServiceWorkerMessageType;
  payload?: any;
}

// Cache types
interface CacheOptions {
  cacheName: string;
  maxEntries?: number;
  maxAgeSeconds?: number;
  networkTimeoutSeconds?: number;
}

interface CachedRequest {
  id: string;
  url: string;
  options: RequestInit;
  timestamp: number;
}

// Push notification types
interface PushNotificationData {
  title: string;
  body: string;
  url?: string;
  icon?: string;
  badge?: string;
  vibrate?: number[];
  data?: any;
}