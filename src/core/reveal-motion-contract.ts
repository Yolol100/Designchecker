/** Bounded, opt-in acceptance for one declared decorative CSS keyframe reveal. */
import type { ContractVerdict } from './component-contract.js';
export type RevealMode = 'once-per-mount' | 'repeat-on-entry' | 'none';
export interface RevealCycle {
  outsideVerified: boolean; entryVerified: boolean; sameTarget: boolean;
  windowComplete: boolean; starts: number; iterations: number; cancels: number;
  settledVisible: boolean; visibleAtEntry: boolean; activeAtEnd: boolean;
}
export interface RevealRun {
  viewport: { width: number; height: number }; preference: 'reduce' | 'no-preference';
  observationMs: number; initialStarts: number; cycles: RevealCycle[];
}
export interface RevealObservation {
  normal: RevealRun; reduced: RevealRun;
  fallback: { viewport: RevealRun['viewport']; scriptsDisabled: boolean; entryVerified: boolean; visible: boolean };
}
const object = (x: unknown): x is Record<string, unknown> =>
  x !== null && typeof x === 'object' && !Array.isArray(x) && [Object.prototype, null].includes(Object.getPrototypeOf(x));
const own = (x: Record<string, unknown>, k: string) => Object.hasOwn(x, k) ? x[k] : undefined;
const count = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
export function assessRevealMotion(mode: RevealMode, input: unknown): ContractVerdict {
  if (!['once-per-mount', 'repeat-on-entry', 'none'].includes(mode)) throw new TypeError('Invalid reveal mode');
  const failures: string[] = []; let missing = false;
  const read = (o: unknown, key: string) => object(o) ? own(o, key) : undefined;
  function check(value: unknown, expected: boolean | number | string, path: string, prerequisite = false) {
    if (value === undefined || value === null) { missing = true; return; }
    if (typeof value !== typeof expected || (typeof expected === 'number' && !count(value))) { failures.push(path + ': invalid observation'); return; }
    if (value !== expected) { if (prerequisite) missing = true; else failures.push(path + ': unexpected observation'); }
  }
  function viewport(o: unknown, path: string): string | undefined {
    const w = read(o, 'width'), h = read(o, 'height');
    if (w === undefined || h === undefined) { missing = true; return; }
    if (!count(w) || !count(h) || w < 1 || h < 1) { failures.push(path + ': invalid viewport'); return; }
    return `${w}x${h}`;
  }
  if (input !== null && input !== undefined && !object(input)) failures.push('invalid observation object');
  const sizes: string[] = [], windows: number[] = [];
  for (const [key, preference] of [['normal', 'no-preference'], ['reduced', 'reduce']] as const) {
    const run = read(input, key), v = viewport(read(run, 'viewport'), key);
    if (v) sizes.push(v);
    check(read(run, 'preference'), preference, key + '.preference', true);
    check(read(run, 'initialStarts'), 0, key + '.initialStarts');
    const ms = read(run, 'observationMs');
    if (ms === undefined || ms === null) missing = true;
    else if (!count(ms) || ms < 250 || ms > 5000) failures.push(key + ': invalid observation window');
    else windows.push(ms);
    const cycles = read(run, 'cycles');
    if (!Array.isArray(cycles)) { missing = true; continue; }
    if (cycles.length !== 3) { missing = true; if (cycles.length > 3) failures.push(key + ': unexpected cycle count'); }
    for (let i = 0; i < Math.min(3, cycles.length); i++) {
      const c = cycles[i], path = `${key}.cycles[${i}]`;
      const prerequisites = ['outsideVerified','entryVerified','sameTarget','windowComplete'];
      for (const k of prerequisites) check(read(c,k),true,path+'.'+k,true);
      if (read(run,'preference') !== preference || prerequisites.some(k=>read(c,k)!==true)) continue;
      const starts = key === 'reduced' || mode === 'none' || (mode === 'once-per-mount' && i > 0) ? 0 : 1;
      check(read(c,'starts'),starts,path+'.starts');
      check(read(c,'iterations'),0,path+'.iterations');
      check(read(c,'cancels'),0,path+'.cancels');
      check(read(c,'activeAtEnd'),false,path+'.activeAtEnd');
      check(read(c,'settledVisible'),true,path+'.settledVisible');
      if (starts === 0) check(read(c,'visibleAtEntry'),true,path+'.visibleAtEntry');
    }
  }
  const f = read(input,'fallback'), v = viewport(read(f,'viewport'),'fallback'); if (v) sizes.push(v);
  check(read(f,'scriptsDisabled'),true,'fallback.scriptsDisabled',true);
  check(read(f,'entryVerified'),true,'fallback.entryVerified',true);
  if (read(f,'scriptsDisabled')===true && read(f,'entryVerified')===true) check(read(f,'visible'),true,'fallback.visible');
  if (new Set(sizes).size > 1 || new Set(windows).size > 1) missing = true;
  return {status: failures.length ? 'failed' : missing ? 'needs_interaction_test' : 'passed', failures};
}
