type SwrEntry<T> = {
  data: T;
  fetchedAt: number;
};

const memoryCache = new Map<string, SwrEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

export async function fetchWithSWR<T>(
  key: string,
  fetcher: () => Promise<T>,
  options?: {
    maxAgeMs?: number;
    onBackgroundUpdate?: (freshData: T) => void;
    forceRefresh?: boolean;
  }
): Promise<T> {
  const maxAgeMs = options?.maxAgeMs ?? 15_000;
  const cached = memoryCache.get(key) as SwrEntry<T> | undefined;
  const isFresh = cached ? Date.now() - cached.fetchedAt < maxAgeMs : false;

  if (cached && !options?.forceRefresh) {
    if (!isFresh && options?.onBackgroundUpdate) {
      void runDeduplicated(key, fetcher)
        .then((fresh) => {
          memoryCache.set(key, { data: fresh, fetchedAt: Date.now() });
          options.onBackgroundUpdate?.(fresh);
        })
        .catch(() => {
          // Keep cached data if background refresh fails
        });
    }
    return cached.data;
  }

  const fresh = await runDeduplicated(key, fetcher);
  memoryCache.set(key, { data: fresh, fetchedAt: Date.now() });
  return fresh;
}

function runDeduplicated<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const existing = inflightRequests.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = fetcher().finally(() => {
    inflightRequests.delete(key);
  });
  inflightRequests.set(key, promise);
  return promise;
}

export function invalidateTabCache(keyOrPrefix: string): void {
  if (memoryCache.has(keyOrPrefix)) {
    memoryCache.delete(keyOrPrefix);
  }
  for (const k of Array.from(memoryCache.keys())) {
    if (k.startsWith(keyOrPrefix)) {
      memoryCache.delete(k);
    }
  }
}

export function clearTabCache(): void {
  memoryCache.clear();
  inflightRequests.clear();
}
