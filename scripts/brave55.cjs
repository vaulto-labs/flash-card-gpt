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
if(live) await sw.evaluate(()=>{
 const nativeFetch=fetch;
 self.testIds=[];
 self.fetch=(url,opts)=>{
   if(String(url).includes('/trial/cards')) self.testIds.push(JSON.parse(opts.body).request_id);
   return nativeFetch(url,opts);
 };
});
if(!live) await sw.evaluate(()=>{
 const orig=fetch;
 self.requests=[];
 self.counts=[];
 self.media=[];

 self.fetch=async(url,opts)=>{
   if(String(url).includes('/metrics/event')){
     const body=JSON.parse(opts.body);
     self.counts.push(body);
     return new Response(null,{status:204});
   }
   if(String(url).includes('/trial/media')){
     self.media.push(JSON.parse(opts.body).request_id);
     return Response.json({word_audio:'data:audio/mpeg;base64,AAAA'});
   }
   if(!String(url).includes('/trial/cards'))return orig(url,opts);
   const body=JSON.parse(opts.body);
   self.requests.push({...body,url:String(url)});
   if(body.text==='offlinefixture')throw Error('offline');
   return Response.json({remaining:20-self.requests.length,card:{media_pending:true,source_language:'en',translation:body.text==='waterfall'?'водопад':'фруктовый сад',examples:[{text:'An example',translation:'Пример'}]}});
 };
});
if(!live){
 await panel.getByText('Настройки',{exact:true}).click();
 await panel.getByLabel('Статистика функций').click();
 await panel.getByText('Создать',{exact:true}).click();
 await pause(300);
}
console.log(await sw.evaluate(()=>chrome.runtime.getManifest().version),await panel.innerText('body'));
await panel.screenshot({path:'/tmp/first55.png'});
await panel.getByPlaceholder('Слово или фраза').fill('waterfall');
await panel.getByText(/Словарь офлайн · водопад/).waitFor();
await panel.getByPlaceholder('Слово или фраза').fill('');
await ctx.route('https://reading.test/**',r=>r.fulfill({contentType:'text/html',body:'<p>waterfall</p><p>WATERFALL</p><p>orchard</p><p contenteditable>private</p><p>offlinefixture</p><style>p{font:25px Arial;margin:32px}</style>'}));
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
await p.goto('https://reading.test/');await pause(500);
const select=async i=>{await p.locator('p').nth(i).dblclick({position:{x:20,y:12}});await pause(600)};
const hintStart=Date.now();
await p.locator('p').first().dblclick({position:{x:20,y:12}});
await find(/Словарь · водопад/);
console.log('dictionary ms',Date.now()-hintStart);
console.log('selection',(await tree()).map(n=>n.name?.value).filter(Boolean),errors);
await p.screenshot({path:'/tmp/popup55.png'});
if(!live) assert.equal(await sw.evaluate(()=>self.requests.length),0);
const started=Date.now();
await click(/^(Перевести|Пример с ИИ)$/);
await find(/предпросмотр/i);
console.log('preview ms',Date.now()-started);
if(!live){
 await p.keyboard.press('Escape');await select(0);
 await find(/предпросмотр/i);
 assert.equal(await sw.evaluate(()=>self.requests.length),1);
}
assert.equal((await cards()).length,0);
await click(/Сохранить/);await find(/Сохранено/);
assert.equal((await cards()).length,1);
await select(1);await find(/Уже в карточках/);
await p.screenshot({path:'/tmp/duplicate55.png'});
assert.equal((await cards()).length,1);
await p.keyboard.press('Escape');await select(2);
const saveStart=Date.now();await click(/Пример с ИИ/);await find(/предпросмотр/i);await click(/Сохранить/);await find(/Сохранено/);
console.log('save ms',Date.now()-saveStart);
if(live) {
 const ids=await sw.evaluate(()=>self.testIds);
 if (ids?.length) require('fs').appendFileSync(path.join(__dirname,'../analytics/diagnostic-ids.local'),ids.join('\n')+'\n');
}
console.log('saved',(await cards()).map(c=>[c.text,c.translation]));
assert.equal((await cards()).length,2);
await p.keyboard.press('Escape');await select(3);assert(!(await tree()).some(n=>/Перевести/.test(n.name?.value)));
if(!live){
 assert.equal(await sw.evaluate(()=>self.requests.length),2);
 assert(await sw.evaluate(()=>self.requests.every(r=>r.url.endsWith('?media=defer'))));
 const counts=await sw.evaluate(()=>self.counts);
 console.log('counts',counts);
 for(const [event,num] of Object.entries({card_saved:2,second_card_created:1,generation_started:2,generation_completed:2})){
   assert.equal(counts.filter(c=>c.event===event).length,num,event);
 }
 assert(counts.every(c=>Object.keys(c).length===1 && typeof c.event==='string'));
 await select(4);await click(/^(Перевести|Пример с ИИ)$/);await find(/Не удалось/);
 assert.equal((await cards()).length,2);
 await p.keyboard.press('Escape');await select(4);await click(/^(Перевести|Пример с ИИ)$/);await find(/Не удалось/);
 assert(await sw.evaluate(()=>self.requests[2].request_id===self.requests[3].request_id));
}
for(let i=0;i<35 && !(await cards()).every(c=>c.wordAudio);i++)await pause(500);
console.log('audio',(await cards()).map(c=>!!c.wordAudio));
assert((await cards()).every(c=>c.wordAudio));
await panel.bringToFront();await panel.reload();await pause(1100);
await panel.getByPlaceholder('Слово или фраза').fill(' Waterfall ');
await panel.getByText('Уже сохранено',{exact:true}).waitFor();
assert(await panel.getByText('Создать ИИ-карточку',{exact:true}).isDisabled());
await panel.getByText('Создать для другого значения').click();
assert(await panel.getByText('Создать ИИ-карточку',{exact:true}).isEnabled());
await panel.getByText('Карточки',{exact:true}).first().click();await pause(700);
console.log('library',await panel.innerText('body'));
await panel.screenshot({path:'/tmp/library55.png'});
await panel.getByText('Учить',{exact:false}).first().click();
await panel.getByText('Показать ответ',{exact:true}).click();
await panel.getByText('Хорошо',{exact:true}).first().click();
await pause(600);
assert((await cards()).some(c=>c.srsState?.srs_last_review_at));
await panel.reload();await pause(800);
await panel.getByText('Настройки',{exact:true}).click();await pause(500);
await panel.screenshot({path:'/tmp/settings55.png'});
if(!live){
 await panel.getByLabel('Статистика функций').click();await pause(350);
 const before=await sw.evaluate(()=>self.counts.length);
 await p.bringToFront();await select(4);await click(/Сохранить с ИИ/);await find(/Не удалось/);
 await pause(450);assert.equal(before,await sw.evaluate(()=>self.counts.length));
 assert.equal(await sw.evaluate(async()=>(await chrome.storage.local.get('inlinePending')).inlinePending[0].failed),true);
 await panel.bringToFront();
 await panel.getByText('Создать',{exact:true}).click();
 await panel.getByText(/Нет перевода/).waitFor();
 await panel.getByLabel('Убрать',{exact:true}).click();await pause(300);
 assert.equal(await sw.evaluate(async()=>(await chrome.storage.local.get('inlinePending')).inlinePending.length),0);
 await panel.getByText('Настройки',{exact:true}).click();await pause(350);
}
await panel.getByLabel('Окно перевода').first().click();await pause(400);
await p.bringToFront();await select(0);
assert(!(await tree()).some(n=>/Уже в карточках|Перевести|Пример с ИИ/.test(n.name?.value)));
assert.deepEqual(errors,[]);
const en=await ctx.newPage();
await en.addInitScript(()=>Object.defineProperty(navigator,'language',{get:()=> 'en-US'}));
await en.goto('chrome-extension://'+id+'/sidepanel.html');
await en.getByText('Create',{exact:true}).first().waitFor({timeout:4000});
console.log('PASS',live?'live':'fixture');
} finally {await ctx.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
