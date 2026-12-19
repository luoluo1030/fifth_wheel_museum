"""從房間圖抓出螢幕的實際輪廓（凸包多邊形），讓螢幕動畫只畫在螢幕形狀裡。"""
import numpy as np
from scipy import ndimage
from scipy.spatial import ConvexHull


def screen_poly(im, r, pad=22, tol=34):
    x0, y0, x1, y1 = r
    X0, Y0 = max(0, x0 - pad), max(0, y0 - pad)
    a = np.array(im.convert('RGB'))[Y0:y1 + pad, X0:x1 + pad].astype(int)
    h, w, _ = a.shape
    sy, sx = (y0 + y1) // 2 - Y0, (x0 + x1) // 2 - X0
    # 從中心往外長：相鄰像素顏色差小於 tol 就算同一塊（螢幕和外框之間對比很大）
    seen = np.zeros((h, w), bool); seen[sy, sx] = True; st = [(sy, sx)]
    while st:
        y, x = st.pop()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not seen[ny, nx] and np.abs(a[ny, nx] - a[y, x]).sum() < tol:
                seen[ny, nx] = True; st.append((ny, nx))
    # 螢幕裡的圖案會擋住生長：多撒幾個種子
    for fy, fx in ((.3, .3), (.3, .7), (.7, .3), (.7, .7), (.5, .25), (.5, .75)):
        py, px = int(y0 - Y0 + (y1 - y0) * fy), int(x0 - X0 + (x1 - x0) * fx)
        if seen[py, px]: continue
        sub = np.zeros_like(seen); sub[py, px] = True; st = [(py, px)]
        while st:
            y, x = st.pop()
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ny, nx = y + dy, x + dx
                if 0 <= ny < h and 0 <= nx < w and not sub[ny, nx] and np.abs(a[ny, nx] - a[y, x]).sum() < tol:
                    sub[ny, nx] = True; st.append((ny, nx))
        if sub.sum() < (x1 - x0) * (y1 - y0) * 2: seen |= sub
    op = ndimage.binary_opening(seen, iterations=1)
    if op.sum() > 30: seen = op
    ys, xs = np.nonzero(seen)
    pts = np.stack([xs + X0, ys + Y0], 1)
    hull = ConvexHull(pts)
    return [[int(p[0]), int(p[1])] for p in pts[hull.vertices]]
