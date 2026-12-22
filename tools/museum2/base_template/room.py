"""用範本零件組出每間房四個時段的底圖：python3 tools/museum2/base_template/room.py [房間…]，輸出到 editor/assets/bases/。"""
import cv2,numpy as np,functools
from walls import L,rect,back,line,UW,VH,K
@functools.lru_cache(None)
def R(room,side,p):return rect(L(room,p)[:,:,:3],room,side).astype(np.float32)
BAY={'N':{'A':(18,137),'B':(159,280),'C':(304,489),'D':(517,689)},'W':{'A':(18,134),'B':(159,285),'C':(308,501),'D':(525,700)}}
def feather(m,r=1.2):return cv2.GaussianBlur(m.astype(np.float32),(0,0),r*K)[...,None]
def paste(w,src,m,du,dv=0,r=.8):
    M=np.float32([[1,0,du*K],[0,1,dv*K]]);sz=(w.shape[1],w.shape[0])
    a=feather(cv2.warpAffine(m,M,sz),r);return w*(1-a)+cv2.warpAffine(src,M,sz)*a
def poly(p):m=np.zeros((VH*K,UW*K),np.float32);cv2.fillPoly(m,[np.int32(np.array(p)*K)],1.);return m
def bay(w,side,b,src,p,flip=False):      # 整格換掉：src=(牆,格)
    a,z=BAY[side][b];s,t=BAY[src[0]][src[1]];im=R('atrium',src[0],p);n=int((z-a)*K);v0,v1=20*K,326*K
    if t-s>=z-a:c=im[v0:v1,int(s*K):int(s*K)+n]
    else:c=cv2.resize(im[v0:v1,int(s*K):int(t*K)],(n,v1-v0),interpolation=cv2.INTER_CUBIC)
    if flip:c=c[:,::-1]
    full=w.copy();full[v0:v1,int(a*K):int(a*K)+n]=c;m=np.zeros(w.shape[:2],np.float32);m[v0+4:v1,int(a*K)+1:int(a*K)+n-1]=1
    k=feather(m,.5);return w*(1-k)+full*k
ELEV={'lobby':[(54,112),(84,86),(118,78),(133,62),(146,60),(155,36),(166,60),(180,64),(192,84),(206,92),(224,78),(247,82),(247,320),(250,336),(228,342),(206,342),(206,331),(98,331),(76,342),(55,342),(57,300)],
      'hall2':[(364,140),(376,132),(384,108),(402,82),(424,66),(446,60),(470,62),(496,70),(520,90),(536,118),(541,136),(556,128),(557,146),(553,154),(553,312),(557,318),(557,330),(525,342),(520,336),(400,336),(388,340),(363,340),(363,318),(369,306),(369,162),(364,158)]}
WIN=[(556,292),(568,278),(568,160),(576,128),(592,104),(612,92),(632,104),(648,128),(655,160),(655,278),(668,292),(668,312),(556,312)]
def wall(side,p,bays,elev=None,balc=False,wins=()):
    w=R('atrium',side,p).copy();orig=w.copy()
    for b,(src,fl) in bays.items():w=bay(w,side,b,src,p,fl)
    for u in wins:w=paste(w,R('atrium','W',p),poly(WIN),u-612,0,1.2)
    if elev:
        room,at=elev;blank=R('atrium','N',p)   # 柱子 A/B 之間的那根拿掉
        c=blank[62*K:326*K,545*K:577*K];m=np.zeros(w.shape[:2],np.float32);m[62*K:326*K,131*K:163*K]=1;f=w.copy();f[62*K:326*K,131*K:163*K]=c;k=feather(m,1);w=w*(1-k)+f*k
        w=paste(w,rect(floor(p)[1],'atrium','W').astype(np.float32),poly([(112,352),(178,352),(178,376),(112,376)]),0,-25)   # 柱腳換成地板
        w=paste(w,R(room,'W',p),poly(ELEV[room]),at)
    if balc:
        s=R('hall2','N',p);w=paste(w,rect(floor(p)[1],'atrium','N').astype(np.float32),poly([(600,346),(668,346),(668,372),(600,372)]),58,-25)
        w=paste(w,s,poly([(570,14),(645,14),(645,322),(570,322)]),92);w=paste(w,s,poly([(355,14),(470,14),(500,14),(645,14),(645,324),(612,322),(606,338),(592,348),(384,341),(361,338),(361,100),(355,100)]),BAL)
    return w
