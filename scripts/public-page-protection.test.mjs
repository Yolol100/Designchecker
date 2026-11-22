import test from 'node:test';
import assert from 'node:assert/strict';
import { isProtectionInterstitial, classifyReadOnlyObservation } from './public-page-protection.mjs';

test('anti-bot challenge titles are never classified as audited website content', () => {
  for (const title of ['One moment, please...', 'Just a moment...', 'Checking your browser...', 'Verify you are human', 'Attention Required! | Cloudflare']) {
    assert.equal(isProtectionInterstitial(title), true, title);
    assert.equal(classifyReadOnlyObservation({ httpStatus: 200, title, blockedWrites: 0 }), 'challenge', title);
  }
});

test('ordinary business pages remain eligible for read-only observation', () => {
  assert.equal(isProtectionInterstitial('Camping De Ikeleane'), false);
  assert.equal(classifyReadOnlyObservation({ httpStatus: 200, title: 'Camping De Ikeleane', blockedWrites: 0 }), 'observed');
});

test('blocked browser write attempts fail the acceptance gate', () => {
  assert.equal(classifyReadOnlyObservation({ httpStatus: 200, title: 'Home', blockedWrites: 1 }), 'blocked_write_requests');
  assert.equal(classifyReadOnlyObservation({ httpStatus: 200, title: 'Home', blockedWrites: 7 }), 'blocked_write_requests');
});

test('HTTP failures and missing request counters never produce PASS', () => {
  for (const httpStatus of [null, 0, 403, 429, 500]) {
    assert.equal(classifyReadOnlyObservation({ httpStatus, title: 'Home', blockedWrites: 0 }), 'http_error');
  }
  assert.equal(classifyReadOnlyObservation({ httpStatus: 200, title: 'Home' }), 'blocked_write_requests');
  assert.equal(classifyReadOnlyObservation({ httpStatus: 200, title: 'Home', blockedWrites: -1 }), 'blocked_write_requests');
});
