/**
 * Serialized in-page function that builds a full inventory of interactive
 * elements (buttons, links, inputs, selects, tabs, menu items) with multiple
 * selector candidates, coordinates, visibility/enabled state, and the section
 * each element belongs to. Sensitive input values are never read.
 */
export const SNAPSHOT_FN = `
(() => {
  const SENSITIVE_HINT = /(otp|pass|pwd|pin|cvv|melli|national|mobile|phone|card|iban|sheba|account|amount)/i;
  const DESTRUCTIVE_HINT = /(delete|remove|حذف|خروج|logout|sign ?out|cancel|لغو)/i;
  const FINANCIAL_HINT = /(transfer|pay|انتقال|پرداخت|واریز|confirm|تایید|تأیید)/i;

  function cssEscape(v) {
    if (window.CSS && CSS.escape) return CSS.escape(v);
    return String(v).replace(/[^a-zA-Z0-9_-]/g, "\\\\$&");
  }

  function isVisible(el) {
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function accessibleName(el) {
    const aria = el.getAttribute("aria-label");
    if (aria) return aria.trim();
    const labelledby = el.getAttribute("aria-labelledby");
    if (labelledby) {
      const ref = document.getElementById(labelledby);
      if (ref) return (ref.textContent || "").trim();
    }
    if (el.id) {
      const lbl = document.querySelector('label[for="' + cssEscape(el.id) + '"]');
      if (lbl) return (lbl.textContent || "").trim();
    }
    const title = el.getAttribute("title");
    if (title) return title.trim();
    return (el.textContent || "").trim();
  }

  function rectOf(el) {
    const r = el.getBoundingClientRect();
    return {
      x: Math.round(r.x + window.scrollX),
      y: Math.round(r.y + window.scrollY),
      width: Math.round(r.width),
      height: Math.round(r.height),
    };
  }

  function cssPath(el) {
    const parts = [];
    let node = el;
    let depth = 0;
    while (node && node.nodeType === 1 && depth < 6) {
      let part = node.tagName.toLowerCase();
      if (node.id) { part += "#" + cssEscape(node.id); parts.unshift(part); break; }
      const parent = node.parentElement;
      if (parent) {
        const sameTag = Array.from(parent.children).filter((c) => c.tagName === node.tagName);
        if (sameTag.length > 1) part += ":nth-of-type(" + (sameTag.indexOf(node) + 1) + ")";
      }
      parts.unshift(part);
      node = node.parentElement;
      depth += 1;
    }
    return parts.join(" > ");
  }

  function uniqueCount(selector) {
    try { return document.querySelectorAll(selector).length; } catch (_) { return 0; }
  }

  function selectorsFor(el) {
    const out = [];
    const testId = el.getAttribute("data-testid") || el.getAttribute("data-test") || el.getAttribute("data-cy");
    if (testId) {
      const sel = "[data-testid='" + testId + "']";
      out.push({ strategy: "test-id", value: sel, unique: uniqueCount(sel) === 1, score: 100 });
    }
    const role = el.getAttribute("role") || implicitRole(el);
    const name = accessibleName(el);
    if (role && name) {
      out.push({ strategy: "role-name", value: "role=" + role + "[name=\\"" + name.slice(0, 60) + "\\"]", unique: false, score: 80 });
    }
    if (el.id) {
      const sel = "#" + cssEscape(el.id);
      out.push({ strategy: "id", value: sel, unique: uniqueCount(sel) === 1, score: 70 });
    }
    const nm = el.getAttribute("name");
    if (nm) {
      const sel = el.tagName.toLowerCase() + "[name='" + nm + "']";
      out.push({ strategy: "name", value: sel, unique: uniqueCount(sel) === 1, score: 60 });
    }
    const path = cssPath(el);
    if (path) out.push({ strategy: "css-path", value: path, unique: uniqueCount(path) === 1, score: 30 });
    return out;
  }

  function implicitRole(el) {
    const tag = el.tagName.toLowerCase();
    if (tag === "a" && el.hasAttribute("href")) return "link";
    if (tag === "button") return "button";
    if (tag === "select") return "combobox";
    if (tag === "input") {
      const t = (el.getAttribute("type") || "text").toLowerCase();
      if (t === "checkbox") return "checkbox";
      if (t === "radio") return "radio";
      if (t === "submit" || t === "button") return "button";
      return "textbox";
    }
    return "";
  }

  function fingerprint(el) {
    const role = el.getAttribute("role") || implicitRole(el);
    const name = accessibleName(el).slice(0, 40);
    return (role || el.tagName.toLowerCase()) + "|" + name;
  }

  function isSensitive(el) {
    const t = (el.getAttribute("type") || "").toLowerCase();
    if (t === "password" || t === "tel") return true;
    const ac = (el.getAttribute("autocomplete") || "").toLowerCase();
    if (/one-time-code|cc-number|cc-csc/.test(ac)) return true;
    const probe = [el.getAttribute("name"), el.id, el.getAttribute("aria-label")].filter(Boolean).join(" ");
    return SENSITIVE_HINT.test(probe);
  }

  function riskOf(el, name) {
    if (FINANCIAL_HINT.test(name)) return "financial";
    if (DESTRUCTIVE_HINT.test(name)) return "destructive";
    if (isSensitive(el)) return "sensitive";
    return "normal";
  }

  function sectionFor(el) {
    let node = el.closest("section, [role='region'], [role='dialog'], form, nav, main, aside, article");
    if (!node) return undefined;
    const heading = node.querySelector("h1,h2,h3,legend,[role='heading']");
    return {
      fingerprint: node.tagName.toLowerCase() + "|" + (node.getAttribute("role") || "") + "|" + (heading ? (heading.textContent || "").trim().slice(0, 40) : ""),
      tag: node.tagName.toLowerCase(),
      role: node.getAttribute("role") || "",
      heading: heading ? (heading.textContent || "").trim().slice(0, 80) : "",
      textPreview: (node.textContent || "").trim().replace(/\\s+/g, " ").slice(0, 120),
      rect: rectOf(node),
    };
  }

  const selector = "button, a[href], input, select, textarea, [role='button'], [role='link'], [role='tab'], [role='menuitem'], [onclick], [tabindex]";
  const nodes = Array.from(document.querySelectorAll(selector));
  const elements = [];
  const sectionMap = new Map();

  for (const el of nodes) {
    const name = accessibleName(el);
    const sensitive = isSensitive(el);
    const section = sectionFor(el);
    if (section) {
      const cur = sectionMap.get(section.fingerprint) || Object.assign({ interactiveCount: 0 }, section);
      cur.interactiveCount += 1;
      sectionMap.set(section.fingerprint, cur);
    }
    elements.push({
      fingerprint: fingerprint(el),
      pageUrl: location.href,
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute("role") || implicitRole(el),
      type: el.getAttribute("type") || undefined,
      text: sensitive ? "" : (el.textContent || "").trim().replace(/\\s+/g, " ").slice(0, 120),
      accessibleName: sensitive ? "" : name.slice(0, 120),
      label: sensitive ? "" : name.slice(0, 120),
      placeholder: sensitive ? "" : (el.getAttribute("placeholder") || ""),
      href: el.getAttribute("href") || undefined,
      visible: isVisible(el),
      enabled: !el.disabled && el.getAttribute("aria-disabled") !== "true",
      checked: (el.type === "checkbox" || el.type === "radio") ? el.checked : undefined,
      required: el.required || el.getAttribute("aria-required") === "true",
      rect: rectOf(el),
      section: section ? section.fingerprint : undefined,
      selectors: selectorsFor(el),
      risk: riskOf(el, name),
      attributes: {
        "data-testid": el.getAttribute("data-testid") || "",
        role: el.getAttribute("role") || "",
      },
    });
  }

  return {
    url: location.href,
    title: document.title,
    hash: location.hash,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    elements,
    sections: Array.from(sectionMap.values()),
  };
})()
`;
