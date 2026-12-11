// Trusted synthetic fixtures only. Not a sandbox or a live-site QA route.
export async function createMeasurementFixtureContext(browser, fixtures) {
  const responses = new Map();
  for (const [url, body] of Object.entries(fixtures)) {
    const parsed = new URL(url);
    if (parsed.origin !== 'https://measurement.test' || parsed.href !== url ||
        parsed.username || parsed.password || parsed.hash || parsed.search || typeof body !== 'string') {
      throw new Error('Only exact synthetic measurement.test fixture URLs are allowed');
    }
    responses.set(url, body);
  }
  if (!responses.size) throw new Error('At least one fixture is required');
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const evidence = { fulfilled: 0, blocked: 0, socketsBlocked: 0 };
  try {
    // Install before creating any page. Never forward requests or redirects.
    await context.route('**/*', async route => {
      const request = route.request();
      if (request.method() !== 'GET' || !responses.has(request.url())) {
        evidence.blocked++;
        await route.abort('blockedbyclient');
        return;
      }
      await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: responses.get(request.url()) });
      evidence.fulfilled++;
    });
    await context.routeWebSocket('**/*', async ws => {
      await ws.close();
      evidence.socketsBlocked++;
    });
    return { context, evidence: () => ({ ...evidence }) };
  } catch (error) {
    await context.close();
    throw error;
  }
}
