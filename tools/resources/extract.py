"""One-time, lossless source extraction. Existing snapshots are never overwritten."""
from html.parser import HTMLParser
from pathlib import Path
import base64, hashlib, json, re, sys
ROOT = Path(__file__).resolve().parents[2]
SOURCE = 'outputs/Betreuungsbuero_Dokumentenassistent_v0_7.html'
raw = (ROOT / SOURCE).read_bytes()
text = raw.decode('utf-8')
hash_bytes = lambda data: hashlib.sha256(data).hexdigest()
snapshot = hash_bytes(raw)
archive = ROOT / 'assets/legacy-source' / snapshot
def write_once(path, data):
    if path.exists():
        if path.read_bytes() != data: raise ValueError(f'Immutable extraction differs: {path}')
    else: path.write_bytes(data)
starts = [0] + [m.end() for m in re.finditer('\n', text)]
class Blocks(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.active = None
        self.blocks = []
    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'):
            line, column = self.getpos()
            self.active = {'tag': tag, 'attributes': dict(attrs), 'line': line,
                           'start': starts[line-1] + column + len(self.get_starttag_text())}
    def handle_endtag(self, tag):
        if self.active and self.active['tag'] == tag:
            line, column = self.getpos()
            self.active['end'] = starts[line-1] + column
            self.blocks.append(self.active)
            self.active = None
parser = Blocks()
parser.feed(text)
assert parser.active is None
archive.mkdir(parents=True, exist_ok=True)
(archive / 'blocks').mkdir(exist_ok=True)
resources, empty, shell, blocks = [], [], [], []
position, byte_position = 0, 0
marker_prefix = '<!--AP05-RESOURCE-'
assert marker_prefix not in text
catalog_match = re.search(r'^const V159=(.+);$', text, re.M)
legacy_catalog = json.loads(catalog_match[1]) if catalog_match else {}
names = {item['id']: item for item in legacy_catalog.get('catalog', [])}
forms = {}
for key, item in legacy_catalog.get('pdfTemplates', {}).items():
    if item.get('elementId'):
        forms[item['elementId']] = names.get(key, {})
objects = ROOT / 'assets/resources/objects'
objects.mkdir(parents=True, exist_ok=True)
def store(data, name, group=None):
    sha = hash_bytes(data)
    file = f'objects/{group or sha}/{name}'
    target = ROOT / 'assets/resources' / file
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists(): assert target.read_bytes() == data
    else: target.write_bytes(data)
    return {'file': file, 'sha256': sha, 'bytes': len(data), 'url': '/resources/' + file.removeprefix('objects/')}
def resource(id, kind, data, name, mime, source, label=None, license=None, group=None):
    resources.append({'id': id, 'kind': kind, 'label': label or id, 'mime': mime,
                      **store(data, name, group), 'source': source,
                      'license': license or {'status': 'unresolved', 'evidence': 'licenses/VORDRUCKE.md'}})
for number, block in enumerate(parser.blocks):
    before = text[position:block['start']].encode('utf-8')
    body = text[block['start']:block['end']].encode('utf-8')
    byte_position += len(before)
    attrs = block['attributes']; typ = attrs.get('type', '') or ''
    ext = 'css' if block['tag'] == 'style' else 'b64' if typ in ('application/pdf-base64', 'application/pdf;base64') else 'json' if typ == 'application/json' else 'js'
    path = f'blocks/{number:04d}-{hash_bytes(body)}.{ext}'
    write_once(archive / path, body)
    marker = f'{marker_prefix}{number:04d}-->'
    shell.extend([before, marker.encode()])
    item = {'order': number, 'tag': block['tag'], 'attributes': attrs, 'line': block['line'],
            'offset': byte_position, 'bytes': len(body), 'sha256': hash_bytes(body), 'file': path, 'marker': marker}
    blocks.append(item)
    source = {'path': str((archive/path).relative_to(ROOT)), 'sha256': item['sha256'], 'offset': 0, 'length': len(body)}
    if ext == 'b64':
        encoded = re.sub(rb'\s+', b'', body)
        if not encoded:
            empty.append({'id': attrs['id'], 'status': 'empty-in-original', 'source': source})
        else:
            data = base64.b64decode(encoded, validate=True)
            assert base64.b64encode(data) == encoded
            font = data[:4] in (b'\x00\x01\x00\x00', b'OTTO')
            assert font or data.startswith(b'%PDF-'), attrs['id']
            info = forms.get(attrs['id'], {})
            license = {'status': 'license-preserved', 'evidence': 'licenses/DejaVu-LICENSE'} if font else {'status': 'third-party-form-unresolved', 'evidence': 'licenses/VORDRUCKE.md', 'declaredSourceUrl': info.get('sourceUrl', '')}
            resource(attrs['id'], 'font' if font else 'template', data, 'font.ttf' if font else 'template.pdf', 'font/ttf' if font else 'application/pdf', {**source, 'encoding': 'base64'}, info.get('title', attrs['id']), license)
    elif ext == 'css':
        resource(f'css:{number:04d}', 'stylesheet', body, 'style.css', 'text/css; charset=utf-8', source, attrs.get('id', f'Stylesheet {number:04d}'), {'status': 'project-license', 'spdx': 'AGPL-3.0-or-later', 'evidence': 'licenses/PROJECT-LICENSE'})
    elif ext == 'js' and body.startswith(b'/* pdf-lib 1.17.1, lokal eingebettet */'):
        split = body.index(b'/* @pdf-lib/fontkit 1.1.1 UMD')
        for name, version, first, last in [('pdf-lib', '1.17.1', 0, split), ('fontkit', '1.1.1', split, len(body))]:
            resource(name, 'library', body[first:last], name + '.js', 'text/javascript; charset=utf-8', {**source, 'offset': first, 'length': last-first, 'declaredVersion': version}, name, {'status': 'declared-license-text-missing' if name == 'fontkit' else 'license-preserved', 'spdx': 'MIT', 'evidence': 'licenses/fontkit-package.json' if name == 'fontkit' else 'licenses/pdf-lib-LICENSE'})
    byte_position += len(body); position = block['end']
shell.append(text[position:].encode('utf-8'))
write_once(archive/'document.shell.html', b''.join(shell))
manifest = {'schemaVersion': 1, 'source': {'path': SOURCE, 'sha256': snapshot, 'bytes': len(raw)}, 'shellSha256': hash_bytes(b''.join(shell)), 'blocks': blocks, 'independentReviewer': None}
write_once(archive/'manifest.json', (json.dumps(manifest, ensure_ascii=False, indent=2)+'\n').encode())
ocr_files = sorted((ROOT/'server/assets/ocr').rglob('*'))
ocr_inventory = [{'path': str(p.relative_to(ROOT/'server/assets/ocr')), 'sha256': hash_bytes(p.read_bytes())} for p in ocr_files if p.is_file()]
ocr_group = hash_bytes(json.dumps(ocr_inventory, separators=(',', ':')).encode())
for entry in ocr_inventory:
    relative = entry['path']; path = ROOT/'server/assets/ocr'/relative
    resource('ocr:'+relative, 'ocr', path.read_bytes(), relative, 'application/gzip' if relative.endswith('.gz') else 'text/javascript; charset=utf-8', {'path': str(path.relative_to(ROOT)), 'sha256': entry['sha256']}, relative, {'status': 'unresolved-source-license' if relative.startswith('lang/') else 'embedded-license-preserved' if relative.startswith('pdf') else 'upstream-bytes-verified', 'evidence': 'licenses/OCR-NOTICE.md'}, ocr_group)
for path in sorted((ROOT/'server/assets/templates').glob('*.xlsx')):
    data = path.read_bytes()
    resource('office:'+path.name, 'office-template', data, path.name, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', {'path': str(path.relative_to(ROOT)), 'sha256': hash_bytes(data)}, path.stem.replace('_blank', ''), {'status': 'declared-project-license', 'evidence': 'licenses/PROJECT-LICENSE'})
licenses = ROOT/'assets/resources/licenses'; licenses.mkdir(exist_ok=True)
for source, name in [('LICENSE','PROJECT-LICENSE'),('assets/fonts/LICENSE','DejaVu-LICENSE'),('node_modules/pdf-lib/LICENSE.md','pdf-lib-LICENSE'),('node_modules/@pdf-lib/fontkit/package.json','fontkit-package.json'),('docs/lizenzen/VORDRUCKE.md','VORDRUCKE.md'),('docs/lizenzen/THIRD-PARTY.md','LEGACY-THIRD-PARTY.md')]:
    (licenses/name).write_bytes((ROOT/source).read_bytes())
index = {'schemaVersion': 1, 'sourceSnapshot': snapshot, 'archive': str(archive.relative_to(ROOT)), 'resources': resources, 'emptyResources': empty}
(ROOT/'assets/resources/extraction.json').write_text(json.dumps(index, ensure_ascii=False, indent=2)+'\n')
print(json.dumps({'sourceBytes':len(raw),'scripts':sum(b['tag']=='script' for b in blocks),'styles':sum(b['tag']=='style' for b in blocks),'resources':len(resources),'emptyResources':[r['id'] for r in empty]}))
