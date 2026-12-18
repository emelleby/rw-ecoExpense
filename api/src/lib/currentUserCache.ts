// Short-lived cache for the per-request user/membership lookup in getCurrentUser.
// ponytail: per-process memory. Other serverless instances only see a change after
// the TTL (10 s); a Redis/shared cache if that window becomes a problem.
// Off under test so scenario tests always read the database.
const TTL_MS = process.env.NODE_ENV === 'test' ? 0 : 10_000

const cache = new Map<string, { at: number; row: Promise<unknown> }>()

export const cachedLookup = <T>(
  key: string,
  load: () => Promise<T>
): Promise<T> => {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.row as Promise<T>
  const row = load()
  cache.set(key, { at: Date.now(), row })
  row.catch(() => cache.delete(key)) // never cache a failure
  return row
}

export const clearCurrentUserCache = () => cache.clear()
