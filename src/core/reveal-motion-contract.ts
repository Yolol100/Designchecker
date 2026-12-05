/** Opt-in oracle for a decorative in-view reveal. No browser actions or network writes. */
import type { ContractVerdict } from './component-contract.js';

export type RevealMode = 'once-per-mount' | 'repeat-on-entry' | 'none';
export type RevealObservation = {
  firstStarts: number | null;
  reentryStarts: number | null; // Additional starts, after a verified exit and reentry.
  firstSettledUsable: boolean | null;
  reentrySettledUsable: boolean | null;
  retainedOnReentry: boolean | null;
  reducedMotionUsable: boolean | null;
  reducedMotionDecorativeStarts: number | null;
  fallbackUsable: boolean | null;
};
export function assessRevealMotion(mode: RevealMode, observation: Partial<RevealObservation>): ContractVerdict {
  if (!['once-per-mount', 'repeat-on-entry', 'none'].includes(mode)) throw new TypeError('Invalid reveal mode');
  const failures: string[] = [];
  let missing = false;
  function expect(key: keyof RevealObservation, expected: number | boolean): void {
    const actual = observation[key];
    if (actual === null || actual === undefined) { missing = true; return; }
    if (typeof actual !== typeof expected || (typeof actual === 'number' && (!Number.isSafeInteger(actual) || actual < 0))) {
      failures.push(`${key}: invalid observation`); return;
    }
    if (actual !== expected) failures.push(`${key}: expected ${expected}, observed ${actual}`);
  }
  expect('firstStarts', mode === 'none' ? 0 : 1);
  expect('reentryStarts', mode === 'repeat-on-entry' ? 1 : 0);
  expect('firstSettledUsable', true);
  expect('reentrySettledUsable', true);
  if (mode !== 'repeat-on-entry') expect('retainedOnReentry', true);
  expect('reducedMotionUsable', true);
  expect('reducedMotionDecorativeStarts', 0);
  expect('fallbackUsable', true);
  return { status: failures.length ? 'failed' : missing ? 'needs_interaction_test' : 'passed', failures };
}
