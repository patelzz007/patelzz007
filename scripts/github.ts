// Minimal GitHub GraphQL client + runtime narrowing helpers (no `as`, no dependencies).

const API = 'https://api.github.com/graphql';

export type Json = Readonly<Record<string, unknown>>;

export const isRecord = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

export function field(obj: Json, key: string): unknown {
  if (!(key in obj)) throw new Error(`Missing field "${key}" in GitHub response`);
  return obj[key];
}
export function rec(obj: Json, key: string): Json {
  const v = field(obj, key);
  if (!isRecord(v)) throw new Error(`Field "${key}" is not an object`);
  return v;
}
export function num(obj: Json, key: string): number {
  const v = field(obj, key);
  if (typeof v !== 'number') throw new Error(`Field "${key}" is not a number`);
  return v;
}
export function str(obj: Json, key: string): string {
  const v = field(obj, key);
  if (typeof v !== 'string') throw new Error(`Field "${key}" is not a string`);
  return v;
}
export function bool(obj: Json, key: string): boolean {
  const v = field(obj, key);
  if (typeof v !== 'boolean') throw new Error(`Field "${key}" is not a boolean`);
  return v;
}
export function list(obj: Json, key: string): ReadonlyArray<unknown> {
  const v = field(obj, key);
  if (!Array.isArray(v)) throw new Error(`Field "${key}" is not an array`);
  return v;
}
export function records(obj: Json, key: string): ReadonlyArray<Json> {
  return list(obj, key).map((item, i) => {
    if (!isRecord(item)) throw new Error(`Item ${i} of "${key}" is not an object`);
    return item;
  });
}
/** A nullable string field; null becomes ''. */
export function optStr(obj: Json, key: string): string {
  const v = field(obj, key);
  if (v === null) return '';
  if (typeof v !== 'string') throw new Error(`Field "${key}" is not a string`);
  return v;
}
/** A nullable object field. */
export function optRec(obj: Json, key: string): Json | null {
  const v = field(obj, key);
  if (v === null) return null;
  if (!isRecord(v)) throw new Error(`Field "${key}" is not an object`);
  return v;
}

export type GraphQL = (query: string, variables: Json) => Promise<Json>;

export function createClient(token: string): GraphQL {
  return async (query, variables) => {
    for (let attempt = 1; ; attempt += 1) {
      const res = await fetch(API, {
        method: 'POST',
        headers: {
          Authorization: `bearer ${token}`,
          'Content-Type': 'application/json',
          'User-Agent': 'profile-activity-card',
        },
        body: JSON.stringify({ query, variables }),
      });
      // GitHub occasionally answers 502/503 on heavy queries; retry a couple of times.
      if ((res.status === 502 || res.status === 503) && attempt < 3) {
        await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
        continue;
      }
      if (!res.ok) throw new Error(`GitHub API ${res.status}: ${await res.text()}`);
      const body: unknown = await res.json();
      if (!isRecord(body)) throw new Error('Unexpected GitHub response');
      if ('errors' in body) throw new Error(`GitHub GraphQL errors: ${JSON.stringify(body.errors)}`);
      return rec(body, 'data');
    }
  };
}

/** Runs tasks with at most `limit` in flight. */
export async function mapLimit<T, R>(items: ReadonlyArray<T>, limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next;
      next += 1;
      const item = items[i];
      if (item !== undefined) results[i] = await fn(item);
    }
  });
  await Promise.all(workers);
  return results;
}
