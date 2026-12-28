# Runs inside FreeCAD's own Python, started by cad.js. Reads one job from a JSON file and prints one JSON answer.
# Never overwrites a file: every change is saved under a new name.
import os
import sys

BIN = os.path.dirname(sys.executable)
sys.path[:0] = [BIN, os.path.join(BIN, '..', 'lib'), os.path.join(BIN, '..', 'Mod', 'Part')]
import FreeCAD as App
import Part
# FreeCAD's start-up clears names from this file, so everything else is imported after it.
import ast
import json
import math
import os
import sys

BANNED_NAMES = {'open', 'exec', 'eval', 'compile', 'getattr', 'setattr', 'delattr', 'globals', 'locals', 'vars', 'input', 'breakpoint'}
BANNED_PARTS = {'os', 'sys', 'subprocess', 'shutil', 'importlib', 'builtins', 'save', 'saveAs', 'saveCopy', 'restore', 'load', 'loadFile', 'open',
                'openDocument', 'closeDocument', 'newDocument', 'insert', 'read', 'write', 'export', 'ParamGet', 'format_map', 'mro'}


def check_code(code):
    """Part-building code may do geometry and nothing else."""
    for node in ast.walk(ast.parse(code)):
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            raise ValueError('imports are not allowed; App, Part, math and Vector are already there')
        if isinstance(node, ast.Name) and (node.id in BANNED_NAMES or node.id.startswith('__')):
            raise ValueError(f'{node.id} is not allowed')
        if isinstance(node, ast.Attribute) and (node.attr in BANNED_PARTS or node.attr.startswith(('_', 'export', 'import', 'write', 'read'))):
            raise ValueError(f'.{node.attr} is not allowed')


def helpers(doc):
    """Short building blocks that stay editable in FreeCAD's tree."""
    def place(o, x, y, z, axis='z'):
        turn = {'z': App.Rotation(), 'x': App.Rotation(App.Vector(0, 1, 0), 90), 'y': App.Rotation(App.Vector(1, 0, 0), -90)}[axis]
        o.Placement = App.Placement(App.Vector(x, y, z), turn)
        return o

    def box(name, length, width, height, x=0, y=0, z=0):
        o = doc.addObject('Part::Box', name)
        o.Length, o.Width, o.Height = length, width, height
        return place(o, x, y, z)

    def cylinder(name, radius, height, x=0, y=0, z=0, axis='z'):
        o = doc.addObject('Part::Cylinder', name)
        o.Radius, o.Height = radius, height
        return place(o, x, y, z, axis)

    def join(name, *parts):
        o = doc.addObject('Part::MultiFuse', name)
        o.Shapes = list(parts)
        o.Refine = True
        doc.recompute()
        return o

    def cut(name, base, *tools):
        o = doc.addObject('Part::Cut', name)
        o.Base = base
        o.Tool = tools[0] if len(tools) == 1 else join(name + '_tools', *tools)
        o.Refine = True
        doc.recompute()
        return o

    def round_edges(name, part, radius, axis='z'):
        doc.recompute()
        want = {'x': (1, 0, 0), 'y': (0, 1, 0), 'z': (0, 0, 1)}[axis]
        picked = []
        for i, e in enumerate(part.Shape.Edges, 1):
            if isinstance(e.Curve, Part.Line) and abs(abs(e.tangentAt(e.FirstParameter).dot(App.Vector(*want))) - 1) < 1e-6:
                picked.append((i, radius, radius))
        if not picked:
            raise ValueError(f'{name}: no straight edges run along {axis}')
        o = doc.addObject('Part::Fillet', name)
        o.Base = part
        o.Edges = picked
        doc.recompute()
        return o

    return {'box': box, 'cylinder': cylinder, 'join': join, 'cut': cut, 'round_edges': round_edges}


def broken(doc):
    return [f'{o.Label}: {o.getStatusString()}' for o in doc.Objects if not o.isValid()]


def is_dimension(o, p):
    return o.getTypeIdOfProperty(p) in ('App::PropertyLength', 'App::PropertyDistance', 'App::PropertyAngle', 'App::PropertyQuantityConstraint', 'App::PropertyIntegerConstraint')


def size(shape):
    b = shape.BoundBox
    return f'{b.XLength:.4g} x {b.YLength:.4g} x {b.ZLength:.4g} mm'


def finished(doc):
    """Solids nothing else in the document is built from."""
    found = []
    for o in doc.Objects:
        shape = getattr(o, 'Shape', None)
        if not shape or shape.isNull() or not shape.Solids:
            continue
        users = [u for u in o.InListRecursive if getattr(u, 'Shape', None) and not u.isDerivedFrom('App::Part')]
        if not users:
            found.append(o)
    return found


