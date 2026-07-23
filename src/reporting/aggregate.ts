import path from "node:path";
import type {
  ApiEndpointSummary,
  InteractiveElement,
  RouteRecord,
} from "../types.js";
import type { PassResult } from "../core/runner.js";
import { writeJson, writeText } from "../core/paths.js";

export interface StabilityEntry {
  key: string;
  seenInPasses: number;
  totalPasses: number;
  stabilityScore: number;
}

export function aggregate(outputRoot: string, runId: string, targetUrl: string, results: PassResult[]): void {
  const apiMap = buildApiMap(results);
  writeJson(path.join(outputRoot, "api", "api-map.json"), apiMap);

  const routeGraph = buildRouteGraph(results);
  writeJson(path.join(outputRoot, "routes", "route-map.json"), routeGraph);

  const elements = buildElementInventory(results);
  writeJson(path.join(outputRoot, "elements", "elements-inventory.json"), elements.inventory);
  writeJson(path.join(outputRoot, "elements", "element-stability.json"), elements.stability);

  const manifest = {
    runId,
    targetUrl,
    generatedAt: new Date().toISOString(),
    passes: results.length,
    totals: {
      snapshots: sum(results, (r) => r.summary.snapshotCount),
      interactions: sum(results, (r) => r.summary.interactionCount),
      networkRecords: sum(results, (r) => r.summary.networkRecordCount),
      routes: sum(results, (r) => r.summary.routeCount),
      errors: sum(results, (r) => r.summary.errorCount),
      uniqueApis: apiMap.length,
      uniqueElements: elements.inventory.length,
    },
    passSummaries: results.map((r) => r.summary),
  };
  writeJson(path.join(outputRoot, "manifest.json"), manifest);

  writeText(path.join(outputRoot, "reports", "capture-summary.md"), renderSummary(manifest, apiMap, routeGraph, elements.inventory));
  writeText(path.join(outputRoot, "reports", "error-summary.md"), renderErrors(results));
}

function buildApiMap(results: PassResult[]): ApiEndpointSummary[] {
  const map = new Map<string, ApiEndpointSummary>();
  for (const result of results) {
    for (const rec of result.network) {
      const isApi = rec.resourceType === "XHR" || rec.resourceType === "Fetch";
      if (!isApi || !rec.method || !rec.pathTemplate) continue;
      const key = `${rec.method} ${rec.origin}${rec.pathTemplate}`;
      const entry =
        map.get(key) ??
        ({
          key,
          method: rec.method,
          origin: rec.origin ?? "unknown",
          pathTemplate: rec.pathTemplate,
          calls: 0,
          statuses: [],
          mimeTypes: [],
          requestSchemas: [],
          responseSchemas: [],
          observedFromPages: [],
        } satisfies ApiEndpointSummary);
      entry.calls += 1;
      if (rec.status && !entry.statuses.includes(rec.status)) entry.statuses.push(rec.status);
      if (rec.mimeType && !entry.mimeTypes.includes(rec.mimeType)) entry.mimeTypes.push(rec.mimeType);
      if (rec.responseSchema && entry.responseSchemas.length < 3) entry.responseSchemas.push(rec.responseSchema);
      map.set(key, entry);
    }
  }
  return [...map.values()].sort((a, b) => b.calls - a.calls);
}

function buildRouteGraph(results: PassResult[]): { routes: string[]; transitions: RouteRecord[] } {
  const routes = new Set<string>();
  const transitions: RouteRecord[] = [];
  for (const result of results) {
    for (const route of result.routes) {
      routes.add(`${route.pathname}${route.hash}`);
      transitions.push(route);
    }
  }
  return { routes: [...routes].sort(), transitions };
}

function buildElementInventory(results: PassResult[]): {
  inventory: InteractiveElement[];
  stability: StabilityEntry[];
} {
  const byKey = new Map<string, { element: InteractiveElement; passes: Set<string> }>();
  for (const result of results) {
    const seenThisPass = new Set<string>();
    for (const snap of result.snapshots) {
      for (const el of snap.elements) {
        const key = `${snap.url}::${el.fingerprint}`;
        seenThisPass.add(key);
        if (!byKey.has(key)) byKey.set(key, { element: el, passes: new Set() });
      }
    }
    for (const key of seenThisPass) byKey.get(key)?.passes.add(result.summary.passId);
  }
  const total = results.length || 1;
  const inventory: InteractiveElement[] = [];
  const stability: StabilityEntry[] = [];
  for (const [key, value] of byKey) {
    inventory.push(value.element);
    stability.push({
      key,
      seenInPasses: value.passes.size,
      totalPasses: total,
      stabilityScore: Math.round((value.passes.size / total) * 100),
    });
  }
  stability.sort((a, b) => b.stabilityScore - a.stabilityScore);
  return { inventory, stability };
}

function renderSummary(
  manifest: { runId: string; targetUrl: string; totals: Record<string, number> },
  api: ApiEndpointSummary[],
  routes: { routes: string[] },
  elements: InteractiveElement[],
): string {
  const lines: string[] = [];
  lines.push(`# Capture Summary`);
  lines.push("");
  lines.push(`- Run: ${manifest.runId}`);
  lines.push(`- Target: ${manifest.targetUrl}`);
  lines.push(`- Unique APIs: ${manifest.totals.uniqueApis}`);
  lines.push(`- Unique elements: ${manifest.totals.uniqueElements}`);
  lines.push(`- Routes: ${routes.routes.length}`);
  lines.push(`- Errors: ${manifest.totals.errors}`);
  lines.push("");
  lines.push(`## Top API endpoints`);
  for (const e of api.slice(0, 25)) lines.push(`- \`${e.method} ${e.pathTemplate}\` (${e.calls}x, status ${e.statuses.join(",") || "?"})`);
  lines.push("");
  lines.push(`## Financial / destructive controls`);
  for (const el of elements.filter((x) => x.risk === "financial" || x.risk === "destructive").slice(0, 40)) {
    lines.push(`- [${el.risk}] ${el.tag} "${el.accessibleName || el.text}" — selectors: ${el.selectors.map((s) => s.value).slice(0, 2).join(" | ")}`);
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

function renderErrors(results: PassResult[]): string {
  const lines = [`# Error Summary`, ""];
  for (const result of results) {
    if (!result.errors.length) continue;
    lines.push(`## ${result.summary.passId}`);
    for (const e of result.errors) {
      lines.push(`- **${e.errorCode} / ${e.errorClass}** (${e.severity}) — ${e.message}`);
      lines.push(`  - علل محتمل: ${e.likelyCauses.join("؛ ")}`);
      lines.push(`  - راهکار: ${e.suggestedFixes.join("؛ ")}`);
    }
    lines.push("");
  }
  if (lines.length === 2) lines.push("بدون خطا.");
  return `${lines.join("\n")}\n`;
}

function sum(results: PassResult[], pick: (r: PassResult) => number): number {
  return results.reduce((acc, r) => acc + pick(r), 0);
}
