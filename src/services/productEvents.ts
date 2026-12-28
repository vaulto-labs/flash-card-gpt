// Only a closed event name leaves the device. No installation ID, content or URL.
type EventName = 'extension_opened' | 'generation_started' | 'generation_completed'
  | 'generation_failed' | 'generation_cancelled' | 'generation_rejected' | 'card_saved'
  | 'second_card_created' | 'anki_exported' | 'file_exported' | 'review_completed'
  | 'trial_exhausted' | 'opted_in' | 'return_d1' | 'return_d7' | 'return_d30'
  | 'ready_under_5s' | 'ready_under_15s' | 'ready_under_30s' | 'ready_over_30s';

const key = 'vaulto_product_consent';
export const consentEnabled = () => {
  try { return localStorage.getItem(key) === 'yes'; } catch { return false; }
};
const day = () => Math.floor(Date.now() / 86400000);

export function track(event: EventName) {
  if (!consentEnabled()) return;
  void fetch('https://api-cards.vaultonote.com/metrics/event', {
    method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event }), keepalive: true,
  }).catch(() => {});
}

export function setConsent(on: boolean) {
  localStorage.setItem(key, on ? 'yes' : 'no');
  localStorage.removeItem(key + '_returned');
  localStorage.removeItem(key + '_firstCard');
  if (on) {
    localStorage.setItem(key + '_start', String(day()));
    track('opted_in');
  } else localStorage.removeItem(key + '_start');
}

export function opened() {
  if (!consentEnabled()) return;
  track('extension_opened');
  const elapsed = day() - Number(localStorage.getItem(key + '_start'));
  if (localStorage.getItem(key + '_returned') === String(day())) return;
  if (elapsed === 1 || elapsed === 7 || elapsed === 30) {
    localStorage.setItem(key + '_returned', String(day()));
    track(elapsed === 1 ? 'return_d1' : elapsed === 7 ? 'return_d7' : 'return_d30');
  }
}

export function saved(id: string) {
  if (!consentEnabled()) return;
  track('card_saved');
  const first = localStorage.getItem(key + '_firstCard');
  if (!first) localStorage.setItem(key + '_firstCard', id);
  else if (first !== id && first !== 'done') {
    localStorage.setItem(key + '_firstCard', 'done');
    track('second_card_created');
  }
}

export function completed(start: number) {
  track('generation_completed');
  const ms = Date.now() - start;
  track(ms < 5000 ? 'ready_under_5s' : ms < 15000 ? 'ready_under_15s' : ms < 30000 ? 'ready_under_30s' : 'ready_over_30s');
}
