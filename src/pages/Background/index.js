import {getDefaultTranslationLanguage} from '../../data/languages';
import {dictionaryHint,dictionaryCard} from '../../services/localDictionary';
import {completed,track,saved} from '../../services/productEvents';
import {existingWord} from '../../services/vocabulary';
import { changeQueue } from '../../services/wordQueue';
import { installReminders } from '../../services/studyReminders';
import {quickCapture, TrialError} from '../../services/quickStart';
// src/pages/Background/index.js
import { recordDailyActivity } from '../../services/usageMetrics';
import { dropScope } from '../../services/cardImageStore';
import { setPendingSelection } from '../../services/pendingSelection';
import { GET_PAGE_SELECTION } from '../../services/pageContextBridge';

// Mirrors TAB_STORAGE_KEY_PREFIX/LOCAL_STORAGE_KEY/BACKGROUND_MERGE_STORED_CARDS_ACTION in
// the cards storage middleware — these were dropped by a past refactor that removed the
// floating-window view-prefs block above them without noticing the rest of the file (tab
// cleanup, the cross-context card merge, proxied fetch/retry) still needed them.
installReminders();
const TAB_CARDS_KEY_PREFIX = 'anki_tab_cards';
const STORED_CARDS_KEY = 'anki_stored_cards';
const MERGE_STORED_CARDS_ACTION = 'mergeStoredCards';
const activeFetchControllers = new Map();
const CONTENT_SCRIPT_RETRY_DELAY_MS = 120;
const CONTENT_SCRIPT_MAX_ATTEMPTS = 12;
let storedCardsMergeQueue = Promise.resolve();

function parseStoredCards(value) {
  if (typeof value !== 'string') {
    return [];
  }

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_error) {
    return [];
  }
}

function serializeStoredCards(cards) {
  return JSON.stringify(cards, (_key, value) => {
    if (value instanceof Date) {
      return value.toISOString();
    }
    return value;
  });
}

function enqueueStoredCardsMerge(task) {
  storedCardsMergeQueue = storedCardsMergeQueue
    .catch(() => undefined)
    .then(task);

  return storedCardsMergeQueue;
}

function readStoredCardsSnapshot() {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get([STORED_CARDS_KEY], (result) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }

      resolve(parseStoredCards(result[STORED_CARDS_KEY]));
    });
  });
}

function writeStoredCardsSnapshot(cards) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set({
      [STORED_CARDS_KEY]: serializeStoredCards(cards),
    }, () => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }

      resolve();
    });
  });
}

function configureActionForTab(tab) {
  if (!tab || tab.id == null) return;
  const url = tab.url || '';
  const isHttp = url.startsWith('http://') || url.startsWith('https://');
  if (isHttp) {
    chrome.action.setPopup({ tabId: tab.id, popup: '' });
    chrome.action.setTitle({ tabId: tab.id, title: chrome.i18n.getMessage('actionTitle') });
  } else {
    chrome.action.setPopup({ tabId: tab.id, popup: 'popup.html' });
    chrome.action.setTitle({ tabId: tab.id, title: chrome.i18n.getMessage('actionUnavailable') });
  }
}

function isMissingContentScriptError(errorMessage) {
  if (!errorMessage) return false;
  return errorMessage.includes('Could not establish connection')
    || errorMessage.includes('Receiving end does not exist');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sendMessageToTab(tabId, message) {
  return new Promise((resolve, reject) => {
    try {
      chrome.tabs.sendMessage(tabId, message, (response) => {
        const errorMessage = chrome.runtime.lastError?.message;
        if (errorMessage) {
          reject(new Error(errorMessage));
          return;
        }
        resolve(response);
      });
    } catch (error) {
      reject(error);
    }
  });
}

async function sendMessageToTabWithRetry(tabId, message, maxAttempts = CONTENT_SCRIPT_MAX_ATTEMPTS) {
  let lastError = null;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await sendMessageToTab(tabId, message);
    } catch (error) {
      lastError = error;
      const errorMessage = error instanceof Error ? error.message : String(error);
      if (!isMissingContentScriptError(errorMessage) || attempt === maxAttempts - 1) {
        throw error;
      }
      await sleep(CONTENT_SCRIPT_RETRY_DELAY_MS);
    }
  }

  throw lastError || new Error('Failed to deliver message to content script');
}

