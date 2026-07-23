#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import path from "node:path";
import { Command } from "commander";
import { createConfig } from "./config.js";
import { Logger } from "./core/logger.js";
import { CaptureRunner } from "./core/runner.js";
import { aggregate } from "./reporting/aggregate.js";
import { writePassDiffs } from "./reporting/diff.js";
import type { CaptureMode, LogLevel } from "./types.js";

const program = new Command();

program
  .name("mytesy-capture")
  .description("Authorized, privacy-preserving multi-pass PWA capture toolkit")
  .version("0.1.0");

program
  .command("capture", { isDefault: true })
  .description("Run a multi-pass capture of an authorized target")
  .requiredOption("-u, --url <url>", "Target URL (https, or localhost for smoke test)")
  .option("-o, --output <dir>", "Output directory", "capture-output")
  .option("-p, --passes <n>", "Number of capture passes", (v: string) => Number.parseInt(v, 10), 3)
  .option("-d, --duration <seconds>", "Interactive capture duration per pass (0 = short)", (v: string) => Number.parseInt(v, 10), 0)
  .option("--interval <ms>", "Snapshot interval", (v: string) => Number.parseInt(v, 10), 10_000)
  .option("--allow <hosts...>", "Extra allowlisted hosts")
  .option("--mode <mode>", "discovery | deep | validation", "deep")
  .option("--headless", "Run headless (not recommended for interactive login)", false)
  .option("--no-screenshots", "Disable screenshots")
  .option("--no-dom", "Disable DOM capture")
  .option("--log-level <level>", "TRACE|DEBUG|INFO|WARN|ERROR", "INFO")
  .option("--consent", "Confirm you own or are authorized to capture the target", false)
  .action(async (opts) => {
    const runId = randomUUID();
    try {
      const config = createConfig({
        targetUrl: opts.url,
        outputDir: opts.output,
        passes: opts.passes,
        durationSeconds: opts.duration,
        snapshotIntervalMs: opts.interval,
        allowedHosts: opts.allow ?? [],
        mode: opts.mode as CaptureMode,
        headless: Boolean(opts.headless),
        captureScreenshots: opts.screenshots !== false,
        captureDom: opts.dom !== false,
        consent: Boolean(opts.consent),
      });

      const logger = new Logger({
        runId,
        filePath: path.join(config.outputDir, "logs", "run.jsonl"),
        consoleLevel: opts.logLevel as LogLevel,
      });
      logger.info("cli", "run-start", { runId, target: config.targetUrl, passes: config.passes });

      const runner = new CaptureRunner(config, logger, runId);
      const results = await runner.runAll();

      aggregate(config.outputDir, runId, config.targetUrl, results);
      const diffs = writePassDiffs(config.outputDir, results);

      logger.info("cli", "run-complete", {
        errors: results.reduce((a, r) => a + r.errors.length, 0),
        diffs: diffs.length,
      });
      await logger.close();

      const totalErrors = results.reduce((a, r) => a + r.errors.length, 0);
      // eslint-disable-next-line no-console
      console.error(`\nDone. Output: ${config.outputDir}\nPasses: ${results.length}  Errors: ${totalErrors}`);
      process.exitCode = 0;
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error(`Fatal: ${err instanceof Error ? err.message : String(err)}`);
      process.exitCode = 1;
    }
  });

program.parseAsync(process.argv).catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exitCode = 1;
});
