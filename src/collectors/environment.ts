import type { Page } from "playwright";
import type { JsonValue } from "../types.js";
import { isSensitiveKey } from "../core/redaction.js";

/**
 * Collects non-sensitive metadata about storage and the PWA/service worker.
 * Values are never captured; only key names, counts and structural hints.
 */
export async function collectEnvironment(page: Page): Promise<JsonValue> {
  return page.evaluate(() => {
    const sensitive = /(pass|pwd|otp|pin|token|secret|auth|cookie|session|national|melli|mobile|phone|card|pan|cvv|iban|sheba|account|balance|amount)/i;

    function describeStorage(storage: Storage): { keys: string[]; count: number } {
      const keys: string[] = [];
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (key) keys.push(sensitive.test(key) ? key + " [value-redacted]" : key);
      }
      return { keys, count: storage.length };
    }

    const nav = navigator as Navigator & { standalone?: boolean };
    return {
      url: location.href,
      userAgent: navigator.userAgent,
      language: navigator.language,
      localStorage: describeStorage(window.localStorage),
      sessionStorage: describeStorage(window.sessionStorage),
      serviceWorker: {
        supported: "serviceWorker" in navigator,
      },
      standalone: Boolean(nav.standalone),
      indexedDbSupported: "indexedDB" in window,
      cacheStorageSupported: "caches" in window,
    };
  }).then((raw) => sanitizeEnv(raw));

  function sanitizeEnv(raw: unknown): JsonValue {
    return JSON.parse(JSON.stringify(raw, (key, value) => (isSensitiveKey(key) ? "[REDACTED]" : value))) as JsonValue;
  }
}

/**
 * Collects service worker registrations and cache names (no cached bodies).
 */
export async function collectServiceWorker(page: Page): Promise<JsonValue> {
  return page
    .evaluate(async () => {
      const out: { scripts: string[]; caches: string[] } = { scripts: [], caches: [] };
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
        for (const reg of regs) {
          const sw = reg.active || reg.installing || reg.waiting;
          if (sw?.scriptURL) out.scripts.push(sw.scriptURL);
        }
      }
      if ("caches" in window) {
        out.caches = await caches.keys().catch(() => []);
      }
      return out;
    })
    .catch(() => ({ scripts: [], caches: [] }));
}
