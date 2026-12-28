import {Modes} from '../constants';
import type {StoredCard} from '../store/reducers/cards';
import {canonicalWord} from './vocabulary';

// Standalone FreeDict + WikDict data, CC BY-SA 4.0. See dictionary/NOTICE.txt.
// The extension loads only packaged files, and only for the selected target.
type Index = Record<string,string>;
const indexes = new Map<string,Promise<Index>>();
const names:Record<string,string>={ru:'rus',es:'spa',pt:'por',de:'deu',fr:'fra',ja:'jpn'};
function englishRoots(w:string) {
  const irregular:Record<string,string>={went:'go',gone:'go',ran:'run',saw:'see',seen:'see',made:'make',took:'take',taken:'take',wrote:'write',written:'write',bought:'buy',thought:'think',children:'child',mice:'mouse',feet:'foot',better:'good',best:'good'};
  if(Object.prototype.hasOwnProperty.call(irregular,w))return [irregular[w]];
  if(/(ies|ied)$/.test(w))return [w.slice(0,-3)+'y'];
  if(/(ing|ed)$/.test(w)){
    const base=w.replace(/(ing|ed)$/,'');
    return [base,base+'e',base.replace(/([b-df-hj-np-tv-z])\1$/,'$1')];
  }
  return w.endsWith('s')?[w.slice(0,-1),w.replace(/es$/,'')]:[];
}
export async function dictionaryHint(text:string,target:string,source?:string|null) {
  const word=canonicalWord(text).normalize('NFC').replace(/\u0301/g,'');
  const lang=target.toLowerCase().split('-')[0];
  const from=source?.toLowerCase().split('-')[0];
  const native=from && from!==lang?from:/[а-яё]/.test(word)?'ru':/[ぁ-ヿ一-龯]/.test(word)?'ja':from;
  const file=lang==='en' && native && names[native] ? names[native]+'-eng'
    : names[lang] && (!from || from==='en' || from===lang) && /^[a-z][a-z '’-]*$/.test(word) ? 'eng-'+names[lang] : '';
  if (!file || word.length>100) return '';
  try {
    let loading=indexes.get(file);
    if (!loading) {
      loading=fetch(chrome.runtime.getURL('dictionary/'+file+'.json')).then(r=>r.json() as Promise<Index>);
      if(indexes.size>=3) indexes.delete(indexes.keys().next().value!);
      indexes.set(file,loading);
    }
    const index=await loading;
    const candidates=word==='running' && file.startsWith('eng-') ? ['run',word] : file.startsWith('eng-') ? [word,...englishRoots(word)] : [word];
    for(const key of candidates) if(Object.prototype.hasOwnProperty.call(index,key))return index[key];
    return '';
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
