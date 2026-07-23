export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export type CaptureMode = "discovery" | "deep" | "validation";
export type LogLevel = "TRACE" | "DEBUG" | "INFO" | "WARN" | "ERROR" | "FATAL";

export interface CaptureConfig {
  targetUrl: string;
  outputDir: string;
  allowedHosts: string[];
  passes: number;
  durationSeconds: number;
  snapshotIntervalMs: number;
  postInteractionDelayMs: number;
  maxSnapshotsPerPass: number;
  viewport: { width: number; height: number };
  locale: string;
  timezoneId?: string;
  browserChannel?: "chrome" | "msedge" | "chromium";
  headless: boolean;
  mode: CaptureMode;
  captureScreenshots: boolean;
  captureDom: boolean;
  captureAccessibility: boolean;
  captureStorageMetadata: boolean;
  captureBundleAnalysis: boolean;
  captureResponseSchemas: boolean;
  maxResponseBodyBytes: number;
  settleTimeoutMs: number;
  navigationTimeoutMs: number;
  sensitivePathPatterns: string[];
  sensitiveSelectors: string[];
  consent: boolean;
}

export interface RunContext {
  runId: string;
  passId: string;
  passNumber: number;
  startedAt: string;
  outputDir: string;
}

export interface LogRecord {
  timestamp: string;
  level: LogLevel;
  runId: string;
  passId?: string;
  correlationId?: string;
  component: string;
  event: string;
  state?: string;
  pageUrl?: string;
  durationMs?: number;
  details?: JsonValue;
}

export interface BrowserInteraction {
  id: string;
  timestamp: string;
  type: "click" | "input" | "change" | "submit" | "hashchange" | "popstate" | "focus";
  pageUrl: string;
  tag?: string;
  role?: string;
  inputType?: string;
  text?: string;
  ariaLabel?: string;
  name?: string;
  elementId?: string;
  href?: string;
  selectorHint?: string;
  rect?: Rect;
  sensitive: boolean;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SelectorCandidate {
  strategy: "test-id" | "role-name" | "label" | "id" | "name" | "text" | "css-path";
  value: string;
  unique: boolean;
  score: number;
}

export interface InteractiveElement {
  fingerprint: string;
  pageUrl: string;
  tag: string;
  role: string;
  type?: string;
  text: string;
  accessibleName: string;
  label: string;
  placeholder: string;
  href?: string;
  visible: boolean;
  enabled: boolean;
  checked?: boolean;
  required: boolean;
  rect?: Rect;
  section?: string;
  selectors: SelectorCandidate[];
  risk: "normal" | "sensitive" | "destructive" | "financial";
  attributes: Record<string, string>;
}

export interface PageSnapshot {
  snapshotId: string;
  timestamp: string;
  trigger: string;
  url: string;
  title: string;
  hash: string;
  viewport: { width: number; height: number };
  domFingerprint: string;
  elements: InteractiveElement[];
  sections: PageSection[];
  files: {
    screenshot?: string;
    dom?: string;
    accessibility?: string;
  };
}

export interface PageSection {
  fingerprint: string;
  tag: string;
  role: string;
  heading: string;
  textPreview: string;
  rect?: Rect;
  interactiveCount: number;
}

export interface NetworkRecord {
  id: string;
  timestamp: string;
  requestId: string;
  phase: "request" | "response" | "finished" | "failed" | "websocket-sent" | "websocket-received";
  method?: string;
  url: string;
  origin?: string;
  path?: string;
  pathTemplate?: string;
  resourceType?: string;
  status?: number;
  mimeType?: string;
  requestHeaders?: Record<string, string>;
  responseHeaders?: Record<string, string>;
  requestSchema?: JsonValue;
  responseSchema?: JsonValue;
  encodedDataLength?: number;
  durationMs?: number;
  initiator?: string;
  errorText?: string;
  correlationId?: string;
}

export interface RouteRecord {
  timestamp: string;
  url: string;
  origin: string;
  pathname: string;
  hash: string;
  source: "navigation" | "hashchange" | "popstate" | "link" | "bundle";
  from?: string;
}

export interface ApiEndpointSummary {
  key: string;
  method: string;
  origin: string;
  pathTemplate: string;
  calls: number;
  statuses: number[];
  mimeTypes: string[];
  requestSchemas: JsonValue[];
  responseSchemas: JsonValue[];
  observedFromPages: string[];
  averageDurationMs?: number;
}

export interface ErrorCard {
  errorId: string;
  errorCode: string;
  errorClass: string;
  severity: "INFO" | "WARNING" | "ERROR" | "CRITICAL";
  timestamp: string;
  runId: string;
  passId: string;
  component: string;
  state?: string;
  pageUrl?: string;
  action?: string;
  selector?: string;
  message: string;
  expectedSignals: string[];
  observedSignals: string[];
  likelyCauses: string[];
  reproductionSteps: string[];
  suggestedFixes: string[];
  relatedNetworkIds: string[];
  artifactRefs: string[];
  recoverable: boolean;
  requiresHuman: boolean;
  stack?: string;
}

export interface PassSummary {
  passId: string;
  startedAt: string;
  endedAt: string;
  targetUrl: string;
  finalUrl: string;
  snapshotCount: number;
  interactionCount: number;
  networkRecordCount: number;
  routeCount: number;
  errorCount: number;
  uniqueElementCount: number;
  uniqueApiCount: number;
}
