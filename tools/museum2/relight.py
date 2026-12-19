"""使用者自己畫的房間：用同角度的空房底圖
  furn_mask：成品圖和白天空房底圖差很多的地方＝家具（不能走）
  relight：把成品圖換成傍晚／晚上／凌晨。沒有家具的地方直接用該時段的底圖，家具依底圖的明暗變化調色。
需要 numpy、scipy、opencv-python-headless。"""
import numpy as np, cv2
from scipy import ndimage


def align(D, T):
    """把 T 對齊到 D（兩張底圖有時會差一兩個像素）"""
    def edges(X):
        g = cv2.cvtColor(X, cv2.COLOR_RGB2GRAY).astype(np.float32)
        return cv2.GaussianBlur(cv2.Sobel(g, cv2.CV_32F, 1, 0) ** 2 + cv2.Sobel(g, cv2.CV_32F, 0, 1) ** 2, (0, 0), 2) ** .5
    w = np.eye(2, 3, dtype=np.float32)
    try:
        _, w = cv2.findTransformECC(edges(D), edges(T), w, cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), None, 5)
    except cv2.error:
        return T
    return cv2.warpAffine(T, w, (D.shape[1], D.shape[0]), flags=cv2.INTER_LINEAR + cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)


def furn_mask(C, D, thr=28):
    d = cv2.GaussianBlur(np.abs(C.astype(int) - D.astype(int)).max(axis=2).astype(np.float32), (0, 0), 1.2)
    m = ndimage.binary_closing(ndimage.binary_opening(d > thr, iterations=1), iterations=2)
    lab, n = ndimage.label(m)
    if n:
        sz = ndimage.sum(m, lab, range(1, n + 1)); m = np.isin(lab, 1 + np.nonzero(sz >= 60)[0])
    return ndimage.binary_fill_holes(m)


def relight(C, D, T, fm, alpha=None):
    """alpha：家具圖層的透明度（0~1，有的話直接用，邊緣比較乾淨）"""
    T = align(D, T)
    r = np.clip((cv2.GaussianBlur(T.astype(np.float32), (0, 0), 14) + 4) / (cv2.GaussianBlur(D.astype(np.float32), (0, 0), 14) + 4), 0, 2.5)
    lit = np.clip(C.astype(np.float32) * r, 0, 255)
    a = (alpha if alpha is not None else cv2.GaussianBlur(ndimage.binary_dilation(fm, iterations=2).astype(np.float32), (0, 0), 1.5))[..., None]
    return (lit * a + T.astype(np.float32) * (1 - a)).astype(np.uint8)
