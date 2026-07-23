import { randomUUID } from "node:crypto";
import type { CDPSession } from "playwright";
import type { CaptureConfig, JsonValue, NetworkRecord, RouteRecord } from "../types.js";
import { Logger } from "../core/logger.js";
import { redactHeaders, redactUrl } from "../core/redaction.js";
import { deriveSchema, safeParseJson } from "../core/schema.js";

interface PendingRequest {
  requestId: string;
  method: string;
  url: string;
  resourceType?: string;
  startedMs: number;
  correlationId: string;
  initiator?: string;
}

/**
 * Subscribes to Chrome DevTools Protocol network + runtime events and produces
 * structural (redacted) network records. Response bodies are only inspected to
 * derive a schema, never persisted verbatim.
 */
export class NetworkCollector {
  private readonly records: NetworkRecord[] = [];
  private readonly routes: RouteRecord[] = [];
  private readonly pending = new Map<string, PendingRequest>();

  constructor(
    private readonly cdp: CDPSession,
    private readonly config: CaptureConfig,
    private readonly logger: Logger,
  ) {}

  async start(): Promise<void> {
    await this.cdp.send("Network.enable");
    await this.cdp.send("Page.enable");
    await this.cdp.send("Runtime.enable").catch(() => undefined);

    this.cdp.on("Network.requestWillBeSent", (event) => this.onRequest(event));
    this.cdp.on("Network.responseReceived", (event) => this.onResponse(event));
    this.cdp.on("Network.loadingFinished", (event) => void this.onFinished(event));
    this.cdp.on("Network.loadingFailed", (event) => this.onFailed(event));
    this.cdp.on("Network.webSocketFrameSent", (event) =>
      this.onWebsocket(event, "websocket-sent"),
    );
    this.cdp.on("Network.webSocketFrameReceived", (event) =>
      this.onWebsocket(event, "websocket-received"),
    );
    this.cdp.on("Page.frameNavigated", (event) => this.onFrameNavigated(event));
  }

  getRecords(): NetworkRecord[] {
    return this.records;
  }

  getRoutes(): RouteRecord[] {
    return this.routes;
  }

  private isAllowed(url: string): boolean {
    try {
      return this.config.allowedHosts.includes(new URL(url).hostname);
    } catch {
      return false;
    }
  }

  private hostPath(url: string): { origin: string; path: string } {
    try {
      const u = new URL(url);
      return { origin: u.origin, path: u.pathname };
    } catch {
      return { origin: "unknown", path: url };
    }
  }

  private templatePath(pathname: string): string {
    return pathname
      .split("/")
      .map((seg) => {
        if (/^\d+$/.test(seg)) return ":id";
        if (/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(seg)) return ":uuid";
        if (seg.length > 24) return ":token";
        return seg;
      })
      .join("/");
  }

  private onRequest(event: {
    requestId: string;
    request: { method: string; url: string; headers: Record<string, string> };
    type?: string;
    initiator?: { type?: string };
  }): void {
    const { url } = event.request;
    const correlationId = randomUUID();
    this.pending.set(event.requestId, {
      requestId: event.requestId,
      method: event.request.method,
      url,
      ...(event.type ? { resourceType: event.type } : {}),
      startedMs: Date.now(),
      correlationId,
      ...(event.initiator?.type ? { initiator: event.initiator.type } : {}),
    });
    const { origin, path } = this.hostPath(url);
    this.records.push({
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      requestId: event.requestId,
      phase: "request",
      method: event.request.method,
      url: redactUrl(url),
      origin,
      path,
      pathTemplate: this.templatePath(path),
      ...(event.type ? { resourceType: event.type } : {}),
      requestHeaders: redactHeaders(event.request.headers),
      ...(event.initiator?.type ? { initiator: event.initiator.type } : {}),
      correlationId,
    });
  }

  private onResponse(event: {
    requestId: string;
    response: { status: number; url: string; mimeType: string; headers: Record<string, string> };
  }): void {
    const pending = this.pending.get(event.requestId);
    const { origin, path } = this.hostPath(event.response.url);
    this.records.push({
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      requestId: event.requestId,
      phase: "response",
      ...(pending?.method ? { method: pending.method } : {}),
      url: redactUrl(event.response.url),
      origin,
      path,
      pathTemplate: this.templatePath(path),
      status: event.response.status,
      mimeType: event.response.mimeType,
      responseHeaders: redactHeaders(event.response.headers),
      ...(pending?.correlationId ? { correlationId: pending.correlationId } : {}),
    });
  }

  private async onFinished(event: { requestId: string; encodedDataLength?: number }): Promise<void> {
    const pending = this.pending.get(event.requestId);
    if (!pending) return;
    this.pending.delete(event.requestId);
    const durationMs = Date.now() - pending.startedMs;
    let responseSchema: JsonValue | undefined;

    if (
      this.config.captureResponseSchemas &&
      this.isAllowed(pending.url) &&
      this.config.maxResponseBodyBytes > 0
    ) {
      responseSchema = await this.deriveResponseSchema(event.requestId);
    }

    this.records.push({
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      requestId: event.requestId,
      phase: "finished",
      method: pending.method,
      url: redactUrl(pending.url),
      ...(pending.resourceType ? { resourceType: pending.resourceType } : {}),
      ...(event.encodedDataLength !== undefined ? { encodedDataLength: event.encodedDataLength } : {}),
      durationMs,
      ...(responseSchema !== undefined ? { responseSchema } : {}),
      correlationId: pending.correlationId,
    });
  }

  private async deriveResponseSchema(requestId: string): Promise<JsonValue | undefined> {
    try {
      const body = (await this.cdp.send("Network.getResponseBody", { requestId })) as {
        body: string;
        base64Encoded: boolean;
      };
      if (body.base64Encoded) return undefined;
      if (body.body.length > this.config.maxResponseBodyBytes) return "[BODY_TOO_LARGE]";
      const parsed = safeParseJson(body.body);
      if (parsed === undefined) return undefined;
      return deriveSchema(parsed);
    } catch {
      return undefined;
    }
  }

  private onFailed(event: { requestId: string; errorText?: string; type?: string }): void {
    const pending = this.pending.get(event.requestId);
    this.pending.delete(event.requestId);
    this.records.push({
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      requestId: event.requestId,
      phase: "failed",
      ...(pending?.method ? { method: pending.method } : {}),
      url: pending ? redactUrl(pending.url) : "unknown",
      ...(event.type ? { resourceType: event.type } : {}),
      ...(event.errorText ? { errorText: event.errorText } : {}),
      ...(pending?.correlationId ? { correlationId: pending.correlationId } : {}),
    });
    if (event.errorText) {
      this.logger.warn("network", "loading-failed", {
        errorText: event.errorText,
        url: pending ? redactUrl(pending.url) : "unknown",
      });
    }
  }

  private onWebsocket(
    event: { requestId: string; response?: { payloadData?: string } },
    phase: "websocket-sent" | "websocket-received",
  ): void {
    this.records.push({
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      requestId: event.requestId,
      phase,
      url: "[websocket]",
      encodedDataLength: event.response?.payloadData?.length ?? 0,
    });
  }

  private onFrameNavigated(event: { frame: { url: string; parentId?: string } }): void {
    if (event.frame.parentId) return;
    const url = event.frame.url;
    try {
      const u = new URL(url);
      this.routes.push({
        timestamp: new Date().toISOString(),
        url: redactUrl(url),
        origin: u.origin,
        pathname: u.pathname,
        hash: u.hash,
        source: "navigation",
      });
    } catch {
      /* ignore malformed */
    }
  }
}
