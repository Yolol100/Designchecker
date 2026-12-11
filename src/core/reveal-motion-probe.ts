import type { Page } from 'playwright';
import type { RevealCycle, RevealRun, RevealObservation } from './reveal-motion-contract.js';
export interface RevealProbeSpec { selector: string; animationName: string; observationMs: number }
export function validateRevealProbeSpec(spec: RevealProbeSpec) {
  if (!spec.selector || spec.selector.length > 300 || !/^[A-Za-z_][A-Za-z0-9_-]{0,127}$/.test(spec.animationName) || !Number.isSafeInteger(spec.observationMs) || spec.observationMs < 250 || spec.observationMs > 5000) throw new TypeError('Invalid scoped reveal probe');
}
/** Caller owns an authorized, isolated guarded Page and a fresh load. No navigation, clicks or injected application changes. Main-document CSS keyframes only. */
export async function collectRevealRun(page: Page, spec: RevealProbeSpec): Promise<RevealRun | null> {
  validateRevealProbeSpec(spec);
  const viewport = page.viewportSize(); if (!viewport) return null;
  const handle = await page.evaluateHandle(({selector,animationName}) => {
    const targets = document.querySelectorAll(selector), target = targets.length === 1 ? targets[0] : null;
    if (!target) return null;
    const same = () => document.querySelectorAll(selector).length === 1 && document.querySelector(selector) === target && target.isConnected;
    const intersect = () => { const r = target.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
    const visible = () => same() && intersect() && target.checkVisibility({checkOpacity:true,checkVisibilityCSS:true});
    const active = () => target.getAnimations().some(a => a instanceof CSSAnimation && a.animationName === animationName && (a.playState === 'running' || a.playState === 'paused' || a.pending));
    const tally = {starts:0,iterations:0,cancels:0};
    const listener = (event: Event) => { const e = event as AnimationEvent; if (e.target !== target || e.animationName !== animationName || e.pseudoElement) return; if(e.type==='animationstart') tally.starts++; if(e.type==='animationiteration') tally.iterations++; if(e.type==='animationcancel') tally.cancels++; };
    for(const type of ['animationstart','animationiteration','animationcancel']) document.addEventListener(type,listener,true);
    return {same,intersect,visible,active,tally, target, dispose:()=>{for(const type of ['animationstart','animationiteration','animationcancel'])document.removeEventListener(type,listener,true)}};
  },spec);
  try {
    const initial = await handle.evaluate(h => h ? {outside:!h.intersect(),active:h.active(),same:h.same(),preference:matchMedia('(prefers-reduced-motion: reduce)').matches?'reduce' as const:'no-preference' as const} : null);
    if (!initial || !initial.outside || initial.active || !initial.same) return null;
    await page.waitForTimeout(spec.observationMs);
    const baseline = await handle.evaluate(h=>h?{starts:h.tally.starts,active:h.active(),outside:!h.intersect(),same:h.same()}:null);
    if (!baseline || baseline.active || !baseline.outside || !baseline.same) return null;
    const cycles: RevealCycle[] = [];
    for(let i=0;i<3;i++) {
      // Move to the verified initial offscreen location; no artificial scroll events.
      if(i>0) { await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'})); await page.waitForTimeout(spec.observationMs); }
      const before = await handle.evaluate(h=>h?{outside:!h.intersect(),same:h.same(),...h.tally}:null);
      if(!before || !before.outside || !before.same) return null;
      await handle.evaluate(h=>h?.target.scrollIntoView({block:'center',behavior:'instant'}));
      const entry = await handle.evaluate(async h=>{if(!h)return null;await new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));return {entry:h.intersect(),visible:h.visible(),same:h.same()}});
      if(!entry || !entry.entry || !entry.same) return null;
      await page.waitForTimeout(spec.observationMs);
      const after = await handle.evaluate(h=>h?{same:h.same(),visible:h.visible(),active:h.active(),...h.tally}:null);
      if(!after) return null;
      cycles.push({outsideVerified:true,entryVerified:true,sameTarget:after.same,windowComplete:true,starts:after.starts-before.starts,iterations:after.iterations-before.iterations,cancels:after.cancels-before.cancels,settledVisible:after.visible,visibleAtEntry:entry.visible,activeAtEnd:after.active});
      // Starts while offscreen or between samples must not disappear from the evidence.
      const total=cycles.reduce((n,c)=>n+c.starts,baseline.starts);
      if(after.starts!==total) return null;
    }
    return {viewport,preference:initial.preference,observationMs:spec.observationMs,initialStarts:baseline.starts,cycles};
  } finally { await handle.evaluate(h=>h?.dispose()).catch(()=>undefined); await handle.dispose(); }
}
/** No-JS evidence must come from a context created with javaScriptEnabled:false by the caller. */
export async function collectRevealFallback(page: Page, spec: RevealProbeSpec, scriptsDisabled: boolean): Promise<RevealObservation['fallback'] | null> {
  validateRevealProbeSpec(spec); const viewport=page.viewportSize(); if(!viewport || scriptsDisabled!==true) return null;
  const result=await page.evaluate(selector=>{const rows=document.querySelectorAll(selector);if(rows.length!==1)return null;const el=rows.item(0);if(!el)return null;el.scrollIntoView({block:'center',behavior:'instant'});const r=el.getBoundingClientRect();return {entryVerified:r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth,visible:el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})};},spec.selector);
  return result?{viewport,scriptsDisabled,...result}:null;
}

export type ScopedRevealPages = <T>(options: {reducedMotion:'reduce'|'no-preference';javaScriptEnabled:boolean}, run:(page:Page)=>Promise<T>)=>Promise<T>;
/** The runner must create a fresh, isolated guarded context for each request with the declared options and equal viewport. */
export async function inspectScopedRevealMotion(mode: import('./reveal-motion-contract.js').RevealMode, spec: RevealProbeSpec, withFreshPage: ScopedRevealPages) {
  validateRevealProbeSpec(spec);
  const {assessRevealMotion}=await import('./reveal-motion-contract.js');
  if(!['once-per-mount','repeat-on-entry','none'].includes(mode)) throw new TypeError('Invalid reveal mode');
  const normal=await withFreshPage({reducedMotion:'no-preference',javaScriptEnabled:true},p=>collectRevealRun(p,spec));
  const reduced=await withFreshPage({reducedMotion:'reduce',javaScriptEnabled:true},p=>collectRevealRun(p,spec));
  const fallback=await withFreshPage({reducedMotion:'reduce',javaScriptEnabled:false},p=>collectRevealFallback(p,spec,true));
  const observations={normal,reduced,fallback};
  return {observations,verdict:assessRevealMotion(mode,observations)};
}
