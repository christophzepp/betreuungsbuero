"""Independent standard-library readers for the AP16 synthetic reference exports."""
import csv
import hashlib
import json
import sys
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET

root = Path(sys.argv[1] if len(sys.argv) > 1 else 'test-results/ap16')
with ZipFile(root / 'finanzstand-referenz.xlsx') as archive:
    assert archive.testzip() is None
    sheet = ET.fromstring(archive.read('xl/worksheets/sheet1.xml'))
    ns = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    assert not sheet.findall('.//s:f', ns)
    xrows = [[c.find('s:is/s:t', ns).text or '' for c in r.findall('s:c', ns)] for r in sheet.findall('s:sheetData/s:row', ns)]
with ZipFile(root / 'finanzstand-referenz.ods') as archive:
    assert archive.testzip() is None
    first = archive.infolist()[0]
    assert first.filename == 'mimetype' and first.compress_type == 0 and first.extra == b''
    content = ET.fromstring(archive.read('content.xml'))
    ns = {'table': 'urn:oasis:names:tc:opendocument:xmlns:table:1.0', 'text': 'urn:oasis:names:tc:opendocument:xmlns:text:1.0'}
    def paragraph(p):
        result = p.text or ''
        for node in p:
            if node.tag == '{' + ns['text'] + '}s':
                result += ' ' * int(node.attrib.get('{' + ns['text'] + '}c', '1'))
            elif node.tag == '{' + ns['text'] + '}tab':
                result += '\t'
            result += node.tail or ''
        return result
    orows = []
    for row in content.findall('.//table:table-row', ns):
        values = []
        for cell in row.findall('table:table-cell', ns):
            assert '{' + ns['table'] + '}formula' not in cell.attrib
            values.append('\n'.join(paragraph(p) for p in cell.findall('text:p', ns)))
        orows.append(values)
for rows in (xrows, orows):
    row = next(r for r in rows if r and r[0] == '000123')
    assert row[1] == '90071992547409.91'
    assert row[2] == 'Äöü < & >\nZweite Zeile  mit Abstand'
    assert next(r for r in rows if r and r[0] == '000124')[2] == '=SUM(A1:A2)'
assert xrows == orows
with (root / 'finanzstand-referenz.csv').open(encoding='utf-8-sig', newline='') as stream:
    crows = list(csv.reader(stream, delimiter=';'))
assert next(r for r in crows if r and r[0] == '000124')[2] == "'=SUM(A1:A2)"
print(json.dumps({'readers': ['Python XML ElementTree', 'zipfile CRC', 'csv'], 'exactLargeDecimal': True, 'leadingZeroIdentity': True, 'lineBreaksAndSpaces': True, 'inertFormulaText': True, 'xlsxOdsCellsIdentical': True, 'odsFirstStoredMimetype': True, 'files': {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(root.glob('finanzstand-referenz.*'))}}, indent=2))
