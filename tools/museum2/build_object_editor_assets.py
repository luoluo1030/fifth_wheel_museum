#!/usr/bin/env python3
"""Rebuild compact transparent furniture atlases from the original museum art.
Run from repo: python tools/museum2/build_object_editor_assets.py /path/to/museum_game
Requires Pillow, numpy, scipy. Never includes full-resolution source sheets.
The original compose placements are recovered from spec.py and matches.json.
"""
import base64, io, json, sys, math, re
from pathlib import Path
from functools import lru_cache
import numpy as np
from scipy import ndimage
from PIL import Image, ImageFilter
HERE=Path(__file__).resolve().parent
ROOT=HERE.parent.parent
COMPOSE=HERE/'compose'
# For independently reproducing the editor assets with the same source and specs.
if not COMPOSE.exists(): COMPOSE=Path(__file__).resolve().parents[3]
sys.path.insert(0,str(COMPOSE))
from spec import MANUAL, PIECES, DROP, SKIP_AUTO_ROOMS
SOURCE=Path(sys.argv[1])
OUTPUT=ROOT/'object-editor'/'assets'
OUTPUT.mkdir(parents=True,exist_ok=True)
TAG={'博物館大廳':'lobby','中庭天井':'atrium','遊戲館':'game','音樂館':'music','珍品館':'curio','小夥伴起居室':'pets','影音館':'cinema','生活館':'life','旅途館':'travel','電梯廊廳':'hall2','創作工坊':'studio','實驗室':'lab','藏書閣':'library','街機廳':'arcade','預留空房 A（西北）':'e1','預留空房 B（北中）':'e2','預留空房 C（東北）':'e3'}
BASE={'珍品館':'Gemini_Generated_Image.jpeg','中庭天井':'Gemini_Generated_Image_f6b3dc8ef108ffb1.jpeg','音樂館':'Gemini_Generated_Image (3).jpeg','遊戲館':'Gemini_Generated_Image (1).jpeg','博物館大廳':'Gemini_Generated_Image (1).jpeg','小夥伴起居室':'白天.jpeg','生活館':'白天.jpeg','旅途館':'白天.jpeg','影音館':'Gemini_Generated_Image (1).jpeg','創作工坊':'白天版本.jpeg','實驗室':'白天版本.jpeg','藏書閣':'白天.jpeg','街機廳':'白天.jpeg','電梯廊廳':'白天.jpeg','預留空房 A（西北）':'房間空景 白天.jpeg','預留空房 B（北中）':'房間底圖 白天.jpeg','預留空房 C（東北）':'房間底圖 白天.jpeg'}
ALIAS={'創作工坊/畫家、畫架與繪畫區套組.png':'創作工坊/Gemini_Generated_Image_7ca41a789328f454.png'}
RUG=('[80, 283, 1374, 930]','[1600, 804, 2266, 1168]','復古印花地毯與圓凳組')
MATCHES=json.loads((COMPOSE/'matches.json').read_text())
BY_KEY={(r['file'],r['label']):r for r in MATCHES}
@lru_cache(maxsize=2)
def source(name):
    path=SOURCE/name
    if not path.exists():path=SOURCE/ALIAS.get(name,name)
    return np.array(Image.open(path).convert('RGBA'))
@lru_cache(maxsize=2)
def labels(name):
    a=source(name)[...,3]>40
    return ndimage.label(ndimage.maximum_filter(a,size=9),structure=np.ones((3,3),int))[0]
def crop_component(rec):
    f=rec['file'];x,y,w,h=rec['box']
    img=source(f)[y:y+h,x:x+w].copy()
    lab=labels(f)[y:y+h,x:x+w]
    # Match the component by actual pixels rather than backend label numbering.
    counts=np.bincount(lab[img[...,3]>40].ravel())
    if len(counts)<=1: raise ValueError('No component '+f+' '+str(rec['label']))
    counts[0]=0;label=int(counts.argmax())
    img[...,3]*=lab==label
    return img
def add_piece(out, raw, sc, tx,ty,z,name,source_id):
    if sc<=0 or raw.size==0:return
    h,w=raw.shape[:2]
    # Render to original 1500×1000 scene coordinates, retaining subpixel origins
    # and premultiplied alpha. Alpha-associated resampling avoids dark fringes.
    iw=max(1,round(w*sc));ih=max(1,round(h*sc))
    im=Image.fromarray(raw,'RGBA').resize((iw,ih),Image.Resampling.LANCZOS)
    alpha=np.asarray(im.getchannel('A'));yy,xx=np.where(alpha>15)
    if not len(yy):return
    l,t,r,b=xx.min(),yy.min(),xx.max()+1,yy.max()+1
    im=im.crop((int(l),int(t),int(r),int(b)))
    x,y=round(tx+int(l)),round(ty+int(t))
    a=np.asarray(im.getchannel('A'));ys=np.where(a.max(axis=1)>128)[0]
    depth=int(y+(ys.max() if len(ys) else im.height))
    if any(k in name for k in RUG): z=-1
    if z is None:z=depth
    out.append(dict(img=im,x=x,y=y,z=z,name=name,source=source_id))
