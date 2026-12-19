"""家具的「腳底範圍」：等角視角下物體真正踩在地上的那一塊。
從剪影的下緣輪廓（每一欄最底下的點）對物體中心做點對稱，得到被擋住看不到的上緣，
上下緣之間就是地上的佔地範圍（方形家具會得到菱形／平行四邊形）。"""
import numpy as np, cv2
from scipy import ndimage

def footprint(a, mindep=10):
    """a：整張 1500x1000 的透明度（0..1）。回傳 (佔地範圍, 剪影)；剪影太小回傳 None。"""
    m = a > .15
    if m.sum() < 80: return None, m
    out = np.zeros_like(m)
    lab, n = ndimage.label(ndimage.binary_closing(m, iterations=3))
    for i in range(1, n + 1):
        c = (lab == i) & m
        if c.sum() < 80: continue
        ys, xs = np.nonzero(c); x0, x1 = xs.min(), xs.max()
        cols = np.arange(x0, x1 + 1)
        cnt = np.bincount(xs - x0, minlength=len(cols))
        yb = np.full(len(cols), -1.0)
        np.maximum.at(yb, xs - x0, ys)
        yt = np.full(len(cols), 1e9); np.minimum.at(yt, xs - x0, ys)
        ok = cnt >= 3
        if ok.sum() < 4: continue
        # 細細的葉尖不算：左右端取有效欄的 2%/98%
        v = cols[ok]; xl, xr = int(np.percentile(v, 2)), int(np.percentile(v, 98))
        yb = np.interp(cols, cols[ok], yb[ok]); yt = np.interp(cols, cols[ok], yt[ok])
        # 物體高度：左右兩端那幾欄的高度（方形家具的兩端就是直立的邊）
        k = max(2, len(v) // 25)
        hh = min(np.median((yb - yt)[ok][:k]), np.median((yb - yt)[ok][-k:]))
        yb = ndimage.median_filter(yb, size=min(15, max(3, (len(cols) // 6) | 1)), mode='nearest')
        f = lambda x: yb[int(np.clip(x, x0, x1)) - x0]
        yl, yr = f(xl), f(xr)
        xx = np.arange(xl, xr + 1)
        bot = np.array([f(x) for x in xx])
        top = yl + yr - np.array([f(xl + xr - x) for x in xx])
        # 正面很寬、側面很短的家具，下緣對稱抓不到深度 → 改用「上緣往下移一個高度」
        tt = np.array([yt[x - x0] for x in xx]) + hh
        top = np.minimum(top, tt)
        top = np.maximum(top, bot - .55 * (xr - xl))   # 等角 2:1，深度不會超過寬度的一半
        top = np.minimum(top, bot - mindep)
        Y = np.arange(m.shape[0])[:, None]
        band = (Y >= top[None, :]) & (Y <= bot[None, :])
        sub = np.zeros_like(m); sub[:, xl:xr + 1] = band
        out |= sub & ndimage.binary_dilation(c, iterations=2)
    return out, m
