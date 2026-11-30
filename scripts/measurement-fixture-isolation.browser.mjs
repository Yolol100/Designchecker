import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';
import { chromium } from 'playwright';
import { createMeasurementFixtureContext } from './measurement-fixture-isolation.mjs';

const browser = await chromium.launch({ headless: true });
try {
  const base = 'https://measurement.test';
  const url = base + '/fixture';
  const { context, evidence } = await createMeasurementFixtureContext(browser, {
    [url]: '<!doctype html><title>Measurement fixture</title><button id="popup" onclick="window.open(\'/popup\')">Open</button>'
  });
  const page = await context.newPage();
  await page.goto(url, { timeout: 10000 });
  assert.equal(await page.title(), 'Measurement fixture');
  const blocked = evidence().blocked;
  const outcomes = await page.evaluate(async () => {
    const attempt = async (url, method) => {
      try { await fetch(url, { method }); return 'resolved'; } catch { return 'blocked'; }
    };
    return [await attempt('/collect?event=synthetic', 'GET'), await attempt('/fixture', 'POST')];
  });
  assert.deepEqual(outcomes, ['blocked', 'blocked']);
  assert.ok(evidence().blocked >= blocked + 2);
  const beforePopup = evidence().blocked;
  const [popup] = await Promise.all([
    context.waitForEvent('page', { timeout: 10000 }),
    context.waitForEvent('requestfailed', { predicate: request => request.url() === base + '/popup', timeout: 10000 }),
    page.locator('#popup').click()
  ]);
  assert.ok(evidence().blocked > beforePopup);
  await popup.close();
  await page.evaluate(() => new Promise((resolve, reject) => {
    const socket = new WebSocket('wss://measurement.test/socket');
    const timeout = setTimeout(() => reject(new Error('Synthetic WebSocket did not close')), 5000);
    socket.onclose = () => { clearTimeout(timeout); resolve(); };
    socket.onerror = () => {};
  }));
  // Browser close notification and route.close completion are asynchronous.
  // Require both, with a bounded wait; a missing route callback still fails.
  const deadline = performance.now() + 5000;
  while (evidence().socketsBlocked === 0 && performance.now() < deadline) {
    await delay(25);
  }
  assert.equal(evidence().socketsBlocked, 1, 'WebSocket route close was not recorded');
  assert.equal(context.serviceWorkers().length, 0);
  await context.close();
  console.log('PASS: isolated synthetic browser fixture; not live conversion evidence');
} finally {
  await browser.close();
}
