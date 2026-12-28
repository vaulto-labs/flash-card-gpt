const {chromium}=require('playwright'),path=require('path'),assert=require('assert/strict');
const codes='aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu'.split(' ');
const dir=path.resolve('build');
(async()=>{const context=await chromium.launchPersistentContext('',{executablePath:'/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',headless:true,args:['--disable-extensions-except='+dir,'--load-extension='+dir]});try{
await context.route('https://api-cards.vaultonote.com/**',r=>r.abort());
const p=await context.newPage();await p.goto('chrome-extension://ikpgfhigpnnbhkkcljdamfbjnhepgdma/sidepanel.html');
await p.getByRole('button',{name:/Translate into/}).first().click({timeout:6000});
let total=0;
for(const code of codes){
const lang=new Intl.DisplayNames(['en'],{type:'language'}).of(code);
await p.getByPlaceholder('Search languages…').fill(code);
const present=await p.getByRole('dialog').getByText(lang,{exact:true}).count();
if(!present) console.log(code,lang);else total++;
}
assert.equal(total,codes.length);console.log('language names matched',total,codes.length);
await p.keyboard.press('Escape');
const results=await p.evaluate(async codes=>{
for(const target of codes){
await chrome.storage.local.set({inlineConfig:{target,installation:'qa'}});
const msg={action:'vocabulary.custom',text:'study-'+target,custom:'翻訳 '+target};
const r=await chrome.runtime.sendMessage(msg);
if(!r?.saved)throw Error(target+JSON.stringify(r));
}
return JSON.parse((await chrome.storage.local.get('anki_stored_cards')).anki_stored_cards).map(c=>c.vocabularyTarget);
},codes);
assert.deepEqual(results.sort(),codes.sort());
console.log('PASS local user-entered translations',results.length);
}finally{await context.close()}})()