const CREATE_CARD_MENU_ID = 'vaulto-create-card-from-selection';
const HTTP_URL_PATTERNS = ['http://*/*', 'https://*/*'];

function registerContextMenu() {
  try {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: 'quick-save', title: chrome.i18n.getMessage('quickSave'), visible: false,
        contexts: ['selection'], documentUrlPatterns: HTTP_URL_PATTERNS,
      }, configureQuickSave);
      chrome.contextMenus.create({
        id: 'queue-word', title: chrome.i18n.getMessage('queueWord'),
        contexts: ['selection'], documentUrlPatterns: HTTP_URL_PATTERNS,
      });
      chrome.contextMenus.create({
        id: CREATE_CARD_MENU_ID,
        title: chrome.i18n.getMessage('contextMenuCreate'),
        contexts: ['selection'],
        documentUrlPatterns: HTTP_URL_PATTERNS,
      });
    });
  } catch (error) {
    console.error('Failed to register context menu:', error);
  }
}

// Opens the native side panel and parks the selection for it to pick up. `sidePanel.open`
// must be called while the user gesture is still live, so it goes first and the slower work
// (asking the page for the exact selection) happens after.
function createCardFromSelection(tabId, selectionText) {
  if (tabId == null) return;

  void recordDailyActivity();

  try {
    chrome.sidePanel.open({ tabId }).catch((error) => {
      console.error('Failed to open the side panel:', error);
    });
  } catch (error) {
    console.error('Failed to open the side panel:', error);
  }

  // The menu's selectionText is truncated by Chrome, so prefer the live selection and fall
  // back only when the page cannot answer.
  sendMessageToTabWithRetry(tabId, { action: GET_PAGE_SELECTION })
    .then((response) => (response && response.ok && response.text) || selectionText || '')
    .catch(() => selectionText || '')
    .then((text) => {
      if (text) {
        return setPendingSelection(text);
      }
      return undefined;
    })
    .catch((error) => console.error('Failed to hand the selection to the panel:', error));
}

// The only two callers of createCardFromSelection — also dropped by the same past refactor,
// leaving the context menu item and the Alt+C shortcut both registered (they still show up
// in the UI) but wired to nothing.
async function configureQuickSave() {
  const {quickSave} = await chrome.storage.local.get('quickSave');
  chrome.contextMenus.update('quick-save', {
    visible: Boolean(quickSave),
    title: chrome.i18n.getMessage('quickSave') + (quickSave ? ' → ' + quickSave.target.toUpperCase() : ''),
  }, () => void chrome.runtime.lastError);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.quickSave) void configureQuickSave();
});

// This command is enabled explicitly in Settings. It sends only the selection,
// never the surrounding sentence. An interrupted request reuses its UUID.
async function capture(tabId, raw) {
  const text = raw?.trim();
  if (!text || text.length > 240) return;
  await navigator.locks.request('vaulto-quick-save', async () => {
    const {quickSave} = await chrome.storage.local.get('quickSave');
    if (!quickSave) return;
    const badge = value => chrome.action.setBadgeText({tabId, text:value}).catch(() => {});
    await badge('…');
    try {
      const result=await inlineAction('save',text,quickSave);
      if (result.error) throw Error(result.error);
      await badge(result.duplicate?'=':'✓');
    } catch {
      await chrome.action.setTitle({tabId, title:'Vaulto · Check pending translations in the panel'}).catch(() => {});
      await badge('!');
    } finally {
      setTimeout(() => void badge(null), 2000);
    }
  });
}

async function queueSelection(tabId, fallback) {
  const origin = await sendMessageToTabWithRetry(tabId, { action: GET_PAGE_SELECTION }).catch(() => null);
  if (!origin?.text && !fallback) return;
  const status = await changeQueue(origin?.text ? origin : {text: fallback});
  await chrome.action.setTitle({tabId, title: 'Vaulto · ' + status});
  await chrome.action.setBadgeText({tabId, text: status === 'Queued' ? '✓' : status === 'Already queued' ? '=' : '!'});
  setTimeout(() => chrome.action.setBadgeText({tabId, text: null}).catch(() => {}), 1800);
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'quick-save' && tab?.id != null) return void capture(tab.id, info.selectionText);
  if (info.menuItemId === 'queue-word' && tab?.id != null) return void queueSelection(tab.id, info.selectionText);
  if (info.menuItemId !== CREATE_CARD_MENU_ID || !tab || tab.id == null) return;
  createCardFromSelection(tab.id, info.selectionText);
});

