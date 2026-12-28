import { useEffect, useRef } from 'react';
import type { StoredCard } from '../store/reducers/cards';
import { confirmCardSaved } from '../store/middleware/cardsLocalStorage';
import { loadQuickState, saveQuickState } from './quickStart';

export type MediaJob = { id: string; request: string; base: string; created: number; image: boolean; word: string };
export const mediaEvent = 'vaulto-media-ready';
const prefix = 'vaulto.pendingMedia.';
export function waitForMedia(job: MediaJob) {
  localStorage.setItem(prefix + job.id, JSON.stringify(job));
  window.dispatchEvent(new Event('vaulto-media-start'));
}

// Only the installation and request UUIDs are sent to the original API.
// Retrying a lookup never starts a new generation or spends a second credit.
export function useDeferredMedia(base: string, cards: StoredCard[], update: (card: StoredCard) => void) {
  const latest = useRef({cards, update});
  latest.current = {cards, update};
  useEffect(() => {
    let active = true;
    const running = new Set<string>();
    const retries = new Map<string, { delay: number; after: number }>();
    const poll = async (key: string) => {
      const retry = retries.get(key);
      if (running.has(key) || (retry && retry.after > Date.now())) return;
      running.add(key);
      try {
        const job: MediaJob = JSON.parse(localStorage.getItem(key) || 'null');
        if (!job || job.base !== base) return;
        const draft = loadQuickState();
        if (!latest.current.cards.some(c => c.id === job.id) && draft.draft?.id !== job.id) {
          if (Date.now() - job.created > 86400000) localStorage.removeItem(key);
          return;
        }
        const delay = Math.min(300000, retry ? retry.delay * 2 : 3500);
        retries.set(key, { delay, after: Date.now() + delay });
        const response = await fetch(base.replace(/\/$/, '') + '/trial/media', {
          method:'POST', credentials:'omit', redirect:'error', cache:'no-store',
          headers:{'Content-Type':'application/json'}, signal:AbortSignal.timeout(10000),
          body: JSON.stringify({request_id: job.request, installation_id: localStorage.getItem('vaulto_trial_installation_v1')}),
        });
        if (!response.ok) throw new Error('Media unavailable');
        const result = await response.json();
        if (!active || result.media_pending) return;
        const image = typeof result.image === 'string' && result.image.length <= 1200030 &&
          /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(result.image) ? result.image : null;
        const audio = typeof result.word_audio === 'string' && result.word_audio.startsWith('data:audio/') ? result.word_audio : null;
        const enrich = (c: StoredCard) => c.text !== job.word ? c :
          {...c, image:c.image || image, wordAudio:c.wordAudio || audio};
        const current = loadQuickState();
        const saved = latest.current.cards.find(c => c.id === job.id);
        if (saved && saved.text === job.word) {
          const next = enrich(saved);
          latest.current.update(next);
          await confirmCardSaved(next);
        } else if (current.draft?.id === job.id && current.saved && !saved) return;
        const state = loadQuickState();
        if (state.draft?.id === job.id) {
          const next = {...state, draft:enrich(state.draft), imageNotice:
            job.image && !image ? 'Image unavailable. Your text is ready.' : !audio ? 'Pronunciation unavailable.' : ''};
          saveQuickState(next);
          window.dispatchEvent(new CustomEvent(mediaEvent, {detail:next}));
        }
        retries.delete(key);
        localStorage.removeItem(key);
      } catch {
        // Offline panels resume on the next opening.
      } finally { running.delete(key); }
    };
    const tick = () => Object.keys(localStorage).filter(k => k.startsWith(prefix)).forEach(key => {
      try {
        const age = Date.now() - JSON.parse(localStorage.getItem(key)!).created;
        if (age > 86400000) localStorage.removeItem(key);
        else if (navigator.onLine) void poll(key);
      } catch { localStorage.removeItem(key); }
    });
    tick();
    const timer = window.setInterval(tick, 3500);
    window.addEventListener('vaulto-media-start', tick);
    return () => { active = false; clearInterval(timer); window.removeEventListener('vaulto-media-start', tick); };
  }, [base]);
}
