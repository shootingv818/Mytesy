import crypto from "node:crypto";
import path from "node:path";
import type { Page } from "playwright";
import type {
  CaptureConfig,
  InteractiveElement,
  PageSection,
  PageSnapshot,
} from "../types.js";
import type { PassLayout } from "../core/paths.js";
import { writeJson, writeText } from "../core/paths.js";
import { Logger } from "../core/logger.js";
import { SNAPSHOT_FN } from "./domScript.js";

interface RawSnapshot {
  url: string;
  title: string;
  hash: string;
  viewport: { width: number; height: number };
  elements: InteractiveElement[];
  sections: PageSection[];
}

function fingerprintText(text: string): string {
  return crypto.createHash("sha1").update(text).digest("hex").slice(0, 16);
}

/**
 * Captures a full page snapshot: interactive element inventory, sections,
 * optional screenshot / DOM / accessibility tree. All artifacts are written
 * under the current pass directory.
 */
export class Snapshotter {
  private counter = 0;

  constructor(
    private readonly config: CaptureConfig,
    private readonly logger: Logger,
  ) {}

  async capture(page: Page, layout: PassLayout, trigger: string): Promise<PageSnapshot | undefined> {
    if (this.counter >= this.config.maxSnapshotsPerPass) return undefined;
    const started = Date.now();
    let raw: RawSnapshot;
    try {
      raw = (await page.evaluate(SNAPSHOT_FN)) as RawSnapshot;
    } catch (err) {
      this.logger.warn("snapshot", "evaluate-failed", { trigger, message: String(err) });
      return undefined;
    }
    const index = this.counter++;
    const snapshotId = `snap-${String(index).padStart(4, "0")}`;
    const files: PageSnapshot["files"] = {};

    if (this.config.captureScreenshots) {
      const file = path.join(layout.screenshots, `${snapshotId}.png`);
      try {
        await page.screenshot({ path: file, fullPage: false });
        files.screenshot = path.relative(layout.root, file);
      } catch (err) {
        this.logger.warn("snapshot", "screenshot-failed", { snapshotId, message: String(err) });
      }
    }

    if (this.config.captureDom) {
      try {
        const html = await page.content();
        const file = path.join(layout.dom, `${snapshotId}.html`);
        writeText(file, this.redactDom(html));
        files.dom = path.relative(layout.root, file);
      } catch (err) {
        this.logger.warn("snapshot", "dom-failed", { snapshotId, message: String(err) });
      }
    }

    if (this.config.captureAccessibility) {
      try {
        // Access defensively: page.accessibility is deprecated/removed in some
        // Playwright versions. Fall back gracefully when unavailable.
        const ax = (page as unknown as {
          accessibility?: { snapshot(opts: { interestingOnly: boolean }): Promise<unknown> };
        }).accessibility;
        if (ax) {
          const tree = await ax.snapshot({ interestingOnly: false });
          const file = path.join(layout.accessibility, `${snapshotId}.json`);
          writeJson(file, tree ?? {});
          files.accessibility = path.relative(layout.root, file);
        }
      } catch (err) {
        this.logger.warn("snapshot", "ax-failed", { snapshotId, message: String(err) });
      }
    }

    const snapshot: PageSnapshot = {
      snapshotId,
      timestamp: new Date().toISOString(),
      trigger,
      url: raw.url,
      title: raw.title,
      hash: raw.hash,
      viewport: raw.viewport,
      domFingerprint: fingerprintText(raw.elements.map((e) => e.fingerprint).join("|")),
      elements: raw.elements,
      sections: raw.sections,
      files,
    };

    writeJson(path.join(layout.snapshots, `${snapshotId}.json`), snapshot);
    this.logger.debug("snapshot", "captured", {
      snapshotId,
      trigger,
      elements: raw.elements.length,
      sections: raw.sections.length,
      durationMs: Date.now() - started,
    });
    return snapshot;
  }

  private redactDom(html: string): string {
    return html
      .replace(/(<input[^>]*\bvalue=")[^"]*(")/gi, "$1[REDACTED]$2")
      .replace(/(<input[^>]*\btype="(?:password|tel)"[^>]*)>/gi, "$1 data-redacted>")
      .replace(/(name="[^"]*(?:otp|pass|pwd|token|national|card|iban|account)[^"]*"[^>]*\bvalue=")[^"]*(")/gi, "$1[REDACTED]$2");
  }
}
