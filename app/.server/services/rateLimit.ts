type Limit = { max: number; minutes: number };

// In memory is enough, since the app runs on a single machine
const hits = new Map<string, { count: number; resetsAt: number }>();

/** Counts one attempt for the key. @returns whether it's still within the limit */
export const isWithinLimit = (key: string, { max, minutes }: Limit) => {
   const now = Date.now();
   for (const [otherKey, { resetsAt }] of hits) {
      if (resetsAt <= now) hits.delete(otherKey);
   }
   const hit = hits.get(key) ?? { count: 0, resetsAt: now + minutes * 60 * 1000 };
   hit.count++;
   hits.set(key, hit);
   return hit.count <= max;
};

export const resetLimit = (key: string) => {
   hits.delete(key);
};

export const undoAttempt = (key: string) => {
   const hit = hits.get(key);
   if (hit) hit.count--;
};
