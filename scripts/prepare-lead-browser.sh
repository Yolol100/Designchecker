#!/usr/bin/env bash
# Existing locked headless runtime; no browser cache, external targets or secrets.
set -euo pipefail
start=$SECONDS
pw=./node_modules/.bin/playwright
if "$pw" install-deps --dry-run chromium > /dev/null 2>&1; then
    mode=existing_dependencies
    "$pw" install --only-shell chromium
else
    mode=required_dependencies
    "$pw" install --with-deps --only-shell chromium
fi
printf 'BROWSER_PREP mode=%s elapsed_seconds=%d\n' "$mode" "$((SECONDS-start))"
# Fail closed on a real startup/layout failure. No external URL, network or credentials.
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch({headless:true,
  args:['--disable-quic','--force-webrtc-ip-handling-policy=disable_non_proxied_udp']});
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({viewport:{width,height:800},
      reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:false});
    try {
      await context.route('**/*', route => route.abort());
      await context.routeWebSocket('**/*', route => route.close());
      const page = await context.newPage();
      await page.setContent('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><h1>Fixture</h1><button>Contact</button>');
      assert.equal(await page.locator('h1').textContent(),'Fixture');
      assert.equal(await page.evaluate(() => document.documentElement.clientWidth),width);
      assert.equal(await page.locator('button').isVisible(),true);
    } finally { await context.close(); }
  }
  console.log('BROWSER_PREP_FIXTURE=PASS viewports=2 external_requests=0');
} finally { await browser.close(); }
JS
