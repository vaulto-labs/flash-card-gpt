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
await panel.bringToFront();
await panel.getByText(/Например.*beautiful/).click();
await panel.getByText(/Словарь офлайн · красивый/).waitFor();
await panel.screenshot({path:'/tmp/first57.png'});
await panel.getByRole('button',{name:'Сохранить бесплатно',exact:true}).click();
await panel.getByText('Показать ответ',{exact:true}).click();
await panel.getByText('Хорошо',{exact:true}).first().click();
await pause(600);
assert.equal(await sw.evaluate(async()=>JSON.parse((await chrome.storage.local.get('anki_stored_cards')).anki_stored_cards)[0].text),'beautiful');
console.log('PASS first free card, first review');
const fresh=panel;await panel.getByText('Создать ещё',{exact:true}).click();
await fresh.getByRole('button',{name:/Translate into/}).first().click({timeout:4500});
await fresh.getByPlaceholder('Поиск языка…').fill('суахили');
await fresh.getByText('Kiswahili',{exact:true}).first().click({timeout:4000});
await fresh.getByRole('button',{name:/Translate into Swahili/}).first().waitFor({timeout:4000});
console.log('PASS localized language search');
assert.deepEqual(errors,[]);
}finally{await ctx.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
