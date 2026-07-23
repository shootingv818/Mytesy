import { randomUUID } from "node:crypto";
import type { ErrorCard, NetworkRecord } from "../types.js";

export type ErrorClass =
  | "NAVIGATION_ERROR"
  | "DOMAIN_ERROR"
  | "CERTIFICATE_ERROR"
  | "NETWORK_ERROR"
  | "SNAPSHOT_ERROR"
  | "SELECTOR_ERROR"
  | "STATE_DETECTION_ERROR"
  | "CDP_ERROR"
  | "TIMEOUT_ERROR"
  | "REDACTION_ERROR"
  | "UNKNOWN_ERROR";

interface KnowledgeEntry {
  code: string;
  severity: ErrorCard["severity"];
  likelyCauses: string[];
  suggestedFixes: string[];
  recoverable: boolean;
  requiresHuman: boolean;
}

const KNOWLEDGE: Record<ErrorClass, KnowledgeEntry> = {
  NAVIGATION_ERROR: {
    code: "NAV-001",
    severity: "ERROR",
    likelyCauses: [
      "دامنه هدف از این شبکه در دسترس نیست",
      "محدودیت جغرافیایی یا WAF",
      "آدرس اشتباه یا تغییر مسیر به دامنه غیرمجاز",
    ],
    suggestedFixes: [
      "اجرا روی شبکه واقعی کاربر و مرورگر headed",
      "بررسی allowlist دامنه و صحت targetUrl",
      "افزایش navigationTimeoutMs",
    ],
    recoverable: true,
    requiresHuman: true,
  },
  DOMAIN_ERROR: {
    code: "DOM-002",
    severity: "CRITICAL",
    likelyCauses: ["ریدایرکت به میزبان خارج از allowlist", "لینک خروجی به دامنه ثالث"],
    suggestedFixes: ["افزودن آگاهانه میزبان مجاز جدید", "توقف امن و بررسی مقصد ریدایرکت"],
    recoverable: false,
    requiresHuman: true,
  },
  CERTIFICATE_ERROR: {
    code: "TLS-003",
    severity: "CRITICAL",
    likelyCauses: ["گواهی نامعتبر", "احتمال MITM یا پروکسی مداخله‌گر"],
    suggestedFixes: ["توقف کامل", "عدم استفاده از ignoreHTTPSErrors", "بررسی شبکه"],
    recoverable: false,
    requiresHuman: true,
  },
  NETWORK_ERROR: {
    code: "NET-004",
    severity: "WARNING",
    likelyCauses: ["قطع موقت شبکه", "خطای بارگذاری منبع", "rate limit"],
    suggestedFixes: ["بررسی network log", "کاهش سرعت تعامل", "تلاش مجدد پاس"],
    recoverable: true,
    requiresHuman: false,
  },
  SNAPSHOT_ERROR: {
    code: "SNP-005",
    severity: "WARNING",
    likelyCauses: ["ناوبری در حین evaluate", "context صفحه از بین رفته"],
    suggestedFixes: ["افزایش settleTimeoutMs", "capture پس از تثبیت state"],
    recoverable: true,
    requiresHuman: false,
  },
  SELECTOR_ERROR: {
    code: "SEL-006",
    severity: "WARNING",
    likelyCauses: ["عنصر تغییر کرده", "selector چندنتیجه‌ای", "کلاس تصادفی"],
    suggestedFixes: ["استفاده از fallback با امتیاز بالاتر", "افزودن data-testid توسط مالک", "بازکپچر چندپاسه"],
    recoverable: true,
    requiresHuman: false,
  },
  STATE_DETECTION_ERROR: {
    code: "STE-007",
    severity: "ERROR",
    likelyCauses: ["سیگنال‌های state ناکافی", "تغییر UI", "نشست منقضی"],
    suggestedFixes: ["افزودن سیگنال مستقل دوم", "بازبینی fingerprint صفحه"],
    recoverable: true,
    requiresHuman: true,
  },
  CDP_ERROR: {
    code: "CDP-008",
    severity: "ERROR",
    likelyCauses: ["قطع نشست CDP", "عدم پشتیبانی مرورگر"],
    suggestedFixes: ["استفاده از کانال chrome واقعی", "راه‌اندازی مجدد نشست"],
    recoverable: true,
    requiresHuman: false,
  },
  TIMEOUT_ERROR: {
    code: "TMO-009",
    severity: "WARNING",
    likelyCauses: ["بارگذاری کند", "انتظار برای عنصری که ظاهر نشد"],
    suggestedFixes: ["افزایش timeout", "بازبینی شرط انتظار"],
    recoverable: true,
    requiresHuman: false,
  },
  REDACTION_ERROR: {
    code: "RED-010",
    severity: "CRITICAL",
    likelyCauses: ["شکست پالایش داده حساس", "الگوی جدید داده"],
    suggestedFixes: ["توقف انتشار artifact", "به‌روزرسانی الگوهای redaction", "بررسی canary"],
    recoverable: false,
    requiresHuman: true,
  },
  UNKNOWN_ERROR: {
    code: "UNK-000",
    severity: "ERROR",
    likelyCauses: ["خطای پیش‌بینی‌نشده"],
    suggestedFixes: ["بررسی stack و لاگ‌های نزدیک", "بازتولید با لاگ TRACE"],
    recoverable: true,
    requiresHuman: false,
  },
};