chrome.commands.onCommand.addListener((command) => {
  if (command !== 'create-card-from-selection' && command !== 'queue-word') return;
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    if (!tab || tab.id == null) return;
    const url = tab.url || '';
    if (!url.startsWith('http://') && !url.startsWith('https://')) return;
    if (command === 'queue-word') return void queueSelection(tab.id);
    createCardFromSelection(tab.id, '');
  });
});

// Everything keyed by tab id is dead once the tab is gone, and nothing else ever removes it:
// Chrome also reuses tab ids, so leftovers can surface as another tab's draft.
async function cleanupTabData(tabId) {
  try {
    await new Promise((resolve) => {
      chrome.storage.local.remove(
        [`anki_ui_tab_${tabId}`, `${TAB_CARDS_KEY_PREFIX}_${tabId}`],
        () => resolve(),
      );
    });

    await dropScope(`tab:${tabId}`);

  } catch (error) {
    console.error(`Failed to clean up storage for tab ${tabId}:`, error);
  }
}

chrome.tabs.onRemoved.addListener((tabId) => {
  void cleanupTabData(tabId);
});

chrome.tabs.onActivated.addListener(({ tabId }) => chrome.tabs.get(tabId, configureActionForTab));
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (!tab || !tab.active) return;
  if (changeInfo.status === 'complete' || changeInfo.url) configureActionForTab(tab);
});
chrome.runtime.onInstalled.addListener(({ reason }) => {
  registerContextMenu();
  chrome.tabs.query({ currentWindow: true, active: true }, (tabs) => tabs[0] && configureActionForTab(tabs[0]));

  // Open the usable first-card flow, not the API configuration. Updates stay silent.
  if (reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('options.html#welcome') });
  }
});

// Chrome keeps registered menus across service worker restarts, so onInstalled covers the
// normal case. This re-registration is belt and braces for a profile that somehow lost it;
// removeAll() first keeps it from failing on a duplicate id.
chrome.runtime.onStartup.addListener(registerContextMenu);

// Chrome opens the panel on the toolbar click for us; doing it here would need a user
// gesture we do not have.
chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error) => console.error('Failed to set side panel behavior:', error));
});

// утилита для прокси загрузки картинок по URL -> dataURL
// Translation is ready before speech. The alarm survives a worker restart and
// only polls an existing request. It can never start a billable generation.
const audioPrefix='vaulto.inlineAudio.';
async function collectAudio(name) {
  const job=(await chrome.storage.local.get(name))[name];
  if (!job) return;
  try {
    if (Date.now()-job.created<3600000) {
      const response=await fetch('https://api-cards.vaultonote.com/trial/media',{
        method:'POST',credentials:'omit',redirect:'error',cache:'no-store',
        signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json'},
        body:JSON.stringify({installation_id:job.installation,request_id:job.id})
      });
      if (!response.ok) throw Error('media');
      const data=await response.json();
      if (data.media_pending) throw Error('pending');
      if (typeof data.word_audio==='string' && data.word_audio.startsWith('data:audio/') && data.word_audio.length<2000000) {
        await enqueueStoredCardsMerge(async()=>{
          const cards=await readStoredCardsSnapshot();
          const card=cards.find(c=>c.id===job.id);
          if (!card || card.wordAudio || card.text!==job.text) return;
          card.wordAudio=data.word_audio;
          card.syncPending=true;
          await writeStoredCardsSnapshot(cards);
          await chrome.storage.local.set({lastQuickSave:{id:job.id,media:true}});
        });
      }
    }
  } catch {
    await chrome.alarms.create(name,{delayInMinutes:1});
    return;
  }
  await chrome.storage.local.remove(name);
  await chrome.alarms.clear(name);
}
chrome.alarms.onAlarm.addListener(a=>{
  if(a.name.startsWith(audioPrefix)) void collectAudio(a.name);
});
async function attachAudio(draft) {
  const name=audioPrefix+draft.id;
  const {id,installation,text}=draft;
  await chrome.storage.local.set({[name]:{id,installation,text,created:Date.now()}});
  await chrome.alarms.create(name,{delayInMinutes:1});
  setTimeout(()=>void collectAudio(name),3500);
}

