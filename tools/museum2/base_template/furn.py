"""把家具換到範本底圖：地上的照地板四角換算，牆上的照「離牆角距離＋高度」換算。"""
import copy
from geo import *
from fix import MORE,SCALE,SPLIT
# 個別微調：(牆,u,v) 換牆面位置、(dx,dy) 地上平移、數字＝跟著另一件走
FIX={'hall2':{0:('W',574,185),2:('W',652,185)},
 'music':{0:('W',95,138),3:('W',78,196),2:('W',188,117),7:('W',188,192),5:('W',236,136),8:('W',236,204),6:('W',272,128),30:(-22,11),28:(-48,22),38:28,41:(-4,2),
  9:('N',342,125),14:('N',342,200),25:('N',545,118),17:('N',545,200),39:33,27:('N',98,110),29:('N',96,172),10:('W',118,196)}}
FIX.update(MORE)
def conv(room,layers):
    out=copy.deepcopy(layers)
    if room=='atrium':return out
    fx=FIX.get(room,{})
    for i,o in enumerate(out):
        f=fx.get(i)
        if isinstance(f,int):continue
        l=locate(room,o)
        if f and len(f)==3 and isinstance(f[0],str):
            side,u,v=f;T,Bb,s=line('atrium',side);o['x']=750+s*u;o['y']=T(u)+(v-60)/270*(Bb(u)-T(u));old='N' if layers[i]['x']>=wl(room,'N')[0] else 'W'
            if old!=side:o['flipX']=not o.get('flipX')
        elif l[0]=='wall':
            _,side,u,v=l;u=float(np.interp(u,*zip(*U[room][side])));T,Bb,s=line('atrium',side);o['x']=750+s*u;o['y']=T(u)+(v-60)/270*(Bb(u)-T(u))
            if f:o['x']+=f[0];o['y']+=f[1]
        else:
            g=o['w']*.22;x,y=move(room,o['x'],l[2]-g);o['x']=x;o['y']=y+g-o['h']/2
            if f:o['x']+=f[0];o['y']+=f[1]
        o['x'],o['y']=round(float(o['x']),1),round(float(o['y']),1)
    for i,f in fx.items():
        if isinstance(f,int):
            for k in 'xy':out[i][k]=round(layers[i][k]+out[f][k]-layers[f][k],1)
    for i,k in SCALE.get(room,{}).items():
        o=out[i];o['y']=round(o['y']+o['h']*(1-k)/2,1);o['w']=round(o['w']*k,1);o['h']=round(o['h']*k,1)
    if room in SPLIT:
        i,k,dl,dr,fol=SPLIT[room];src=layers[i];L=copy.deepcopy(src);Rr=copy.deepcopy(src)
        for q,d in ((L,dl),(Rr,dr)):
            q['x']=round(src['x']+d[0],1);q['y']=round(src['y']+d[1],1);q['col']='auto';q.pop('colPoly',None)
        L['crop']=[0,0,k,1];Rr['crop']=[k,0,1,1];Rr['id']=src['id']+'-r';L['name']='衣架';Rr['name']='香氛架'
        for j in fol:
            for n,c in enumerate('xy'):out[j][c]=round(layers[j][c]+dl[n],1)
        out[i:i+1]=[L,Rr]
    return out
