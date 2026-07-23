import path from "node:path";
import type { PassResult } from "../core/runner.js";
import { writeJson } from "../core/paths.js";

export interface PassDiff {
  fromPass: string;
  toPass: string;
  routesAdded: string[];
  routesRemoved: string[];
  apisAdded: string[];
  apisRemoved: string[];
  elementsAdded: number;
  elementsRemoved: number;
}

/**
 * Diffs consecutive passes to surface flaky/unstable structure and version
 * drift between captures.
 */
export function writePassDiffs(outputRoot: string, results: PassResult[]): PassDiff[] {
  const diffs: PassDiff[] = [];
  for (let i = 1; i < results.length; i += 1) {
    const prev = results[i - 1];
    const cur = results[i];
    if (!prev || !cur) continue;
    const prevRoutes = routeSet(prev);
    const curRoutes = routeSet(cur);
    const prevApis = apiSet(prev);
    const curApis = apiSet(cur);
    const prevEls = elementSet(prev);
    const curEls = elementSet(cur);

    diffs.push({
      fromPass: prev.summary.passId,
      toPass: cur.summary.passId,
      routesAdded: difference(curRoutes, prevRoutes),
      routesRemoved: difference(prevRoutes, curRoutes),
      apisAdded: difference(curApis, prevApis),
      apisRemoved: difference(prevApis, curApis),
      elementsAdded: difference(curEls, prevEls).length,
      elementsRemoved: difference(prevEls, curEls).length,
    });
  }
  writeJson(path.join(outputRoot, "diff", "capture-diff-report.json"), diffs);
  return diffs;
}

function routeSet(result: PassResult): Set<string> {
  return new Set(result.routes.map((r) => `${r.pathname}${r.hash}`));
}

function apiSet(result: PassResult): Set<string> {
  const set = new Set<string>();
  for (const rec of result.network) {
    if ((rec.resourceType === "XHR" || rec.resourceType === "Fetch") && rec.method && rec.pathTemplate) {
      set.add(`${rec.method} ${rec.pathTemplate}`);
    }
  }
  return set;
}

function elementSet(result: PassResult): Set<string> {
  const set = new Set<string>();
  for (const snap of result.snapshots) for (const el of snap.elements) set.add(`${snap.url}::${el.fingerprint}`);
  return set;
}

function difference(a: Set<string>, b: Set<string>): string[] {
  return [...a].filter((x) => !b.has(x));
}
