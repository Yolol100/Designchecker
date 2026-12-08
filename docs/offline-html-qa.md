# Offline HTML QA — staged extension

This package extends Designchecker on a separate branch. Baseline inspected: `0823fe4865258bea1ccecaeff9bdd56dd12a5381`. The three existing test engines are reused via the repository's frozen npm lock. No dependencies, existing workflows, or default branch are modified.

## Public GitHub Actions

The added workflow runs on the standard free public-repository `ubuntu-24.04` runner when the named branch receives this patch. Its only accepted input is a bundled synthetic fixture. It has read-only contents permission, pinned actions, an 18-minute timeout, no credentials persisted, no secrets, no caches or uploaded artifacts. It reports counts only. The fixture tests menu interaction, keyboard dismissal/focus, hash navigation and a simulated form in three engines at two widths. This is **not a test of a client deliverable**.

Do not place HTML files, client selectors, private plans, source links, secrets, screenshots, traces or client results into Git history, public Actions runs, logs, issues or artifacts. A separate branch of a public repository is still public. The runner explicitly refuses private input in CI. No GitHub Pages, hosting or deployment is configured.

## Authorized private execution of the reusable code

Copy or check out the generic code in an authorized isolated runtime, with the existing locked dependencies installed. Use a network-isolated runtime with external egress prohibited. Do not circumvent any browser, account, device, administrator or sandbox restriction. The harness uses an offline Playwright context and one intercepted virtual document, not an internet server. The original HTML bytes and CSP are preserved. Routing, offline mode and WebSocket controls reduce network risk, but are not a replacement for OS/network isolation or a security audit.

Put the HTML, test plan and output directory outside the repository. Use only synthetic form data. Verify the expected SHA-256 against the approved source. Use absolute paths:

```sh
node scripts/offline-html-qa.mjs --input /private/review.html --sha256 APPROVED_SHA256 --plan /private/plan.json --output /private/report.json
```

The report must not exist yet. The runner validates bytes and scope, refuses writes inside the repo, and writes only a bounded private report. The entry URL is limited to the in-memory document's hash routes; arbitrary navigation and JavaScript evaluation are not plan operations. A blocked network request, WebSocket, error, popup, or download fails the scenario. No screenshots, target content, external URLs or raw error messages are exported. Output permissions use mode 0600 where supported; also protect the parent directory with the operating system's private ACL.

Plan schema example:

```json
{"schema":1,"engines":["chromium"],"viewports":[{"width":390,"height":844,"reducedMotion":"reduce"}],"scenarios":[{"id":"entry","hash":"#/","ready":"main","steps":[{"op":"visible","selector":"h1"},{"op":"no-overflow"}]}]}
```

Additional steps: `click`, `press` (approved key), `fill` (sample key `name`, `email`, `phone` or `message`), `scroll`, `hidden`, `attribute`, `text`, `focus`, and `hash`. All assertions must reflect real states and selectors of the exact approved source. The matrix is bounded to 240 scenarios. No automatic submission to a remote endpoint is allowed. Before accepting a deliverable, review actual output and separately verify native design reimport, visual fidelity, real-device and accessibility coverage where required. A failed or blocked run is never a PASS.

## Installation and rollback

The initial branch creation was denied (HTTP 403). After repository access was authorized, the candidate was installed on `offline-html-qa-20261208` at commit `c10ed33d7ab20ec2097c10135092370004d2d741`. The default branch remains unchanged. Do not merge until all applicable checks pass. To roll back, remove the candidate branch or revert its dedicated commit; no client files are involved. Unit tests and syntax can be run without browser dependencies:

```sh
node --check scripts/offline-html-qa.mjs
node --test scripts/offline-html-qa.test.mjs
```

## Current validation

- Node syntax check: PASS.
- Ten source and guard unit tests: PASS.
- Local synthetic Chromium 144.0.7559.96 browser attempt: 0/6 passed before readiness. A single diagnostic confirmed `BROWSER_POLICY_DENIED`; no bypass attempted. The runner now stops on this denial.
- GitHub installation: verified on the separate candidate branch. First [synthetic CI run](https://github.com/Yolol100/Designchecker/actions/runs/47965126036): 10/10 source/guard tests passed; all three engines installed; 12/18 browser scenarios passed. Overall runtime validation failed. A diagnostics-only follow-up at `e4d413194f688eeaace0b599355f123943ff9420` adds bounded per-scenario output; see [diagnostic run](https://github.com/Yolol100/Designchecker/actions/runs/47965500610) for its actual status.
- Actual client runtime and native design-file reimport: not tested by this package.

## Firefox compatibility candidate

The diagnostic run showed Chromium 6/6 and WebKit 6/6; Firefox 0/6 failed before the first interaction. The next candidate uses a fixed loopback virtual document for Firefox, fulfilled once in memory by the existing exact main-frame GET guard. No local server is started and no request is continued. Chromium and WebKit retain the original virtual origin. The context remains offline and checks `navigator.onLine`; all other requests and WebSockets remain denied. Two added guard tests cover fixed origins and route identity. The hypothesis is not accepted until the new run proves it. Actual private execution still requires independent authorized network isolation. See [Playwright issue #34402](https://github.com/microsoft/playwright/issues/34402) for related cross-engine offline behavior.

## Confirmed Firefox navigation failure and revised load order

[Run 47965925169](https://github.com/Yolol100/Designchecker/actions/runs/47965925169): 12/12 source/guard tests passed, Chromium and WebKit 6/6 each, Firefox 0/6. All six Firefox failures were `OFFLINE_NAVIGATION_REJECTED` at initial navigation, before any interaction or blocked request. The loopback-only change was insufficient. The revised Firefox candidate intercepts the initial main-frame request with a constant empty bootstrap (no user input) before offline emulation, enables offline emulation and verifies the browser's offline state, then loads exact round-trip-valid UTF-8 input using `page.setContent`. All other HTTP requests and WebSockets remain blocked throughout; no request is continued. The input is not loaded into Firefox until the offline state has been checked. The same original hash route is retained. Chromium and WebKit continue to use the previously tested direct fulfillment. Independent OS/network isolation remains mandatory for real private files; this is not a workaround for administrative browser restrictions. Three new guard tests cover bootstrap content, strict offline-before-input ordering, and fail-closed invalid offline state/UTF-8. Acceptance requires the actual next CI result.

## Verified synthetic CI acceptance

[Run 47966283941](https://github.com/Yolol100/Designchecker/actions/runs/47966283941) at commit `2ac770ab61773f4da718f86c76c9dfae2a732d4a` completed successfully: 15/15 source and guard tests; 18/18 synthetic browser scenarios (Chromium 6/6, Firefox 6/6, WebKit 6/6). All 18 scenario records report zero blocked HTTP requests, blocked WebSockets, page errors, unexpected popups and unexpected downloads. The Firefox bootstrap compatibility correction passes this bounded synthetic matrix. This is not acceptance of any client HTML, native design-file import or independent OS-level network isolation. No client input is allowed in public CI. The default branch is unchanged; the candidate remains on its separate branch.
