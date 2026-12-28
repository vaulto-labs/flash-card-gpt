import {installCaptions} from './youtube';
import {tr} from '../../services/vocabulary';

let popup;
const close = () => { popup?.remove(); popup = null; };
const ask = (action, text) => chrome.runtime.sendMessage({action: 'vocabulary.' + action, text});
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
  if (caption) return render(caption.text,caption.rect);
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
function render(text,rect) {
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
    const sourceLanguage = document.documentElement.lang.split('-')[0].toLowerCase();
    if (!globalThis.Translator || !sourceLanguage || sourceLanguage === target) return;
    const pair = {sourceLanguage,targetLanguage:target};
    if (await Translator.availability(pair) !== 'available' || host !== popup || request!==revision) return;
    const translator = await Translator.create(pair);
    try {
      const hint = await translator.translate(text);
      if (host === popup && request===revision && hint && hint!==text) {
        message.textContent = tr('On device: ','На устройстве: ') + hint;
        position();
      }
    } finally { translator.destroy(); }
  }
  async function run(action) {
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
      setTimeout(()=>{ if (popup === host && !section.matches(':focus-within')) close(); },r.duplicate ? 4500 : 2200);
    } else {
      if (r.translation) {
        note.textContent = tr('Preview · no extra credit to save','Предпросмотр · сохранение бесплатно');
        button(actions,label.save,()=>run('commit'));
      } else {
        note.textContent = tr('Translation is free. AI sends the text to Vaulto and uses 1 credit.',
          'Перевод бесплатный. ИИ отправит текст в Vaulto и спишет 1 карточку.');
        if (r.hint) {
          button(actions,tr('Save free','Сохранить бесплатно'),()=>run('dictionary'));
        } else {
          void localHint(r.target,request).catch(()=>{});
          button(actions,'Google Translate ↗',()=>{
            const query=new URLSearchParams({sl:'auto',tl:r.target,text,op:'translate'});
            window.open('https://translate.google.com/?'+query,'_blank','noopener,noreferrer');
          });
        }
        button(actions,tr('AI preview','Пример с ИИ'),()=>run('preview'));
        button(actions,tr('Save with AI','Сохранить с ИИ'),()=>run('save'));
      }
    }
    position();
  }
  void run('lookup');
}
let enabled = false;
chrome.storage.local.get('inlineDisabled').then(v=>{enabled=!v.inlineDisabled;});
chrome.storage.onChanged.addListener((changes,area)=>{
  if (area==='local' && changes.inlineDisabled) {
    enabled=!changes.inlineDisabled.newValue;
    if (!enabled) close();
  }
});
// Alt/Option-click works even when the player's subtitles cannot be selected.
function captionWord(e) {
  if (!e.altKey || e.button!==0 || !e.isTrusted || !enabled) return;
  const node=document.caretRangeFromPoint(e.clientX,e.clientY);
  const line=node?.startContainer;
  if (line?.nodeType!==Node.TEXT_NODE ||
      !line.parentElement?.closest('[data-vaulto-subtitle], .ytp-caption-segment, transcript-segment-view-model, ytd-transcript-segment-renderer, .yt-core-attributed-string[role="text"] .segment-text')) return;
  for(const part of new Intl.Segmenter(undefined,{granularity:'word'}).segment(line.data)) {
    if (!part.isWordLike || part.segment.length>240) continue;
    const range=document.createRange();
    range.setStart(line,part.index);
    range.setEnd(line,part.index+part.segment.length);
    const rect=Array.from(range.getClientRects()).find(r=>e.clientX>=r.left && e.clientX<=r.right && e.clientY>=r.top && e.clientY<=r.bottom);
    if(rect) return {text:part.segment,rect};
  }
}
if (/(^|\.)youtube\.com$/.test(location.hostname)) {
  installCaptions(()=>enabled);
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
