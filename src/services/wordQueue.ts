export const QUEUE = 'vaulto_word_queue';
export type Word = {text: string; sentence: string; pageLanguage: string; sourceTitle: string; sourceUrl: string};
export const readQueue = async (): Promise<Word[]> => (await chrome.storage.local.get(QUEUE))[QUEUE] || [];

export async function changeQueue(word?: Partial<Word>, remove?: Word) {
  return navigator.locks.request(QUEUE, async () => {
    const words = await readQueue();
    const same = (a: Word, b: Partial<Word>) => a.text === b.text?.trim() && a.sentence === (b.sentence || '');
    const next = remove ? words.filter(item => !same(item, remove)) : words;
    if (word?.text?.trim()) {
      if (word.text.trim().length > 240) return 'Too long';
      if (next.some(item => same(item, word))) return 'Already queued';
      if (next.length >= 50) return 'Queue full';
      next.push({ text: word.text.trim(), sentence: word.sentence?.slice(0,600) || '',
        sourceTitle: word.sourceTitle?.slice(0,300) || '', sourceUrl: word.sourceUrl || '',
        pageLanguage: word.pageLanguage || '' });
    }
    await chrome.storage.local.set({ [QUEUE]: next });
    return 'Queued';
  });
}
