"""第 2 步：輸出給 prep.py 用的檔案到 raw 資料夾：
  r_<房>.png 白天成品（底圖＋家具）、b_<房>_0..3.jpg 四時段底圖、a_<房>.png 家具透明度、m_<房>.png 會擋路的家具（地毯不算）
  MUSEUM_SRC=<素材資料夾> python3 export.py <raw 資料夾>"""
import numpy as np,sys,os
from scipy import ndimage
from PIL import Image
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from layers import layers,G,W,H
from foot import footprint
import cv2,json
OUT=sys.argv[1]; os.makedirs(OUT,exist_ok=True)
TAG={'遊戲館':'game','音樂館':'music','中庭天井':'atrium','博物館大廳':'lobby','珍品館':'curio','小夥伴起居室':'pets','生活館':'life','旅途館':'travel','影音館':'cinema','創作工坊':'studio','實驗室':'lab','藏書閣':'library','街機廳':'arcade','電梯廊廳':'hall2','預留空房 A（西北）':'e1','預留空房 B（北中）':'e2','預留空房 C（東北）':'e3'}
STD=['白天.jpeg','傍晚.jpeg','晚上.jpeg','凌晨.jpeg']
# 白天、傍晚、晚上、凌晨（新四間的檔名沒標時段，依亮度和色調判斷）
BASES={'珍品館':['Gemini_Generated_Image.jpeg','Gemini_Generated_Image (2).jpeg','Gemini_Generated_Image (3).jpeg','Gemini_Generated_Image (1).jpeg'],
'中庭天井':['Gemini_Generated_Image_f6b3dc8ef108ffb1.jpeg','Gemini_Generated_Image.jpeg','Gemini_Generated_Image (1).jpeg','Gemini_Generated_Image (2).jpeg'],
'音樂館':['Gemini_Generated_Image (3).jpeg','Gemini_Generated_Image (2).jpeg','Gemini_Generated_Image.jpeg','Gemini_Generated_Image (1).jpeg'],
'遊戲館':['Gemini_Generated_Image (1).jpeg','Gemini_Generated_Image.jpeg','Gemini_Generated_Image (2).jpeg','Gemini_Generated_Image (3).jpeg'],
'博物館大廳':['Gemini_Generated_Image (1).jpeg','Gemini_Generated_Image.jpeg','Gemini_Generated_Image (2).jpeg','Gemini_Generated_Image (3).jpeg'],'影音館':['Gemini_Generated_Image (1).jpeg','Gemini_Generated_Image.jpeg','Gemini_Generated_Image (2).jpeg','Gemini_Generated_Image (3).jpeg'],
'創作工坊':['白天版本.jpeg','傍晚版本.jpeg','晚間版本.jpeg','凌晨版本.jpeg'],'實驗室':['白天版本.jpeg','傍晚版本.jpeg','晚間版本.jpeg','凌晨版本.jpeg'],
'預留空房 A（西北）':['房間空景 白天.jpeg','傍晚版本.jpeg','晚間版本.jpeg','房間空景 凌晨.jpeg'],
'預留空房 B（北中）':['房間底圖 白天.jpeg','房間底圖 傍晚.jpeg','房間底圖 晚上.jpeg','房間底圖 凌晨.jpeg'],'預留空房 C（東北）':['房間底圖 白天.jpeg','房間底圖 傍晚.jpeg','房間底圖 晚上.jpeg','房間底圖 凌晨.jpeg']}
# 這幾間其他時段的底圖格局跟白天不一樣（門、窗、柱子位置不同），只取它的色調套到白天底圖上
COLOR_ONLY={'博物館大廳'}
def lut(D,T):
  qs=np.linspace(0,100,257);D2=D.reshape(-1,3);T2=T.reshape(-1,3);out=[]
  for c in range(3):
    xa=np.maximum.accumulate(np.percentile(D2[:,c],qs)+np.arange(257)*1e-6); out.append(np.clip(np.interp(np.arange(256),xa,np.percentile(T2[:,c],qs)),0,255).astype(np.uint8))
  return out
RUG=('[80, 283, 1374, 930]','[1600, 804, 2266, 1168]','復古印花地毯與圓凳組')
for room,tag in TAG.items():
  bs=[np.array(Image.open(G+room+'/'+b).convert('RGB').resize((W,H),Image.LANCZOS)) for b in BASES.get(room,STD)]
  if room in COLOR_ONLY: bs=[bs[0]]+[np.stack([L[c][bs[0][...,c]] for c in range(3)],-1) for L in [lut(bs[0],T) for T in bs[1:]]]
  for t,b in enumerate(bs): Image.fromarray(b).save(f'{OUT}/b_{tag}_{t}.jpg',quality=95)
  Ls=layers(room); B=bs[0].astype(np.float32); A=np.zeros((H,W),np.float32); Aw=np.zeros((H,W),np.float32); Fw=np.zeros((H,W),bool); occ=[]
  for o in Ls:
    a=o['L'][...,3]/255; B=o['L'][...,:3]+B*(1-a[...,None]); A=a+A*(1-a)
    if not any(k in o['name'] for k in RUG):
      Aw=np.maximum(Aw,a)
      # 碰撞只用「腳底範圍」；比腳底高出來的部分，角色走到後面時蓋回角色身上（occ）
      fp,sil=footprint(a)
      if fp is None or not fp.any(): continue
      Fw|=fp; ys,xs=np.nonzero(fp)
      if (sil&~fp).sum()<300: continue
      cs,_=cv2.findContours(ndimage.binary_closing(sil,iterations=2).astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
      for c in cs:
        if cv2.contourArea(c)<200: continue
        q=cv2.approxPolyDP(c,1.5,True).reshape(-1,2)
        # Preserve a depth profile from the object's own contact footprint, not
        # the silhouette height or the footprint of an unrelated component.
        cm=np.zeros((H,W),np.uint8);cv2.drawContours(cm,[c],-1,1,cv2.FILLED)
        yy,xx=np.nonzero(fp & (cm>0))
        if not len(xx): continue
        xmin,xmax=int(xx.min()),int(xx.max())
        depth=[]
        for x in range(xmin,xmax+1,8):
          vv=yy[(xx>=x-4)&(xx<=x+4)]
          if len(vv): depth.append([x,int(np.percentile(vv,90))])
        occ.append(dict(name=o['name'],p=q.tolist(),y=int(round(yy.mean())),f=[xmin,int(yy.min()),xmax,int(yy.max())],depth=depth))
    else: Aw=Aw*(1-a); Fw&=~(a>.5)  # rug drawn over → walkable unless something later covers
  Image.fromarray((Fw*255).astype(np.uint8)).save(f'{OUT}/f_{tag}.png')
  json.dump(occ,open(f'{OUT}/occ_{tag}.json','w'))
  Image.fromarray(B.clip(0,255).astype(np.uint8)).save(f'{OUT}/r_{tag}.png')
  Image.fromarray((A*255).astype(np.uint8)).save(f'{OUT}/a_{tag}.png')
  Image.fromarray((Aw*255).astype(np.uint8)).save(f'{OUT}/m_{tag}.png')
  print(tag,len(Ls),'items')
