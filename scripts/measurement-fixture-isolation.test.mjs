import test from 'node:test';
import assert from 'node:assert/strict';
import { createMeasurementFixtureContext } from './measurement-fixture-isolation.mjs';

function fakeBrowser({ failSocket = false } = {}) {
  const calls = [];
  const context = {
    async route(pattern, handler) { calls.push(['route', pattern]); this.http = handler; },
    async routeWebSocket(pattern, handler) {
      calls.push(['socket', pattern]);
      if (failSocket) throw new Error('socket setup failed');
      this.socket = handler;
    },
    async close() { calls.push(['close']); }
  };
  return { calls, context, async newContext(options) { calls.push(['context', options]); return context; } };
}

const url = 'https://measurement.test/fixture';
const fixtures = { [url]: '<p>synthetic fixture</p>' };

function fakeRequest(url, method) {
  const calls = [];
  return { calls, request: () => ({ url: () => url, method: () => method }),
    async abort(reason) { calls.push(['abort', reason]); },
    async fulfill(response) { calls.push(['fulfill', response]); } };
}

test('context-wide handlers are ready with service workers blocked', async () => {
  const browser = fakeBrowser();
  const result = await createMeasurementFixtureContext(browser, fixtures);
  assert.equal(result.context, browser.context);
  assert.deepEqual(browser.calls, [['context', { serviceWorkers: 'block' }], ['route', '**/*'], ['socket', '**/*']]);
  const request = fakeRequest(url, 'GET');
  await browser.context.http(request);
  assert.deepEqual(request.calls, [['fulfill', { status: 200, contentType: 'text/html; charset=utf-8', body: fixtures[url] }]]);
  assert.deepEqual(result.evidence(), { fulfilled: 1, blocked: 0, socketsBlocked: 0 });
});

test('unexpected URLs and methods never continue or fetch', async () => {
  const browser = fakeBrowser();
  const result = await createMeasurementFixtureContext(browser, fixtures);
  for (const [target, method] of [[url, 'POST'], [url, 'HEAD'], [url + '?event=lead', 'GET'], ['https://collector.test/collect', 'GET'], ['https://measurement.test/popup', 'GET']]) {
    const request = fakeRequest(target, method);
    await browser.context.http(request);
    assert.deepEqual(request.calls, [['abort', 'blockedbyclient']]);
  }
  let closed = false;
  await browser.context.socket({ async close() { closed = true; } });
  assert.equal(closed, true);
  assert.deepEqual(result.evidence(), { fulfilled: 0, blocked: 5, socketsBlocked: 1 });
});

test('invalid fixtures and incomplete route setup fail closed', async () => {
  for (const invalid of [{}, {'https://collector.test/': 'x'}, {'https://measurement.test/?x=1': 'x'}, {'https://measurement.test/#fragment': 'x'}, {[url]: {status: 302}}]) {
    const browser = fakeBrowser();
    await assert.rejects(createMeasurementFixtureContext(browser, invalid));
    assert.deepEqual(browser.calls, []);
  }
  const browser = fakeBrowser({ failSocket: true });
  await assert.rejects(createMeasurementFixtureContext(browser, fixtures), /socket setup failed/);
  assert.deepEqual(browser.calls.at(-1), ['close']);
});
