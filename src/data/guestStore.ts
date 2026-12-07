import { useSyncExternalStore } from "react";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function getLocalStorage(): StorageLike | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function createMemoryStorage(): StorageLike {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

type Listener = () => void;

/**
 * A tiny persistent, observable store shared by every component in the window.
 * Guest data previously lived in one useState per view, so two views could
 * disagree; this is the single source of truth (and syncs across tabs).
 */
export class PersistentStore<T> {
  private readonly key: string;
  private readonly storage: StorageLike | null;
  private readonly normalize: (value: unknown) => T;
  private readonly listeners = new Set<Listener>();
  private value: T;

  constructor(
    key: string,
    storage: StorageLike | null,
    fallback: T,
    normalize: (value: unknown) => T,
  ) {
    this.key = key;
    this.storage = storage;
    this.normalize = normalize;
    this.value = this.read() ?? fallback;

    if (typeof window !== "undefined") {
      window.addEventListener("storage", (event) => {
        if (event.key !== null && event.key !== this.key) return;
        this.value = this.read() ?? fallback;
        this.emit();
      });
    }
  }

  private read(): T | null {
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(this.key);
      if (raw === null) return null;
      return this.normalize(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  getSnapshot = (): T => this.value;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  set(next: T | ((previous: T) => T)): void {
    const value =
      typeof next === "function"
        ? (next as (previous: T) => T)(this.value)
        : next;
    this.value = value;
    if (this.storage) {
      try {
        this.storage.setItem(this.key, JSON.stringify(value));
      } catch {
        // Quota/private-mode failures still keep the in-memory value usable.
      }
    }
    this.emit();
  }
}

export function useStoreValue<T>(store: PersistentStore<T>): T {
  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
}
