import {installCaptions} from './youtube';
import {tr} from '../../services/vocabulary';

let popup, resumeVideo, quickSave, hoverTimer, hoverBounds, leaveTimer;
let prefs={};
const youtube=/(^|\.)youtube\.com$/.test(location.hostname);
const subtitleSelector='[data-vaulto-subtitle], .ytp-caption-segment, transcript-segment-view-model, ytd-transcript-segment-renderer';

const close = () => { popup?.remove(); popup = null; quickSave=null; hoverBounds=null; clearTimeout(leaveTimer);leaveTimer=null;clearTimeout(hoverTimer);
  const video=resumeVideo;
  resumeVideo=null;
  if(video?.isConnected && video.paused && !video.ended && !document.hidden) void video.play().catch(()=>{});
};

const label = {
  save: tr('+ Save', '+ Сохранить'),
  preview: tr('Translate', 'Перевести'),
  saved: tr('Saved', 'Сохранено'),
  duplicate: tr('Already saved', 'Уже в карточках'),
  error: tr('Could not translate. Try in the panel.', 'Не удалось перевести. Откройте панель.'),
  exhausted: tr('No free cards left', 'Бесплатные карточки закончились'),
};

function show(event, caption) {
  if (!event.isTrusted || event.button !== 0 || event.composedPath().includes(popup)) return;
  close();
  if (caption) return render(caption.text,caption.rect,caption);
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed || !chrome.runtime?.id) return;
  const text = selection.toString().trim();
  if (!text || text.length > 240 || !/\p{L}/u.test(text)) return;
  const sensitive = 'input,textarea,select,[contenteditable],[role=textbox]';
  if ([event.target, document.activeElement, selection.anchorNode?.parentElement, selection.focusNode?.parentElement]
    .some(el => el?.closest?.(sensitive))) return;
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  if (!rect.width) return;
  render(text,rect);
}
function render(text,rect,caption) {
  const source=caption?.source || (caption?.context?'':document.documentElement.lang.split('-')[0].toLowerCase());
  let custom='';
  const ask=(action,text)=>chrome.runtime.sendMessage({action:'vocabulary.'+action,text,source,
    custom:action==='custom'?custom:undefined,context:caption?.context});
  if(caption?.context && prefs.pause!==false){
    const video=document.querySelector('#movie_player video');
    if(video && !video.paused && !video.ended){ video.pause(); resumeVideo=video; }
  }
  if(caption?.hover) hoverBounds=rect;
  const host = popup = document.createElement('div');
  host.style.cssText = 'all:initial!important;position:fixed!important;z-index:2147483647!important';
  const root = host.attachShadow({mode:'closed'});
  const style = document.createElement('style');
  style.textContent = `
  section{font:14px/1.4 system-ui;color:#152746;background:white;border:1px solid #d9e3f5;
    border-radius:15px;box-shadow:0 6px 28px #15274630;padding:12px;width:min(285px,calc(100vw - 46px));
    overflow-wrap:anywhere;max-height:45vh;overflow:auto}
  header,footer{display:flex;align-items:center;gap:8px}header{justify-content:space-between}
  small{display:block;color:#52637b;font-size:12px;margin:5px 0}
  button{font:600 13px system-ui;cursor:pointer;background:#edf3ff;border:0;border-radius:9px;padding:8px;color:#1749be}
  footer{flex-wrap:wrap}footer button{flex:auto}footer button:last-child{color:white;background:#225ae6}
  input{width:100%;box-sizing:border-box;padding:8px;border:1px solid #acc0da;border-radius:8px;font:14px system-ui;color:inherit;background:transparent}
  @media(prefers-color-scheme:dark){section{background:#172233;color:#f2f6ff;border-color:#43516a}small{color:#c1cbe0}button{background:#2b3b58;color:#d7e6ff}}
  button:hover{filter:brightness(.94)}strong{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`;
  const section = document.createElement('section');
  root.append(style,section);
  (document.fullscreenElement || document.documentElement).append(host);
  function add(parent,tag,value='') {
    const el = document.createElement(tag);
    el.textContent = value;
    parent.append(el);
    return el;
  }
  function button(parent,title,fn) {
    const el = add(parent,'button',title);
    el.onclick = e => { if (e.isTrusted && host === popup) fn(); };
    return el;
  }
  const header = add(section,'header');
  add(header,'strong',text);
  button(header,'×',close);
  const message = add(section,'div');
  const note = add(section,'small');
  const actions = add(section,'footer');
  function position() {
    const {width,height} = section.getBoundingClientRect();
    host.style.setProperty('left', Math.max(6,Math.min(rect.left,innerWidth-width-8))+'px','important');
    host.style.setProperty('top', Math.max(6,rect.bottom+height+10 < innerHeight ? rect.bottom+7 : rect.top-height-7)+'px','important');
  }
  // Only use a model already installed in this browser. Never initiate a download.
  let revision = 0;
  async function localHint(target, request) {
    const sourceLanguage = source;
    if (!globalThis.Translator || !sourceLanguage || sourceLanguage === target) return;
    const pair = {sourceLanguage,targetLanguage:target};
    if (await Translator.availability(pair) !== 'available' || host !== popup || request!==revision) return;
    const translator = await Translator.create(pair);
    try {
      const hint = await translator.translate(text);
      if (host === popup && request===revision && hint && hint!==text) {
        const input=message.querySelector('input');
        if (input && !input.value) {
          input.value=hint;
          input.dispatchEvent(new Event('input'));
          note.textContent=tr('Translated on device','Переведено на устройстве');
        }
        position();
      }
    } finally { translator.destroy(); }
  }
  async function run(action) {
    quickSave=null;
    if(action!=='lookup'){hoverBounds=null;clearTimeout(leaveTimer);}
    const request = ++revision;
    actions.replaceChildren();
    note.textContent = action === 'lookup' ? 'Vaulto' : action==='preview' ? tr('Translating…','Переводим…') :
      tr('Saving in the background. You can keep reading.', 'Сохраняем в фоне. Можно читать дальше.');
    position();
    const r = await ask(action,text).catch(()=>null);
    if (host !== popup || request !== revision) return;
    if (r?.off) return close();
    message.textContent = r?.translation || (r?.hint ? tr('Dictionary · ','Словарь · ')+r.hint : '');
    if (r?.setup) {
      note.textContent = tr('Choose a language in Vaulto first.','Сначала выберите язык в Vaulto.');
      button(actions,tr('Open panel','Открыть панель'),()=>{void ask('open',text); close();});
    } else if (!r || r.error) {
      note.textContent = r?.error === 'pending_full' ? tr('Clear pending translations in Vaulto.','Освободите место в списке переводов Vaulto.') :
        r?.error === 'trial_exhausted' ? label.exhausted : label.error;
      button(actions,tr('Open panel','Открыть панель'),()=>{void ask('open',text); close();});
    } else if (r.saved) {
      note.textContent = '✓ ' + (r.duplicate ? label.duplicate : label.saved);
      setTimeout(()=>{ if (popup === host) close(); },r.duplicate ? 4000 : caption ? 750 : 2000);
    } else {
      if (r.translation) {
        note.textContent = tr('Preview · no extra credit to save','Предпросмотр · сохранение бесплатно');
        button(actions,label.save,()=>run('commit'));
      } else {
        note.textContent = tr('AI sends text to Vaulto · 1 credit','ИИ отправляет текст в Vaulto · 1 карточка');
        let input;
        if (!r.hint) {
          input=add(message,'input');
          input.dir='auto';
          input.maxLength=400;
          input.placeholder=tr('Your translation','Свой перевод')+' → '+r.target.toUpperCase();
          input.setAttribute('aria-label',input.placeholder);
          void localHint(r.target,request).catch(()=>{});
          button(actions,'Google Translate ↗',()=>{
            const query=new URLSearchParams({sl:'auto',tl:r.target,text,op:'translate'});
            window.open('https://translate.google.com/?'+query,'_blank','noopener,noreferrer');
          });
        }
        button(actions,tr('AI preview','Пример с ИИ'),()=>run('preview'));
        if(!r.hint) button(actions,tr('Save with AI','Сохранить с ИИ'),()=>run('save'));
        quickSave=()=>{
          if(host!==popup || request!==revision)return;
          if(input && !input.value.trim())return input.focus();
          custom=input?.value.trim() || '';
          void run(input?'custom':'dictionary');
        };
        const save=button(actions,tr('Save free','Сохранить бесплатно'),quickSave);
        if(caption?.context) add(section,'small',tr('Includes subtitle and video link','Со строкой субтитров и ссылкой на видео'));
        save.title=tr('Save free · Alt+Enter','Сохранить бесплатно · Alt+Enter');
        if(input) {
          save.hidden=true;
          input.onfocus=()=>{hoverBounds=null;clearTimeout(leaveTimer);};
          input.oninput=()=>{save.hidden=!input.value.trim();position();};
          input.onkeydown=e=>{if(e.isTrusted && e.key==='Enter' && !e.isComposing){e.stopPropagation();quickSave?.();}};
        }
      }
    }
    position();
  }
  void run('lookup');
}
let enabled = false;
chrome.storage.local.get(['inlineDisabled','readingPrefs']).then(v=>{enabled=!v.inlineDisabled;prefs=v.readingPrefs||{};});
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local' && changes.readingPrefs) prefs=changes.readingPrefs.newValue||{};
  if (area==='local' && changes.inlineDisabled) {
    enabled=!changes.inlineDisabled.newValue;
    if (!enabled) close();
  }
});
// Alt/Option-click works even when the player's subtitles cannot be selected.
function captionWord(e,hover=false) {
  if ((!hover && (!e.altKey || e.button!==0)) || !e.isTrusted || !enabled) return;
  const node=document.caretRangeFromPoint(e.clientX,e.clientY);
  const line=node?.startContainer;
  if(line?.nodeType!==Node.TEXT_NODE) return;
  const el=line.parentElement;
  const segment=youtube && el?.closest(subtitleSelector);
  if(!segment && (!hover || !prefs.hover || el?.closest('input,textarea,select,button,a,[contenteditable],[role=textbox]'))) return;
  if(line.length>5000) return;
  for(const part of new Intl.Segmenter(undefined,{granularity:'word'}).segment(line.data)) {
    if (!part.isWordLike || part.segment.length>240) continue;
    const range=document.createRange();
    range.setStart(line,part.index);
    range.setEnd(line,part.index+part.segment.length);
    const rect=Array.from(range.getClientRects()).find(r=>e.clientX>=r.left && e.clientX<=r.right && e.clientY>=r.top && e.clientY<=r.bottom);
    if(!rect) continue;
    if(!segment) return {text:part.segment,rect};
    const stamp=segment.querySelector('.ytwTranscriptSegmentViewModelTimestamp,.segment-timestamp')?.textContent.trim();
    const seconds=stamp?stamp.split(':').reduce((t,n)=>t*60+Number(n),0):document.querySelector('#movie_player video')?.currentTime;
    const sentence=(segment.querySelector('.ytAttributedStringHost,.segment-text')||segment).textContent.trim().slice(0,400);
    return {text:part.segment,rect,context:{sentence,time:Math.floor(seconds||0)}};
  }
}
document.addEventListener('mousemove',e=>{
  clearTimeout(hoverTimer);
  if(!e.isTrusted || !enabled)return;
  if(popup && hoverBounds){
    const r=hoverBounds;
    const inside=e.composedPath().includes(popup) || (e.clientX>=r.left-5 && e.clientX<=r.right+5 && e.clientY>=r.top-6 && e.clientY<=r.bottom+6);
    if(inside){clearTimeout(leaveTimer);leaveTimer=null;}
    else if(!leaveTimer)leaveTimer=setTimeout(()=>{leaveTimer=null;if(hoverBounds)close();},650);
    return;
  }
  if(popup || e.buttons || e.altKey) return;
  const onSubtitle=youtube && e.target.closest?.(subtitleSelector);
  if(onSubtitle ? prefs.subtitleHover===false : !prefs.hover) return;
  hoverTimer=setTimeout(()=>{
    if(popup || !document.hasFocus() || !getSelection()?.isCollapsed)return;
    const word=captionWord(e,true);
    if(word) render(word.text,word.rect,{...word,hover:true});
  },550);
},{passive:true});
document.addEventListener('mouseleave',()=>{clearTimeout(hoverTimer);if(hoverBounds)close();});
document.addEventListener('keydown',e=>{
  if(e.isTrusted && e.altKey && e.key==='Enter' && quickSave){
    e.preventDefault();e.stopImmediatePropagation();quickSave();
  }
},true);
if (youtube) {
  installCaptions(()=>enabled,()=>prefs.autoCC===true);
  const captions=document.createElement('style');
  captions.textContent='.ytp-caption-segment{pointer-events:auto!important;cursor:help!important}';
  window.addEventListener('keydown',e=>{
    if(enabled && e.key==='Alt' && !captions.isConnected) document.documentElement.append(captions);
  },true);
  window.addEventListener('keyup',e=>{if(!e.altKey) captions.remove()},true);
  window.addEventListener('blur',()=>captions.remove());
  for(const type of ['mousedown','mouseup','click']) document.addEventListener(type,e=>{
    const word=captionWord(e);
    if (!word) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if(type==='mousedown') show(e,word);
  },true);
}
document.addEventListener('mouseup',e=>{if(enabled && !e.altKey) show(e);});
document.addEventListener('pointerdown',e=>{if(popup && !e.composedPath().includes(popup))close();},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
window.addEventListener('scroll',e=>{if(popup && !e.composedPath().includes(popup))close();},true);
window.addEventListener('resize',close);
document.addEventListener('yt-navigate-start',()=>{resumeVideo=null;close();});
