import { Redis } from "@upstash/redis";

interface MemoryEntry {
  value: string;
  expiresAt: number | null;
}

const GLOBAL_STORE_KEY = "__gambit_memory_store__";

function getMemoryStore(): Map<string, MemoryEntry> {
  const g = globalThis as unknown as Record<string, Map<string, MemoryEntry> | undefined>;
  if (!g[GLOBAL_STORE_KEY]) {
    g[GLOBAL_STORE_KEY] = new Map<string, MemoryEntry>();
  }
  return g[GLOBAL_STORE_KEY]!;
}

let redisClient: Redis | null | undefined;

function getRedis(): Redis | null {
  if (redisClient !== undefined) return redisClient;

  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;

  if (!url || !token) {
    redisClient = null;
    return null;
  }

  try {
    redisClient = new Redis({ url, token });
    return redisClient;
  } catch {
    redisClient = null;
    return null;
  }
}

export function getStorageMode(): "redis" | "memory" {
  return getRedis() ? "redis" : "memory";
}

function pruneExpiredMemory(store: Map<string, MemoryEntry>): void {
  if (store.size < 200) return;
  const now = Date.now();
  for (const [k, entry] of store.entries()) {
    if (entry.expiresAt !== null && entry.expiresAt <= now) {
      store.delete(k);
    }
  }
}

export async function getJson<T>(key: string): Promise<T | null> {
  const redis = getRedis();
  if (redis) {
    const raw = await redis.get<unknown>(key);
    if (raw === null || raw === undefined) return null;
    if (typeof raw === "string") {
      try {
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    }
    return raw as T;
  }

  const store = getMemoryStore();
  const entry = store.get(key);
  if (!entry) return null;
  if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
    store.delete(key);
    return null;
  }
  try {
    return JSON.parse(entry.value) as T;
  } catch {
    return null;
  }
}

export async function setJson<T>(
  key: string,
  value: T,
  ttlSeconds?: number
): Promise<void> {
  const serialized = JSON.stringify(value);
  const redis = getRedis();
  if (redis) {
    if (ttlSeconds && ttlSeconds > 0) {
      await redis.set(key, serialized, { ex: Math.floor(ttlSeconds) });
    } else {
      await redis.set(key, serialized);
    }
    return;
  }

  const store = getMemoryStore();
  pruneExpiredMemory(store);
  store.set(key, {
    value: serialized,
    expiresAt: ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null,
  });
}

export async function deleteKey(key: string): Promise<void> {
  const redis = getRedis();
  if (redis) {
    await redis.del(key);
    return;
  }
  getMemoryStore().delete(key);
}
