"""預覽：把家具圖層疊到白天底圖上（附格線），檢查擺放位置。 python3 layers.py [房名…]"""
import cv2,numpy as np,json,sys,os
from PIL import Image,ImageDraw
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from refs import G
from spec import MANUAL,DROP,SKIP_AUTO_ROOMS,PIECES
W,H=1500,1000
_img={}
def img(f):
  if f not in _img: _img[f]=np.array(Image.open(f).convert('RGBA'))
  return _img[f]
_lab={}
def lab(f):
  if f not in _lab:
    a=(img(f)[...,3]>40).astype(np.uint8); _lab[f]=cv2.connectedComponentsWithStats(cv2.dilate(a,np.ones((9,9),np.uint8)))[1]
  return _lab[f]
def warp(sub,sc,tx,ty):
  sub=sub.astype(np.float32); sub[...,:3]*=sub[...,3:]/255
  return cv2.warpAffine(sub,np.float32([[sc,0,tx],[0,sc,ty]]),(W,H),flags=cv2.INTER_AREA)
def layers(room):
  L=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'matches.json')))
  out=[]
  if room not in SKIP_AUTO_ROOMS:
    for r in L:
      if r['room']!=room or not r.get('ok'): continue
      rel=r['file']
      if (rel,r['label']) in DROP: continue
      x,y,w,h=r['box']; C=img(G+r['file']); sub=C[y:y+h,x:x+w].copy(); sub[...,3]=sub[...,3]*(lab(G+r['file'])[y:y+h,x:x+w]==r['label'])
      out.append(dict(name=f"{rel}#{r['label']}",L=warp(sub,r['sc'],r['tx'],r['ty']),z=None))
  for f,label,sc,tx,ty in PIECES.get(room,[]):
    # 拆件擺放：素材圖裡第 label 塊（和 locate.py 同樣的切法），box 左上角放到 (tx,ty)
    r=[q for q in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'matches.json'))) if q['file']==f and q['label']==label][0]
    x,y,w,h=r['box']; C=img(G+f); sub=C[y:y+h,x:x+w].copy(); sub[...,3]=sub[...,3]*(lab(G+f)[y:y+h,x:x+w]==label)
    out.append(dict(name=f"{f}#{label}@{tx},{ty}",L=warp(sub,sc,tx,ty),z=None))
  for m in MANUAL.get(room,[]):
    f,crop,sc,bx,by,z=m[:6]; C=img(G+f); x0,y0,x1,y1=crop; sub=C[y0:y1,x0:x1].copy()
    if len(m)>6: tx,ty=m[6]
    else:
      ys,xs=np.where(sub[...,3]>40); cx=(xs.min()+xs.max())/2; bot=ys.max()
      tx=bx-sc*cx; ty=by-sc*bot
    out.append(dict(name=f"{f}@{crop}",L=warp(sub,sc,tx,ty),z=z))
  RUG=('[80, 283, 1374, 930]','[1600, 804, 2266, 1168]','復古印花地毯與圓凳組')
  for o in out:
    if any(k in o['name'] for k in RUG): o['z']=-1
    if o['z'] is None:
      ys=np.where(o['L'][...,3].max(1)>128)[0]; o['z']=int(ys.max()) if len(ys) else 0
  out.sort(key=lambda o:o['z'])
  return out
def flatten(base,Ls):
  B=base.astype(np.float32)
  for o in Ls: B=o['L'][...,:3]+B*(1-o['L'][...,3:]/255)
  return B
BASE={'珍品館':'Gemini_Generated_Image.jpeg','中庭天井':'Gemini_Generated_Image_f6b3dc8ef108ffb1.jpeg','音樂館':'Gemini_Generated_Image (3).jpeg','遊戲館':'Gemini_Generated_Image (1).jpeg','博物館大廳':'Gemini_Generated_Image (1).jpeg','小夥伴起居室':'白天.jpeg','生活館':'白天.jpeg','旅途館':'白天.jpeg','影音館':'Gemini_Generated_Image (1).jpeg','創作工坊':'白天版本.jpeg','實驗室':'白天版本.jpeg','藏書閣':'白天.jpeg','街機廳':'白天.jpeg','電梯廊廳':'白天.jpeg','預留空房 A（西北）':'房間空景 白天.jpeg','預留空房 B（北中）':'房間底圖 白天.jpeg','預留空房 C（東北）':'房間底圖 白天.jpeg'}
if __name__=='__main__':
  for room in (sys.argv[1:] or BASE):
    b=np.array(Image.open(G+room+'/'+BASE[room]).convert('RGB').resize((W,H),Image.LANCZOS))
    im=Image.fromarray(flatten(b,layers(room)).clip(0,255).astype(np.uint8));d=ImageDraw.Draw(im)
    for x in range(0,1500,100): d.line([(x,0),(x,1000)],fill=(0,0,255));d.text((x+2,2),str(x),fill=(255,255,255))
    for y in range(0,1000,100): d.line([(0,y),(1500,y)],fill=(0,0,255));d.text((2,y+2),str(y),fill=(255,255,255))
    im.save(f'check_{room}.jpg',quality=80)
