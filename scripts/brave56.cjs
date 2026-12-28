const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('path');
const live=process.env.VAULTO_LIVE==='1';
const dir=path.resolve('build'),id='ikpgfhigpnnbhkkcljdamfbjnhepgdma';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
const ctx=await chromium.launchPersistentContext('',{executablePath:'/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',headless:true,locale:'ru-RU',viewport:{width:350,height:720},args:['--disable-extensions-except='+dir,'--load-extension='+dir]});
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
await ctx.route('https://www.youtube.com/watch?linked',r=>r.fulfill({contentType:'text/html',body:`
<div id="movie_player"><video></video></div>
<transcript-segment-view-model><div class="ytwTranscriptSegmentViewModelTimestamp">0:00</div>
<span class="ytAttributedStringHost">Learn at <a href="#">Stanford</a> University.</span></transcript-segment-view-model>`}));
await p.goto('https://www.youtube.com/watch?linked');
await p.getByRole('button',{name:'Vaulto CC'}).click();
assert.equal(await p.locator('[data-vaulto-subtitle]').textContent(),'Learn at Stanford University.');
console.log('PASS transcript with embedded link');
await ctx.route('https://www.youtube.com/watch*',r=>r.fulfill({contentType:'text/html',body:'<span class="ytp-caption-segment" style="font:24px Arial;user-select:none">a waterfall here</span>'}));
await p.goto('https://www.youtube.com/watch?v=fixture');await pause(500);
await p.locator('span').click({modifiers:['Alt'],position:{x:45,y:13}});
await find(/Словарь · водопад/);
await click(/^Сохранить бесплатно$/);await find(/Сохранено/);
const [card]=await cards();
assert.equal(card.text,'waterfall');assert.match(card.translation,/водопад/);
assert.equal(await sw.evaluate(()=>self.aiCalls),0);
await sw.evaluate(card=>chrome.storage.local.set({anki_stored_cards:JSON.stringify(Array.from({length:10},(_,i)=>({...card,id:crypto.randomUUID(),text:'word'+i})))}),card);
await panel.reload();
await panel.getByText('Оставить отзыв').waitFor();
await panel.getByRole('button',{name:'Закрыть',exact:true}).first().click();
await panel.reload();await pause(1000);
assert.equal(await panel.getByText('Оставить отзыв').count(),0);
assert.deepEqual(errors,[]); console.log('PASS subtitle, dictionary save without AI, review once');
}finally{await ctx.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
