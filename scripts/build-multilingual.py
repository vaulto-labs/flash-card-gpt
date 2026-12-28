"""Convert WikDict TEI downloads to separate CC BY-SA 4.0 dictionary files."""
from pathlib import Path
import sys, hashlib, json, unicodedata, xml.etree.ElementTree as ET
base=Path(__file__).resolve().parents[1]/'src/dictionary'
def clean(text):
    return ' '.join(unicodedata.normalize('NFKC',text).split())
for code in ['deu','fra','jpn','spa','por']:
    for lang in ('eng-'+code,code+'-eng'):
        path=Path(sys.argv[1])/(lang+'.tei')
        if not path.exists(): continue
        with path.open('rb') as source:
            assert b'licenses/by-sa/4.0' in source.read(2000)
        words={}
        for _,entry in ET.iterparse(path):
            if not entry.tag.endswith('}entry'):continue
            word=clean(entry.findtext('./{*}form/{*}orth','')).lower()
            for q in entry.findall('.//{*}cit[@type="trans"]/{*}quote'):
                value=clean(''.join(q.itertext()))
                if not word or not value or len(value)>75 or value.lower()==word:continue
                options=words.setdefault(word,[])
                if len(options)<3 and value not in options:options.append(value)
            entry.clear()
        assert len(words)>1000
        data={k:' · '.join(v) for k,v in words.items()}
        (base/(lang+'.json')).write_text(json.dumps(data,ensure_ascii=False,sort_keys=True,separators=(',',':')))
        print(lang,len(data),hashlib.sha256(path.read_bytes()).hexdigest(),flush=True)

# Fill missing headwords only. Keep direct translations ahead of reverse lookups.
for code in ['deu','fra','jpn','spa','por']:
    path=base/(code+'-eng.json')
    direct=json.loads(path.read_text())
    reverse={}
    for english,translations in json.loads((base/('eng-'+code+'.json')).read_text()).items():
        for translation in translations.split(' · '):
            key=clean(translation).lower()
            if key not in direct and len(english)<50:
                reverse.setdefault(key,[]).append(english)
    for key,words in reverse.items():
        direct[key]=' · '.join(sorted(words,key=lambda w:(len(w),w))[:3])
    path.write_text(json.dumps(direct,ensure_ascii=False,sort_keys=True,separators=(',',':')))

# Common beginner words whose secondary senses otherwise dominate the first result.
for lang, corrections in {
    'eng-jpn':{'dog':'犬 · いぬ','water':'水 · みず','cat':'猫 · ねこ'},
    'jpn-eng':{'犬':'dog','猫':'cat','水':'water','家':'house · home','本':'book'},
    'eng-spa':{'beautiful':'hermoso · bello · bonito'},
    'eng-deu':{'beautiful':'schön · hübsch'},
    'eng-por':{'beautiful':'bonito · belo · lindo'},
}.items():
    path=base/(lang+'.json')
    words=json.loads(path.read_text())
    words.update(corrections)
    path.write_text(json.dumps(words,ensure_ascii=False,sort_keys=True,separators=(',',':')))

# Priority verb senses for common inflections.
for lang,verbs in {
    'rus':['идти · ехать','бежать · бегать','видеть','делать','брать','писать','покупать','думать'],
    'spa':['ir','correr','ver','hacer','tomar','escribir','comprar','pensar'],
    'deu':['gehen · fahren','laufen · rennen','sehen','machen','nehmen','schreiben','kaufen','denken'],
    'fra':['aller','courir','voir','faire','prendre','écrire','acheter','penser'],
    'por':['ir','correr','ver','fazer','tomar','escrever','comprar','pensar'],
    'jpn':['行く','走る','見る','作る','取る','書く','買う','考える'],
}.items():
    path=base/('eng-'+lang+'.json')
    words=json.loads(path.read_text())
    if lang=='rus':words.update(beautiful='красивый · прекрасный',program='программа · передача')
    words.update(zip('go run see make take write buy think'.split(),verbs))
    path.write_text(json.dumps(words,ensure_ascii=False,sort_keys=True,separators=(',',':')))
