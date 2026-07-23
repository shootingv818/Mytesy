import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import type {
  BrowserInteraction,
  CaptureConfig,
  ErrorCard,
  NetworkRecord,
  PageSnapshot,
  PassSummary,
  RouteRecord,
} from "../types.js";
import { Logger } from "./logger.js";
import { INIT_SCRIPT } from "./injected.js";
import { drainInteractions } from "./interactions.js";
import { appendJsonl, runLayout, writeJson, type RunLayout } from "./paths.js";
import { NetworkCollector } from "../collectors/network.js";
import { collectEnvironment, collectServiceWorker } from "../collectors/environment.js";
import { Snapshotter } from "../snapshot/snapshotter.js";
import { buildErrorCard, classifyError } from "../errors/errorCards.js";
import { correlateInteractions } from "../errors/correlator.js";

export interface PassResult {
  summary: PassSummary;
  snapshots: PageSnapshot[];
  network: NetworkRecord[];
  routes: RouteRecord[];
  interactions: BrowserInteraction[];
  errors: ErrorCard[];
}

export class CaptureRunner {
  private readonly layout: RunLayout;

  constructor(
    private readonly config: CaptureConfig,
    private readonly logger: Logger,
    private readonly runId: string,
  ) {
    this.layout = runLayout(config.outputDir);
  }

  async runAll(): Promise<PassResult[]> {
    const results: PassResult[] = [];
    for (let i = 1; i <= this.config.passes; i += 1) {
      const passId = `pass-${String(i).padStart(2, "0")}`;
      this.logger.setPass(passId);
      this.logger.info("runner", "pass-start", { passId, passNumber: i });
      const result = await this.runPass(passId, i);
      results.push(result);
      this.logger.info("runner", "pass-end", {
        passId,
        errors: result.errors.length,
        snapshots: result.snapshots.length,
        network: result.network.length,
      });
    }
    this.logger.setPass(undefined);
    return results;
  }

  private async runPass(passId: string, passNumber: number): Promise<PassResult> {
    const passLayout = this.layout.passDir(passId);
    const startedAt = new Date().toISOString();
    const snapshots: PageSnapshot[] = [];
    const errors: ErrorCard[] = [];
    const interactions: BrowserInteraction[] = [];

    let browser: Browser | undefined;
    let context: BrowserContext | undefined;
    let network: NetworkCollector | undefined;
    let finalUrl = this.config.targetUrl;

    const recordError = (component: string, message: string, extra: Partial<Parameters<typeof buildErrorCard>[0]> = {}): void => {
      const card = buildErrorCard({
        errorClass: classifyError(message),
        runId: this.runId,
        passId,
        component,
        message,
        pageUrl: finalUrl,
        ...extra,
      });
      errors.push(card);
      appendJsonl(path.join(this.layout.root, "errors", "error-cards.jsonl"), card as unknown as never);
      this.logger.error(component, "error-card", { errorCode: card.errorCode, message });
    };

    try {
      browser = await chromium.launch({
        headless: this.config.headless,
        channel: this.config.browserChannel ?? "chrome",
        args: ["--no-sandbox"],
      });
      context = await browser.newContext({
        viewport: this.config.viewport,
        locale: this.config.locale,
        ...(this.config.timezoneId ? { timezoneId: this.config.timezoneId } : {}),
      });
      await context.addInitScript(INIT_SCRIPT);
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      network = new NetworkCollector(cdp, this.config, this.logger);
      await network.start();
      this.attachConsole(page, passId);

      await page.goto(this.config.targetUrl, {
        waitUntil: "domcontentloaded",
        timeout: this.config.navigationTimeoutMs,
      });
      finalUrl = page.url();
      this.assertAllowed(finalUrl, recordError);

      const snapshotter = new Snapshotter(this.config, this.logger);
      const deadline = this.config.durationSeconds > 0 ? Date.now() + this.config.durationSeconds * 1000 : 0;

      let first = await snapshotter.capture(page, passLayout, "initial");
      if (first) snapshots.push(first);

      // Interactive capture loop: periodically snapshot and drain interactions.
      let iterations = 0;
      while (iterations < this.config.maxSnapshotsPerPass) {
        iterations += 1;
        await page.waitForTimeout(this.config.snapshotIntervalMs);
        const drained = await drainInteractions(page);
        interactions.push(...drained);
        finalUrl = page.url();
        this.assertAllowed(finalUrl, recordError);

        const snap = await snapshotter.capture(page, passLayout, drained.length ? "post-interaction" : "interval");
        if (snap) snapshots.push(snap);
        if (deadline && Date.now() >= deadline) break;
        if (!deadline && iterations >= 2) break; // default: initial + a couple settle snapshots
      }

      interactions.push(...(await drainInteractions(page)));

      // Environment + service worker metadata.
      try {
        writeJson(path.join(passLayout.root, "environment.json"), await collectEnvironment(page));
        writeJson(path.join(passLayout.root, "service-worker.json"), await collectServiceWorker(page));
      } catch (err) {
        recordError("environment", String(err), { component: "environment" });
      }
    } catch (err) {
      recordError("runner", err instanceof Error ? err.message : String(err), {
        component: "runner",
        ...(err instanceof Error && err.stack ? { stack: err.stack } : {}),
      });
    } finally {
      await context?.close().catch(() => undefined);
      await browser?.close().catch(() => undefined);
    }

    const networkRecords = network?.getRecords() ?? [];
    const routes = network?.getRoutes() ?? [];
    const correlations = correlateInteractions(interactions, networkRecords);

    appendPassArtifacts(passLayout.root, { networkRecords, routes, interactions, correlations });

    const summary: PassSummary = {
      passId,
      startedAt,
      endedAt: new Date().toISOString(),
      targetUrl: this.config.targetUrl,
      finalUrl,
      snapshotCount: snapshots.length,
      interactionCount: interactions.length,
      networkRecordCount: networkRecords.length,
      routeCount: routes.length,
      errorCount: errors.length,
      uniqueElementCount: countUniqueElements(snapshots),
      uniqueApiCount: countUniqueApis(networkRecords),
    };
    writeJson(path.join(passLayout.root, "pass-summary.json"), summary);

    void passNumber;
    return { summary, snapshots, network: networkRecords, routes, interactions, errors };
  }

