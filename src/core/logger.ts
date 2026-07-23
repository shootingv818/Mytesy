import fs from "node:fs";
import path from "node:path";
import type { JsonValue, LogLevel, LogRecord } from "../types.js";

const LEVEL_ORDER: Record<LogLevel, number> = {
  TRACE: 10,
  DEBUG: 20,
  INFO: 30,
  WARN: 40,
  ERROR: 50,
  FATAL: 60,
};

export interface LoggerOptions {
  runId: string;
  filePath: string;
  consoleLevel: LogLevel;
}

export class Logger {
  private readonly stream: fs.WriteStream;
  private readonly runId: string;
  private readonly consoleThreshold: number;
  private passId: string | undefined;

  constructor(options: LoggerOptions) {
    fs.mkdirSync(path.dirname(options.filePath), { recursive: true });
    this.stream = fs.createWriteStream(options.filePath, { flags: "a" });
    this.runId = options.runId;
    this.consoleThreshold = LEVEL_ORDER[options.consoleLevel];
  }

  setPass(passId: string | undefined): void {
    this.passId = passId;
  }

  log(
    level: LogLevel,
    component: string,
    event: string,
    details?: JsonValue,
    extra?: Partial<Pick<LogRecord, "correlationId" | "state" | "pageUrl" | "durationMs">>,
  ): void {
    const record: LogRecord = {
      timestamp: new Date().toISOString(),
      level,
      runId: this.runId,
      ...(this.passId ? { passId: this.passId } : {}),
      ...(extra?.correlationId ? { correlationId: extra.correlationId } : {}),
      component,
      event,
      ...(extra?.state ? { state: extra.state } : {}),
      ...(extra?.pageUrl ? { pageUrl: extra.pageUrl } : {}),
      ...(extra?.durationMs !== undefined ? { durationMs: extra.durationMs } : {}),
      ...(details !== undefined ? { details } : {}),
    };
    this.stream.write(`${JSON.stringify(record)}\n`);
    if (LEVEL_ORDER[level] >= this.consoleThreshold) {
      const tag = `[${level}] ${component}:${event}`;
      const suffix = details === undefined ? "" : ` ${JSON.stringify(details)}`;
      // eslint-disable-next-line no-console
      console.error(`${tag}${suffix}`);
    }
  }

  trace(component: string, event: string, details?: JsonValue): void {
    this.log("TRACE", component, event, details);
  }

  debug(component: string, event: string, details?: JsonValue): void {
    this.log("DEBUG", component, event, details);
  }

  info(component: string, event: string, details?: JsonValue): void {
    this.log("INFO", component, event, details);
  }

  warn(component: string, event: string, details?: JsonValue): void {
    this.log("WARN", component, event, details);
  }

  error(component: string, event: string, details?: JsonValue): void {
    this.log("ERROR", component, event, details);
  }

  async close(): Promise<void> {
    await new Promise<void>((resolve) => this.stream.end(resolve));
  }
}
