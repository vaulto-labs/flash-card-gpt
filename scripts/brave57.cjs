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
await sw.evaluate(()=>{self.aiCalls=0;self.events57=[];const orig=fetch; self.fetch=(url,opts)=>{
 if(String(url).includes('/metrics/event')){self.events57.push(JSON.parse(opts.body));return Promise.resolve(new Response(null,{status:204}));}
 if(String(url).includes('/trial/cards')){ self.aiCalls++;throw Error('offline'); }
 return orig(url,opts);
}});
const pairs=[
 ['en','ru','went','идти'],['en','ru','running','бежать'],['ru','en','водопад','waterfall'],
 ['en','es','beautiful','hermoso'],['es','en','casa','house'],['en','de','beautiful','schön'],['de','en','Haus','house'],
 ['en','pt','beautiful','bonito'],['pt','en','casa','house'],['en','fr','beautiful','beau'],['fr','en','maison','house'],
 ['en','ja','beautiful','美しい'],['ja','en','猫','cat']
];
await ctx.route('https://reading.test/**',r=>{
 const [lang,word]=new URL(r.request().url()).pathname.split('/').slice(1);
 return r.fulfill({contentType:'text/html; charset=utf-8',body:'<html lang="'+lang+'"><p style="font:26px Arial">'+decodeURIComponent(word)+'</p></html>'});
});
await p.bringToFront();
const select=async (from,target,word)=>{
 await sw.evaluate(target=>chrome.storage.local.set({inlineConfig:{target,installation:'test'}}),target);
 await p.goto('https://reading.test/'+from+'/'+word);
 await pause(220);
 await p.locator('p').first().dblclick({position:{x:6,y:12}});
};
for(const [from,target,word,hint] of pairs){
 await select(from,target,word);
 await find(new RegExp(hint));
 console.log('PASS',from,target,word);
}
await p.keyboard.press('Alt+Enter');await find(/Сохранено/);
await select('en','sw','waterfall');await find(/Свой перевод/);
await p.keyboard.press('Alt+Enter');await p.keyboard.type('maporomoko');await p.keyboard.press('Enter');await find(/Сохранено/);
assert.equal((await cards()).at(-1).translation,'maporomoko');
assert.equal(await sw.evaluate(()=>self.aiCalls),0);
assert.deepEqual(await sw.evaluate(()=>self.events57),[]);
await sw.evaluate(()=>chrome.storage.local.set({vaulto_event_state_v1:{start:Math.floor(Date.now()/86400000)},readingPrefs:{hover:true}}));
for(const word of ['house','cat','beautiful','go','waterfall']){
 await select('en','de',word);
 await find(/Словарь ·/);await p.keyboard.press('Alt+Enter');await find(/Сохранено/);
}
await pause(300);
const events=await sw.evaluate(()=>self.events57);
assert(events.every(e=>Object.keys(e).join()==='event'));
for(const key of ['first_card_saved','second_card_created','fifth_card_saved']) assert.equal(events.filter(e=>e.event===key).length,1,key);
console.log('PASS opt-in & milestone events');
await p.goto('https://reading.test/en/dog');await pause(300);await p.mouse.move(17,35);
await p.locator('p').hover({position:{x:7,y:14}});await find(/Словарь ·/);console.log('PASS hover on page');
assert.deepEqual(errors,[]); console.log('PASS keyboard, custom Swahili, no generation');
}finally{await ctx.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
