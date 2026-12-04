const TOKEN_KEY = 'food_session_token';

export function getSessionToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setSessionToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export async function apiFetch<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
  } = {},
): Promise<T> {
  const token = getSessionToken();
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    method: options.method || (options.body !== undefined ? 'POST' : 'GET'),
    headers,
    credentials: 'include',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = {};
    }
  }

  if (!res.ok) {
    const message =
      typeof data.error === 'string' && data.error
        ? data.error
        : `So‘rovda xatolik (${res.status})`;
    throw new Error(message);
  }

  return data as T;
}

// --- Real-Time SSE + Fallback Sync Hub ---

type SyncListener = (restaurantId?: string | null) => void;
const listeners = new Set<SyncListener>();
let eventSource: EventSource | null = null;
let pollTimer: number | null = null;

function notifyListeners(restaurantId?: string | null): void {
  listeners.forEach((cb) => {
    try {
      cb(restaurantId);
    } catch {
      // Ignore individual subscriber errors
    }
  });
}

function startSseIfNeeded(): void {
  if (typeof window === 'undefined') return;
  if (!eventSource && typeof EventSource !== 'undefined') {
    eventSource = new EventSource('/api/events');
    eventSource.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(ev.data) as { type?: string; restaurantId?: string | null };
        if (parsed.type === 'sync') {
          notifyListeners(parsed.restaurantId);
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };
  }
  if (pollTimer === null) {
    pollTimer = window.setInterval(() => {
      notifyListeners(null);
    }, 5000);
  }
}

function stopSseIfEmpty(): void {
  if (listeners.size > 0) return;
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

export function subscribeServerEvents(cb: SyncListener): () => void {
  listeners.add(cb);
  startSseIfNeeded();
  return () => {
    listeners.delete(cb);
    stopSseIfEmpty();
  };
}

export function emitLocalSync(restaurantId?: string | null): void {
  notifyListeners(restaurantId);
}

const TIMESTAMP_KEYS = new Set(['createdAt', 'updatedAt', 'lastOrderAt']);

function makeTimestampLike(ms: number) {
  return {
    toMillis: () => ms,
    toDate: () => new Date(ms),
  };
}

export function hydrateTimestamps<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => hydrateTimestamps(item)) as unknown as T;
  }
  const obj = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (TIMESTAMP_KEYS.has(k) && typeof v === 'number' && v > 0) {
      out[k] = makeTimestampLike(v);
    } else if (v !== null && typeof v === 'object') {
      out[k] = hydrateTimestamps(v);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}
