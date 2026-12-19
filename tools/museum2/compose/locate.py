"""第 1 步：用 SIFT 特徵點，把每張去背家具圖（拆成一件件）對到位置參考圖上，結果寫進 matches.json。
  MUSEUM_SRC=<素材資料夾> python3 locate.py [房名…]
  只處理 matches.json 裡還沒有的檔案（新補的家具圖），舊的結果保留；加 --redo 重新對全部。"""
import cv2,numpy as np,glob,os,json,sys
from PIL import Image
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from refs import REF,G
W,H=1500,1000
sift=cv2.SIFT_create(nfeatures=40000)
bf=cv2.BFMatcher()
def match(sub,kr,dr,maxside=900):
  h,w=sub.shape[:2]; s=min(1.0,maxside/max(w,h))
  Cs=cv2.resize(sub,None,fx=s,fy=s,interpolation=cv2.INTER_AREA) if s<1 else sub
  m=cv2.erode((Cs[...,3]>128).astype(np.uint8)*255,np.ones((3,3),np.uint8))
  kc,dc=sift.detectAndCompute(cv2.cvtColor(np.ascontiguousarray(Cs[...,:3]),cv2.COLOR_RGB2GRAY),m)
  if dc is None or len(kc)<6: return None
  mt=bf.knnMatch(dc,dr,k=2)
  good=[p[0] for p in mt if len(p)==2 and p[0].distance<0.8*p[1].distance]
  if len(good)<6: return None
  src=np.float32([kc[g.queryIdx].pt for g in good])/s; dst=np.float32([kr[g.trainIdx].pt for g in good])/2
  M,inl=cv2.estimateAffinePartial2D(src,dst,method=cv2.RANSAC,ransacReprojThreshold=3,maxIters=8000)
  if M is None: return None
  return dict(inl=int(inl.sum()),sc=float(np.hypot(M[0,0],M[1,0])),rot=float(np.degrees(np.arctan2(M[1,0],M[0,0]))),tx=float(M[0,2]),ty=float(M[1,2]),src=src[inl[:,0]==1])
JP=os.path.join(os.path.dirname(os.path.abspath(__file__)),'matches.json')
REDO='--redo' in sys.argv
old=[] if REDO or not os.path.exists(JP) else json.load(open(JP))
have={r['file'] for r in old}
out=[]
rooms=[a for a in sys.argv[1:] if a!='--redo'] or list(REF)
if REDO: old=[]
for room in rooms:
  ref=REF[room]
  R=np.array(Image.open(G+room+'/'+ref).convert('RGB').resize((W*2,H*2),Image.LANCZOS))
  kr,dr=sift.detectAndCompute(cv2.cvtColor(R,cv2.COLOR_RGB2GRAY),None)
  for f in sorted(glob.glob(G+room+'/*.png')):
    if 'FIFTH' in f or '參考' in f or f[len(G):] in have: continue
    C=np.array(Image.open(f).convert('RGBA'))
    a=(C[...,3]>40).astype(np.uint8)
    n,lab,st,_=cv2.connectedComponentsWithStats(cv2.dilate(a,np.ones((9,9),np.uint8)))
    pieces=[]
    for i in range(1,n):
      if st[i,4]<1500: continue
      x,y,w,h=[int(v) for v in st[i,:4]]
      sub=C[y:y+h,x:x+w].copy(); sub[...,3]=sub[...,3]*(lab[y:y+h,x:x+w]==i)
      r=match(sub,kr,dr)
      rec=dict(room=room,file=f,box=[x,y,w,h],label=i,dil=9,inl=0)
      if r:
        # convert: transform maps sub-local coords -> 1500 space. top-left of box = (tx,ty)
        rec.update({k:v for k,v in r.items() if k!='src'})
      pieces.append(rec)
    # whole-file match for inheritance
    whole=match(C,kr,dr,1400)
    for rec in pieces:
      ok=rec['inl']>=8 and abs(rec.get('rot',99))<3 and 0.08<rec.get('sc',0)<0.8
      rec['ok']=ok; rec['src']='own' if ok else None
      if not ok and whole and whole['inl']>=15 and abs(whole['rot'])<3:
        x,y,w,h=rec['box']; P=whole['src']
        inside=((P[:,0]>=x)&(P[:,0]<x+w)&(P[:,1]>=y)&(P[:,1]<y+h)).sum()
        if inside>=3:
          rec.update(ok=True,src='whole',sc=whole['sc'],tx=whole['tx']+whole['sc']*x,ty=whole['ty']+whole['sc']*y,inl=int(inside))
      print(room,os.path.basename(f),rec['label'],rec['box'],rec['src'],rec['inl'],'%.3f'%rec.get('sc',0),int(rec.get('tx',0)),int(rec.get('ty',0)))
      out.append(rec)
for r in out: r['file']=r['file'][len(G):]; r['src']=r['src'] if isinstance(r.get('src'),str) else None
json.dump(old+out,open(JP,'w'),ensure_ascii=False,indent=0)
