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
if(!live) await sw.evaluate(()=>{
 const orig=fetch;
 self.requests=[];
 self.fetch=async(url,opts)=>{
   if(!String(url).includes('/trial/cards'))return orig(url,opts);
   const body=JSON.parse(opts.body);
   self.requests.push(body);
   if(body.text==='offline')throw Error('offline');
   return Response.json({remaining:20-self.requests.length,card:{source_language:'en',translation:body.text==='waterfall'?'водопад':'фруктовый сад',examples:[{text:'An example',translation:'Пример'}]}});
 };
});
console.log(await sw.evaluate(()=>chrome.runtime.getManifest().version),await panel.innerText('body'));
await panel.screenshot({path:'/tmp/first55.png'});
await ctx.route('https://reading.test/**',r=>r.fulfill({contentType:'text/html',body:'<p>waterfall</p><p>WATERFALL</p><p>orchard</p><p contenteditable>private</p><p>offline</p><style>p{font:25px Arial;margin:32px}</style>'}));
const cdp=await ctx.newCDPSession(p);
const tree=async()=> (await cdp.send('Accessibility.getFullAXTree')).nodes;
async function find(re){
 for(let i=0;i<460;i++){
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
await select(0);
console.log('selection',(await tree()).map(n=>n.name?.value).filter(Boolean),errors);
await p.screenshot({path:'/tmp/popup55.png'});
if(!live) assert.equal(await sw.evaluate(()=>self.requests.length),0);
await click(/^Перевести$/);
await find(/предпросмотр/i);
assert.equal((await cards()).length,0);
await click(/Сохранить/);await find(/Сохранено/);
assert.equal((await cards()).length,1);
await select(1);await find(/Уже в карточках/);
await p.screenshot({path:'/tmp/duplicate55.png'});
assert.equal((await cards()).length,1);
await p.keyboard.press('Escape');await select(2);await click(/Сохранить/);await find(/Сохранено/);
console.log('saved',(await cards()).map(c=>[c.text,c.translation]));
assert.equal((await cards()).length,2);
await p.keyboard.press('Escape');await select(3);assert(!(await tree()).some(n=>/Перевести/.test(n.name?.value)));
if(!live){
 assert.equal(await sw.evaluate(()=>self.requests.length),2);
 await select(4);await click(/^Перевести$/);await find(/Не удалось/);
 assert.equal((await cards()).length,2);
 await p.keyboard.press('Escape');await select(4);await click(/^Перевести$/);await find(/Не удалось/);
 assert(await sw.evaluate(()=>self.requests[2].request_id===self.requests[3].request_id));
}
await panel.bringToFront();await panel.reload();await pause(1100);
await panel.getByPlaceholder('Слово или фраза').fill(' Waterfall ');
await panel.getByText('Уже сохранено',{exact:true}).waitFor();
assert(await panel.getByText('Создать карточку',{exact:true}).isDisabled());
await panel.getByText('Создать для другого значения').click();
assert(await panel.getByText('Создать карточку',{exact:true}).isEnabled());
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
await panel.getByLabel('Окно перевода').first().click();await pause(400);
await p.bringToFront();await select(0);
assert(!(await tree()).some(n=>/Уже в карточках|Перевести/.test(n.name?.value)));
assert.deepEqual(errors,[]);
const en=await ctx.newPage();
await en.addInitScript(()=>Object.defineProperty(navigator,'language',{get:()=> 'en-US'}));
await en.goto('chrome-extension://'+id+'/sidepanel.html');
await en.getByText('Create',{exact:true}).first().waitFor({timeout:4000});
console.log('PASS',live?'live':'fixture');
} finally {await ctx.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