async function measuredCapture(draft) {
  const start=Date.now();
  track('generation_started');
  try {
    const result=await quickCapture(draft.text,draft.target,draft.installation,draft.id);
    completed(start);
    if (result.remaining===0) track('trial_exhausted');
    return result;
  } catch (e) {
    track(['same_language','not_vocabulary'].includes(e.code)?'generation_rejected':'generation_failed');
    if(e.code==='trial_exhausted') track('trial_exhausted');
    throw e;
  }
}

async function inlineAction(action, text, menuConfig=null, extra={}) {
  const {source,custom,context}=extra;
  const settings = await chrome.storage.local.get(['inlineDisabled','inlineConfig']);
  const inlineConfig=menuConfig || settings.inlineConfig;
  if (settings.inlineDisabled && !menuConfig) return {off:true};
  if (!inlineConfig && !['lookup','dictionary','custom'].includes(action)) return {setup:true};
  const {target, installation} = inlineConfig || {target:getDefaultTranslationLanguage()};
  const duplicate = existingWord(await readStoredCardsSnapshot(), text, target);
  if (duplicate) return {saved:true, duplicate:true, translation:duplicate.translation};
  if (action === 'dictionary' || action==='custom') {
    const translation = action==='custom' ? custom : await dictionaryHint(text,target,source);
    if (!translation) return {error:'missing'};
    const card=dictionaryCard(text,translation,target);
    const {id}=card;
    const duplicate=await enqueueStoredCardsMerge(async()=>{
      const cards = await readStoredCardsSnapshot();
      const prior=existingWord(cards,text,target);
      if (prior) return prior;
      cards.push({...card,...context,syncPending:true});
      await writeStoredCardsSnapshot(cards);
    });
    if (duplicate) return {saved:true,duplicate:true,translation:duplicate.translation};
    saved(id);
    if(context)track('youtube_saved');
    await chrome.storage.local.set({lastQuickSave:{id}});
    return {saved:true,translation};
  }
  const {inlineDrafts = []} = await chrome.storage.session.get('inlineDrafts');
  const drafts = inlineDrafts.filter(d => d.installation === installation && Date.now()-d.time < 3600000);
  let draft = drafts.find(d => d.text === text && d.target === target);
  if (action === 'lookup') {
    const translation=draft?.result?.card.translation;
    const hint=translation?'':await dictionaryHint(text,target,source);
    if(hint)track('dictionary_hit');
    if(context)track('youtube_lookup');
    return {target,translation,hint};
  }
  const pendingKey='inlinePending';
  const pending=(await chrome.storage.local.get(pendingKey))[pendingKey] || [];
  const previous=pending.find(p=>p.text===text && p.target===target && p.installation===installation);
  if (!draft) {
    if (action === 'commit') return {error:'expired'};
    draft = {text,target,installation,time:Date.now(),id:previous?.id || crypto.randomUUID()};
    drafts.unshift(draft);
    await chrome.storage.session.set({inlineDrafts:drafts.slice(0,10)});
  }
  const keepPending = async failed => {
    const item={text,target,installation,id:draft.id,time:Date.now(),failed};
    await chrome.storage.local.set({[pendingKey]:[item,...pending.filter(p=>p!==previous)].slice(0,50)});
  };
  if (action!=='preview' && !previous && pending.length>=50) return {error:'pending_full'};
  if (action!=='preview') await keepPending(false);
  if (!draft.result) {
    try {
      draft.result = await measuredCapture(draft);
    } catch (e) {
      if (!['network','request_pending','bad_response'].includes(e.code)) {
        await chrome.storage.session.set({inlineDrafts:drafts.filter(d=>d!==draft)});
        draft.id=crypto.randomUUID();
      }
      if (action!=='preview') await keepPending(true);
      throw e;
    }
    await chrome.storage.session.set({inlineDrafts:drafts.slice(0,10)});
    await chrome.storage.local.set({inlineQuota:{remaining:draft.result.remaining, time:Date.now()}});
  }
  const {card, remaining} = draft.result;
  if (action === 'preview') return {translation:card.translation,target};
  const stored = await enqueueStoredCardsMerge(async()=>{
    const cards = await readStoredCardsSnapshot();
    const prior = existingWord(cards,text,target);
    if (prior) return prior;
    cards.push({...card,...context,id:draft.id,vocabularyTarget:target,syncPending:true});
    await writeStoredCardsSnapshot(cards);
    return null;
  });
  if (!stored) {
    saved(draft.id);
    if(context)track("youtube_saved");
    if (draft.result.mediaRequest && !card.wordAudio) void attachAudio(draft).catch(()=>{});
  }
  await chrome.storage.local.set({lastQuickSave:{id:draft.id,remaining},[pendingKey]:pending.filter(p=>p!==previous)});
  await chrome.storage.session.set({inlineDrafts:drafts.filter(d=>d!==draft)});
  return {saved:true,duplicate:!!stored,translation:stored?.translation || card.translation};
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.action==='retryInline' && sender.url?.startsWith(chrome.runtime.getURL(''))) {
    navigator.locks.request('vaulto-quick-save',async()=>{
      const {inlinePending=[]}=await chrome.storage.local.get('inlinePending');
      const pending=inlinePending.find(p=>p.id===msg.id);
      if (!pending) return;
      if (msg.dismiss || existingWord(await readStoredCardsSnapshot(),pending.text,pending.target)) {
        await chrome.storage.local.set({inlinePending:inlinePending.filter(p=>p!==pending)});
        return;
      }
      return inlineAction('save',pending.text,pending);
    }).then(()=>sendResponse({ok:true}),()=>sendResponse({ok:false}));
    return true;
  }
  if (sender.tab && typeof msg?.action === 'string' && msg.action.startsWith('vocabulary.')) {
    const action = msg.action.slice(11);
    if (typeof msg.text !== 'string' || !msg.text.trim() || msg.text.length > 240) return;
    if (action === 'open') {
      createCardFromSelection(sender.tab.id,msg.text);
      sendResponse({});
      return;
    }
    if (!['lookup','preview','save','commit','dictionary','custom'].includes(action)) return;
    const source=typeof msg.source==='string' && /^[a-z]{2,3}$/.test(msg.source)?msg.source:undefined;
    const custom=typeof msg.custom==='string'?msg.custom.trim().slice(0,400):'';
    let context;
    if(msg.context && sender.url && typeof msg.context.sentence==='string'){
      const origin=new URL(sender.url);
      const video=origin.searchParams.get('v');
      const time=msg.context.time;
      if(/(^|\.)youtube\.com$/.test(origin.hostname) && /^[a-zA-Z0-9_-]{11}$/.test(video||'') &&
          Number.isSafeInteger(time) && time>=0 && time<864000) {
        context={sentence:msg.context.sentence.slice(0,400),
          sourceUrl:'https://www.youtube.com/watch?v='+video+'&t='+time+'s',
          sourceTitle:'YouTube · '+Math.floor(time/60)+':'+String(time%60).padStart(2,'0')};
      }
    }
    const task = () => inlineAction(action,msg.text,null,{source,custom,context});
    (action === 'lookup' ? task() : navigator.locks.request('vaulto-quick-save',task))
      .then(sendResponse, e=>sendResponse({error:e.code || 'failed'}));
    return true;
  }
  if (typeof msg === 'string' && msg.startsWith('http')) {
    fetch(msg, { method: 'GET' })
      .then((r) => r.blob())
      .then(
        (blob) =>
          new Promise((res, rej) => {
            const fr = new FileReader();
            fr.onloadend = () => res(fr.result);
            fr.onerror = rej;
            fr.readAsDataURL(blob);
          }),
      )
      .then((dataUrl) => sendResponse({ status: true, data: dataUrl }))
      .catch((err) => sendResponse({ status: false, error: String(err) }));
    return true;
  }

  if (!msg || typeof msg !== 'object') {
    return undefined;
  }

  if (msg.action === 'proxyFetch') {
    const { requestId, url, options = {} } = msg;
    const controller = new AbortController();
    activeFetchControllers.set(requestId, controller);

    fetch(url, {
      method: options.method || 'GET',
      headers: options.headers || {},
      body: options.body || null,
      redirect: options.redirect,
      credentials: options.credentials,
      signal: controller.signal,
    })
      .then(async (response) => {
        const headers = {};
        response.headers.forEach((value, key) => {
          headers[key] = value;
        });

        let bodyText = '';
        if (options.responseType === 'dataUrl' && response.ok) {
          const blob = await response.blob();
          bodyText = await new Promise((resolve, reject) => {
            const fr = new FileReader();
            fr.onloadend = () => resolve(fr.result || '');
            fr.onerror = reject;
            fr.readAsDataURL(blob);
          });
        } else {
          bodyText = await response.text();
        }

        sendResponse({
          ok: response.ok,
          status: response.status,
          statusText: response.statusText,
          headers,
          body: bodyText,
        });
      })
      .catch((error) => {
        const isAbort = error && error.name === 'AbortError';
        sendResponse({
          ok: false,
          status: 0,
          statusText: isAbort ? 'Aborted' : 'Error',
          headers: {},
          body: '',
          aborted: isAbort,
          error: isAbort ? 'Request aborted' : String(error),
        });
      })
      .finally(() => {
        activeFetchControllers.delete(requestId);
      });

    return true;
  }

  if (msg.action === MERGE_STORED_CARDS_ACTION) {
    const payload = msg.payload || {};
    const upserts = Array.isArray(payload.upserts) ? payload.upserts : [];
    const deleteIds = Array.isArray(payload.deleteIds) ? payload.deleteIds : [];

    enqueueStoredCardsMerge(async () => {
      const currentCards = await readStoredCardsSnapshot();
      const mergedCards = new Map();

      currentCards.forEach((card) => {
        if (card && card.id) {
          mergedCards.set(card.id, card);
        }
      });

      deleteIds.forEach((cardId) => {
        if (cardId) {
          mergedCards.delete(cardId);
        }
      });

      upserts.forEach((card) => {
        if (card && card.id) {
          mergedCards.set(card.id, card);
        }
      });

      await writeStoredCardsSnapshot(Array.from(mergedCards.values()));
    })
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));

    return true;
  }

  if (msg.action === 'proxyFetchAbort') {
    const { requestId } = msg;
    const controller = activeFetchControllers.get(requestId);
    if (controller) {
      controller.abort();
      activeFetchControllers.delete(requestId);
    }
    sendResponse({ ok: false, aborted: true });
    return true;
  }

  if (msg.action === 'googleAuthFlow') {
    const { url } = msg;
    if (!url) {
      sendResponse({ ok: false, error: 'Missing OAuth URL' });
      return true;
    }
    try {
      chrome.identity.launchWebAuthFlow({ url, interactive: true }, (responseUrl) => {
        if (chrome.runtime.lastError) {
          sendResponse({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        if (!responseUrl) {
          sendResponse({ ok: false, error: 'Google sign-in was cancelled.' });
          return;
        }
        sendResponse({ ok: true, url: responseUrl });
      });
    } catch (error) {
      sendResponse({ ok: false, error: String(error) });
    }
    return true;
  }

  if (msg.action === 'getTabId') {
    sendResponse({ tabId: sender.tab ? sender.tab.id : null });
    return true;
  }

  return undefined;
});

// Register only once the server actually serves the survey.
async function registerSurvey() {
  const url='https://api-cards.vaultonote.com/metrics/uninstall';
  try {
    const response=await fetch(url,{method:'HEAD',credentials:'omit',redirect:'error'});
    if(response.ok && response.headers.get('content-type')?.includes('text/html'))
      await chrome.runtime.setUninstallURL(url);
  } catch { /* Retry at browser startup. */ }
}
chrome.runtime.onInstalled.addListener(registerSurvey);
chrome.runtime.onStartup.addListener(registerSurvey);