def report(doc):
    lines = []
    for o in finished(doc):
        s = o.Shape
        grams = s.Volume / 1000
        lines.append(f'Part {o.Label}: {size(s)}, {len(s.Solids)} solid(s), {grams:.4g} cm3; '
                     f'about {grams * 1.24:.3g} g solid PLA, {grams * 2.7:.3g} g aluminium{"" if s.isValid() else "; GEOMETRY IS BROKEN"}')
    if len(lines) > 1:
        lines.append(f'NOTE: these are {len(lines)} separate parts. If one part was wanted, each step must build on the result of the step before.')
    if not lines:
        lines.append('There is no finished solid in this file.')
    lines.append('Dimensions you can change (object.property = value):')
    for o in doc.Objects:
        if o.isDerivedFrom('Spreadsheet::Sheet'):
            named = [(o.getAlias(c), o.get(c)) for c in o.getUsedCells() if o.getAlias(c)]
            lines += [f'- {o.Label}.{a} = {v}' for a, v in named[:30]]
            continue
        driven = {e[0].lstrip('.') for e in o.ExpressionEngine}
        if o.isDerivedFrom('Sketcher::SketchObject'):
            for c in o.Constraints:
                if c.Name and c.Driving:
                    lines.append(f'- {o.Label}.{c.Name} = {o.getDatum(c.Name)}')
            continue
        values = [f'{p} = {getattr(o, p)}{" (set by a formula)" if p in driven else ""}' for p in o.PropertiesList
                  if is_dimension(o, p) and p not in ('FirstAngle', 'SecondAngle') and not (p == 'Angle' and float(getattr(o, p)) == 360) and 'ReadOnly' not in o.getEditorMode(p) and 'Hidden' not in o.getEditorMode(p)]
        if values:
            lines.append(f'- {o.Label} ({o.TypeId.split("::")[-1]}): ' + ', '.join(values[:8]))
    bad = broken(doc)
    lines.append('Errors: ' + ('; '.join(bad) if bad else 'none'))
    return '\n'.join(lines)


def free_name(folder, stem):
    n = 1
    while True:
        name = f'{stem}.FCStd' if n == 1 else f'{stem}-{n}.FCStd'
        if not os.path.exists(os.path.join(folder, name)):
            return os.path.join(folder, name)
        n += 1


def do_model(job):
    return {'text': report(App.openDocument(job['file'], True))}


def do_change(job):
    doc = App.openDocument(job['file'], True)
    already = set(broken(doc))
    found = [o for o in doc.Objects if job['object'] in (o.Label, o.Name)]
    if len(found) != 1:
        raise ValueError(f'{len(found)} objects are called {job["object"]}')
    o, prop, value = found[0], job['property'], job['value']
    if o.isDerivedFrom('Spreadsheet::Sheet'):
        cell = o.getCellFromAlias(prop)
        if not cell:
            raise ValueError(f'no cell is named {prop}')
        old = o.get(cell)
        App.Units.Quantity(value)
        o.set(cell, value)
    elif o.isDerivedFrom('Sketcher::SketchObject'):
        old = o.getDatum(prop)
        o.setDatum(prop, App.Units.Quantity(value))
    else:
        if prop not in o.PropertiesList or not is_dimension(o, prop):
            raise ValueError(f'{job["object"]} has no dimension called {prop}')
        if prop in {e[0].lstrip('.') for e in o.ExpressionEngine}:
            raise ValueError(f'{prop} is set by a formula; change what the formula uses instead')
        old = getattr(o, prop)
        quantity = App.Units.Quantity(value)
        setattr(o, prop, int(quantity.Value) if isinstance(old, int) else quantity)
    old = str(old)
    doc.recompute()
    new = [b for b in broken(doc) if b not in already]
    if new:
        raise ValueError('that value breaks the part, so nothing was saved: ' + '; '.join(new))
    out = free_name(os.path.dirname(job['file']), os.path.splitext(os.path.basename(job['file']))[0] + '-edith')
    doc.saveAs(out)
    return {'text': f'{prop} was {old}, now {value}.\n{report(doc)}', 'saved': out}


def do_check(job):
    check_code(job['code'])
    return {'text': 'ok'}


def do_make(job):
    check_code(job['code'])
    doc = App.newDocument('Part')
    allowed = ('abs', 'all', 'any', 'bool', 'dict', 'enumerate', 'float', 'int', 'len', 'list', 'map', 'max', 'min', 'print', 'range',
               'reversed', 'round', 'set', 'sorted', 'str', 'sum', 'tuple', 'zip', 'ValueError')
    import builtins
    scope = {'__builtins__': {n: getattr(builtins, n) for n in allowed}, 'App': App, 'Part': Part, 'math': math, 'Vector': App.Vector, 'doc': doc, **helpers(doc)}
    exec(compile(job['code'], 'part', 'exec'), scope)
    doc.recompute()
    bad = broken(doc)
    if bad:
        raise ValueError('the part did not build: ' + '; '.join(bad))
    if not finished(doc):
        raise ValueError('the code made no solid')
    for o in doc.Objects:
        o.Visibility = o in finished(doc)
    out = free_name(job['folder'], job['name'])
    doc.saveAs(out)
    step = os.path.splitext(out)[0] + '.step'
    if not os.path.exists(step):
        Part.export(finished(doc), step)
    return {'text': report(doc), 'saved': out}


if __name__ == '__main__':
    with open(sys.argv[1], encoding='utf-8') as f:
        job = json.load(f)
    try:
        answer = {'model': do_model, 'change': do_change, 'make': do_make, 'check': do_check}[job['do']](job)
    except Exception as error:
        line = next((f' (line {t.lineno})' for t in reversed(__import__('traceback').extract_tb(error.__traceback__)) if t.filename == 'part'), '')
        answer = {'error': f'{type(error).__name__}: {error}{line}'}
    with open(sys.argv[2], 'w', encoding='utf-8') as f:
        json.dump(answer, f)
    sys.stdout.flush()
    os._exit(0)
