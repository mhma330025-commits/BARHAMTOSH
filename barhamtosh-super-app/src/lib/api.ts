// Bearer token held strictly in JS memory (never stored in localStorage/sessionStorage)
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export interface QueuedMutation {
  id: string;
  url: string;
  method: string;
  body: unknown;
  createdAt: string;
  label: string;
}

const OFFLINE_QUEUE_KEY = 'barhamtosh_offline_queue_v1';
const CACHE_PREFIX = 'barhamtosh_cache_v1:';

export function getOfflineQueue(): QueuedMutation[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    return raw ? (JSON.parse(raw) as QueuedMutation[]) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineMutation(item: QueuedMutation) {
  const queue = getOfflineQueue();
  if (queue.some((q) => q.id === item.id)) return;
  queue.push(item);
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // ignore storage quota errors
  }
}

export function removeOfflineMutation(id: string) {
  const next = getOfflineQueue().filter((q) => q.id !== id);
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {},
  cacheRead = false
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  try {
    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || `خطأ في الطلب (${res.status})`);
    }
    if (cacheRead && (!options.method || options.method === 'GET')) {
      try {
        localStorage.setItem(`${CACHE_PREFIX}${url}`, JSON.stringify(data));
      } catch {
        // ignore quota
      }
    }
    return data as T;
  } catch (err) {
    if (cacheRead && (!options.method || options.method === 'GET')) {
      try {
        const cached = localStorage.getItem(`${CACHE_PREFIX}${url}`);
        if (cached) return JSON.parse(cached) as T;
      } catch {
        // ignore
      }
    }
    throw err;
  }
}

export async function flushOfflineQueue(): Promise<number> {
  const queue = getOfflineQueue();
  let synced = 0;
  for (const item of queue) {
    try {
      await apiFetch(item.url, {
        method: item.method,
        body: JSON.stringify(item.body),
      });
      removeOfflineMutation(item.id);
      synced += 1;
    } catch {
      // keep remaining items until connection recovers
      break;
    }
  }
  return synced;
}