BAL=72
# 地板光斑：day/夜同位置，先借旁邊乾淨地板補掉，再依窗戶加回
PATCH={'WD':[(140,565),(205,505),(300,545),(235,612)],'WC':[(318,430),(410,398),(520,480),(430,535)],'WB':[(535,395),(610,352),(690,395),(615,440)],'WA':[(670,340),(735,300),(812,335),(745,382)],'NC':[(985,440),(1080,400),(1175,440),(1075,520)]}
SHIFT={'WD':(150,85),'WC':(160,95),'WB':(150,85),'WA':(150,95),'NC':(-150,100)}
FLOOR=[(750,284),(1448,584),(750,962),(48,562)]
def pm(q,k=1.):q=np.array(q,float);c=q.mean(0);m=np.zeros((1000,1500),np.float32);cv2.fillPoly(m,[np.int32((q-c)*k+c)],1.);return m
@functools.lru_cache(None)
def spots():      # 白天找出光斑範圍（四時段位置相同），往外留邊
    im=L('atrium',0)[:,:,:3].astype(np.float32).sum(2);b=cv2.GaussianBlur(im,(0,0),2);near=np.max([pm(q,1.5) for q in PATCH.values()],0)
    m=((b>cv2.medianBlur(cv2.resize(im/3,None,fx=.25,fy=.25).astype(np.uint8),61).repeat(4,0).repeat(4,1)*3+45)&(near>0)).astype(np.float32)
    return cv2.dilate(np.maximum(m,np.max([pm(q,1.15) for q in PATCH.values()],0)),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(27,27)))
@functools.lru_cache(None)
def floor(p):      # 地板亮光全部拿掉：先壓平大範圍明暗，光斑再用乾淨的地板蓋掉
    im=L('atrium',p)[:,:,:3].astype(np.float32);F=pm(FLOOR);sp=spots();b=lambda a,s:cv2.GaussianBlur(a,(0,0),s)
    clean=F*(1-sp);mean=(im*clean[...,None]).sum((0,1))/clean.sum();low=b(im*clean[...,None],40)/np.maximum(b(clean,40),1e-3)[...,None]
    a=np.minimum(b(cv2.erode(F,np.ones((25,25))),9),1)[...,None]*b(cv2.erode(F,np.ones((5,5))),1.5)[...,None];F2=pm([(750,258),(1448,558),(750,962),(48,536)]);out=im*(1-a)+np.clip(im*(mean/np.maximum(low,1))**.9,0,255)*a
    base=out.copy()
    for k,q in PATCH.items():
        d,e={'NC':(-330,165),'WA':(20,300)}.get(k,(330,165))
        src=cv2.warpAffine(base,np.float32([[1,0,-d],[0,1,-e]]),(1500,1000));m=b(sp*pm(q,1.9),2.5)*b(cv2.erode(F2,np.ones((3,3))),1);out=out*(1-m[...,None])+src*m[...,None]
    if p==1:      # 傍晚的窗光位置和白天不同：直接用清乾淨的白天地板，調成傍晚的色調
        d=floor(0)[1];s=(F*pm([(750,560),(1300,640),(750,940),(200,640)]))>0
        k=(d-d[s].mean(0))*(out[s].std(0)/d[s].std(0))+out[s].mean(0);m=b(cv2.erode(F2,np.ones((9,9))),2)[...,None];out=im*(1-m)+np.clip(k,0,255)*m
    return im,out
