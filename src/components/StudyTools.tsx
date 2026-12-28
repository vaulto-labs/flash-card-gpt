import {tr} from '../services/vocabulary';
import {useSelector} from 'react-redux';
import type {RootState} from '../store';
import {installationId} from '../services/quickStart';
import React, {useEffect, useState} from 'react';
import {computeStats, loadReviewLogs} from '../services/reviewLog';
import {consentEnabled, setConsent} from '../services/productEvents';
import {changeQueue, QUEUE, readQueue, Word} from '../services/wordQueue';
import {setPendingSelection} from '../services/pendingSelection';
import {useTabAware} from './TabAwareProvider';
import Switch from './ui/Switch';

export function StudySettings() {
  const target = useSelector((s:RootState) => s.settings.translateToLanguage);
  const [prefs,setPrefs]=useState<Record<string,boolean>>({});
  const readingOption=(key:string,label:string,initial:boolean)=>(
    <div className="flex items-center justify-between gap-2 py-1">{label}
      <Switch label={label} checked={prefs[key]??initial} onChange={async v=>{
        const value={...prefs,[key]:v};
        await chrome.storage.local.set({readingPrefs:value});
        setPrefs(value);
      }}/>
    </div>);
  const [inline,setInline] = useState(true);
  const [capture, setCapture] = useState(false);
  const [metrics, setMetrics] = useState(consentEnabled);
  const [remind, setRemind] = useState(false);
  const [error, setError] = useState('');
  const [daily, setDaily] = useState(true);
  useEffect(() => {
    chrome.storage.local.get(['readingPrefs','inlineDisabled','quickSave','studyReminder','vaulto_metrics_enabled']).then(v => {
      setInline(!v.inlineDisabled);
      setPrefs(v.readingPrefs||{});
      setCapture(!!v.quickSave);
      setRemind(!!v.studyReminder);
      setDaily(v.vaulto_metrics_enabled !== false);
    });
  }, []);
  const reminder = async (value: boolean) => {
    setError('');
    if (value && !await new Promise<boolean>(resolve => chrome.permissions.request({permissions:['notifications']}, resolve))) {
      setError(tr('Allow browser notifications for reminders.','Разрешите уведомления для напоминаний.')); return;
    }
    await chrome.storage.local.set({studyReminder:value});
    setRemind(value);
  };
  return <div className="rounded-card border border-line bg-white p-3 text-sm">
    <div className="flex items-center justify-between">{tr('Button on text selection','Кнопка при выделении')}
      <Switch label={tr('Selection popup','Окно перевода')} checked={inline} onChange={async v=>{
        await chrome.storage.local.set({inlineDisabled:!v}); setInline(v);
      }}/></div>
    {inline && <>
      <p className="my-2 text-xs text-gray-500">{tr('Select a word. Alt+Enter saves a free translation. Offline: EN ↔ RU, ES, DE, FR, PT, JA.','Выделите слово. Alt+Enter сохранит бесплатный перевод. Офлайн: EN ↔ RU, ES, DE, FR, PT, JA.')}</p>
      {readingOption('hover',tr('Translate on hover','Перевод при наведении'),false)}
      <details className="my-2">
        <summary className="cursor-pointer font-semibold">YouTube</summary>
        <p className="my-2 text-xs text-gray-500">{tr('Open the transcript to use Vaulto CC. Saved cards include the subtitle and a link to the video.','Откройте расшифровку для Vaulto CC. Карточка сохранит строку субтитров и ссылку на момент видео.')}</p>
        {readingOption('subtitleHover',tr('Hover over subtitles','Перевод при наведении на субтитры'),true)}
        {readingOption('pause',tr('Pause while translating','Пауза на время перевода'),true)}
        {readingOption('autoCC',tr('Enable Vaulto CC with transcript','Включать Vaulto CC с расшифровкой'),false)}
      </details>
    </>}
    <div className="flex items-center justify-between">{tr('Quick save from page','Сохранение из меню')}
      <Switch label={tr('Quick save from page','Сохранение из меню')} checked={capture} onChange={async v=>{
        if (v) await chrome.storage.local.set({quickSave:{target,installation:installationId()}});
        else await chrome.storage.local.remove(['quickSave','capturePending']);
        setCapture(v);
      }} /></div>
    <p className="mb-3 mt-1 text-xs text-gray-500">{tr('Right-click to save without preview. Sends selected text to Vaulto and uses one free card.', 'Сохранение без просмотра через правую кнопку мыши. Выделенный текст отправляется в Vaulto, расходуется одна карточка.')} → {target.toUpperCase()}</p>
    <div className="flex items-center justify-between">{tr('Review reminder · 7 pm','Напоминание в 19:00')}
      <Switch label={tr('Review reminder','Напоминание')} checked={remind} onChange={v => void reminder(v)} /></div>
    <p className="mb-3 mt-1 text-xs text-gray-500">{error || tr('Once a day when the browser is running and cards are due.','Раз в день, если браузер открыт и есть что повторить.')}</p>
    <div className="flex items-center justify-between">{tr('Daily activity count','Ежедневная активность')}
      <Switch label={tr('Daily activity count','Ежедневная активность')} checked={daily} onChange={v=>{setDaily(v);void chrome.storage.local.set({vaulto_metrics_enabled:v});}} /></div>
    <p className="mb-3 mt-1 text-xs text-gray-500">{tr('Sends the day and extension version once per day.','Раз в день отправляются дата и версия расширения.')}</p>
    <div className="flex items-center justify-between">{tr('Share usage counts','Статистика функций')}
      <Switch label={tr('Share usage counts','Статистика функций')} checked={metrics} onChange={v=>{setConsent(v);setMetrics(v);}} /></div>
    <p className="mb-0 mt-1 text-xs text-gray-500">{tr('Optional. Sends event names for opens, returns, dictionary matches, YouTube lookups and saves, generation times, errors, saves, exports and reviews. No words, page URLs or account IDs.','Отправляются события открытия, возврата, словарных совпадений, переводов и сохранений из YouTube, времени генерации, ошибок, сохранения, экспорта и повторения. Без слов, адресов страниц и аккаунтов.')}</p>
  </div>;
}

