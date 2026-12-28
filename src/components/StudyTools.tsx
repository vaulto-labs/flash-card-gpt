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
  const [inline,setInline] = useState(true);
  const [capture, setCapture] = useState(false);
  const [metrics, setMetrics] = useState(consentEnabled);
  const [remind, setRemind] = useState(false);
  const [error, setError] = useState('');
  const [daily, setDaily] = useState(true);
  useEffect(() => {
    chrome.storage.local.get(['inlineDisabled','quickSave','studyReminder','vaulto_metrics_enabled']).then(v => {
      setInline(!v.inlineDisabled);
      setCapture(!!v.quickSave);
      setRemind(!!v.studyReminder);
      setDaily(v.vaulto_metrics_enabled !== false);
    });
  }, []);
  const reminder = async (value: boolean) => {
    setError('');
    if (value && !await new Promise<boolean>(resolve => chrome.permissions.request({permissions:['notifications']}, resolve))) {
      setError('Allow notifications in Chrome to enable reminders.'); return;
    }
    await chrome.storage.local.set({studyReminder:value});
    setRemind(value);
  };
  return <div className="rounded-card border border-line bg-white p-3 text-sm">
    <div className="flex items-center justify-between">{tr('Button on text selection','Кнопка при выделении')}
      <Switch label={tr('Selection popup','Окно перевода')} checked={inline} onChange={async v=>{
        await chrome.storage.local.set({inlineDisabled:!v}); setInline(v);
      }}/></div>
    <p className="mb-3 mt-1 text-xs text-gray-500">{tr('Only a click sends selected text to Vaulto. New translations use one free card.', 'Текст отправляется в Vaulto только по нажатию. Новый перевод расходует одну бесплатную карточку.')}</p>
    <div className="flex items-center justify-between">{tr('Quick save from page','Сохранение из меню')}
      <Switch label="Quick save from page" checked={capture} onChange={async v=>{
        if (v) await chrome.storage.local.set({quickSave:{target,installation:installationId()}});
        else await chrome.storage.local.remove(['quickSave','capturePending']);
        setCapture(v);
      }} /></div>
    <p className="mb-3 mt-1 text-xs text-gray-500">{tr('Right-click to save without preview. Sends selected text to Vaulto and uses one free card.', 'Сохранение без просмотра через правую кнопку мыши. Выделенный текст отправляется в Vaulto, расходуется одна карточка.')} → {target.toUpperCase()}</p>
    <div className="flex items-center justify-between">{tr('Review reminder · 7 pm','Напоминание в 19:00')}
      <Switch label="Review reminder" checked={remind} onChange={v => void reminder(v)} /></div>
    <p className="mb-3 mt-1 text-xs text-gray-500">{error || tr('Once a day when the browser is running and cards are due.','Раз в день, если браузер открыт и есть что повторить.')}</p>
    <div className="flex items-center justify-between">{tr('Daily activity count','Ежедневная активность')}
      <Switch label="Daily activity count" checked={daily} onChange={v=>{setDaily(v);void chrome.storage.local.set({vaulto_metrics_enabled:v});}} /></div>
    <p className="mb-3 mt-1 text-xs text-gray-500">{tr('Sends the day and extension version once per day.','Раз в день отправляются дата и версия расширения.')}</p>
    <div className="flex items-center justify-between">{tr('Share usage counts','Статистика функций')}
      <Switch label="Share usage counts" checked={metrics} onChange={v=>{setConsent(v);setMetrics(v);}} /></div>
    <p className="mb-0 mt-1 text-xs text-gray-500">{tr('Optional. Sends event names for opens, returns, generation times, errors, saves, exports and reviews. No words, page URLs or account IDs.','Отправляются события открытия, возврата, времени генерации, ошибок, сохранения, экспорта и повторения. Без слов, адресов страниц и аккаунтов.')}</p>
  </div>;
}

export function StudyTools({due, start, ownKey}: {due:number; start:()=>void; ownKey:boolean}) {
  const tab = useTabAware();
  const [words,setWords] = useState<Word[]>([]);
  const [open,setOpen] = useState(false);
  const [progress,setProgress] = useState({today:0, streak:0});
  useEffect(()=>{
    const load = () => void loadReviewLogs().then(logs=>{
      const stats=computeStats([],logs);
      setProgress({today: stats.today.totalStudied, streak:stats.streak.current});
    });
    load();
    void readQueue().then(setWords);
    const changed = (changes:Record<string, chrome.storage.StorageChange>, area:string) => {
      if(area !== 'local') return;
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
  if (!words.length && !tab.storedCards.length) return null;
  return <div className="mx-3 shrink-0 rounded-card border border-line bg-white text-xs">
    <div className="flex items-center justify-between gap-1 px-2 py-2">
      <button className="rounded-control bg-accent-subtle px-2 py-1 font-semibold text-accent" onClick={()=>setOpen(!open)} aria-expanded={open}>{tr('Queue','Очередь')} · {words.length}</button>
      <span title="Daily goal: five reviews">{progress.today}/5 {tr('today','сегодня')} · {progress.streak}{tr('d streak',' дн.')}</span>
      <button className="font-semibold text-accent disabled:text-gray-400" onClick={start} disabled={!due || tab.isGeneratingCard}>{tr('Review','Повторить')} {due}</button>
    </div>
    {open && <div className="max-h-36 overflow-auto border-t border-line px-2 py-1">
      <p className="my-1 text-gray-500">{tr('Select text and press Alt+Shift+Q to queue up to 50 words.', 'Выделите текст и нажмите Alt+Shift+Q. В очереди до 50 слов.')}</p>
      {words.map((w,i)=><div key={i} className="flex items-center justify-between gap-2">
        <button disabled={tab.isGeneratingCard} className="truncate py-2 text-left font-medium text-accent" title={w.sentence} onClick={()=>void take(w)}>{w.text}</button>
        <button className="px-2 py-1" aria-label={'Remove '+w.text} onClick={()=>void changeQueue(undefined,w)}>×</button>
      </div>)}
    </div>}
  </div>;
}
