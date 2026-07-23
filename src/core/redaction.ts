import type { JsonValue } from "../types.js";

const SENSITIVE_HEADER_NAMES = new Set([
  "authorization",
  "cookie",
  "set-cookie",
  "proxy-authorization",
  "x-auth-token",
  "x-api-key",
  "x-access-token",
  "x-csrf-token",
  "authentication",
]);

const SENSITIVE_KEY_PATTERN =
  /(pass|password|pwd|otp|pin|token|secret|authorization|cookie|session|national|melli|codemelli|mobile|phone|card|pan|cvv|cvv2|iban|sheba|account|balance|amount)/i;

const PATTERNS: { label: string; regex: RegExp }[] = [
  { label: "[REDACTED_JWT]", regex: /eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/g },
  { label: "[REDACTED_BEARER]", regex: /Bearer\s+[A-Za-z0-9._-]+/gi },
  { label: "[REDACTED_IBAN]", regex: /\bIR\d{24}\b/gi },
  { label: "[REDACTED_CARD]", regex: /\b(?:\d[ -]?){16}\b/g },
  { label: "[REDACTED_PHONE]", regex: /\b(?:0|\+?98)9\d{9}\b/g },
  { label: "[REDACTED_NID]", regex: /\b\d{10}\b/g },
  { label: "[REDACTED_LONGNUM]", regex: /\b\d{6,}\b/g },
];

export function redactString(input: string): string {
  let out = input;
  for (const { label, regex } of PATTERNS) {
    out = out.replace(regex, label);
  }
  return out;
}

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERN.test(key);
}

export function redactHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [rawKey, value] of Object.entries(headers)) {
    const key = rawKey.toLowerCase();
    if (SENSITIVE_HEADER_NAMES.has(key) || isSensitiveKey(key)) {
      out[key] = "[REDACTED]";
    } else {
      out[key] = redactString(value);
    }
  }
  return out;
}

export function redactUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    for (const key of [...url.searchParams.keys()]) {
      if (isSensitiveKey(key)) {
        url.searchParams.set(key, "[REDACTED]");
      } else {
        url.searchParams.set(key, redactString(url.searchParams.get(key) ?? ""));
      }
    }
    return url.toString();
  } catch {
    return redactString(rawUrl);
  }
}

export function redactJson(value: JsonValue, depth = 0): JsonValue {
  if (depth > 12) return "[TRUNCATED_DEPTH]";
  if (value === null) return null;
  if (typeof value === "string") return redactString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) {
    return value.slice(0, 200).map((item) => redactJson(item, depth + 1));
  }
  const out: { [key: string]: JsonValue } = {};
  for (const [key, child] of Object.entries(value)) {
    out[key] = isSensitiveKey(key) ? "[REDACTED]" : redactJson(child, depth + 1);
  }
  return out;
}
