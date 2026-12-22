"""把舊底圖的牆拉直成矩形、再貼回範本空殼（中庭的外形）。座標：u＝離牆角的水平距離，v＝60 是橫梁下緣、330 是牆腳。"""
import cv2,numpy as np
from pathlib import Path
OLD_DIR=Path(__file__).resolve().parents[1]/'base_v1'/'bases'      # 換範本之前的底圖
def L(r,p):
    a=cv2.imread(str(OLD_DIR/f'{r}_{p}.webp'),cv2.IMREAD_UNCHANGED);a=cv2.resize(a,(1500,1000))
    return a if a.shape[2]==4 else np.dstack([a,np.full(a.shape[:2],255,np.uint8)])
CX=750;H=300;PT=40;PB=40   # 矩形牆面：u＝離牆角距離，v：PT 是牆頂線、PT+H 是牆腳線
LINES={'atrium':{'N':((0,-2,278),(708,318,580)),'W':((0,-2,278),(708,310,556))},
       'lobby':{'N':((0,2,280),(708,322,582)),'W':((0,2,280),(708,306,570))},
       'hall2':{'N':((0,18,350),(646,340,652)),'W':((0,18,350),(640,312,634))}}
def maps(room,side,inv=False):
    (u0,t0,b0),(u1,t1,b1)=LINES[room][side];s=1 if side=='N' else -1
    return lambda u:(t0+(t1-t0)*(u-u0)/(u1-u0)),(lambda u:(b0+(b1-b0)*(u-u0)/(u1-u0))),s
K=2;UW=760;VH=400
A0,A1=60.,330.
# (u, 橫梁下緣, 牆腳) 舊矩形座標量到的值 → 換成螢幕座標
OLD={('atrium','W'):((20,41,327),(690,68,337)),('atrium','N'):((20,41,329),(690,67,336)),
     ('lobby','W'):((30,65,327),(680,67,322)),('lobby','N'):((20,68,331),(660,75,336)),
     ('hall2','W'):((20,76,330),(600,80,343)),('hall2','N'):((20,77,337),(470,86,353))}
def line(room,side):
    T,B,s=maps(room,side);p=OLD[room,side];f=lambda u,v:T(u)+(v-PT)/H*(B(u)-T(u))
    u0,u1=p[0][0],p[1][0];t0,t1=f(u0,p[0][1]),f(u1,p[1][1]);b0,b1=f(u0,p[0][2]),f(u1,p[1][2])
    return (lambda u:t0+(t1-t0)*(u-u0)/(u1-u0)),(lambda u:b0+(b1-b0)*(u-u0)/(u1-u0)),s
def rect(im,room,side):
    T,B,s=line(room,side);u,v=np.meshgrid(np.arange(UW*K)/K,np.arange(VH*K)/K);y=T(u)+(v-A0)/(A1-A0)*(B(u)-T(u))
    return cv2.remap(im,(CX+s*u).astype(np.float32),y.astype(np.float32),cv2.INTER_CUBIC,borderMode=cv2.BORDER_CONSTANT)
def back(r,side):
    T,B,s=line('atrium',side);x,y=np.meshgrid(np.arange(1500.),np.arange(1000.));u=(x-CX)*s;v=A0+(y-T(u))/(B(u)-T(u))*(A1-A0);m=(u>=0)&(u<UW-1)
    return cv2.remap(r,np.where(m,u*K,-9).astype(np.float32),(v*K).astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT)
