import { withPage } from '../core/browser.js';
import { evidence } from '../core/evidence.js';
import { inspectScopedRevealMotion, type RevealProbeSpec } from '../core/reveal-motion-probe.js';
import type { RevealMode } from '../core/reveal-motion-contract.js';
/** Explicit programmatic opt-in. Do not use against unapproved targets or infer an animation contract from CSS alone. */
export async function inspectRevealMotion(target: string, mode: RevealMode, spec: RevealProbeSpec, viewport={width:1440,height:1000}) {
  if(![viewport.width,viewport.height].every(v=>Number.isSafeInteger(v)&&v>=320&&v<=2560)) throw new TypeError('Invalid reveal viewport');
  const result=await inspectScopedRevealMotion(mode,spec,(options,run)=>withPage(target,{...viewport,...options,blockServiceWorkers:true},run));
  return evidence({owner:'design',tool:'design_reveal_motion',target,status:result.verdict.status==='needs_interaction_test'?'partial':'ok',data:{mode,spec,viewport,...result},limits:[
    'Bounded samples of one explicitly declared main-document CSS keyframe reveal only; not a general animation, interaction, accessibility or conversion audit.',
    'The existing public URL/read-only network guard applies; authorization and target-side GET behavior remain caller responsibilities.',
    'No proof of uninterrupted visibility between samples, future delayed animation, keyboard/touch, remount, script-based motion, real-device behavior or field performance.'
  ]});
}