  private attachConsole(page: Page, passId: string): void {
    page.on("console", (msg) => {
      if (msg.type() === "error" || msg.type() === "warning") {
        appendJsonl(path.join(this.layout.root, "passes", passId, "console.jsonl"), {
          timestamp: new Date().toISOString(),
          type: msg.type(),
          text: msg.text().slice(0, 500),
        });
      }
    });
    page.on("pageerror", (err) => {
      appendJsonl(path.join(this.layout.root, "passes", passId, "console.jsonl"), {
        timestamp: new Date().toISOString(),
        type: "pageerror",
        text: String(err).slice(0, 500),
      });
    });
  }

  private assertAllowed(url: string, recordError: (component: string, message: string) => void): void {
    try {
      const host = new URL(url).hostname;
      if (!this.config.allowedHosts.includes(host) && host !== "about:blank") {
        recordError("guard", `Navigation to non-allowlisted host: ${host}`);
      }
    } catch {
      /* ignore about:blank etc. */
    }
  }
}

function appendPassArtifacts(
  root: string,
  data: {
    networkRecords: NetworkRecord[];
    routes: RouteRecord[];
    interactions: BrowserInteraction[];
    correlations: unknown[];
  },
): void {
  writeJson(path.join(root, "network.json"), data.networkRecords);
  writeJson(path.join(root, "routes.json"), data.routes);
  writeJson(path.join(root, "interactions.json"), data.interactions);
  writeJson(path.join(root, "interaction-network-correlation.json"), data.correlations);
}

function countUniqueElements(snapshots: PageSnapshot[]): number {
  const set = new Set<string>();
  for (const snap of snapshots) for (const el of snap.elements) set.add(`${snap.url}::${el.fingerprint}`);
  return set.size;
}

function countUniqueApis(records: NetworkRecord[]): number {
  const set = new Set<string>();
  for (const r of records) {
    if (r.phase === "request" && r.resourceType && ["XHR", "Fetch"].includes(r.resourceType)) {
      set.add(`${r.method} ${r.origin}${r.pathTemplate}`);
    }
  }
  return set.size;
}
