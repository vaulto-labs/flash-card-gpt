import {tr} from './vocabulary';
import { isDue, toDateString } from './srs';

const alarm = 'vaulto-study';
const notification = 'vaulto-review';
let refresh = Promise.resolve();
export function installReminders() {
  const update = () => {
    refresh = refresh.catch(() => {}).then(async () => {
      const data = await chrome.storage.local.get(['anki_stored_cards', 'studyReminder', 'lastReminder']);
      const cards = JSON.parse(data.anki_stored_cards || '[]');
      const due = cards.filter((c: any) => isDue(c.srsState)).length;
      await chrome.action.setBadgeBackgroundColor({color: '#155EEF'});
      await chrome.action.setBadgeText({text: due ? (due > 99 ? '99+' : String(due)) : ''});
      const now = new Date();
      if (!due || !data.studyReminder || now.getHours() !== 19 || data.lastReminder === toDateString(now)) return;
      if (!await new Promise<boolean>(resolve => chrome.permissions.contains({permissions:['notifications']}, resolve))) return;
      await chrome.notifications.create(notification, {type:'basic', iconUrl:'logo-128.png',
        title:'Vaulto Cards', message: tr(due === 1 ? 'One card is ready to review.' : due + ' cards are ready to review.', 'Пора повторить карточки: '+due)});
      await chrome.storage.local.set({lastReminder: toDateString(now)});
    }).catch(() => {});
  };
  const startup = () => { chrome.alarms.create(alarm, {periodInMinutes: 15}); update(); };
  chrome.runtime.onStartup.addListener(startup);
  chrome.runtime.onInstalled.addListener(startup);
  chrome.alarms.onAlarm.addListener(a => { if (a.name === alarm) update(); });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.anki_stored_cards || changes.studyReminder)) update();
  });
  const listen = () => chrome.notifications?.onClicked.addListener(id => {
    if (id === notification) void chrome.tabs.create({url: chrome.runtime.getURL('sidepanel.html?study=1')});
  });
  listen();
  chrome.permissions.onAdded.addListener(p => { if (p.permissions?.includes('notifications')) listen(); });
}
