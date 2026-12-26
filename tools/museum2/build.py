#!/usr/bin/env python3
"""重建 index.html（兩層樓、房間制的博物館）。
介面素材（對話框、成就圖示、特效）與展品資料沿用 classic/index.html 內嵌的 ASSETS、DATA；
房間圖與角色圖在 img/rooms、img/spr（由 prep.py 從 Canva 原圖產生），
房間資料在 tools/museum2/rooms.json、sprites.json。
用法：python3 tools/museum2/build.py"""
import hashlib, json, os, re, subprocess
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..')
cls = open(os.path.join(ROOT, 'classic/index.html'), encoding='utf-8').read()
def const(name):
    i = cls.index('const %s=' % name); j = cls.index('\n', i)
    return json.loads(cls[i + len(name) + 7:j].rstrip(';'))
DATA, ASSETS = const('DATA'), const('ASSETS')
def source(name):
    # 文字分頁改過的文字（scene.json 的 texts）在這裡套進遊戲原始碼
    texts = json.load(open(os.path.join(HERE, 'scene.json'), encoding='utf-8')).get('texts') if os.path.exists(os.path.join(HERE, 'scene.json')) else None
    if not texts:
        return open(os.path.join(HERE, name), encoding='utf-8').read()
    return subprocess.run(['node', os.path.join(HERE, 'text_apply.cjs'), name], check=True, capture_output=True).stdout.decode('utf-8')
tpl = source('museum2.html')
used = set(re.findall(r"'((?:ui|fx)_[A-Za-z0-9_]+)'", tpl)) | {'ui_dialog_9s', 'ui_nameplate_9s', 'ui_next_arrow', 'ui_face_frame', 'fx_notes'}
used |= {k for k in ASSETS if k.startswith('ui_achv_')}
A = {k: v for k, v in ASSETS.items() if k in used}
def js_json(value):
    # 內嵌在 <script> 裡的資料不能提早結束 script
    return json.dumps(value, ensure_ascii=False, separators=(',', ':')).replace('<', r'\u003c').replace('\u2028', r'\u2028').replace('\u2029', r'\u2029')
dump = js_json
rooms = json.load(open(os.path.join(HERE, 'rooms.json'), encoding='utf-8'))
spr = json.load(open(os.path.join(HERE, 'sprites.json'), encoding='utf-8'))
actors_path = os.path.join(HERE, 'actors.json')
actors = json.load(open(actors_path, encoding='utf-8')) if os.path.exists(actors_path) else {}
music_path = os.path.join(HERE, 'music.json')
music = json.load(open(music_path, encoding='utf-8')) if os.path.exists(music_path) else {}
fest_path = os.path.join(HERE, 'festivals.json')
festivals = json.load(open(fest_path, encoding='utf-8')) if os.path.exists(fest_path) else {}
overrides = json.load(open(os.path.join(HERE, 'scene_overrides.json'), encoding='utf-8'))
nav = open(os.path.join(HERE, 'navigation.js'), encoding='utf-8').read()
depth = open(os.path.join(HERE, 'depth.js'), encoding='utf-8').read()
audio = open(os.path.join(HERE, 'audio.js'), encoding='utf-8').read()
actors_js = open(os.path.join(HERE, 'actor_anim.js'), encoding='utf-8').read()
scene = open(os.path.join(HERE, 'editor_model.js'), encoding='utf-8').read()
doodle = source('doodle.js')
gene = source('gene.js')
board = source('board.js')
bots = source('bots.js')
badge = source('badge.js')
badge_card = open(os.path.join(HERE, 'badge_card.js'), encoding='utf-8').read()
badge_core = open(os.path.join(HERE, 'badge_core.js'), encoding='utf-8').read()
# 哪裡會打開工作證：編輯器存在 scene.json 的 badge
badge_cfg = (json.load(open(os.path.join(HERE, 'scene.json'), encoding='utf-8')) if os.path.exists(os.path.join(HERE, 'scene.json')) else {}).get('badge') or {}
# 街機廳小遊戲另外下載；檔案內容變了，網址的版本碼就跟著變，瀏覽器才不會用到舊檔
arcade_v = hashlib.sha256(open(os.path.join(ROOT, 'img/arcade/games.js'), 'rb').read()).hexdigest()[:10]
# 房間圖也一樣：任何一張變了就換版本碼
def dir_v(rel):
    d = os.path.join(ROOT, rel)
    return hashlib.sha256(b''.join(hashlib.sha256(open(os.path.join(d, f), 'rb').read()).digest() for f in sorted(os.listdir(d)) if f.endswith('.webp'))).hexdigest()[:10]
room_v = dir_v('img/rooms')
spr_v = dir_v('img/spr')
arcade_path = os.path.join(HERE, 'arcade.json')
arcade = json.load(open(arcade_path, encoding='utf-8')) if os.path.exists(arcade_path) else {}
guide_view = source('guide_view.js')
# 立體導覽：程式內嵌，模型另外下載（網址帶內容版本碼）
guide3d = open(os.path.join(HERE, 'guide3d.js'), encoding='utf-8').read()
guide3d_v = hashlib.sha256(open(os.path.join(ROOT, 'img/guide3d/model.bin'), 'rb').read()).hexdigest()[:10]
print_js = open(os.path.join(HERE, 'print_core.js'), encoding='utf-8').read()
print_path = os.path.join(HERE, 'print.json')
print_cfg = json.load(open(print_path, encoding='utf-8')) if os.path.exists(print_path) else {}
values={'PRINTJS':print_js,'GUIDEJS':guide_view,'GUIDESOLIDJS':guide3d,'GUIDESOLIDV':guide3d_v,'PRINT':dump(print_cfg),'ARCADEV':arcade_v,'ROOMV':room_v,'SPRV':spr_v,'ARCADE':dump(arcade),'SCENE':scene,'DOODLE':doodle,'GENE':gene,'BOARD':board,'BOTS':bots,'BADGE':badge,'BADGECARD':badge_card,'BADGECORE':badge_core,'BADGECFG':dump(badge_cfg),'NAVIGATION':nav,'ACTORJS':actors_js,'DEPTH':depth,'AUDIO':audio,'OVERRIDES':dump(overrides),'DATA':dump(DATA),'ASSETS':dump(A),'ROOMS':dump(rooms),'SPR':dump(spr),'ACTORS':dump(actors),'MUSIC':dump(music),'FESTIVALS':dump(festivals)}
out = re.sub(r'%%([A-Z_]+)%%', lambda m: values[m.group(1)], tpl)
open(os.path.join(ROOT, 'index.html'), 'w', encoding='utf-8').write(out)
print('index.html', len(out), 'bytes;', len(A), 'assets; missing:', sorted(u for u in used if u not in ASSETS))


# 編輯器頁面引用的程式也加上內容版本碼，更新後瀏覽器才不會拿新頁面配舊程式
editor_page = os.path.join(ROOT, 'editor/index.html')
page = open(editor_page, encoding='utf-8').read()
def stamp(m):
    digest = hashlib.sha256(open(os.path.join(ROOT, 'editor', m.group(2)), 'rb').read()).hexdigest()[:10]
    return f'{m.group(1)}{m.group(2)}?v={digest}"'
stamped = re.sub(r'(<(?:script src|link rel="stylesheet" href)=")([^"?]+)(?:\?v=[0-9a-f]+)?"', stamp, page)
if stamped != page:
    open(editor_page, 'w', encoding='utf-8').write(stamped)
