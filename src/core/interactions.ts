import { randomUUID } from "node:crypto";
import type { Page } from "playwright";
import type { BrowserInteraction } from "../types.js";

interface RawEvent {
  type: string;
  timestamp: string;
  pageUrl: string;
  tag?: string;
  role?: string;
  inputType?: string;
  name?: string;
  elementId?: string;
  ariaLabel?: string;
  href?: string;
  text?: string;
  selectorHint?: string;
  hash?: string;
  rect?: { x: number; y: number; width: number; height: number };
  sensitive?: boolean;
}

/**
 * Drains UI interaction events recorded by the injected script. Sensitive
 * events carry no text/value; only structural metadata.
 */
export async function drainInteractions(page: Page): Promise<BrowserInteraction[]> {
  let raw: RawEvent[] = [];
  try {
    raw = (await page.evaluate(() => {
      const w = window as unknown as { __mytesyEvents?: RawEvent[] };
      const events = w.__mytesyEvents ?? [];
      w.__mytesyEvents = [];
      return events;
    })) as RawEvent[];
  } catch {
    return [];
  }
  return raw.map((e) => ({
    id: randomUUID(),
    timestamp: e.timestamp,
    type: normalizeType(e.type),
    pageUrl: e.pageUrl,
    ...(e.tag ? { tag: e.tag } : {}),
    ...(e.role ? { role: e.role } : {}),
    ...(e.inputType ? { inputType: e.inputType } : {}),
    ...(e.sensitive ? {} : e.text ? { text: e.text } : {}),
    ...(e.ariaLabel ? { ariaLabel: e.ariaLabel } : {}),
    ...(e.name ? { name: e.name } : {}),
    ...(e.elementId ? { elementId: e.elementId } : {}),
    ...(e.href ? { href: e.href } : {}),
    ...(e.selectorHint ? { selectorHint: e.selectorHint } : {}),
    ...(e.rect ? { rect: e.rect } : {}),
    sensitive: Boolean(e.sensitive),
  }));
}

function normalizeType(type: string): BrowserInteraction["type"] {
  switch (type) {
    case "click":
    case "input":
    case "change":
    case "submit":
    case "hashchange":
    case "popstate":
    case "focus":
      return type;
    default:
      return "click";
  }
}
