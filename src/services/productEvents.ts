// Only a closed event name leaves the device. No installation ID, content or URL.
type EventName = 'youtube_saved' | 'youtube_lookup' | 'dictionary_hit' | 'first_card_saved' | 'fifth_card_saved' | 'extension_opened' | 'generation_started' | 'generation_completed'
  | 'generation_failed' | 'generation_cancelled' | 'generation_rejected' | 'card_saved'
  | 'second_card_created' | 'anki_exported' | 'file_exported' | 'review_completed'
  | 'trial_exhausted' | 'opted_in' | 'return_d1' | 'return_d7' | 'return_d30'
  | 'ready_under_5s' | 'ready_under_15s' | 'ready_under_30s' | 'ready_over_30s';

const key = 'vaulto_product_consent';
const stateKey = 'vaulto_event_state_v1';
const day = () => Math.floor(Date.now() / 86400000);
export const consentEnabled = () => {
  try { return localStorage.getItem(key) === 'yes'; } catch { return false; }
};

type Counters = {saves?:number;start:number; first?:string; returned?:number; recent?:string[]};
const lock = (fn:()=>Promise<void>) => navigator.locks.request(stateKey,fn).catch(()=>{});
const send = (event:EventName) => {
  void fetch('https://api-cards.vaultonote.com/metrics/event', {
    method:'POST', credentials:'omit', referrerPolicy:'no-referrer', redirect:'error',
    headers:{'Content-Type':'application/json'}, body:JSON.stringify({event}), keepalive:true,
  }).catch(()=>{});
};

// Panel and service worker share consent and the same locally deduplicated counters.
// No card ID or first-use date is transmitted.
function count(events: EventName[], id?:string, visit=false) {
  if (typeof window!=='undefined' && !consentEnabled()) return;
  void lock(async()=>{
    const state:Counters|undefined=(await chrome.storage.local.get(stateKey))[stateKey];
    if (!state) return;
    if (id) {
      if (state.recent?.includes(id)) return;
      state.recent=[id,...(state.recent || [])].slice(0,100);
      state.saves=(state.saves??(state.first==='done'?2:state.first?1:0))+1;
      if(state.saves===1) events.push('first_card_saved');
      if(state.saves===5) events.push('fifth_card_saved');
      if (!state.first) state.first=id;
      else if (state.first!==id && state.first!=='done') {
        state.first='done';
        events.push('second_card_created');
      }
    }
    const elapsed=day()-state.start;
    if (visit && state.returned!==day() && (elapsed===1 || elapsed===7 || elapsed===30)) {
      state.returned=day();
      events.push(elapsed===1?'return_d1':elapsed===7?'return_d7':'return_d30');
    }
    if (visit || id) await chrome.storage.local.set({[stateKey]:state});
    events.forEach(send);
  });
}

export function track(event:EventName) { count([event],undefined,event==='generation_started'); }

export function setConsent(on:boolean) {
  localStorage.setItem(key,on?'yes':'no');
  for(const suffix of ['_returned','_firstCard','_start']) localStorage.removeItem(key+suffix);
  void lock(async()=>{
    if (!on) return chrome.storage.local.remove(stateKey);
    await chrome.storage.local.set({[stateKey]:{start:day()}});
    if (consentEnabled()) send('opted_in');
  });
}

export function opened() {
  if (!consentEnabled()) return;
  void lock(async()=>{
    if ((await chrome.storage.local.get(stateKey))[stateKey] || !consentEnabled()) return;
    const old=localStorage.getItem(key+'_firstCard');
    await chrome.storage.local.set({[stateKey]:{
      start:Number(localStorage.getItem(key+'_start')) || day(),
      returned:Number(localStorage.getItem(key+'_returned')),
      first:old, recent:old && old!=='done'?[old]:[],
    }});
  });
  count(['extension_opened'],undefined,true);
}

export function saved(id:string) { count(['card_saved'],id,true); }

export function completed(start:number) {
  const ms=Date.now()-start;
  count(['generation_completed',ms<5000?'ready_under_5s':ms<15000?'ready_under_15s':ms<30000?'ready_under_30s':'ready_over_30s']);
}
