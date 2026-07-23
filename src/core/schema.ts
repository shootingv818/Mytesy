import type { JsonValue } from "../types.js";
import { isSensitiveKey } from "./redaction.js";

/**
 * Derives a structural schema (shape, not values) from an arbitrary JSON value.
 * This lets the tool document API request/response contracts without persisting
 * real financial data.
 */
export function deriveSchema(value: JsonValue, depth = 0): JsonValue {
  if (depth > 10) return "any";
  if (value === null) return "null";
  if (typeof value === "string") return "string";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  if (typeof value === "boolean") return "boolean";
  if (Array.isArray(value)) {
    if (value.length === 0) return { type: "array", items: "unknown" };
    return { type: "array", items: deriveSchema(value[0] as JsonValue, depth + 1) };
  }
  const properties: { [key: string]: JsonValue } = {};
  for (const [key, child] of Object.entries(value)) {
    properties[key] = isSensitiveKey(key) ? "redacted" : deriveSchema(child, depth + 1);
  }
  return { type: "object", properties };
}

export function safeParseJson(text: string): JsonValue | undefined {
  try {
    return JSON.parse(text) as JsonValue;
  } catch {
    return undefined;
  }
}
