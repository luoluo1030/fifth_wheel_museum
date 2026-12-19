#!/usr/bin/env python3
"""把使用者的 GIF 做成房間裡的循環小動畫（通用版）。
1. GIF 每格對穩（ECC），找出真的在動的地方（時間上的變化量），去掉背景雜點。
2. 用 SIFT 把 GIF 對到房間白天成品圖 r_<房>.png，算出 GIF→房間 的投影。
3. 會動的地方拆成一塊一塊，各自輸出一條橫向影格（img/fx/<名>_<i>[_1/_2/_3].webp），
   顏色對齊房間原本的樣子，四個時段用該時段底圖的亮度比例調光。
用法：python3 anim2.py <raw 資料夾> <房間 tag> <GIF 路徑> <輸出名> [最少面積] [動態門檻]
會印出要放進 rooms_cfg FX 的設定。"""
import cv2, numpy as np, os, sys, json
from PIL import Image, ImageSequence
from scipy import ndimage

RAW, TAG, GIF, NAME = sys.argv[1:5]
MINA = int(sys.argv[5]) if len(sys.argv) > 5 else 60
THR = float(sys.argv[6]) if len(sys.argv) > 6 else 9
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'img', 'fx')

fr = [np.array(f.convert('RGB')).astype(np.float32) for f in ImageSequence.Iterator(Image.open(GIF))]
h0, w0 = fr[0].shape[:2]
gray = lambda a: cv2.cvtColor(a.astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32)
g0 = gray(fr[0]); st = [fr[0]]
for f in fr[1:]:
    w = np.eye(2, 3, dtype=np.float32)
    try: _, w = cv2.findTransformECC(g0, gray(f), w, cv2.MOTION_AFFINE, (3, 100, 1e-5), None, 3)
    except cv2.error: pass
    st.append(cv2.warpAffine(f, w, (w0, h0), flags=cv2.INTER_LINEAR + cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE))
S = np.stack(st); med = np.median(S, 0)

# 背景（四角的顏色）附近的像素不算
corners = np.concatenate([med[:6, :6].reshape(-1, 3), med[:6, -6:].reshape(-1, 3), med[-6:, :6].reshape(-1, 3), med[-6:, -6:].reshape(-1, 3)])
bgc = np.median(corners, 0)
obj = np.abs(med - bgc).max(2) > 28
obj = ndimage.binary_opening(obj, iterations=2)
lab, n = ndimage.label(obj); obj = np.isin(lab, [i + 1 for i, s in enumerate(ndimage.sum(obj, lab, range(1, n + 1))) if s > 2000])
obj = ndimage.binary_erosion(obj, iterations=int(os.environ.get('EROD', 3)))

# 會動的地方：用「每格跟中位數的差」的 75 百分位，避免一兩格的雜訊
dev = np.percentile(np.abs(S - med).max(3), 75, axis=0)
mv = (cv2.GaussianBlur(dev, (0, 0), 1.5) > THR) & obj
mv = ndimage.binary_opening(mv, iterations=1)
mv = ndimage.binary_fill_holes(ndimage.binary_closing(mv, iterations=int(os.environ.get('CLOSE', 6))))
lab, n = ndimage.label(mv)
mv = np.isin(lab, [i + 1 for i, s in enumerate(ndimage.sum(mv, lab, range(1, n + 1))) if s >= MINA])
mv = ndimage.binary_dilation(mv, iterations=3) & obj
# ROI=x0,y0,x1,y1（GIF 座標）：只取這個框裡會動的地方
if os.environ.get('ROI'):
    x0, y0, x1, y1 = map(int, os.environ['ROI'].split(','))
    roi = np.zeros_like(mv); roi[y0:y1, x0:x1] = True; mv &= roi
# QUAD=gx,gy,...(4 點);rx,ry,...(4 點)：螢幕類，直接用四個角對位，整個螢幕都當動態區
QUAD = os.environ.get('QUAD')
if QUAD:
    gq, rq = [np.float32(list(map(float, t.split(',')))).reshape(4, 2) for t in QUAD.split(';')]
    mv = np.zeros((h0, w0), np.uint8); cv2.fillPoly(mv, [gq.astype(np.int32)], 1); mv = mv > 0

# GIF → 房間
R = np.array(Image.open(f'{RAW}/r_{TAG}.png').convert('RGB')).astype(np.float32)
if QUAD:
    Hm = cv2.getPerspectiveTransform(gq, rq); P1 = np.zeros((0, 2))