export interface BuildCardInput {
  errorClass: ErrorClass;
  runId: string;
  passId: string;
  component: string;
  message: string;
  state?: string;
  pageUrl?: string;
  action?: string;
  selector?: string;
  expectedSignals?: string[];
  observedSignals?: string[];
  reproductionSteps?: string[];
  relatedNetwork?: NetworkRecord[];
  artifactRefs?: string[];
  stack?: string;
}

export function buildErrorCard(input: BuildCardInput): ErrorCard {
  const k = KNOWLEDGE[input.errorClass];
  return {
    errorId: randomUUID(),
    errorCode: k.code,
    errorClass: input.errorClass,
    severity: k.severity,
    timestamp: new Date().toISOString(),
    runId: input.runId,
    passId: input.passId,
    component: input.component,
    ...(input.state ? { state: input.state } : {}),
    ...(input.pageUrl ? { pageUrl: input.pageUrl } : {}),
    ...(input.action ? { action: input.action } : {}),
    ...(input.selector ? { selector: input.selector } : {}),
    message: input.message,
    expectedSignals: input.expectedSignals ?? [],
    observedSignals: input.observedSignals ?? [],
    likelyCauses: k.likelyCauses,
    reproductionSteps:
      input.reproductionSteps ??
      [
        `اجرای ابزار روی ${input.pageUrl ?? "صفحه هدف"}`,
        `رسیدن به مرحله ${input.state ?? input.component}`,
        `اجرای اقدام ${input.action ?? "نامشخص"}`,
      ],
    suggestedFixes: k.suggestedFixes,
    relatedNetworkIds: (input.relatedNetwork ?? []).map((r) => r.id).slice(0, 20),
    artifactRefs: input.artifactRefs ?? [],
    recoverable: k.recoverable,
    requiresHuman: k.requiresHuman,
    ...(input.stack ? { stack: input.stack } : {}),
  };
}

export function classifyError(message: string): ErrorClass {
  const m = message.toLowerCase();
  if (m.includes("err_cert") || m.includes("certificate")) return "CERTIFICATE_ERROR";
  if (m.includes("err_tunnel") || m.includes("err_name") || m.includes("net::")) return "NAVIGATION_ERROR";
  if (m.includes("timeout") || m.includes("timed out")) return "TIMEOUT_ERROR";
  if (m.includes("target closed") || m.includes("cdp") || m.includes("session")) return "CDP_ERROR";
  if (m.includes("selector") || m.includes("locator")) return "SELECTOR_ERROR";
  return "UNKNOWN_ERROR";
}
