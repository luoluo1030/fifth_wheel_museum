"""把範本拉成正平行四邊形：牆腳、地板前緣、橫梁都同一個斜度，全館拼起來地板才會連成一直線。
x 不變，只在垂直方向移動：每一欄把「橫梁、牆腳、地板前緣」三個高度對到新的高度，中間按比例。
room.py 存檔時會套用 warp()；直接執行這個檔是一次性的資料換算（scene.json、rooms_base.json），已經換過就會停下來。"""
import cv2,json,numpy as np
from pathlib import Path
from walls import line
M=.47;STEP=698                     # 斜度；隔壁房間的水平距離（和 layout_core.js 的 EX／SX 一致）
TOP,FOOT,FRONT=-2.,267.,957.      # 牆角的橫梁、牆角的牆腳、最下面的地板角（x=750）
OLD_FRONT={'W':(985.,.5555),'E':(980.,.52)}
def anchors(x):
    side='N' if x>=750 else 'W';T,B,_=line('atrium',side);u=abs(x-750);f0,k=OLD_FRONT['E' if x>=750 else 'W']
    return (float(T(u)),float(B(u)),f0-k*u),(TOP+M*u,FOOT+M*u,FRONT+15-M*u)
def fy(x,y,inv=False):
    a,b=anchors(x)
    if inv:a,b=b,a
    if y<=a[1]:return b[1]+(y-a[1])*(b[1]-b[0])/(a[1]-a[0]) if y>a[0] else b[0]+(y-a[0])      # 橫梁以上整段平移，不拉長
    if y<=a[2]:return b[1]+(y-a[1])*(b[2]-b[1])/(a[2]-a[1])
    return b[2]+(y-a[2])
def warp(im):
    my=np.float32([[fy(x,y,True) for x in range(1500)] for y in range(1000)]);mx=np.tile(np.arange(1500,dtype=np.float32),(1000,1))
    a=im.astype(np.float32);k=a[:,:,3:]/255;p=cv2.remap(np.dstack([a[:,:,:3]*k,a[:,:,3]]),mx,my,cv2.INTER_CUBIC,borderMode=cv2.BORDER_CONSTANT);al=np.clip(p[:,:,3:],0,255)
    return np.dstack([np.clip(p[:,:,:3]/np.maximum(al/255,1e-3),0,255),al]).round().astype(np.uint8)
def main():
    from convert import ground
    import convert
    here=Path(__file__).resolve().parents[1];base=json.loads((here/'rooms_base.json').read_text());raw=(here/'scene.json').read_text();scene=json.loads(raw)
    if base['lobby']['quad']!=convert.QUAD:raise SystemExit('已經換算過了')
    F=lambda x,y:round(fy(x,y))
    convert.QUAD=[[x,F(x,y)] for x,y in convert.QUAD];G=ground();D=convert.DOOR;ex=(STEP,round(M*STEP));DOOR={}
    for d in 'WN':x,y,sx,sy=D[d];DOOR[d]=(x,F(x,y),sx,F(sx,sy))
    for d,o,s in (('E','W',1),('S','N',-1)):x,y,sx,sy=D[d];DOOR[d]=(DOOR[o][0]+s*ex[0],DOOR[o][1]+ex[1],sx,F(sx,sy))      # 正對隔壁房間的門
    def pts(v):
        for a,b in (('x','y'),('sx','sy'),('ax','ay')):
            if a in v and b in v:v[b]=F(v[a],v[b])
    for r,b in base.items():
        s=scene['rooms'].get(r) or {};bd=s.get('binds',{});b['quad']=convert.QUAD;b['ground']=b['mask']=G;b['center'][1]=F(*b['center'])
        for d,v in b['doors'].items():v.update(zip(('x','y','sx','sy'),DOOR[d]))
        for h in b['hot']:
            if h['id'] not in bd.get('hot',{}):pts(h)
        for i,f in enumerate(b['fx']):
            if str(i) in bd.get('fx',{}):continue
            if 'x' in f:f['y']=F(f['x'],f['y'])
            else:
                q=f['r'];cx,cy=(q[0]+q[2])/2,(q[1]+q[3])/2;d=F(cx,cy)-round(cy);q[1]+=d;q[3]+=d
                if f.get('e'):f['e'][1]+=d
        for n in b['npc']+b['pets']:pts(n)
        for o in s.get('layers',[]):      # 地上的家具照腳的位置移，牆上的照中心移
            bot=o['y']+o['h']/2;foot=anchors(min(max(o['x'],0),1499))[0][1]
            y=bot-o['w']*.22 if bot>=foot-14 else o['y'];y=max(y,foot) if bot>=foot-14 else y
            o['y']=round(o['y']+fy(o['x'],y)-y,1)
        for q in s.get('collision',{}).get('walk',[])+s.get('collision',{}).get('solid',[]):
            for p in q:p[1]=F(*p)
        for c in ('doors','hot'):
            for v in s.get('points',{}).get(c,{}).values():pts(v)
    for a in scene['actors'].values():
        for sl in a.get('slots',[]):
            pts(sl)
            for p in sl.get('area') or []:p[1]=F(*p[:2])
            for p in sl.get('route') or []:p[1]=F(*p[:2])
    (here/'rooms_base.json').write_text(json.dumps(base,ensure_ascii=False,separators=(',',':')));(here/'scene.json').write_text(json.dumps(scene,ensure_ascii=False,indent=1)+('\n' if raw.endswith('\n') else ''))
if __name__=='__main__':main()
