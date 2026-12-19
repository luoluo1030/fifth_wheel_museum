#!/usr/bin/env python3
"""影音館：把使用者的爆米花機＋電視 GIF 做成遊戲裡的循環動畫（img/fx/cinema_pop[_1/_2/_3].webp）。
只取會動的部分（爆米花玻璃櫃、電視畫面），對穩後依四邊形貼到影音館家具切圖上，再換算到房間座標。
每個時段用該時段空房底圖 / 白天底圖的亮度比例調光。
用法：MUSEUM_SRC=<museum game 資料夾> python3 anim.py <raw 資料夾> <GIF 路徑>
GIF 原檔存在 project files museum-v2/gif/影音館_爆米花電視.gif。"""
import cv2, numpy as np, os, sys
from PIL import Image, ImageSequence
RAW, GIF = sys.argv[1], sys.argv[2]
G = os.environ.get("MUSEUM_SRC", "museum game").rstrip('/') + '/'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'img', 'fx')
fr = [np.array(f.convert('RGB')).astype(np.float32) for f in ImageSequence.Iterator(Image.open(GIF))]
g0=cv2.cvtColor(fr[0].astype(np.uint8),cv2.COLOR_RGB2GRAY).astype(np.float32)
st=[fr[0]]
for f in fr[1:]:
  w=np.eye(2,3,dtype=np.float32)
  try: _,w=cv2.findTransformECC(g0,cv2.cvtColor(f.astype(np.uint8),cv2.COLOR_RGB2GRAY).astype(np.float32),w,cv2.MOTION_AFFINE,(3,100,1e-5),None,3)
  except cv2.error: pass
  st.append(cv2.warpAffine(f,w,(640,360),flags=cv2.INTER_LINEAR+cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REPLICATE))
Q=[ # (gif quad, sheet quad)
 ([(115,65),(222,92),(222,188),(115,172)],[(588,358),(868,495),(868,792),(588,662)]),
 ([(228,92),(302,68),(302,172),(228,188)],[(878,495),(1100,395),(1100,682),(878,792)]),
 ([(363,138),(444,152),(443,230),(364,207)],[(1230,737),(1450,818),(1450,1012),(1232,950)])]
C=np.array(Image.open(G+'影音館/Gemini_Generated_Image (2).png').convert('RGBA')).astype(np.float32)
SH=C.shape[:2]
# mask in sheet coords, shrunk a bit inside quads, feathered
M=np.zeros(SH,np.float32)
for _,sq in Q:
  m=np.zeros(SH,np.uint8);cv2.fillPoly(m,[np.int32(sq)],255);m=cv2.erode(m,np.ones((15,15),np.uint8));M=np.maximum(M,m/255)
M=cv2.GaussianBlur(M,(0,0),5)
sc=0.18437731411998265; tx=1107.0473275496645-sc*426; ty=393.7212475562605-sc*154
A=np.float32([[sc,0,tx],[0,sc,ty]])
Mr=cv2.warpAffine(M,A,(1500,1000),flags=cv2.INTER_AREA)
ys,xs=np.where(Mr>0.02); x0,x1,y0,y1=xs.min()-1,xs.max()+2,ys.min()-1,ys.max()+2
print('bbox',x0,y0,x1,y1)
frames=[]
for f in st:
  S=np.zeros(SH+(3,),np.float32)
  for gq,sq in Q:
    H=cv2.getPerspectiveTransform(np.float32(gq),np.float32(sq))
    w=cv2.warpPerspective(f,H,(SH[1],SH[0]),flags=cv2.INTER_CUBIC)
    m=np.zeros(SH,np.uint8);cv2.fillPoly(m,[np.int32(sq)],1);S[m>0]=w[m>0]
  # boost to match crisp cutout: match mean/std per channel inside mask to cutout's
  sel=M>0.5
  for c in range(3):
    a=S[...,c][sel];b=C[...,c][sel];S[...,c]=(S[...,c]-a.mean())/(a.std()+1e-3)*b.std()+b.mean()
  R=cv2.warpAffine(S,A,(1500,1000),flags=cv2.INTER_AREA)
  frames.append(np.dstack([R,Mr*255])[y0:y1,x0:x1])


os.makedirs(OUT, exist_ok=True)
D = np.array(Image.open(f'{RAW}/b_cinema_0.jpg')).astype(np.float32)
for t in range(4):
  T = np.array(Image.open(f'{RAW}/b_cinema_{t}.jpg')).astype(np.float32)
  r = np.clip((cv2.GaussianBlur(T, (0, 0), 14) + 4) / (cv2.GaussianBlur(D, (0, 0), 14) + 4), 0, 2.5)[y0:y1, x0:x1]
  strip = np.concatenate([np.dstack([np.clip(f[..., :3] * r, 0, 255), f[..., 3:]]) for f in frames], 1).astype(np.uint8)
  Image.fromarray(strip, 'RGBA').save(os.path.join(OUT, 'cinema_pop' + (f'_{t}' if t else '') + '.webp'), quality=82, method=6)
print('rooms_cfg FX:', dict(t='anim', src='img/fx/cinema_pop', x=int(x0), y=int(y0), w=int(x1 - x0), h=int(y1 - y0), n=len(frames), ms=100))
