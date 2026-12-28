"""Independent logical/widget checks for the AP20 AcroForm corpus."""
from pypdf.generic import NameObject

# Legacy PDF name bytes use UTF-8 or Latin-1. GBK misreads /m#E4nnlich.
NameObject.CHARSETS = ['utf-8', 'latin-1']

def inherited(widget, key):
    seen = set()
    while widget is not None and id(widget) not in seen:
        seen.add(id(widget))
        if key in widget:
            return widget[key]
        parent = widget.get('/Parent')
        widget = parent.get_object() if parent else None
    return None

def field_name(widget):
    parts, seen = [], set()
    while widget is not None and id(widget) not in seen:
        seen.add(id(widget))
        if widget.get('/T') is not None:
            parts.append(str(widget['/T']))
        parent = widget.get('/Parent')
        widget = parent.get_object() if parent else None
    return '.'.join(reversed(parts))

def inspect_fields(reader, template, snapshot):
    fields = reader.get_fields() or {}
    selected = {meta['name']: meta for meta in template['fields']
                if meta['type'] != 'signature' and meta.get('mappingTarget') != 'appendix'
                and meta['id'] in snapshot['payload']['values']}
    widgets = {name: [] for name in selected}
    for page in reader.pages:
        for ref in page.get('/Annots', []):
            widget = ref.get_object()
            assert widget is not None, (template['id'], 'dangling annotation')
            if str(widget.get('/Subtype')) != '/Widget':
                continue
            name = field_name(widget)
            if name in widgets:
                widgets[name].append(widget)
    marked, count = 0, 0
    for name, meta in selected.items():
        context = (template['id'], name)
        assert name in fields, (*context, 'missing canonical field')
        field = fields[name]
        actual = field.get('/V')
        expected = snapshot['payload']['values'][meta['id']]
        if meta['type'] == 'checkbox':
            assert bool(actual and str(actual) != '/Off') == expected, (*context, 'checkbox value')
        elif meta['type'] == 'select':
            option_value = actual
            if str(field.get('/FT')) == '/Btn' and str(actual).startswith('/'):
                raw = str(actual)[1:]
                option_value = field['/Opt'][int(raw)] if field.get('/Opt') and raw.isdigit() else raw
            assert str(option_value) == str(expected) or actual == [expected], (*context, 'option value')
        else:
            expected = str(expected).replace('\r\n', '\n').replace('\r', '\n').replace('\t', '    ')
            assert str(actual) in [expected, '*'], (*context, 'text value')
            marked += str(actual) == '*'
        assert widgets[name], (*context, 'missing widget')
        for widget in widgets[name]:
            assert inherited(widget, '/V') == actual, (*context, 'stale widget value')
            appearances = widget.get('/AP')
            assert appearances and '/N' in appearances, (*context, 'missing appearance')
            normal = appearances['/N'].get_object()
            if str(field.get('/FT')) == '/Btn':
                state = widget.get('/AS')
                assert state in normal, (*context, 'missing appearance state')
                # Unselected radio widgets may be blank over circles printed on the source page.
                if str(state) != '/Off':
                    assert len(normal[state].get_object().get_data()) > 0, (*context, 'empty selected appearance')
            else:
                assert len(normal.get_data()) > 0, (*context, 'empty appearance')
            count += 1
    return {'canonicalFieldsChecked': len(selected), 'widgetsChecked': count, 'overflowMarkers': marked}
