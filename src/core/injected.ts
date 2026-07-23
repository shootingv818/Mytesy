/**
 * Script injected into every page/frame before scripts run. It records UI
 * interactions and SPA route changes into a global buffer that the Node side
 * drains. It never records values of sensitive inputs; only structural metadata.
 */
export const INIT_SCRIPT = `
(() => {
  if (window.__mytesyInstalled) return;
  window.__mytesyInstalled = true;
  window.__mytesyEvents = [];

  const SENSITIVE_TYPES = new Set(["password", "tel"]);
  const SENSITIVE_HINT = /(otp|pass|pwd|pin|cvv|melli|national|mobile|phone|card|iban|sheba|account|amount)/i;

  function isSensitive(el) {
    if (!el || el.nodeType !== 1) return false;
    const type = (el.getAttribute && el.getAttribute("type")) || "";
    if (SENSITIVE_TYPES.has(type.toLowerCase())) return true;
    const ac = (el.getAttribute && el.getAttribute("autocomplete")) || "";
    if (/one-time-code|cc-number|cc-csc/i.test(ac)) return true;
    const probe = [
      el.getAttribute && el.getAttribute("name"),
      el.getAttribute && el.getAttribute("id"),
      el.getAttribute && el.getAttribute("aria-label"),
    ].filter(Boolean).join(" ");
    return SENSITIVE_HINT.test(probe);
  }

  function rectOf(el) {
    try {
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
    } catch { return undefined; }
  }

  function describe(el) {
    if (!el || el.nodeType !== 1) return {};
    const sensitive = isSensitive(el);
    return {
      tag: el.tagName ? el.tagName.toLowerCase() : undefined,
      role: el.getAttribute ? (el.getAttribute("role") || undefined) : undefined,
      inputType: el.getAttribute ? (el.getAttribute("type") || undefined) : undefined,
      name: el.getAttribute ? (el.getAttribute("name") || undefined) : undefined,
      elementId: el.id || undefined,
      ariaLabel: el.getAttribute ? (el.getAttribute("aria-label") || undefined) : undefined,
      href: el.getAttribute ? (el.getAttribute("href") || undefined) : undefined,
      text: sensitive ? undefined : (el.textContent || "").trim().slice(0, 120),
      selectorHint: el.getAttribute && el.getAttribute("data-testid")
        ? "[data-testid='" + el.getAttribute("data-testid") + "']"
        : undefined,
      rect: rectOf(el),
      sensitive,
    };
  }

  function push(type, el, overrides) {
    try {
      const base = describe(el);
      window.__mytesyEvents.push(Object.assign({
        type,
        timestamp: new Date().toISOString(),
        pageUrl: location.href,
      }, base, overrides || {}));
      if (window.__mytesyEvents.length > 5000) window.__mytesyEvents.shift();
    } catch (_) {}
  }

  document.addEventListener("click", (e) => push("click", e.target), true);
  document.addEventListener("submit", (e) => push("submit", e.target), true);
  document.addEventListener("change", (e) => push("change", e.target), true);
  window.addEventListener("hashchange", () => push("hashchange", null, { hash: location.hash }), true);
  window.addEventListener("popstate", () => push("popstate", null, { hash: location.hash }), true);

  const wrap = (fn) => function () {
    const res = fn.apply(this, arguments);
    push("popstate", null, { hash: location.hash });
    return res;
  };
  try {
    history.pushState = wrap(history.pushState);
    history.replaceState = wrap(history.replaceState);
  } catch (_) {}
})();
`;
