"""用範本零件組出每間房四個時段的底圖：python3 tools/museum2/base_template/room.py [房間…]，輸出到 editor/assets/bases/。"""
import cv2,numpy as np,functools
import straight as Z
from roof import apex
from walls import L,rect,back,line,UW,VH,K
@functools.lru_cache(None)
def R(room,side,p):
    r=rect(L(room,p)[:,:,:3],room,side).astype(np.float32)
    if room!='atrium':return r
    u,v=np.meshgrid(np.arange(UW*K)/K,np.arange(VH*K)/K);s=np.full(UW*K,330.);d=s.copy()      # 原圖每一格的牆腳高低不同，都拉到同一條線
    for u0,u1,a,b,t in FOOT[side]:
        i=slice(int(u0*K),int(u1*K));s[i]=np.linspace(a,b,len(s[i]));d[i]=t
    y=np.where(v<=60,v,np.where(v<=d,60+(v-60)*(s-60)/(d-60),v-d+s))
    return cv2.remap(r,(u*K).astype(np.float32),(y*K).astype(np.float32),cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
# (u 起, u 迄, 原圖牆腳高度 起, 迄, 新高度)：柱腳 337、門框 334、門板 326、踢腳石 330
FOOT={'W':[(0,18,339,337,337),(18,134,331,335,330),(134,161,340.5,338,337),(161,282,330,332,330),(282,309,330,328,337),(309,335,318,318.5,330),(335,361,323,321,334),(361,460,314.5,317.5,326),(460,484,329,327,334),(484,501,321.5,322,330),(501,528,332.5,331,337),(528,690,319,325,330),(690,727,336.5,334,337)],
      'N':[(0,18,336,334,337),(18,133,326.5,329,330),(133,159,336,334,337),(159,278,326.5,326.5,330),(278,304,326,324,337),(304,320,316,316,330),(320,347,318.5,317,334),(347,444,309,312,326),(444,469,320,318,334),(469,490,316,317,330),(490,517,326.5,325,337),(517,688,314.5,327,330),(688,725,334,332,337)]}
BAY={'N':{'A':(18,137),'B':(159,280),'C':(304,489),'D':(517,689)},'W':{'A':(18,134),'B':(159,285),'C':(308,501),'D':(525,700)}}
def feather(m,r=1.2):return cv2.GaussianBlur(m.astype(np.float32),(0,0),r*K)[...,None]
def paste(w,src,m,du,dv=0,r=.8):
    M=np.float32([[1,0,du*K],[0,1,dv*K]]);sz=(w.shape[1],w.shape[0])
    a=feather(cv2.warpAffine(m,M,sz),r);return w*(1-a)+cv2.warpAffine(src,M,sz)*a
def poly(p):m=np.zeros((VH*K,UW*K),np.float32);cv2.fillPoly(m,[np.int32(np.array(p)*K)],1.);return m
def bay(w,side,b,src,p,flip=False):      # 整格換掉：src=(牆,格)
    a,z=BAY[side][b];s,t=BAY[src[0]][src[1]];im=R('atrium',src[0],p);n=int((z-a)*K);v0,v1=20*K,330*K
    if t-s>=z-a:c=im[v0:v1,int(s*K):int(s*K)+n]
    else:c=cv2.resize(im[v0:v1,int(s*K):int(t*K)],(n,v1-v0),interpolation=cv2.INTER_CUBIC)
    if flip:c=c[:,::-1]
    full=w.copy();full[v0:v1,int(a*K):int(a*K)+n]=c;m=np.zeros(w.shape[:2],np.float32);m[v0+4:v1,int(a*K)+1:int(a*K)+n-1]=1
    k=feather(m,.5);return w*(1-k)+full*k
ELEV={'lobby':[(54,112),(84,86),(118,78),(133,62),(146,60),(155,36),(166,60),(180,64),(192,84),(206,92),(224,78),(247,82),(247,320),(247,328),(227,341),(206,334),(206,331),(98,331),(76,342),(55,342),(57,300)],
      'hall2':[(364,140),(376,132),(384,108),(402,82),(424,66),(446,60),(470,62),(496,70),(520,90),(536,118),(541,136),(556,128),(557,146),(553,154),(553,312),(557,318),(557,330),(525,342),(520,336),(400,336),(388,340),(363,340),(363,318),(369,306),(369,162),(364,158)]}
WIN=[(556,292),(568,278),(568,160),(576,128),(592,104),(612,92),(632,104),(648,128),(655,160),(655,278),(668,292),(668,312),(556,312)]
def wall(side,p,bays,elev=None,balc=False,wins=()):      # 回傳拉直的牆面和「牆的範圍」（其餘露出地板）
    w=R('atrium',side,p).copy();foot=np.full(UW*K,330.)
    for u0,u1,_,_,d in FOOT[side]:foot[int(u0*K):int(u1*K)]=d
    for b,(src,fl) in bays.items():
        w=bay(w,side,b,src,p,fl);a,z=BAY[side][b];foot[int(a*K):int(z*K)]=330
    for u in wins:w=paste(w,R('atrium','W',p),poly(WIN),u-612,0,1.2)
    if elev:foot[131*K:163*K]=330
    m=(np.arange(VH*K)[:,None]<foot[None]*K).astype(np.float32)
    if elev:
        room,at=elev;c=R('atrium','N',p)[62*K:330*K,545*K:577*K];k=np.zeros(w.shape[:2],np.float32);k[62*K:330*K,131*K:163*K]=1;f=w.copy();f[62*K:330*K,131*K:163*K]=c;k=feather(k,1);w=w*(1-k)+f*k   # 柱子 A/B 之間的那根拿掉
        q=poly(ELEV[room]);w=paste(w,R(room,'W',p),q,at);m=np.maximum(m,cv2.warpAffine(q,np.float32([[1,0,at*K],[0,1,0]]),(w.shape[1],w.shape[0])))
    if balc:
        s=R('hall2','N',p)
        for q,at in ((poly([(570,14),(645,14),(645,322),(570,322)]),92),(poly([(355,14),(470,14),(500,14),(645,14),(645,324),(612,322),(610,332),(591,342),(384,341),(361,338),(361,100),(355,100)]),BAL)):
            w=paste(w,s,q,at);m=np.maximum(m,cv2.warpAffine(q,np.float32([[1,0,at*K],[0,1,0]]),(w.shape[1],w.shape[0])))
    return w,m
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
def floor0(p):      # 舊地板亮光拿掉，只拿來取木板花紋和色調：先壓平大範圍明暗，光斑再用乾淨的地板蓋掉
    im=L('atrium',p)[:,:,:3].astype(np.float32);F=pm(FLOOR);sp=spots();b=lambda a,s:cv2.GaussianBlur(a,(0,0),s)
    clean=F*(1-sp);mean=(im*clean[...,None]).sum((0,1))/clean.sum();low=b(im*clean[...,None],40)/np.maximum(b(clean,40),1e-3)[...,None]
    a=np.minimum(b(cv2.erode(F,np.ones((25,25))),9),1)[...,None]*b(cv2.erode(F,np.ones((5,5))),1.5)[...,None];F2=pm([(750,258),(1448,558),(750,962),(48,536)]);out=im*(1-a)+np.clip(im*(mean/np.maximum(low,1))**.9,0,255)*a
    base=out.copy()
    for k,q in PATCH.items():
        d,e={'NC':(-330,165),'WA':(20,300)}.get(k,(330,165))
        src=cv2.warpAffine(base,np.float32([[1,0,-d],[0,1,-e]]),(1500,1000));m=b(sp*pm(q,1.9),2.5)*b(cv2.erode(F2,np.ones((3,3))),1);out=out*(1-m[...,None])+src*m[...,None]
    return out
OQ=np.float32([[750,266.6],[1479.6,584.7],[744.4,966],[17.3,563.8]])      # 舊地板四角（牆腳線、石邊內緣）N,E,S,W
INNER=955.5;TIP=(INNER-Z.FOOT)/2/Z.M;NQ=np.float32([[750,Z.FOOT],[750+TIP,Z.FOOT+Z.M*TIP],[750,INNER],[750-TIP,Z.FOOT+Z.M*TIP]])      # 新地板：正平行四邊形
@functools.lru_cache(None)
def planks():      # 白天的木地板：前半用原圖，後半用原圖前半轉 180 度，沿木板縫接起來（光斑都在後半，不會用到）
    src=floor0(0);rot=np.float32([NQ[2],NQ[3],NQ[0],NQ[1]])
    A,B=(cv2.warpPerspective(src,cv2.getPerspectiveTransform(OQ,q),(1500,1000),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE) for q in (NQ,rot))
    sp=spots();bA,bB=(cv2.warpPerspective(sp,cv2.getPerspectiveTransform(OQ,q),(1500,1000))>.05 for q in (NQ,rot))
    c=np.abs(cv2.GaussianBlur(A,(0,0),1)-cv2.GaussianBlur(B,(0,0),1)).sum(2);c=c+c.mean()*.15;y0,y1=480,740;C=np.full((y1-y0,1500),0.)
    c+=1e5*np.maximum.accumulate(bA[::-1],0)[::-1]+1e5*np.maximum.accumulate(bB,0)      # 縫以下用 A、以上用 B，兩邊都不能碰到光斑
    C=c[y0:y1].copy();n=C.shape[0]
    for x in range(1,1500):
        pr=np.pad(C[:,x-1],2,constant_values=1e12);C[:,x]+=np.min([pr[i:i+n]+abs(i-2)*3 for i in range(5)],0)
    path=np.zeros(1500,int);path[-1]=C[:,-1].argmin()
    for x in range(1498,-1,-1):
        o=path[x+1];lo=max(0,o-2);hi=min(n,o+3);path[x]=lo+int(np.argmin([C[i,x]+abs(i-o)*3 for i in range(lo,hi)]))
    m=(np.arange(1000)[:,None]>=(path+y0)[None]).astype(np.float32);m=cv2.GaussianBlur(m,(0,0),.7)[...,None]
    return A*m+B*(1-m)
def floor(p):
    d=planks()
    if p:
        s=pm([(750,620),(1200,660),(750,900),(300,660)])>0;a,b=floor0(0),floor0(p);d=(d-a[s].mean(0))*(b[s].std(0)/a[s].std(0))+b[s].mean(0)
    return np.clip(d,0,255)
YY,XX=np.mgrid[0:1000,0:1500].astype(np.float32)
def place(r,side,flags=cv2.INTER_LINEAR):      # 拉直的牆面 → 新範本的螢幕位置
    u=(XX-750)*(1 if side=='N' else -1);v=YY-(Z.TOP+Z.M*u);v=60+v*270/(Z.FOOT-Z.TOP);ok=(u>=0)&(u<UW-1)
    return cv2.remap(r,np.where(ok,u*K,-9).astype(np.float32),(v*K).astype(np.float32),flags,borderMode=cv2.BORDER_CONSTANT)
def build(cfg,p):
    a=Z.warp(L('atrium',p));im=a[:,:,:3].astype(np.float32);cover=np.zeros((1000,1500),np.float32);u=np.abs(XX-750)
    for side in 'WN':
        c=cfg[side];w,m=wall(side,p,c.get('bays',{}),c.get('elev'),c.get('balc'),c.get('wins',()))
        z=np.zeros(m.shape,np.float32);z[44*K:352*K,:(646+BAL if c.get('balc') else 726)*K]=1;z=cv2.GaussianBlur(z,(0,0),1.5);k=place(z.astype(np.float32),side)[...,None];im=im*(1-k)+place(w.astype(np.float32),side)*k
        cover=np.maximum(cover,place(m,side))
    q=NQ.copy();q[0,1]-=20;q[1]+=(0,-20);q[3]+=(0,-20)
    inside=np.zeros((1000,1500),np.float32);cv2.fillPoly(inside,[np.int32(np.round(q*16))],1.,cv2.LINE_AA,4);inside=cv2.GaussianBlur(inside,(0,0),.6)
    far=(XX>750+727)|(XX<750-727);m=inside*(1-cover)*(~far);d=YY-(Z.FOOT+Z.M*u);d=np.maximum(d,0)
    near=cv2.GaussianBlur(cover,(0,0),5);sh=(1-.26*np.exp(-d/26))*(1-.45*np.clip(near*1.6,0,1))      # 牆腳的陰影
    im=im*(1-m[...,None])+floor(p)*sh[...,None]*m[...,None]
    return np.dstack([np.clip(im,0,255).round().astype(np.uint8),a[:,:,3]])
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
def finish(r,p):      # 底圖＋屋頂尖角
    a=build(ROOMS[r],p).astype(np.float32);b,cap=apex(a,a if r=='atrium' else build(ROOMS['atrium'],p).astype(np.float32),ROOMS[r])
    return [cv2.cvtColor(x.round().astype(np.uint8),cv2.COLOR_BGRA2RGBA) for x in (b,cap)]
if __name__=='__main__':
    import sys
    from pathlib import Path
    from PIL import Image
    root=Path(__file__).resolve().parents[3];out=root/'editor/assets/bases'
    for r in sys.argv[1:] or ROOMS:
        got=[finish(r,p) for p in range(4)]
        for p,(a,_) in enumerate(got):Image.fromarray(a).save(out/f'{r}_{p}.webp',quality=88,method=6)
        if r=='atrium':Image.fromarray(np.vstack([c for _,c in got])).save(root/'img/rooms/roof.webp',quality=92,method=6)      # 每間房都一樣
        print(r,'ok')