export function StudyTools({due, start, ownKey}: {due:number; start:()=>void; ownKey:boolean}) {
  const tab = useTabAware();
  type Pending = {id:string;text:string;time:number;failed:boolean};
  const [pending,setPending] = useState<Pending[]>([]);
  const [,refreshPending] = useState(0);
  useEffect(()=>{
    if (!pending.some(p=>!p.failed)) return;
    const timer=setInterval(()=>refreshPending(v=>v+1),5000);
    return ()=>clearInterval(timer);
  },[pending]);
  const [words,setWords] = useState<Word[]>([]);
  const [open,setOpen] = useState(false);
  const [askReview,setAskReview] = useState(false);
  const [reviews,setReviews] = useState(0);
  useEffect(()=>{
    if (tab.storedCards.length<10 && reviews<3) return;
    let active=true;
    void navigator.locks.request('vaulto-review-prompt',async()=>{
      const key='reviewPromptShown';
      if ((await chrome.storage.local.get(key))[key] || !active) return;
      setAskReview(true);
      await chrome.storage.local.set({[key]:true});
    });
    return ()=>{active=false};
  },[tab.storedCards.length,reviews]);
  const [progress,setProgress] = useState({today:0, streak:0});
  useEffect(()=>{
    const load = () => void loadReviewLogs().then(logs=>{
      setReviews(logs.length);
      const stats=computeStats([],logs);
      setProgress({today: stats.today.totalStudied, streak:stats.streak.current});
    });
    load();
    void chrome.storage.local.get('inlinePending').then(v=>setPending(v.inlinePending || []));
    void readQueue().then(setWords);
    const changed = (changes:Record<string, chrome.storage.StorageChange>, area:string) => {
      if(area !== 'local') return;
      if(changes.inlinePending) setPending(changes.inlinePending.newValue || []);
      if(changes[QUEUE]) setWords(changes[QUEUE].newValue || []);
      if(changes.vaulto_review_logs) load();
    };
    chrome.storage.onChanged.addListener(changed);
    return ()=>chrome.storage.onChanged.removeListener(changed);
  },[]);
  const take = async (word:Word) => {
    if (ownKey) await setPendingSelection(word.text);
    else window.dispatchEvent(new CustomEvent('vaulto-choose-word',{detail:word}));
    setOpen(false);
  };
  if (!askReview && !pending.length && !words.length && !tab.storedCards.length) return null;
  return <div className="mx-3 shrink-0 rounded-card border border-line bg-white text-xs">
    {askReview && <div className="border-b border-line p-2">
      <p>{tr('How is Vaulto Cards working for you?', 'Как вам Vaulto Cards?')}</p>
      <div className="flex justify-between mt-1">
        <a className="font-semibold text-accent" href="https://chromewebstore.google.com/detail/ikpgfhigpnnbhkkcljdamfbjnhepgdma/reviews" target="_blank" rel="noreferrer" onClick={()=>setAskReview(false)}>{tr('Write a review','Оставить отзыв')}</a>
        <button onClick={()=>setAskReview(false)}>{tr('Dismiss','Закрыть')}</button>
      </div>
    </div>}
    <div className="flex items-center justify-between gap-1 px-2 py-2">
      <button className="rounded-control bg-accent-subtle px-2 py-1 font-semibold text-accent" onClick={()=>setOpen(!open)} aria-expanded={open}>{tr('Queue','Очередь')} · {words.length}</button>
      <span title="Daily goal: five reviews">{progress.today}/5 {tr('today','сегодня')} · {progress.streak}{tr('d streak',' дн.')}</span>
      <button className="font-semibold text-accent disabled:text-gray-400" onClick={start} disabled={!due || tab.isGeneratingCard}>{tr('Review','Повторить')} {due}</button>
    </div>
    {pending.length>0 && <div role="status" className="max-h-36 overflow-auto border-t border-line px-2 py-1">
      {pending.map(p=>{
        const retry=p.failed || Date.now()-p.time>100000;
        return <div key={p.id} className="flex items-center gap-2 py-1">
          <span className="min-w-0 flex-1 truncate">{retry?tr('Not translated','Нет перевода'):tr('Translating…','Переводим…')} · {p.text}</span>
          {retry && <>
            <button className="text-accent" onClick={()=>void chrome.runtime.sendMessage({action:'retryInline',id:p.id})}>{tr('Retry','Повторить')}</button>
            <button aria-label={tr('Remove','Убрать')} onClick={()=>void chrome.runtime.sendMessage({action:'retryInline',id:p.id,dismiss:true})}>×</button>
          </>}
        </div>;
      })}
    </div>}
    {open && <div className="max-h-36 overflow-auto border-t border-line px-2 py-1">
      <p className="my-1 text-gray-500">{tr('Select text and press Alt+Shift+Q to queue up to 50 words.', 'Выделите текст и нажмите Alt+Shift+Q. В очереди до 50 слов.')}</p>
      {words.map((w,i)=><div key={i} className="flex items-center justify-between gap-2">
        <button disabled={tab.isGeneratingCard} className="truncate py-2 text-left font-medium text-accent" title={w.sentence} onClick={()=>void take(w)}>{w.text}</button>
        <button className="px-2 py-1" aria-label={'Remove '+w.text} onClick={()=>void changeQueue(undefined,w)}>×</button>
      </div>)}
    </div>}
  </div>;
}