def light(im,p,k,dx,dy):
    o,c=floor(p);m=np.zeros(o.shape[:2],np.float32);q=np.array(PATCH[k]);cc=q.mean(0);cv2.fillPoly(m,[np.int32((q-cc)*1.1+cc)],1.);d=np.maximum(o-c,0)*cv2.GaussianBlur(m,(0,0),5)[...,None]
    return im+cv2.warpAffine(d,np.float32([[1,0,dx],[0,1,dy]]),(1500,1000))
def build(cfg,p):
    a=L('atrium',p);im=floor(p)[1].copy()
    for k,dx,dy in cfg.get('light',[]):im=light(im,p,k,dx,dy)
    for side in 'WN':
        c=cfg[side];w=wall(side,p,c.get('bays',{}),c.get('elev'),c.get('balc'),c.get('wins',()));b=back(w.astype(np.float32),side);d=np.abs(w-R('atrium',side,p)).max(2)>2
        d=cv2.dilate(d.astype(np.uint8),np.ones((3,3)));m=back(d.astype(np.float32),side)       # 只動有換的地方，其餘保留原圖像素
        m=np.clip(m,0,1)[...,None];im=im*(1-m)+b*m
    return np.dstack([np.clip(im,0,255).astype(np.uint8),a[:,:,3]])
BL=(('N','D'),False);BF=(('N','D'),True);WN=(('W','D'),False)
W3={'A':BL,'B':BF,'D':BL}
ROOMS={
 'lobby':{'W':{'bays':W3,'elev':('lobby',-1)},'N':{'bays':{'A':BL,'B':BF}}},
 'hall2':{'W':{'bays':W3,'elev':('hall2',-309)},'N':{'bays':{'C':BL},'balc':True}},
 'music':{'W':{'bays':W3},'N':{'bays':{'A':BL,'C':BL},'wins':(435,625)}},
 'atrium':{'W':{},'N':{}},
 'game':{'W':{'bays':{'A':BL,'B':BF,'C':BL}},'N':{'bays':{'A':BL,'B':BF,'C':BL}}},
 'curio':{'W':{'bays':W3},'N':{'bays':{'A':BL,'C':BL},'wins':(435,625)}},
 'pets':{'W':{'bays':{'B':BF,'C':BL},'wins':(397,)},'N':{'bays':{'A':BL,'B':BF}}},
 'cinema':{'W':{'bays':W3},'N':{'bays':{'A':BL,'B':BF}}},
 'life':{'W':{'bays':{'A':BL,'C':BL},'wins':(397,)},'N':{'bays':{'A':BL,'B':BF}}},
 'travel':{'W':{'bays':{'A':BL,'B':BF}},'N':{'bays':{'A':BL,'B':BF},'wins':(590,)}},
 'studio':{'W':{'bays':{'B':BF,'C':BL},'wins':(372,)},'N':{'bays':{'A':BL,'B':BF}}},
 'lab':{'W':{'bays':{'B':BF,'C':BL},'wins':(397,)},'N':{'bays':{'A':BL,'B':BF}}},
 'library':{'W':{'bays':{'A':BL,'C':BL},'wins':(397,)},'N':{'bays':{'A':BL,'B':BF}}},
 'arcade':{'W':{'bays':{'B':BF}},'N':{'bays':{'B':BF},'wins':(625,)}},
 'e1':{'W':{'bays':{'B':BF,'C':BL},'wins':(397,)},'N':{'bays':{'A':BL,'C':BL},'wins':(612,)}},
 'e2':{'W':{'bays':{'B':BF}},'N':{'bays':{'B':BF,'C':BL},'wins':(397,612)}},
 'e3':{'W':{'bays':{'A':BL}},'N':{'bays':{'A':BL,'C':BL},'wins':(397,612)}},
}
if __name__=='__main__':
    import sys
    from pathlib import Path
    from PIL import Image
    from straight import warp
    out=Path(__file__).resolve().parents[3]/'editor/assets/bases'
    for r in sys.argv[1:] or ROOMS:
        for p in range(4):
            a=warp(build(ROOMS[r],p));Image.fromarray(cv2.cvtColor(a,cv2.COLOR_BGRA2RGBA)).save(out/f'{r}_{p}.webp',quality=88,method=6)
        print(r,'ok')
