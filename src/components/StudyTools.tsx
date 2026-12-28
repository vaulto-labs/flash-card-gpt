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
  const [capture, setCapture] = useState(false);
  const [metrics, setMetrics] = useState(consentEnabled);
  const [remind, setRemind] = useState(false);
  const [error, setError] = useState('');
  const [daily, setDaily] = useState(true);
  useEffect(() => {
    chrome.storage.local.get(['quickSave','studyReminder','vaulto_metrics_enabled']).then(v => {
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
    <div className="flex items-center justify-between">Quick save from page
      <Switch label="Quick save from page" checked={capture} onChange={async v=>{
        if (v) await chrome.storage.local.set({quickSave:{target,installation:installationId()}});
        else await chrome.storage.local.remove(['quickSave','capturePending']);
        setCapture(v);
      }} /></div>
    <p className="mb-3 mt-1 text-xs text-gray-500">Adds a right-click command. It sends the selected text to Vaulto, uses one free card and saves the translation in {target.toUpperCase()} without a preview or image. Check AI answers in Cards.</p>
    <div className="flex items-center justify-between">Review reminder · 7 pm
      <Switch label="Review reminder" checked={remind} onChange={v => void reminder(v)} /></div>
    <p className="mb-3 mt-1 text-xs text-gray-500">{error || 'Once a day if cards are due and Chrome is running.'}</p>
    <div className="flex items-center justify-between">Daily activity count
      <Switch label="Daily activity count" checked={daily} onChange={v=>{setDaily(v);void chrome.storage.local.set({vaulto_metrics_enabled:v});}} /></div>
    <p className="mb-3 mt-1 text-xs text-gray-500">Sends the day and extension version once per day.</p>
    <div className="flex items-center justify-between">Share usage counts
      <Switch label="Share usage counts" checked={metrics} onChange={v=>{setConsent(v);setMetrics(v);}} /></div>
    <p className="mb-0 mt-1 text-xs text-gray-500">Optional. Sends event names for opens, returns, generation times, errors, saves, exports and reviews. No words, page URLs or account IDs.</p>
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
  return <div className="mx-3 shrink-0 rounded-card border border-line bg-white text-xs">
    <div className="flex items-center justify-between gap-1 px-2 py-2">
      <button className="rounded-control bg-accent-subtle px-2 py-1 font-semibold text-accent" onClick={()=>setOpen(!open)} aria-expanded={open}>Queue · {words.length}</button>
      <span title="Daily goal: five reviews">{progress.today}/5 today · {progress.streak}d streak</span>
      <button className="font-semibold text-accent disabled:text-gray-400" onClick={start} disabled={!due || tab.isGeneratingCard}>Review {due}</button>
    </div>
    {open && <div className="max-h-36 overflow-auto border-t border-line px-2 py-1">
      <p className="my-1 text-gray-500">Select text, then right-click → Queue in Vaulto. Up to 50 on this device.</p>
      {words.map((w,i)=><div key={i} className="flex items-center justify-between gap-2">
        <button disabled={tab.isGeneratingCard} className="truncate py-2 text-left font-medium text-accent" title={w.sentence} onClick={()=>void take(w)}>{w.text}</button>
        <button className="px-2 py-1" aria-label={'Remove '+w.text} onClick={()=>void changeQueue(undefined,w)}>×</button>
      </div>)}
    </div>}
  </div>;
}
