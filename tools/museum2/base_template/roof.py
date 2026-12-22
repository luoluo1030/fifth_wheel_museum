"""屋頂尖角：橫梁的尖頂在圖片上緣（y=0）以上，底圖裝不下，另外存成 img/rooms/roof.webp（每個時段一列，200×44），
遊戲和編輯器畫房間時疊在上面。底圖裡靠近牆角的那一段橫梁也一起重畫，木紋才接得起來。
做法：木塊的接縫每 108px 一條，把中庭下一塊完整的木塊平移過來，直到牆角。"""
import cv2,numpy as np
UP,X0,X1,M,BLOCK=44,650,850,.47,108
A0,A1,BOT=600,900,130      # 會動到的範圍
def apex(a,atrium,cfg):
    """a、atrium：1000×1500 四色版底圖（float）；cfg：room.ROOMS[房]。回傳 (底圖, 尖角 44×200)。"""
    s=np.dstack([atrium[...,:3]*atrium[...,3:]/255,atrium[...,3]]).astype(np.float32)
    o=np.zeros((BOT+UP,A1-A0,4),np.float32);o[UP:]=a[:BOT,A0:A1]
    Y,X=np.mgrid[-UP:BOT,A0:A1].astype(np.float32);u=np.abs(X+.5-750);v=Y-M*u
    for side,k in (('W',-1),('N',1)):
        half=(X<750) if k<0 else (X>=750);thick='A' in cfg[side].get('bays',{})      # 換過 A 格的牆，橫梁下緣低 7px
        lo=np.where((Y<0)|thick,2,2-7*np.clip(u/62,0,1))
        vs=np.where(v<=-27,v,-27+(v+27)*22/(lo+27))
        t=cv2.remap(s,np.float32(X+k*BLOCK),np.float32(vs+M*(u+BLOCK)),cv2.INTER_CUBIC,borderMode=cv2.BORDER_CONSTANT)
        al=np.clip(t[...,3:],0,255);rgb=np.where(al>1,t[...,:3]*255/np.maximum(al,1),0)
        seam=np.where(v<-27,62+(-27-v)*.85,62.)      # 蓋到木塊接縫為止，上面那片的接縫是斜的
        w=np.maximum(np.clip((seam+5-u)/2,0,1),np.clip((7-Y)/7,0,1)*(v<-24)*(u<110))*np.clip(lo+1.2-v,0,1)
        w=(np.where(Y<0,(u<110)*1.,w)*half)[...,None]
        pa=o[...,3:]*(1-w)+al*w;pc=o[...,:3]*o[...,3:]*(1-w)+rgb*al*w
        o=np.where(half[...,None],np.dstack([np.where(pa>0,pc/np.maximum(pa,1e-3),0),pa]),o)
    o[...,:3]*=(1-np.exp(-(u/.8)**2)*.2*(v<2))[...,None]      # 兩根橫梁相接的淡淡接縫
    o=np.clip(o,0,255);out=a.copy();out[:BOT,A0:A1]=o[UP:]
    return out,o[:UP,X0-A0:X1-A0]
