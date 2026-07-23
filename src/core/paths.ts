import fs from "node:fs";
import path from "node:path";
import type { JsonValue } from "../types.js";

export function ensureDir(dir: string): string {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function writeJson(filePath: string, data: unknown): void {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

export function appendJsonl(filePath: string, record: JsonValue): void {
  ensureDir(path.dirname(filePath));
  fs.appendFileSync(filePath, `${JSON.stringify(record)}\n`, "utf8");
}

export function writeText(filePath: string, text: string): void {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, text, "utf8");
}

export interface RunLayout {
  root: string;
  passDir: (passId: string) => PassLayout;
}

export interface PassLayout {
  root: string;
  screenshots: string;
  dom: string;
  accessibility: string;
  snapshots: string;
}

export function runLayout(outputDir: string): RunLayout {
  ensureDir(outputDir);
  return {
    root: outputDir,
    passDir(passId: string): PassLayout {
      const root = path.join(outputDir, "passes", passId);
      return {
        root: ensureDir(root),
        screenshots: ensureDir(path.join(root, "screenshots")),
        dom: ensureDir(path.join(root, "dom")),
        accessibility: ensureDir(path.join(root, "accessibility")),
        snapshots: ensureDir(path.join(root, "snapshots")),
      };
    },
  };
}