else:
    sift = cv2.SIFT_create(6000)
    up = 2.0
    ga = cv2.resize(med.astype(np.uint8), None, fx=up, fy=up, interpolation=cv2.INTER_CUBIC)
    k1, d1 = sift.detectAndCompute(cv2.cvtColor(ga, cv2.COLOR_RGB2GRAY), (cv2.resize(obj.astype(np.uint8), None, fx=up, fy=up) > 0).astype(np.uint8) * 255)
    Rb = cv2.resize(R.astype(np.uint8), None, fx=up, fy=up, interpolation=cv2.INTER_CUBIC)
    k2, d2 = sift.detectAndCompute(cv2.cvtColor(Rb, cv2.COLOR_RGB2GRAY), None)
    mt = cv2.BFMatcher().knnMatch(d1, d2, k=2)
    good = [m for m, n2 in mt if m.distance < .78 * n2.distance]
    p1 = np.float32([k1[m.queryIdx].pt for m in good]) / up; p2 = np.float32([k2[m.trainIdx].pt for m in good]) / up
    Hm, inl = cv2.findHomography(p1, p2, cv2.RANSAC, 4.0, maxIters=20000)
    print('matches', len(good), 'inliers', int(inl.sum()))
    # 用內點再做一次局部細修：每塊動態區域用附近的內點重算
    P1, P2 = p1[inl.ravel() > 0], p2[inl.ravel() > 0]

D = np.array(Image.open(f'{RAW}/b_{TAG}_0.jpg')).astype(np.float32)
Ts = [np.array(Image.open(f'{RAW}/b_{TAG}_{t}.jpg')).astype(np.float32) for t in range(4)]
os.makedirs(OUT, exist_ok=True)
lab, n = ndimage.label(ndimage.binary_dilation(mv, iterations=10))
fx = []
for i in range(n):
    reg = (lab == i + 1) & mv
    if reg.sum() < MINA: continue
    ys, xs = np.nonzero(reg); cx, cy = xs.mean(), ys.mean()
    # 附近的內點（半徑內至少 12 個）→ 這一塊自己的投影
    H = Hm
    d = np.hypot(P1[:, 0] - cx, P1[:, 1] - cy); rad = max(np.ptp(xs), np.ptp(ys))
    for rr in (rad, rad * 1.6, rad * 2.5):
        sel = d < rr
        if sel.sum() >= 12:
            Hl, il = cv2.findHomography(P1[sel], P2[sel], cv2.RANSAC, 3.0)
            if Hl is not None and il.sum() >= 10: H = Hl
            break
    M = cv2.GaussianBlur(reg.astype(np.float32), (0, 0), 1.2)
    Mr = cv2.warpPerspective(M, H, (1500, 1000), flags=cv2.INTER_AREA)
    yy, xx = np.nonzero(Mr > .02)
    if not len(xx): continue
    x0, x1, y0, y1 = xx.min() - 1, xx.max() + 2, yy.min() - 1, yy.max() + 2
    sel = Mr[y0:y1, x0:x1] > .5
    frames = []
    for f in st:
        W = cv2.warpPerspective(f, H, (1500, 1000), flags=cv2.INTER_AREA)[y0:y1, x0:x1]
        frames.append(W)
    # 顏色對齊房間：用全部影格平均的統計量對到房間原本那塊
    allp = np.concatenate([f[sel] for f in frames]); tgt = R[y0:y1, x0:x1][sel]
    mu, sd = allp.mean(0), allp.std(0) + 1e-3; tm, ts = tgt.mean(0), tgt.std(0)
    frames = [np.clip((f - mu) / sd * ts + tm, 0, 255) for f in frames]
    a = Mr[y0:y1, x0:x1, None] * 255
    nm = f'{NAME}_{len(fx)}'
    for t in range(4):
        r = np.clip((cv2.GaussianBlur(Ts[t], (0, 0), 14) + 4) / (cv2.GaussianBlur(D, (0, 0), 14) + 4), 0, 2.5)[y0:y1, x0:x1]
        strip = np.concatenate([np.dstack([np.clip(f * r, 0, 255), a]) for f in frames], 1).astype(np.uint8)
        Image.fromarray(strip, 'RGBA').save(os.path.join(OUT, nm + (f'_{t}' if t else '') + '.webp'), quality=82, method=6)
    fx.append(dict(t='anim', src='img/fx/' + nm, x=int(x0), y=int(y0), w=int(x1 - x0), h=int(y1 - y0), n=len(frames), ms=100))
print(json.dumps(fx, ensure_ascii=False))
# 檢查用：動態區域疊在 GIF 上、對到房間的位置
dbg = med.copy(); dbg[mv] = dbg[mv] * .4 + np.array([255, 0, 255]) * .6
Image.fromarray(dbg.astype(np.uint8)).save(f'/tmp/claude-0/gif/dbg_{NAME}.jpg')
pv = R.copy()
for q in fx:
    s = np.array(Image.open(os.path.join(OUT, q['src'].split('/')[-1] + '.webp')))[:, :q['w']].astype(np.float32)
    al = s[..., 3:] / 255; pv[q['y']:q['y'] + q['h'], q['x']:q['x'] + q['w']] = s[..., :3] * al + pv[q['y']:q['y'] + q['h'], q['x']:q['x'] + q['w']] * (1 - al)
    cv2.rectangle(pv, (q['x'], q['y']), (q['x'] + q['w'], q['y'] + q['h']), (255, 0, 255), 2)
Image.fromarray(pv.astype(np.uint8)).save(f'/tmp/claude-0/gif/room_{NAME}.jpg')
