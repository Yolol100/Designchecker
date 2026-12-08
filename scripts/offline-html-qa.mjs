import { createHash } from 'node:crypto';
import { readFile, realpath, open, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// This origin is fulfilled from memory. It must never be contacted over the network.
const ORIGIN = 'https://offline-prototype.invalid';
// Firefox rejects offline HTTP navigation even when the response is intercepted.
// Bootstrap a constant empty document before switching offline and loading input.
// This virtual address is fulfilled in memory; no server or external request.
const FIREFOX_ORIGIN = 'http://127.0.0.1:43191';
export function documentForEngine(engine) {
  gate(ENGINES.has(engine),'INVALID_ENGINE');
  const origin=engine==='firefox'?FIREFOX_ORIGIN:ORIGIN;
  return {origin,document:`${origin}/index.html`};
}
export function isInitialDocumentRequest(req, mainFrame, served, document) {
  try{return served===0&&req.method()==='GET'&&req.url()===document&&req.isNavigationRequest()&&req.frame()===mainFrame;}catch{return false;}
}
export const FIREFOX_BOOTSTRAP = '<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="data:,"></head><body></body></html>';
export async function populateOfflineDocument(context,page,html) {
  // No caller-supplied HTML may enter Firefox before the offline gate.
  await context.setOffline(true);
  gate(await page.evaluate(()=>navigator.onLine===false),'OFFLINE_STATE_NOT_ACTIVE');
  const source=html.toString('utf8');
  gate(Buffer.from(source,'utf8').equals(html),'INVALID_UTF8_INPUT');
  await page.setContent(source,{waitUntil:'domcontentloaded',timeout:8000});
}
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAX_BYTES = 32 * 1024 * 1024;
const SAMPLES = Object.freeze({ name: 'QA Sample', email: 'qa@example.invalid', phone: '2025550100', message: 'Synthetic acceptance test. No real submission.' });
const ENGINES = new Set(['chromium', 'firefox', 'webkit']);
const KEYS = new Set(['Tab', 'Shift+Tab', 'Escape', 'Enter', 'Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageDown', 'PageUp']);
const OPS = new Set(['visible', 'hidden', 'click', 'press', 'fill', 'attribute', 'text', 'focus', 'hash', 'no-overflow', 'scroll']);
const SELECTOR_OPS = new Set(['visible', 'hidden', 'click', 'press', 'fill', 'attribute', 'text', 'focus', 'scroll']);
const ATTRIBUTES = new Set(['aria-expanded', 'aria-current', 'aria-selected', 'aria-pressed', 'aria-hidden', 'aria-invalid', 'data-slide', 'data-state', 'disabled', 'open', 'value']);
const validHash = s => typeof s === 'string' && /^#[A-Za-z0-9/_.~-]{0,200}$/.test(s);
const string = (v, max = 500) => typeof v === 'string' && v.length > 0 && v.length <= max && !/[\u0000-\u001f]/.test(v);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const within = (root, target) => {const r = path.relative(root, target); return r === '' || (!r.startsWith(`..${path.sep}`) && r !== '..' && !path.isAbsolute(r));};
function gate(condition, code) { if (!condition) throw new Error(code); }
export function privateModeAllowed(env) {return !['CI', 'GITHUB_ACTIONS', 'GITHUB_WORKSPACE', 'BUILD_BUILDID', 'GITLAB_CI'].some(k => Boolean(env[k]));}
export function verifyDigest(bytes, expected) {gate(/^[a-f0-9]{64}$/.test(expected ?? ''), 'INVALID_SHA256');gate(sha256(bytes) === expected, 'INPUT_SHA256_MISMATCH');return expected;}
export function validatePlan(p) {
  gate(p && typeof p === 'object' && p.schema === 1, 'INVALID_SCHEMA');
  gate(Array.isArray(p.engines) && p.engines.length >= 1 && p.engines.length <= 3 && p.engines.every(x=>ENGINES.has(x)) && new Set(p.engines).size===p.engines.length,'INVALID_ENGINES');
  gate(Array.isArray(p.viewports) && p.viewports.length>=1 && p.viewports.length<=12,'INVALID_VIEWPORTS');
  for(const v of p.viewports) gate(Number.isInteger(v.width)&&v.width>=320&&v.width<=2560&&Number.isInteger(v.height)&&v.height>=400&&v.height<=1600&&['reduce','no-preference'].includes(v.reducedMotion),'INVALID_VIEWPORT');
  gate(Array.isArray(p.scenarios)&&p.scenarios.length>=1&&p.scenarios.length<=24,'INVALID_SCENARIOS');
  const ids = new Set();
  for(const s of p.scenarios){
    gate(typeof s.id==='string'&&/^[a-z0-9_-]{1,64}$/.test(s.id)&&!ids.has(s.id),'INVALID_SCENARIO_ID');ids.add(s.id);
    gate(validHash(s.hash)&&string(s.ready),'INVALID_ENTRY');
    gate(Array.isArray(s.steps)&&s.steps.length>=1&&s.steps.length<=40,'INVALID_STEPS');
    for(const a of s.steps){
      gate(a&&OPS.has(a.op),'UNSUPPORTED_OPERATION');
      if(SELECTOR_OPS.has(a.op)) gate(string(a.selector),'INVALID_SELECTOR');
      if(a.op==='press') gate(KEYS.has(a.key),'UNSUPPORTED_KEY');
      if(a.op==='fill') gate(Object.hasOwn(SAMPLES,a.sample)&&!Object.hasOwn(a,'value'),'NON_SYNTHETIC_FILL');
      if(a.op==='attribute') gate(ATTRIBUTES.has(a.name)&&(a.value===null||string(a.value)),'INVALID_ATTRIBUTE');
      if(a.op==='text') gate(string(a.value),'INVALID_TEXT');
      if(a.op==='hash') gate(validHash(a.value),'INVALID_HASH');
    }
  }
  gate(p.engines.length*p.viewports.length*p.scenarios.length<=240,'MATRIX_TOO_LARGE');
  return p;
}
async function privateFile(p, root, limit, extension) {
  gate(typeof p==='string'&&path.isAbsolute(p)&&p.toLowerCase().endsWith(extension),'INVALID_PRIVATE_PATH');
  const resolved=await realpath(p);
  gate(!within(await realpath(root),resolved),'PRIVATE_FILE_INSIDE_REPOSITORY');
  const meta=await stat(resolved);gate(meta.isFile()&&meta.size>0&&meta.size<=limit,'INVALID_PRIVATE_FILE_SIZE');
  return readFile(resolved);
}
export async function loadPrivate({input,expected,plan,output}, env=process.env,root=ROOT) {
  gate(privateModeAllowed(env),'PRIVATE_INPUT_FORBIDDEN_IN_CI');
  gate(typeof output==='string'&&path.isAbsolute(output)&&output.toLowerCase().endsWith('.json'),'INVALID_OUTPUT');
  const parent=await realpath(path.dirname(output));const out=path.join(parent,path.basename(output));
  gate(!within(await realpath(root),out),'PRIVATE_OUTPUT_INSIDE_REPOSITORY');
  const html=await privateFile(input,root,MAX_BYTES,'.html');
  const digest=verifyDigest(html,expected);
  const planBytes=await privateFile(plan,root,256*1024,'.json');
  const validated=validatePlan(JSON.parse(planBytes.toString('utf8')));
  // Reserve output atomically. Never overwrite an existing report or symlink.
  const handle=await open(out,'wx',0o600);
  return {html,digest,plan:validated,handle};
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check){const deadline=Date.now()+2500;do{if(await check())return;await delay(50);}while(Date.now()<deadline);throw new Error('ASSERTION_TIMEOUT');}
async function step(page,a){
  const locator=SELECTOR_OPS.has(a.op)?page.locator(a.selector):null;
  switch(a.op){
    case 'visible': await locator.waitFor({state:'visible'});break;
    case 'hidden': await locator.waitFor({state:'hidden'});break;
    case 'click': await locator.click();break;
    case 'press': await locator.press(a.key);break;
    case 'fill': await locator.fill(SAMPLES[a.sample]);break;
    case 'scroll': await locator.scrollIntoViewIfNeeded();break;
    case 'attribute': await until(async()=>await locator.getAttribute(a.name,{timeout:500})===a.value);break;
    case 'text': await until(async()=>String(await locator.textContent({timeout:500})).includes(a.value));break;
    case 'focus': await until(async()=>locator.evaluate(el=>document.activeElement===el));break;
    case 'hash': await until(async()=>new URL(page.url()).hash===a.value);break;
    case 'no-overflow': await until(async()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));break;
    default: throw new Error('UNSUPPORTED_OPERATION');
  }
}
export async function runMatrix(html,plan,playwright){
  validatePlan(plan);
  const records=[];
  for(const engine of plan.engines){
    const {origin,document}=documentForEngine(engine);
    const bootstrap=engine==='firefox';
    const browser=await playwright[engine].launch({headless:true,...(engine==='chromium'?{args:['--disable-quic','--disable-background-networking','--dns-prefetch-disable','--force-webrtc-ip-handling-policy=disable_non_proxied_udp']}:{})});
    try{
      for(const v of plan.viewports)for(const scenario of plan.scenarios){
        const record={engine,browserVersion:browser.version(),viewport:v,scenario:scenario.id,status:'FAIL',completedSteps:0,blockedRequests:0,blockedWebSockets:0,pageErrors:0,unexpectedPopups:0,unexpectedDownloads:0};
        const context=await browser.newContext({viewport:{width:v.width,height:v.height},reducedMotion:v.reducedMotion,offline:!bootstrap,serviceWorkers:'block',acceptDownloads:false});
        context.setDefaultTimeout(4000);
        let served=0;
        let stage='new-page';
        try{
          const page=await context.newPage();
          page.on('pageerror',()=>record.pageErrors++);
          page.on('popup',p=>{record.unexpectedPopups++;void p.close().catch(()=>{});});
          page.on('download',d=>{record.unexpectedDownloads++;void d.cancel().catch(()=>{});});
          // Deny all requests except the first main-frame GET for the exact in-memory document.
          stage='http-routing';
          await context.route('**/*',async route=>{
            const req=route.request();
            if(isInitialDocumentRequest(req,page.mainFrame(),served,document)){served++;await route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:bootstrap?FIREFOX_BOOTSTRAP:html});}
            else{record.blockedRequests++;await route.abort('blockedbyclient');}
          });
          stage='websocket-routing';
          await context.routeWebSocket('**/*',ws=>{record.blockedWebSockets++;ws.close();});
          stage='initial-navigation';
          const response=await page.goto(document+scenario.hash,{waitUntil:'domcontentloaded',timeout:8000});
          gate(served===1&&response?.status()===200,'DOCUMENT_NOT_RENDERED');
          if(bootstrap){stage='offline-populate';await populateOfflineDocument(context,page,html);}
          stage='offline-and-readiness';
          gate(await page.evaluate(()=>navigator.onLine===false),'OFFLINE_STATE_NOT_ACTIVE');
          await page.locator(scenario.ready).waitFor({state:'visible'});
          for(const a of scenario.steps){stage=`step-${record.completedSteps+1}`;await step(page,a);record.completedSteps++;}
          // No real navigation, form posts, unexpected external fetch, popup or download is permitted.
          stage='final-gate';
          gate(new URL(page.url()).origin===origin,'ORIGIN_CHANGED');
          gate(record.pageErrors===0&&record.blockedRequests===0&&record.blockedWebSockets===0&&record.unexpectedPopups===0&&record.unexpectedDownloads===0,'UNSAFE_OR_FAILED_RUNTIME');
          record.status='PASS';
        }catch(error){
          const message=String(error?.message??'');
          if(/ERR_BLOCKED_BY_ADMINISTRATOR|ERR_ACCESS_DENIED|administrator restriction/i.test(message)){record.status='BLOCKED';record.reason='BROWSER_POLICY_DENIED';}
          else if(/ERR_INTERNET_DISCONNECTED|NS_ERROR_OFFLINE/i.test(message)){record.reason='OFFLINE_NAVIGATION_REJECTED';}
          else if(/NS_BINDING_ABORTED/i.test(message)){record.reason='NAVIGATION_ABORTED';}
          else if(/NS_ERROR_UNKNOWN_HOST|ERR_NAME_NOT_RESOLVED/i.test(message)){record.reason='VIRTUAL_HOST_RESOLUTION_FAILED';}
          else if(/OFFLINE_STATE_NOT_ACTIVE/.test(message)){record.reason='OFFLINE_STATE_NOT_ACTIVE';}
          else if(/DOCUMENT_NOT_RENDERED/.test(message)){record.reason='DOCUMENT_NOT_RENDERED';}
          else if(/Timeout/.test(message)){record.reason='READINESS_OR_ACTION_TIMEOUT';}
          else{record.reason='RUNTIME_OR_ASSERTION_FAILED';}
          record.failureAt=stage;
        }
        finally{await context.close();records.push(record);}
        if(record.status==='BLOCKED')return {schema:1,scope:'controlled_runtime',passed:records.filter(r=>r.status==='PASS').length,total:plan.engines.length*plan.viewports.length*plan.scenarios.length,executed:records.length,records};
      }
    }finally{await browser.close();}
  }
  return {schema:1,scope:'controlled_runtime',passed:records.filter(r=>r.status==='PASS').length,total:records.length,records};
}
export function fixture(){
  const script=`const b=document.querySelector('#menu'),panel=document.querySelector('#panel');const toggle=(open)=>{b.setAttribute('aria-expanded',String(open));panel.hidden=!open;};b.addEventListener('click',()=>toggle(panel.hidden));document.addEventListener('keydown',e=>{if(e.key==='Escape'){toggle(false);b.focus();}});document.querySelector('#route').addEventListener('click',()=>{location.hash='#/details';document.querySelector('#heading').textContent='Details';});document.querySelector('form').addEventListener('submit',e=>{e.preventDefault();document.querySelector('#status').textContent='Sample complete';});`;
  const hash=createHash('sha256').update(script).digest('base64');
  const html=Buffer.from(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';img-src data:;script-src 'sha256-${hash}';form-action 'none';base-uri 'none'"><link rel="icon" href="data:,"><title>Synthetic offline QA</title><main id="main"><h1 id="heading">Fixture</h1><button id="menu" aria-expanded="false">Menu</button><div id="panel" hidden><button id="route">Details</button></div><form><label for="email">Email</label><input id="email" type="email" required><button id="submit" type="submit">Sample submit</button></form><p id="status" role="status"></p></main><script>${script}</script></html>`);
  const plan={schema:1,engines:['chromium','firefox','webkit'],viewports:[{width:1440,height:810,reducedMotion:'no-preference'},{width:390,height:844,reducedMotion:'reduce'}],scenarios:[
    {id:'menu_keyboard',hash:'#/',ready:'#main',steps:[{op:'no-overflow'},{op:'click',selector:'#menu'},{op:'attribute',selector:'#menu',name:'aria-expanded',value:'true'},{op:'visible',selector:'#panel'},{op:'press',selector:'#menu',key:'Escape'},{op:'hidden',selector:'#panel'},{op:'focus',selector:'#menu'}]},
    {id:'route',hash:'#/',ready:'#main',steps:[{op:'click',selector:'#menu'},{op:'click',selector:'#route'},{op:'hash',value:'#/details'},{op:'text',selector:'#heading',value:'Details'}]},
    {id:'sample_form',hash:'#/',ready:'#main',steps:[{op:'fill',selector:'#email',sample:'email'},{op:'click',selector:'#submit'},{op:'text',selector:'#status',value:'Sample complete'}]}
  ]};
  return {html,plan};
}
async function main(args){
  // Public CI accepts no URLs, files, secrets or plan overrides.
  if(args.length===1&&args[0]==='--fixture'){
    const {html,plan}=fixture();const report=await runMatrix(html,plan,await import('playwright'));
    console.log(JSON.stringify({mode:'synthetic_fixture',passed:report.passed,total:report.total,records:report.records.map(({engine,browserVersion,viewport,scenario,status,completedSteps,reason,failureAt,blockedRequests,blockedWebSockets,pageErrors,unexpectedPopups,unexpectedDownloads})=>({engine,browserVersion,viewport,scenario,status,completedSteps,reason,failureAt,blockedRequests,blockedWebSockets,pageErrors,unexpectedPopups,unexpectedDownloads}))}));
    return report.passed===report.total?0:1;
  }
  gate(args.length===8,'INVALID_ARGUMENTS');const flags={};
  for(let i=0;i<args.length;i+=2){gate(['--input','--sha256','--plan','--output'].includes(args[i])&&!Object.hasOwn(flags,args[i]),'INVALID_ARGUMENTS');flags[args[i]]=args[i+1];}
  const loaded=await loadPrivate({input:flags['--input'],expected:flags['--sha256'],plan:flags['--plan'],output:flags['--output']});
  try{
    const result=await runMatrix(loaded.html,loaded.plan,await import('playwright'));
    await loaded.handle.writeFile(JSON.stringify({...result,inputSha256:loaded.digest},null,2)+'\n');
    return result.passed===result.total?0:1;
  }catch{await loaded.handle.writeFile(JSON.stringify({scope:'controlled_runtime',status:'BLOCKED_OR_FAILED',inputSha256:loaded.digest})+'\n');return 1;}
  finally{await loaded.handle.close();}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  main(process.argv.slice(2)).then(code=>{process.exitCode=code;}).catch(()=>{console.error('OFFLINE_QA_REJECTED_OR_FAILED');process.exitCode=1;});
}
