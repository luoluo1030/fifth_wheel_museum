"""把 base_v1 的配置換到範本底圖，寫回 rooms_base.json 和 scene.json：python3 tools/museum2/base_template/convert.py
門固定在同一位置（隔壁房間對齊），綁在家具上的互動點和特效會自己跟著家具走，這裡只換沒綁的。"""
import json
from pathlib import Path
from furn import *
HERE=Path(__file__).resolve().parents[1]
QUAD=[[748,296],[1452,586],[748,964],[42,566]]
DOOR={'N':(1136,462,1040,506),'W':(356,456,452,502),'E':(1054,774,954,730),'S':(443,780,543,730)}
MW,MH=375,250
def wp(side,u,v):T,B,s=line('atrium',side);return round(750+s*u),round(T(u)+(v-60)/270*(B(u)-T(u)))
def ground():      # 和 scene_core.js 的 encode 一樣：從 0 開始交替的長度
    m=[[0]*MW for _ in range(MH)];q=QUAD
    def inside(x,y):
        c=False;j=3
        for i in range(4):
            (a,b),(d,e)=q[i],q[j]
            if (b>y)!=(e>y) and x<(d-a)*(y-b)/(e-b)+a:c=not c
            j=i
        return c
    out=[];last=0;n=0
    for y in range(MH):
        for x in range(MW):
            v=int(inside(x*4+2,y*4+2))
            if v!=last:out.append(n);n=0;last=v
            n+=1
    return ','.join(map(str,out+[n]))
def spot(room,x,y):      # 牆上的點照牆換，地上的點照地板換
    if room=='atrium' or room not in U:return tuple(round(float(k)) for k in move(room,x,y))
    side='N' if x>=wl(room,'N')[0] else 'W';cx,T,B=wl(room,side);u=abs(x-cx)
    if y<B(u):return wp(side,float(np.interp(u,*zip(*U[room][side]))),60+(y-T(u))/(B(u)-T(u))*270)
    return tuple(round(float(k)) for k in move(room,x,y))
HOT={('lobby','elev'):(600,280,630,374),('hall2','elev2'):(600,280,630,374),('hall2','portraits'):(*wp('W',574,185),236,540),('hall2','rail'):(1317,467,1240,532),('life','window'):(*wp('W',397,190),418,440)}
# 門口或展品前面剛好有家具時，站的位置挪到旁邊的空地
POINTS={'lobby':{'hot':{'cal':(1196,474)}},'atrium':{'doors':{'S':(524,756),'E':(972,764)}},
 'music':{'doors':{'S':(500,780)},'hot':{'vinyl':(500,396)}},
 'cinema':{'doors':{'W':(452,484)},'hot':{'projector':(316,468),'vhs2':(708,316)}},
 'pets':{'hot':{'beds':(1076,436)}},'lab':{'hot':{'chalk':(1132,460)}},'life':{'doors':{'N':(1044,524),'E':(964,756)},'hot':{'closet':(900,492)}}}
def merge(s,p):
    for c,q in (p or {}).items():
        for k,v in q.items():s.setdefault('points',{}).setdefault(c,{}).setdefault(k,{}).update(zip(('sx','sy') if c=='doors' else ('ax','ay'),v))
def main():
    old=json.loads((HERE/'base_v1/rooms.json').read_text());base=json.loads((HERE/'rooms_base.json').read_text());scene=json.loads((HERE/'scene.json').read_text());G=ground()
    for r,b in base.items():
        o=old['base'][r];s=scene['rooms'].get(r);binds=(s or {}).get('binds',{})
        if r=='hall2':binds['hot'].pop('rail',None);binds['fx'].pop('1',None)      # 欄杆和右邊壁燈原本綁錯家具
        b['quad']=QUAD;b['ground']=b['mask']=G;b['center']=list(spot(r,*o['center']))
        for d,v in b['doors'].items():v.update(zip(('x','y','sx','sy'),DOOR[d]))
        for h,k in zip(b['hot'],o['hot']):
            if h['id'] in binds.get('hot',{}):continue
            if (r,h['id']) in HOT:h.update(zip(('x','y','ax','ay'),HOT[r,h['id']]))
            else:h['x'],h['y']=spot(r,k['x'],k['y']);h['ax'],h['ay']=spot(r,k['ax'],k['ay'])
        for i,(f,k) in enumerate(zip(b['fx'],o['fx'])):
            if str(i) in binds.get('fx',{}) or r=='atrium':continue
            if 'x' in k:f['x'],f['y']=spot(r,k['x'],k['y'])
            elif k['t']=='rain':p=[wp('W',u,v) for u in (355,439) for v in (100,285)];f['r']=[min(q[0] for q in p),min(q[1] for q in p),max(q[0] for q in p),max(q[1] for q in p)]
        for key in ('npc','pets'):
            for n,k in zip(b[key],o[key]):n['x'],n['y']=spot(r,k['x'],k['y'])
        if not s:continue
        s0=old['rooms'][r];s['layers']=conv(r,s0['layers'])
        if r in SPLIT:      # 拆成兩件：右半的互動點改綁右半
            i=SPLIT[r][0];src=s0['layers'][i]['id'];right=binds['hot'].get('perfume')
            if right and right['obj']==src:right['obj']=src+'-r'
        c=s0.get('collision',{});s['collision']={'solid':[],'walk':[[list(spot(r,*p)) for p in q] for q in c.get('walk',[])]} if c.get('walk') or c.get('solid') else c
        if r!='atrium':s.pop('points',None)
        merge(s,POINTS.get(r))
    if 'hall2' in base:      # 三盞壁燈的光對準燈
        L2=scene['rooms']['hall2']['layers']
        for i,j in ((0,2),(2,0),(1,3)):base['hall2']['fx'][i].update(x=round(L2[j]['x']),y=round(L2[j]['y']-L2[j]['h']*.3))
    for a,k in zip(scene['actors'].values(),old['actors'].values()):
        for sl,q in zip(a.get('slots',[]),k.get('slots',[])):
            if 'x' in q:sl['x'],sl['y']=spot(q['room'],q['x'],q['y'])
            if q.get('area'):sl['area']=[list(spot(q['room'],*p)) for p in q['area']]
            if q.get('route'):sl['route']=[[*spot(q['room'],*p[:2]),*p[2:]] for p in q['route']]
    SUF='\n' if (HERE/'scene.json').read_text().endswith('\n') else ''
    d=lambda x:json.dumps(x,ensure_ascii=False,separators=(',',':'))
    (HERE/'rooms_base.json').write_text(d(base));(HERE/'scene.json').write_text(json.dumps(scene,ensure_ascii=False,indent=1)+SUF)
if __name__=='__main__':main()
