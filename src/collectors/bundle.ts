import type { NetworkRecord, JsonValue } from "../types.js";

const ROUTE_LITERAL = /path\s*:\s*["'`]([^"'`]{1,120})["'`]/g;
const HASH_ROUTE = /["'`](#\/[a-zA-Z0-9/_:-]{0,120})["'`]/g;
const API_LITERAL = /["'`](\/(?:api|v\d|services|rest|gateway)\/[a-zA-Z0-9/_{}:.-]{1,160})["'`]/g;

/**
 * Extracts route and endpoint literals from already-observed script URLs.
 * Note: we only enumerate structural hints; we never reconstruct request
 * signing or auth secrets.
 */
export function analyzeBundleText(scriptUrl: string, text: string): JsonValue {
  const routes = new Set<string>();
  const hashRoutes = new Set<string>();
  const apis = new Set<string>();

  for (const m of text.matchAll(ROUTE_LITERAL)) if (m[1]) routes.add(m[1]);
  for (const m of text.matchAll(HASH_ROUTE)) if (m[1]) hashRoutes.add(m[1]);
  for (const m of text.matchAll(API_LITERAL)) if (m[1]) apis.add(m[1]);

  return {
    scriptUrl,
    byteLength: text.length,
    routes: [...routes].slice(0, 500),
    hashRoutes: [...hashRoutes].slice(0, 500),
    apiPaths: [...apis].slice(0, 500),
  };
}

export function scriptUrlsFromNetwork(records: NetworkRecord[]): string[] {
  const urls = new Set<string>();
  for (const rec of records) {
    if (rec.resourceType === "Script" && rec.url && !rec.url.includes("[REDACTED")) {
      urls.add(rec.url);
    }
  }
  return [...urls];
}
