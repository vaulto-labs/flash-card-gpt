const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('path');
const live=false;
const dir=path.resolve('build'),id='ikpgfhigpnnbhkkcljdamfbjnhepgdma';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
const ctx=await chromium.launchPersistentContext('',{executablePath:'/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',headless:false,locale:'ru-RU',viewport:{width:350,height:720},args:['--disable-extensions-except='+dir,'--load-extension='+dir]});
try {
const panel=await ctx.newPage(),p=await ctx.newPage(),errors=[];
for(const page of [panel,p]) page.on('pageerror',e=>errors.push(e.message));
panel.setDefaultTimeout(5000);p.setDefaultTimeout(7000);
if(!live) await ctx.route('https://api-cards.vaultonote.com/**',r=>r.fulfill({json:{available:true,limit:20,remaining:20,images_available:true}}));
await panel.goto('chrome-extension://'+id+'/sidepanel.html');
await panel.getByText('Первая карточка').waitFor();await pause(900);
const sw=ctx.serviceWorkers().find(s=>s.url().includes(id));
const cdp=await ctx.newCDPSession(p);
const tree=async()=> (await cdp.send('Accessibility.getFullAXTree')).nodes;
async function find(re){
 for(let i=0;i<(live?460:35);i++){
   const a=(await tree()).find(n=>re.test(n.name?.value||''));
   if(a)return a;
   await pause(200);
 }
 throw Error(String(re)+JSON.stringify((await tree()).map(n=>n.name?.value).filter(Boolean)));
}
async function click(re){
 const n=await find(re);
 const {model:{content:b}}=await cdp.send('DOM.getBoxModel',{backendNodeId:n.backendDOMNodeId});
 await p.mouse.click((b[0]+b[4])/2,(b[1]+b[5])/2);
}
const cards=()=>sw.evaluate(async()=>JSON.parse((await chrome.storage.local.get('anki_stored_cards')).anki_stored_cards||'[]'));
await sw.evaluate(()=>{self.aiCalls=0;const orig=fetch; self.fetch=(url,opts)=>{
 if(String(url).includes('/trial/cards')){ self.aiCalls++;throw Error('offline'); }
 return orig(url,opts);
}});
await panel.getByPlaceholder('Слово или фраза').fill('waterfall');
await panel.getByRole('button',{name:'Сохранить бесплатно',exact:true}).click();await pause(800);
assert.equal((await cards())[0].text,'waterfall');assert.equal(await sw.evaluate(()=>self.aiCalls),0);
console.log('PASS panel');
await p.setViewportSize({width:1280,height:850});await p.bringToFront();
p.on("requestfailed",r=>{if(r.url().includes("timedtext"))console.log("failed",r.failure())});p.on("response",r=>{if(r.url().includes("timedtext"))console.log("captions status",r.status(),r.headers()["content-length"])});await p.goto('https://www.youtube.com/watch?v=UF8uR6Z6KLc',{waitUntil:'domcontentloaded',timeout:16000});
await pause(2200);console.log(await p.title(),(await p.innerText('body')).slice(0,180));
await p.locator('#description-inline-expander #expand, #description #expand').first().click();
await pause(800);console.log((await p.innerText('body')).split('\n').filter(x=>/текст видео|расшифров|transcript/i.test(x)).slice(0,6));
await p.getByText(/Показать текст видео|Показать расшифровку|Show transcript/i).first().click();await pause(3200);
const video=p.locator('#movie_player video').first(),cc=p.getByRole('button',{name:'Vaulto CC'}),line=p.locator('[data-vaulto-subtitle]');
await p.mouse.move(280,260);
await cc.click();
const closeBtn=p.locator("ytd-engagement-panel-section-list-renderer:visible #visibility-button button, ytd-engagement-panel-section-list-renderer:visible button[aria-label*=Закрыть]").first();await closeBtn.click();await pause(1600);console.log("visible rows",await p.locator("transcript-segment-view-model:visible").count());
// Isolate the transcript overlay: Vaulto yields to native captions when present.
const native=p.locator('#movie_player .ytp-subtitles-button').first();

await video.evaluate(async v=>{v.muted=true; v.currentTime=7.2;await v.play()});
if(await native.getAttribute('aria-pressed')==='true') await native.click();
await line.waitFor({state:'visible',timeout:15000});await pause(380);
console.log('playing',await video.evaluate(v=>[v.currentTime,v.paused]),await line.innerText());
await video.evaluate(v=>{v.pause();v.currentTime=7.5});
console.log('linked row',await p.locator('transcript-segment-view-model').first().locator('a').count());
await p.waitForFunction(()=>document.querySelector('[data-vaulto-subtitle]')?.textContent.includes('program'),null,{timeout:10000});
assert.match(await line.innerText(),/program/);
await p.screenshot({path:'/tmp/overlay57.png'});
const xy=await line.evaluate(el=>{
const n=el.firstChild,r=document.createRange(),i=n.textContent.indexOf('program');
r.setStart(n,i);r.setEnd(n,i+7);
const b=r.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]});
await video.evaluate(v=>v.play());
await p.mouse.move(...xy);
await p.waitForTimeout(850);
assert(await video.evaluate(v=>v.paused),'hover should pause video');
await find(/Словарь ·/);await p.screenshot({path:'/tmp/v57yt.png'});
await click(/^Сохранить бесплатно$/);await find(/Сохранено/);
console.log('saved', (await cards()).map(c=>[c.text,c.translation]));assert((await cards()).some(c=>c.text==='program'));assert.equal(await sw.evaluate(()=>self.aiCalls),0);
const result=(await cards()).find(c=>c.text==='program');
assert.match(result.sourceUrl,/watch\?v=UF8uR6Z6KLc&t=\d+s/);
assert.match(result.sentence,/program/);
await pause(1050);
assert(await video.evaluate(v=>!v.paused),'video should resume');
console.log('PASS hover, pause, timestamp, sentence and resume');
await video.evaluate(v=>{v.pause();v.currentTime=11});await pause(450);console.log('seek',await line.innerText());assert.match(await line.innerText(),/stanford.edu/i);
await video.evaluate(v=>v.currentTime=1);await line.waitFor({state:'hidden'});
await video.evaluate(v=>v.currentTime=8);await line.waitFor({state:'visible'});
await p.bringToFront();await p.mouse.click(300,230);await video.evaluate(v=>v.pause());
await p.locator('#movie_player').evaluate(player=>player.requestFullscreen());
await p.waitForFunction(()=>document.fullscreenElement?.contains(document.querySelector('[data-vaulto-subtitle]')),null,{timeout:10000});
await line.waitFor({state:'visible'});console.log('PASS fullscreen');
await p.evaluate(()=>document.exitFullscreen());await pause(700);
await p.mouse.move(280,260);await cc.click();await line.waitFor({state:'hidden'});await sw.evaluate(()=>chrome.storage.local.set({inlineDisabled:true}));
await cc.waitFor({state:'detached'});assert.deepEqual(errors,[]);console.log('PASS player');
}finally{await ctx.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