def get_layers(room):
    out=[]
    for rec in MATCHES:
        if rec['room']!=room or not rec.get('ok') or room in SKIP_AUTO_ROOMS or (rec['file'],rec['label']) in DROP:continue
        add_piece(out,crop_component(rec),rec['sc'],rec['tx'],rec['ty'],None,rec['file']+'#'+str(rec['label']),rec['file']+'#'+str(rec['label']))
    for f,label,sc,tx,ty in PIECES.get(room,[]):
        add_piece(out,crop_component(BY_KEY[f,label]),sc,tx,ty,None,f+'#'+str(label)+'@'+str(tx)+','+str(ty),f+'#'+str(label))
    for m in MANUAL.get(room,[]):
        f,crop,sc,bx,by,z=m[:6];x0,y0,x1,y1=crop
        raw=source(f)[y0:y1,x0:x1].copy()
        if len(m)>6:tx,ty=m[6]
        else:
            yy,xx=np.where(raw[...,3]>40)
            tx=bx-sc*(xx.min()+xx.max())/2;ty=by-sc*yy.max()
        add_piece(out,raw,sc,tx,ty,z,f+'@'+str(crop),f+'@'+str(crop))
    return sorted(out,key=lambda o:o['z'])
def transparent_base(im):
    a=np.array(im).astype(int)
    bg=np.median(np.concatenate([a[-30:,:30].reshape(-1,3),a[-30:,-30:].reshape(-1,3)]),axis=0)
    tc=np.median(a[:60,:40].reshape(-1,3),axis=0)
    if np.abs(tc-bg).max()>25:
        lab,_=ndimage.label(np.abs(a-tc).max(axis=2)<18)
        ids=set(np.unique(np.concatenate([lab[0],lab[:,0],lab[:,-1]])))-{0}
        a[np.isin(lab,list(ids))]=bg
    lab,_=ndimage.label(np.abs(a-bg).max(axis=2)<14)
    ids=set(np.unique(np.concatenate([lab[0],lab[-1],lab[:,0],lab[:,-1]])))-{0}
    alpha=Image.fromarray(np.where(np.isin(lab,list(ids)),0,255).astype(np.uint8)).filter(ImageFilter.MinFilter(3))
    out=Image.fromarray(a.astype(np.uint8)).convert('RGBA');out.putalpha(alpha);return out
def b64(im,fmt,**kw):
    b=io.BytesIO();im.save(b,fmt,**kw)
    return 'data:image/'+fmt.lower()+';base64,'+base64.b64encode(b.getvalue()).decode()
def atlas_pack(layers):
    # Shelf pack with transparent separation; keeps the number of files small.
    if not layers:return Image.new('RGBA',(1,1)),[]
    width=max(1024,max(o['img'].width+4 for o in layers))
    positions=[None]*len(layers);x=y=2;row=0
    for i in sorted(range(len(layers)),key=lambda n:-layers[n]['img'].height):
        im=layers[i]['img'];w,h=im.size
        if x+w+2>width:x=2;y+=row+4;row=0
        positions[i]=[x,y,w,h];x+=w+4;row=max(row,h)
    a=Image.new('RGBA',(width,y+row+2))
    for o,(x,y,w,h) in zip(layers,positions):a.paste(o['img'],(x,y))
    return a,positions
def good_name(o,i):
    stem=Path(o['name'].split('#')[0].split('@')[0]).stem
    if stem.startswith('Gemini_') or re.fullmatch(r'\d+( \(\d+\))?',stem):
        return f'物件 {i+1:02d}'
    return stem[:24]+(f' · {i+1:02d}')
total=0; manifest=[]
for room,tag in TAG.items():
    base=Image.open(SOURCE/room/BASE[room]).convert('RGB').resize((1500,1000),Image.Resampling.LANCZOS)
    layers=get_layers(room);atlas,positions=atlas_pack(layers);objects=[]
    for i,(o,rect) in enumerate(zip(layers,positions)):
        objects.append(dict(id=f'{tag}-{i+1:03d}',name=good_name(o,i),rect=rect,x=o['x'],y=o['y'],z=o['z']))
    pack=dict(id=tag,width=1500,height=1000,background=b64(transparent_base(base),'WEBP',quality=84,method=4),atlas=b64(atlas,'WEBP',quality=88,method=4),objects=objects)
    payload='window.MuseumObjectPacks=window.MuseumObjectPacks||{};window.MuseumObjectPacks['+json.dumps(tag)+']='+json.dumps(pack,ensure_ascii=False,separators=(',',':'))+';\n'
    (OUTPUT/(tag+'.js')).write_text(payload,encoding='utf-8')
    # Local proof only, never publish the reference or originals.
    if '--proof' in sys.argv:
        proof=base.convert('RGBA')
        for o in layers:proof.alpha_composite(o['img'],(o['x'],o['y']))
        proof.thumbnail((600,400));proof.convert('RGB').save(SOURCE.parent/(tag+'-proof.jpg'),quality=83)
    manifest.append(dict(room=tag,ids=[o['id'] for o in objects]));source.cache_clear();labels.cache_clear();total+=len(objects)
    print(tag,len(objects),'objects',len(payload),'chars',flush=True)
(OUTPUT.parent/'manifest.js').write_text('window.MuseumObjectManifest='+json.dumps(manifest,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
print('Total placed objects:',total)
