"""AP20 synthetic corpus: independent PDF reader plus Poppler page rendering."""
import json, subprocess, sys
sys.dont_write_bytecode=True
from pathlib import Path
from pypdf import PdfReader
import pdfplumber
from PIL import Image, ImageOps, ImageDraw
from pdf_fields import inspect_fields
root=Path('test-results/ap20'); corpus=json.loads((root/'corpus.json').read_text())['results']
catalog={t['id']:t for t in json.loads(Path('assets/templates/catalog.v1.json').read_text())['templates']}
out=root/'rendered';out.mkdir(exist_ok=True)
poppler=Path(sys.executable).parents[2]/'bin/override/pdftoppm'
if not poppler.exists(): poppler=Path.home()/'.cache/codex-runtimes/codex-primary-runtime/dependencies/bin/override/pdftoppm'
proof=[];contacts=[]
for item in corpus:
 name=item['name'];path=root/'corpus'/f'{name}.pdf';reader=PdfReader(path);t=catalog[item['templateId']]
 original=len(PdfReader(Path('assets/resources')/t['resource']['file']).pages) if t['resource'] else 0
 assert len(reader.pages)==item['pages'];assert not reader.is_encrypted
 for page in reader.pages:
  for ref in page.get('/Annots',[]):assert ref.get_object() is not None,(name,'dangling annotation')
 field_proof=inspect_fields(reader,t,json.loads((root/'corpus'/f'{name}.snapshot.json').read_text())) if t['mode']=='acro' else None
 # Every generated appendix glyph must stay inside the reserved content/footer box.
 with pdfplumber.open(path) as pdf:
  text='\n'.join(p.extract_text() or '' for p in pdf.pages[original:]);outside=[]
  for i,page in enumerate(pdf.pages[original:],original+1):
   for c in page.chars:
    if c['text'].strip() and (c['x0']<39 or c['x1']>556 or c['top']<29 or c['bottom']>820):outside.append((i,c['text']))
  assert not outside,(name,outside[:10])
 if name.startswith('asset-'):
  assert 'ABSCHLUSSMARKE: vollständig erhalten' in text
  assert '16,70 EUR' in text and '16,65 EUR' in text
  fields=reader.get_fields();names=set(fields)
  assert fields['vvz_assets_total']['/V']=='16,70'
  assert fields['vvz_debts_total']['/V']=='0,05'
  seen=set()
  for page in reader.pages[:6]:
   for ref in page.get('/Annots',[]):
    widget=ref.get_object();parent=widget.get('/Parent',ref).get_object();field_name=parent.get('/T',widget.get('/T'))
    assert field_name in names and field_name not in seen,(name,field_name)
    seen.add(field_name);assert '/N' in widget['/AP']
    rect=[float(n) for n in widget['/Rect']];assert 0<=rect[0]<rect[2]<=595.3 and 0<=rect[1]<rect[3]<=841.9
  assert seen==names
 if name=='accounting-many': assert '7,50 EUR' in text and 'Konto 30: Prüfkonto 30' in text
 # Render every page, including original form pages, for the visual review sheets.
 subprocess.run([str(poppler),'-scale-to','640','-png',str(path),str(out/name)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
 pages=sorted(out.glob(name+'-*.png'),key=lambda p:int(p.stem.rsplit('-',1)[1]))
 for start in range(0,len(pages),12):
  batch=pages[start:start+12];sheet=Image.new('RGB',(4*310,3*458),'#cbd5df');draw=ImageDraw.Draw(sheet)
  for i,p in enumerate(batch):
   image=Image.open(p).convert('RGB');image.thumbnail((300,422));x=(i%4)*310+(310-image.width)//2;y=(i//4)*458+23;sheet.paste(image,(x,y));draw.text(((i%4)*310+5,(i//4)*458+4),f'{name[:36]} / {p.stem.rsplit("-",1)[1]}',fill='black')
  contact=out/f'contact-{name}-{start//12+1}.jpg';sheet.save(contact,quality=85);contacts.append(str(contact))
 proof.append({'name':name,'pages':len(reader.pages),'fields':len(reader.get_fields() or {}),'acroFormInspection':field_proof,'noDanglingAnnotations':True,'appendixBounds':True,'renderedPages':len(pages)})
 print(name,flush=True)
(root/'inspection.json').write_text(json.dumps({'syntheticOnly':True,'reader':'pypdf + pdfplumber; renderer: Poppler','results':proof,'contactSheets':contacts},indent=2)+'\n')
