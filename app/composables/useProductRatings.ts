type RatingSummary = { average: number; count: number };
type PendingRating = { resolve: (value: RatingSummary) => void; reject: (reason: unknown) => void };
// Browser-only queue. No customer data or server request state is shared.
const pending = new Map<number, Promise<RatingSummary>>();
const queued = new Map<number, PendingRating>();
let scheduled = false;

async function flushRatings() {
  scheduled = false;
  const entries = [...queued.entries()];
  queued.clear();
  for (let offset = 0; offset < entries.length; offset += 50) {
    const batch = entries.slice(offset, offset + 50);
    try {
      const result = await $fetch<Record<string, RatingSummary>>("/api/reviews/summary", {
        query: { ids: batch.map(([id]) => id).join(",") },
      });
      for (const [id, task] of batch) task.resolve(result[String(id)] || { average: 0, count: 0 });
    } catch (error) {
      for (const [, task] of batch) task.reject(error);
    } finally {
      for (const [id] of batch) pending.delete(id);
    }
  }
}

export function useProductRatings() {
  function loadRating(value: number | string): Promise<RatingSummary> {
    const id = Number(value);
    if (!import.meta.client || !Number.isSafeInteger(id) || id <= 0) return Promise.resolve({ average: 0, count: 0 });
    const existing = pending.get(id);
    if (existing) return existing;
    const request = new Promise<RatingSummary>((resolve, reject) => { queued.set(id, { resolve, reject }); });
    pending.set(id, request);
    if (!scheduled) {
      scheduled = true;
      setTimeout(() => { void flushRatings(); }, 20);
    }
    return request;
  }
  return { loadRating };
}
