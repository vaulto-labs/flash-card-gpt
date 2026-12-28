import {Modes} from '../constants';
import type {StoredCard} from '../store/reducers/cards';
import {canonicalWord} from './vocabulary';

// Standalone FreeDict + WikDict data, CC BY-SA 4.0. See dictionary/NOTICE.txt.
// The extension loads only packaged files, and only for the selected target.
type Index = Record<string,string>;
const indexes = new Map<string,Promise<Index>>();
export async function dictionaryHint(text:string,target:string) {
  const word=canonicalWord(text).replace(/\u0301/g,'');
  const lang=target.toLowerCase().split('-')[0];
  const file=lang==='ru' && /[a-z]/.test(word) ? 'eng-rus'
    : lang==='en' && /[а-яё]/.test(word) ? 'rus-eng' : '';
  if (!file || word.length>100) return '';
  try {
    let loading=indexes.get(file);
    if (!loading) {
      loading=fetch(chrome.runtime.getURL('dictionary/'+file+'.json')).then(r=>r.json() as Promise<Index>);
      indexes.set(file,loading);
    }
    const index=await loading;
    return Object.prototype.hasOwnProperty.call(index,word) ? index[word] : '';
  } catch {
    indexes.delete(file);
    return '';
  }
}

export function dictionaryCard(text:string,translation:string,target:string):StoredCard {
  return {id:crypto.randomUUID(),text,front:text,translation,mode:Modes.LanguageLearning,
    vocabularyTarget:target,examples:[],examplesAudio:[],transcription:'',linguisticInfo:'',
    wordAudio:null,image:null,createdAt:new Date(),exportStatus:'not_exported'};
}
