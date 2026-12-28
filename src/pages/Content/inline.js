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

function show(event) {
  if (!event.isTrusted || event.button !== 0 || event.composedPath().includes(popup)) return;
  close();
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed || !chrome.runtime?.id) return;
  const text = selection.toString().trim();
  if (!text || text.length > 240 || !/\p{L}/u.test(text)) return;
  const sensitive = 'input,textarea,select,[contenteditable],[role=textbox]';
  if ([event.target, document.activeElement, selection.anchorNode?.parentElement, selection.focusNode?.parentElement]
    .some(el => el?.closest?.(sensitive))) return;
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  if (!rect.width) return;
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
  footer button{flex:1}footer button:last-child{color:white;background:#225ae6}
  button:hover{filter:brightness(.94)}strong{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`;
  const section = document.createElement('section');
  root.append(style,section);
  document.documentElement.append(host);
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
    note.textContent = action === 'lookup' ? 'Vaulto' : tr('Working…','Готовим…');
    position();
    const r = await ask(action,text).catch(()=>null);
    if (host !== popup || request !== revision) return;
    if (r?.off) return close();
    message.textContent = r?.translation || '';
    if (r?.setup) {
      note.textContent = tr('Choose a language in Vaulto first.','Сначала выберите язык в Vaulto.');
      button(actions,tr('Open panel','Открыть панель'),()=>{void ask('open',text); close();});
    } else if (!r || r.error) {
      note.textContent = r?.error === 'trial_exhausted' ? label.exhausted : label.error;
      button(actions,tr('Open panel','Открыть панель'),()=>{void ask('open',text); close();});
    } else if (r.saved) {
      note.textContent = '✓ ' + (r.duplicate ? label.duplicate : label.saved);
      setTimeout(()=>{ if (popup === host && !section.matches(':focus-within')) close(); },r.duplicate ? 4500 : 2200);
    } else {
      note.textContent = r.translation ? tr('Preview · no extra credit to save','Предпросмотр · сохранение бесплатно')
        : 'Vaulto → '+r.target.toUpperCase()+tr(' · Either action sends this text and uses 1 free card.',' · Любая кнопка отправит текст и спишет 1 бесплатную карточку.');
      if (!r.translation) {
        void localHint(r.target,request).catch(()=>{});
        button(actions,label.preview,()=>run('preview'));
      }
      button(actions,label.save,()=>run(r.translation ? 'commit' : 'save'));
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
document.addEventListener('mouseup',e=>{if(enabled) show(e);});
document.addEventListener('pointerdown',e=>{if(popup && !e.composedPath().includes(popup))close();},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
window.addEventListener('scroll',e=>{if(popup && !e.composedPath().includes(popup))close();},true);
window.addEventListener('resize',close);
