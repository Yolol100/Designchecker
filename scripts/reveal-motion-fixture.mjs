// Optional isolated browser regression, using the same compiled probe as the design runner.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { inspectScopedRevealMotion } from '../dist/src/core/reveal-motion-probe.js';
const viewport={width:390,height:844}, spec={selector:'#target',animationName:'reveal',observationMs:300};
function html(mode) {
  const extra=mode==='hidden-fallback'?'#target{opacity:0} #target.ready{opacity:1}':mode==='loop'?'#target.animate{animation-iteration-count:infinite}':mode==='leak'?'@media(prefers-reduced-motion:reduce){#target.animate{animation:reveal 75ms}}':'';
  return `<!doctype html><meta charset="utf-8"><style>body{margin:0}.space{height:1400px}#target{padding:20px;background:#eee}@keyframes reveal{from{transform:translateY(8px)}to{transform:none}}#target.animate{animation:reveal 75ms ease-out}@media(prefers-reduced-motion:reduce){#target.animate{animation:none}}${extra}</style><div class="space"></div><section id="target"><h2>Details</h2></section><div class="space"></div><script>const target=document.querySelector('#target');target.classList.add('ready');let entries=0;new IntersectionObserver(items=>{for(const item of items){if(item.isIntersecting){entries++;if(${JSON.stringify(mode)}!=='none'&&(${JSON.stringify(mode)}==='repeat-on-entry'||entries===1||(${JSON.stringify(mode)}==='third-replay'&&entries===3)))target.classList.add('animate');}else if(${JSON.stringify(mode)}==='repeat-on-entry'||${JSON.stringify(mode)}==='third-replay')target.classList.remove('animate');}},{threshold:.5}).observe(target);</script>`;
}
const browser=await chromium.launch({headless:true,...(process.env.REVEAL_FIXTURE_CHROMIUM?{executablePath:process.env.REVEAL_FIXTURE_CHROMIUM}:{})});
async function withFixture(mode, reducedMotion, scriptsDisabled, callback) {
  const context=await browser.newContext({viewport,reducedMotion,javaScriptEnabled:!scriptsDisabled,serviceWorkers:'block'});
  try{await context.route('**/*',route=>route.abort());const page=await context.newPage();await page.setContent(html(mode));return await callback(page)}finally{await context.close()}
}
try {
  for(const [actual,mode,expected] of [['once-per-mount','once-per-mount','passed'],['repeat-on-entry','repeat-on-entry','passed'],['none','none','passed'],['third-replay','once-per-mount','failed'],['loop','once-per-mount','failed'],['leak','once-per-mount','failed'],['hidden-fallback','once-per-mount','failed']]) {
    const {observations:{normal,reduced,fallback},verdict:result}=await inspectScopedRevealMotion(mode,spec,(options,run)=>withFixture(actual,options.reducedMotion,!options.javaScriptEnabled,run));
    assert.equal(result.status,expected,JSON.stringify({actual,normal,reduced,fallback,result}));
    console.log(JSON.stringify({actual,mode,result,normal,reduced,fallback}));
  }
  console.log('PASS 7/7 isolated Chromium fixtures; '+browser.version());
}finally{await browser.close()}
