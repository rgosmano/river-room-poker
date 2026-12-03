const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
const profile=path.resolve(__dirname,'browser-profile');
const proc=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--disable-extensions','--remote-debugging-pipe','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe','pipe','pipe']});
const pending=new Map(),errors=[];let id=0,buf='',sid,stderr='';
proc.stderr.on('data',s=>stderr+=s.toString());proc.on('exit',c=>{if(c&&pending.size){console.error('Browser exited',c,stderr.slice(-1800));process.exit(1);}});
proc.stdio[4].on('data',d=>{buf+=d.toString();let at;while((at=buf.indexOf('\0'))!==-1){const m=JSON.parse(buf.slice(0,at));buf=buf.slice(at+1);if(m.id&&pending.has(m.id)){const [ok,no]=pending.get(m.id);pending.delete(m.id);m.error?no(Error(m.error.message)):ok(m.result);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails);}});
function send(method,params={},sessionId){const n=++id;return new Promise((ok,no)=>{pending.set(n,[ok,no]);proc.stdio[3].write(JSON.stringify({id:n,method,params,sessionId})+'\0');});}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},sid);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
async function until(expr){for(let j=0;j<120;j++){if(await evaluate(expr))return;await delay(50);}throw Error('Timed out: '+expr);}
async function click(css){assert(await evaluate('!!document.querySelector('+JSON.stringify(css)+')'),'missing '+css);await evaluate('document.querySelector('+JSON.stringify(css)+').click()');}
async function shot(file){const r=await send('Page.captureScreenshot',{format:'png'},sid);fs.writeFileSync(path.resolve(__dirname,file),Buffer.from(r.data,'base64'));}
async function size(w,h){await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false},sid);}
const deadline=setTimeout(()=>{console.error('Browser check timed out',stderr.slice(-1800));proc.kill();process.exit(1);},45000);
(async()=>{
  const {targetId}=await send('Target.createTarget',{url:'about:blank'});
  ({sessionId:sid}=await send('Target.attachToTarget',{targetId,flatten:true}));
  await send('Runtime.enable',{},sid);await send('Page.enable',{},sid);await size(1350,920);
  const url=pathToFileURL(path.resolve(__dirname,'../outputs/River Room Poker.html')).href;
  await send('Page.navigate',{url},sid);await until('!!document.querySelector(".arena")');
  await evaluate('localStorage.clear()');await send('Page.reload',{},sid);await until('!!document.querySelector("#size")');
  await shot('desktop.png');await click('[data-do="hint"]');assert((await evaluate('document.querySelector(".coachtxt").textContent')).includes('equity'));
  await click('[data-size="half"]');assert((await evaluate('Number(document.querySelector("#size").value)'))>=4);
  await evaluate('document.querySelector("#size").value=1');await click('#raiseBtn');assert.equal(await evaluate('document.querySelector("#sizeError").hidden'),false);
  await click('[data-size="min"]');await click('#raiseBtn');
  for(let n=0;n<35;n++){if(await evaluate('!!document.querySelector(".dialog")'))break;if(await evaluate('!!document.querySelector("[data-do=skip]")'))await click('[data-do="skip"]');else await click('[data-do="pass"]');}
  await until('!!document.querySelector(".dialog .reviewcard")');assert((await evaluate('document.querySelector(".reviewcard").textContent')).includes('Hint viewed'));
  await shot('review.png');await click('[data-do="close"]');await click('nav [data-nav="archive"]');await click('[data-history="0"]');await click('[data-do="next"]');
  assert((await evaluate('document.querySelector(".handnum").textContent')).includes('002'));
  await click('nav [data-nav="guide"]');await click('[data-chapter="2"]');const co=await evaluate('document.querySelectorAll(".openhand").length');
  await click('[data-chart="BTN"]');assert(await evaluate('document.querySelectorAll(".openhand").length')>co);
  await click('[data-chapter="3"]');
  await evaluate('document.querySelector("#labBet").value=60;document.querySelector("#labBet").dispatchEvent(new Event("input",{bubbles:true}))');assert((await evaluate('document.querySelector("#labResult").textContent')).includes('33%'));
  await click('[data-quiz="1"]');assert(await evaluate('!!document.querySelector(".wrong")'));await click('[data-quiz="0"]');assert(await evaluate('!!document.querySelector(".correct")'));
  await send('Page.reload',{},sid);await until('!!document.querySelector(".arena")');assert((await evaluate('document.querySelector(".handnum").textContent')).includes('002'));
  await click('nav [data-nav="guide"]');assert((await evaluate('document.querySelector(".sub").textContent')).includes('1 of 12'));
  await click('nav [data-nav="table"]');await size(390,844);
  await shot('mobile.png');assert(await evaluate('document.documentElement.scrollWidth<=innerWidth'));await size(320,700);
  assert(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'320px layout overflow');
  await evaluate(`clearTimeout(timer);g=Poker.newHand();session.game=g;preview=null;selectedSize=null;const a=Poker.advise(g,0);g.reviews.push({...a,play:{type:'call'}});Poker.act(g,0,{type:'call'});while(!g.st)Poker.act(g,g.turn,{type:Poker.legal(g,g.turn).call?'call':'check'});while(g.turn!==0)Poker.act(g,g.turn,{type:'check'});render();`);
  await click('[data-do="streetReview"]');assert.equal(await evaluate('document.querySelector("#dialogTitle").textContent'),'Completed streets');await click('.dialogfoot [data-do="close"]');assert(await evaluate('g.turn===0&&!g.done'));
  await send('Page.navigate',{url:pathToFileURL(path.resolve(__dirname,'../outputs/Poker Strategy Guide.html')).href},sid);await until('document.querySelectorAll("article").length===12');
  assert.equal(await evaluate('document.querySelectorAll("article details").length'),12);assert.deepEqual(errors,[]);
  console.log('Desktop + mobile, hints, bet validation, full hand, automatic review, next deal, archive, guide quiz, odds calculator, reload and standalone guide passed.');await send('Browser.close');clearTimeout(deadline);
})().catch(e=>{console.error(e);proc.kill();clearTimeout(deadline);process.exitCode=1;});
