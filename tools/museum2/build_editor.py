#!/usr/bin/env python3
"""Build the standalone static scene editor. No framework or npm needed.
Default: editor/index.html, using relative assets from img/.
Optional: --standalone PATH, embeds the 17 daytime room images + visitor sprite.
"""
import argparse, base64, json, re
from pathlib import Path
HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent

def js_json(value):
    # Data inserted into an inline script must never terminate that script.
    return json.dumps(value, ensure_ascii=False, separators=(',', ':')).replace('<', r'\u003c').replace('\u2028', r'\u2028').replace('\u2029', r'\u2029')

def render_editor(embed=None):
    vals = {
        'ROOMS': js_json(json.loads((HERE/'rooms.json').read_text(encoding='utf-8'))),
        'OVERRIDES': js_json(json.loads((HERE/'scene_overrides.json').read_text(encoding='utf-8'))),
        'EMBED': js_json(embed or {}),
        'NAVIGATION': (HERE/'navigation.js').read_text(encoding='utf-8'),
        'DEPTH': (HERE/'depth.js').read_text(encoding='utf-8'),
        'SCENE': (HERE/'editor_model.js').read_text(encoding='utf-8'),
        'EDITOR_JS': (HERE/'editor.js').read_text(encoding='utf-8'),
    }
    return re.sub(r'%%([A-Z_]+)%%', lambda m: vals[m.group(1)], (HERE/'editor.html').read_text(encoding='utf-8'))

def build_editor(target=None, standalone=False):
    target = Path(target) if target else ROOT/'editor/index.html'
    embed={}
    if standalone:
        rooms=json.loads((HERE/'rooms.json').read_text(encoding='utf-8'))
        files={id:r['img'] for id,r in rooms.items()}
        files['sprite']='img/spr/c_visitor_0.webp'
        embed={id:'data:image/webp;base64,'+base64.b64encode((ROOT/path).read_bytes()).decode('ascii') for id,path in files.items()}
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(render_editor(embed), encoding='utf-8')
    print('scene editor:', target, target.stat().st_size, 'bytes')

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--standalone',metavar='PATH',help='embed room images into one HTML file')
    args=parser.parse_args()
    build_editor(args.standalone, bool(args.standalone))
