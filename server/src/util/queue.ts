/** Runs async jobs strictly one at a time, in order. Used as the operator's nonce queue. */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(job: () => Promise<T>): Promise<T> {
    const next = this.tail.then(job, job);
    this.tail = next.catch(() => undefined);
    return next;
  }
}

/** Maps over items with a small concurrency cap. Keeps order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return out;
}

/** Tiny TTL cache for async lookups. Concurrent callers share one in-flight request. */
export class TtlCache<V> {
  private map = new Map<string, { at: number; value: Promise<V> }>();
  constructor(private ttlMs: number) {}

  get(key: string, load: () => Promise<V>): Promise<V> {
    const hit = this.map.get(key);
    const now = Date.now();
    if (hit && now - hit.at < this.ttlMs) return hit.value;
    const value = load();
    this.map.set(key, { at: now, value });
    value.catch(() => {
      if (this.map.get(key)?.value === value) this.map.delete(key);
    });
    if (this.map.size > 5000) {
      for (const [k, v] of this.map) if (now - v.at >= this.ttlMs) this.map.delete(k);
    }
    return value;
  }

  clear(): void {
    this.map.clear();
  }
}
