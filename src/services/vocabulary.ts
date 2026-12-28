export const tr = (en: string, ru: string) =>
  typeof navigator !== 'undefined' && /^ru\b/i.test(navigator.language) ? ru : en;

export const canonicalWord = (s: string) =>
  s.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();

export function existingWord<T extends {text: string; translation?: string | null; vocabularyTarget?: string}>(cards: T[], text: string, target: string) {
  const key = canonicalWord(text);
  if (!key) return undefined;
  return cards.find(c => c.translation && typeof c.text === 'string' &&
    canonicalWord(c.text) === key && (!c.vocabularyTarget || c.vocabularyTarget === target));
}
