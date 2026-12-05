import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessRevealMotion, type RevealObservation } from '../src/core/reveal-motion-contract.js';

const once: RevealObservation = {
  firstStarts: 1, reentryStarts: 0, firstSettledUsable: true, reentrySettledUsable: true,
  retainedOnReentry: true, reducedMotionUsable: true, reducedMotionDecorativeStarts: 0, fallbackUsable: true,
};
test('once per mount passes with complete evidence', () => assert.equal(assessRevealMotion('once-per-mount', once).status, 'passed'));
test('intentional replay passes only under replay contract', () => {
  const replay = { ...once, reentryStarts: 1, retainedOnReentry: false };
  assert.equal(assessRevealMotion('repeat-on-entry', replay).status, 'passed');
  assert.equal(assessRevealMotion('once-per-mount', replay).status, 'failed');
});
test('none requires zero starts', () => {
  assert.equal(assessRevealMotion('none', { ...once, firstStarts: 0 }).status, 'passed');
  assert.equal(assessRevealMotion('none', once).status, 'failed');
});
test('missing and null evidence never pass', () => {
  assert.equal(assessRevealMotion('once-per-mount', {}).status, 'needs_interaction_test');
  assert.equal(assessRevealMotion('once-per-mount', { ...once, fallbackUsable: null }).status, 'needs_interaction_test');
});
test('failure takes priority over missing evidence', () => assert.equal(assessRevealMotion('once-per-mount', { reentryStarts: 1 }).status, 'failed'));
test('detects repeated starts on first entry', () => assert.equal(assessRevealMotion('once-per-mount', { ...once, firstStarts: 2 }).status, 'failed'));
test('detects hidden settled content', () => assert.equal(assessRevealMotion('once-per-mount', { ...once, reentrySettledUsable: false }).status, 'failed'));
test('detects loss of retained state', () => assert.equal(assessRevealMotion('once-per-mount', { ...once, retainedOnReentry: false }).status, 'failed'));
test('detects decorative reduced motion and blocked reduced mode', () => {
  assert.equal(assessRevealMotion('once-per-mount', { ...once, reducedMotionDecorativeStarts: 1 }).status, 'failed');
  assert.equal(assessRevealMotion('once-per-mount', { ...once, reducedMotionUsable: false }).status, 'failed');
});
test('detects inaccessible fallback', () => assert.equal(assessRevealMotion('once-per-mount', { ...once, fallbackUsable: false }).status, 'failed'));
test('rejects malformed counts and booleans', () => {
  for (const firstStarts of [-1, 0.5, NaN, Infinity]) assert.equal(assessRevealMotion('once-per-mount', { ...once, firstStarts }).status, 'failed');
  assert.equal(assessRevealMotion('once-per-mount', { ...once, fallbackUsable: 1 as unknown as boolean }).status, 'failed');
});
