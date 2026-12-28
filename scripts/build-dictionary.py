"""Convert the pinned FreeDict+WikDict TEI files to standalone CC BY-SA 4.0 data."""
import json,hashlib,tarfile,urllib.request,io,unicodedata,re
import xml.etree.ElementTree as ET
from pathlib import Path
import sys
base=Path(__file__).resolve().parents[1]/'src/dictionary'
hashes={'eng-rus':'951bd4d0ddf3a0f64176b6d80bba59c05ec347b98517b965e39d64ddb8a881010648e91732848f66490ac07785fd7d15a5357e18493c4cd925b118ea350da2d3',
'rus-eng':'69f0366f81941c68150ccdae68bc17a12172b23d27378bf4436c1f46e2e7402f45ca10a457f34adf56aad3e5ae112f951d73191622f3f32845d13446de9c2652'}
for lang,expected in hashes.items():
 url=f'https://download.freedict.org/dictionaries/{lang}/2026.12.07/freedict-{lang}-2026.12.07.src.tar.xz'
 archive=(Path(sys.argv[1])/(lang+'.tar.xz')).read_bytes() if len(sys.argv)>1 else urllib.request.urlopen(url,timeout=60).read()
 if hashlib.sha512(archive).hexdigest()!=expected:raise ValueError(lang)
 def clean(v):
  return ' '.join(unicodedata.normalize('NFKC',v).replace('\u0301','').split())
 out={}
 with tarfile.open(fileobj=io.BytesIO(archive)) as t:
  for _,el in ET.iterparse(t.extractfile(f'{lang}/{lang}.tei')):
   if not el.tag.endswith('}entry'):continue
   word=clean(el.findtext('./{*}form/{*}orth','')).lower()
   if not word:continue
   for q in el.findall('.//{*}cit[@type="trans"]/{*}quote'):
    v=clean(''.join(q.itertext()))
    if not v or len(v)>75 or v.lower()==word:continue
    options=out.setdefault(word,[])
    if len(options)<3 and v not in options:options.append(v)
   el.clear()
 data={k:' · '.join(v) for k,v in out.items()}
 print(lang,len(data),data.get('waterfall'),data.get('водопад'))
 (base/(lang+'.json')).write_text(json.dumps(data,ensure_ascii=False,sort_keys=True,separators=(',',':')))
