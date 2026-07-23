# Mytesy — Deep Web Capture Toolkit

Authorized, privacy-preserving multi-pass capture toolkit for building UI
automation against **web apps you own or are explicitly authorized to test**.

It drives a real Chrome browser with Playwright + Chrome DevTools Protocol and
produces a structured map of a target web app:

- Full interactive **element inventory** (buttons, links, inputs, tabs, menu
  items) with multiple **selector candidates**, on-page **coordinates**,
  visibility/enabled state, and risk classification.
- **Section map** of each page (regions, dialogs, forms, nav).
- **API map**: observed XHR/Fetch endpoints with path templates, methods,
  statuses and **response schemas** (shape only, values redacted).
- **Route/hash map** for SPA/PWA navigation, plus bundle-extracted route and
  endpoint literals.
- **Interaction ↔ network correlation** so you can see which control triggers
  which endpoint.
- Structured **JSONL logs** and detailed **error cards** for debugging.
- **Multi-pass** capture with a diff report to reveal flaky/unstable structure.

## Safety and scope

This tool is for authorized capture only. It deliberately does **not**:

- bypass CAPTCHA, OTP, anti-bot, or TLS controls;
- read or store passwords, OTPs, cookies, tokens, or full card/account numbers;
- reconstruct request signing/auth secrets to forge or replay requests;
- perform financial actions.

Sensitive input values are never read. Headers, URLs, JSON bodies, DOM and
screenshots are redacted before being written. You must pass `--consent` to
confirm authorization. Raw sensitive artifacts are never persisted; see
`.gitignore`.

## Install

```bash
npm install
npx playwright install chrome
```

## Usage

```bash
# Short capture (headed real Chrome), 3 passes, into ./capture-output
npm run capture -- --url https://example.com --consent --passes 3

# Longer interactive session: log in manually in the opened browser,
# the tool snapshots periodically for the given duration (seconds)
npm run capture -- --url https://example.com --consent --duration 180 --interval 8000
```

During an interactive run you perform login / OTP / CAPTCHA yourself in the
opened browser; the tool only observes and snapshots.

### Key options

| Option | Description | Default |
| --- | --- | --- |
| `--url` | Target URL (https, or localhost) | required |
| `--consent` | Confirm you are authorized | off |
| `--passes` | Number of capture passes | 3 |
| `--duration` | Interactive seconds per pass (0 = short) | 0 |
| `--interval` | Snapshot interval (ms) | 10000 |
| `--allow` | Extra allowlisted hosts | target host |
| `--headless` | Headless mode (not recommended for login) | off |
| `--no-screenshots` / `--no-dom` | Disable those artifacts | on |
| `--log-level` | TRACE..ERROR | INFO |

## Output layout

```
capture-output/
  manifest.json
  logs/run.jsonl
  errors/error-cards.jsonl
  api/api-map.json
  routes/route-map.json
  elements/elements-inventory.json
  elements/element-stability.json
  diff/capture-diff-report.json
  reports/capture-summary.md
  reports/error-summary.md
  passes/pass-01/
    pass-summary.json
    network.json
    routes.json
    interactions.json
    interaction-network-correlation.json
    environment.json
    service-worker.json
    console.jsonl
    snapshots/*.json
    screenshots/*.png
    dom/*.html
    accessibility/*.json
```

## Development

```bash
npm run check   # type-check
npm run build   # compile to dist/
```
