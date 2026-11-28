/**
 * Prompt Compare — AI analiz önbelleği (docs/history/491-*): aynı (A metni, B metni, dil, sağlayıcı, model) için analiz TEKRAR çalıştırılmaz.
 * Yalnız bu tarayıcıdadır (localStorage); API anahtarı ASLA buraya yazılmaz, yalnız model çıktısı yazılır. Depolama kapalıysa bellekte kalır.
 */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface Entry<T> {
  key: string;
  at: number;
  value: T;
}

export const CACHE_STORAGE_KEY = "promptly-compare-ai-cache";
export const CACHE_MAX_ENTRIES = 20;
const CACHE_MAX_CHARS = 400_000;

export function createResultCache<T>(storage: KeyValueStorage | null, now: () => number = Date.now) {
  let memory: Entry<T>[] = [];
  let loaded = false;

  const load = () => {
    if (loaded) return;
    loaded = true;
    try {
      const raw = storage?.getItem(CACHE_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      if (Array.isArray(parsed)) memory = parsed.filter((entry): entry is Entry<T> => !!entry && typeof (entry as Entry<T>).key === "string");
    } catch {
      memory = [];
    }
  };

  const persist = () => {
    try {
      storage?.setItem(CACHE_STORAGE_KEY, JSON.stringify(memory));
    } catch {
      // Depolama dolu/kapalı: önbellek yalnız bellekte kalır.
    }
  };

  return {
    get(key: string): T | null {
      load();
      return memory.find((entry) => entry.key === key)?.value ?? null;
    },
    set(key: string, value: T) {
      load();
      memory = memory.filter((entry) => entry.key !== key);
      memory.push({ key, at: now(), value });
      memory.sort((x, y) => y.at - x.at);
      memory = memory.slice(0, CACHE_MAX_ENTRIES);
      while (memory.length > 1 && JSON.stringify(memory).length > CACHE_MAX_CHARS) memory.pop();
      persist();
    },
    delete(key: string) {
      load();
      memory = memory.filter((entry) => entry.key !== key);
      persist();
    },
  };
}
