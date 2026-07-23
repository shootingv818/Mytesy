import path from "node:path";
import type { CaptureConfig } from "./types.js";

export const DEFAULT_SENSITIVE_SELECTORS = [
  'input[type="password"]',
  'input[autocomplete="one-time-code"]',
  'input[autocomplete="cc-number"]',
  'input[autocomplete="cc-csc"]',
  '[data-sensitive="true"]',
  '[class*="otp" i] input',
  '[id*="otp" i] input',
  '[name*="otp" i]',
  '[name*="password" i]',
  '[name*="national" i]',
  '[name*="mobile" i]',
  '[name*="phone" i]',
];

export const DEFAULT_SENSITIVE_PATHS = [
  "login",
  "auth",
  "otp",
  "token",
  "password",
  "transfer",
  "payment",
  "transaction",
  "card",
  "account",
  "sheba",
  "iban",
];

export function createConfig(input: Partial<CaptureConfig> & Pick<CaptureConfig, "targetUrl" | "consent">): CaptureConfig {
  const target = new URL(input.targetUrl);
  if (target.protocol !== "https:" && target.hostname !== "localhost" && target.hostname !== "127.0.0.1") {
    throw new Error("Only HTTPS targets are allowed, except localhost for smoke testing.");
  }
  if (!input.consent) {
    throw new Error("Explicit --consent is required. Capture only systems you own or are authorized to test.");
  }
  const passes = clampInteger(input.passes ?? 3, 1, 20, "passes");
  return {
    targetUrl: target.toString(),
    outputDir: path.resolve(input.outputDir ?? "capture-output"),
    allowedHosts: unique([target.hostname, ...(input.allowedHosts ?? [])]),
    passes,
    durationSeconds: clampInteger(input.durationSeconds ?? 0, 0, 86_400, "durationSeconds"),
    snapshotIntervalMs: clampInteger(input.snapshotIntervalMs ?? 10_000, 1_000, 600_000, "snapshotIntervalMs"),
    postInteractionDelayMs: clampInteger(input.postInteractionDelayMs ?? 700, 100, 30_000, "postInteractionDelayMs"),
    maxSnapshotsPerPass: clampInteger(input.maxSnapshotsPerPass ?? 500, 1, 10_000, "maxSnapshotsPerPass"),
    viewport: input.viewport ?? { width: 1440, height: 1000 },
    locale: input.locale ?? "fa-IR",
    ...(input.timezoneId ? { timezoneId: input.timezoneId } : {}),
    ...(input.browserChannel ? { browserChannel: input.browserChannel } : { browserChannel: "chrome" }),
    headless: input.headless ?? false,
    mode: input.mode ?? "deep",
    captureScreenshots: input.captureScreenshots ?? true,
    captureDom: input.captureDom ?? true,
    captureAccessibility: input.captureAccessibility ?? true,
    captureStorageMetadata: input.captureStorageMetadata ?? true,
    captureBundleAnalysis: input.captureBundleAnalysis ?? true,
    captureResponseSchemas: input.captureResponseSchemas ?? true,
    maxResponseBodyBytes: clampInteger(input.maxResponseBodyBytes ?? 1_000_000, 0, 10_000_000, "maxResponseBodyBytes"),
    settleTimeoutMs: clampInteger(input.settleTimeoutMs ?? 5_000, 500, 120_000, "settleTimeoutMs"),
    navigationTimeoutMs: clampInteger(input.navigationTimeoutMs ?? 60_000, 1_000, 300_000, "navigationTimeoutMs"),
    sensitivePathPatterns: unique(input.sensitivePathPatterns ?? DEFAULT_SENSITIVE_PATHS),
    sensitiveSelectors: unique(input.sensitiveSelectors ?? DEFAULT_SENSITIVE_SELECTORS),
    consent: true,
  };
}

function clampInteger(value: number, min: number, max: number, field: string): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${field} must be an integer between ${min} and ${max}.`);
  }
  return value;
}

function unique(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}
