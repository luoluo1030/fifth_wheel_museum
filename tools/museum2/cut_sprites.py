"""Cut Canva character/pet/item sheets (white background) into separate transparent frames.
Usage: python3 cut_sprites.py RAW_DIR OUT_DIR"""
import sys, os
import numpy as np
from PIL import Image
from collections import deque
from scipy import ndimage

def unwhite(im, tol=28):
    a = np.array(im.convert('RGBA')).astype(np.int16)
    rgb = a[..., :3]
    near = (np.abs(rgb - 255).max(axis=2) <= tol)
    # background = near-white pixels connected to the border
    lab, n = ndimage.label(near)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(border))
    # soften: pixels next to bg that are very light get partial alpha
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    out = a.astype(np.uint8).copy(); out[..., 3] = alpha
    return Image.fromarray(out)

def split(im, minw=20):
    a = np.array(im)[..., 3] > 0
    cols = a.any(axis=0)
    segs = []; x = 0; W = len(cols)
    while x < W:
        if cols[x]:
            s = x
            while x < W and cols[x]: x += 1
            segs.append((s, x))
        else: x += 1
    # merge tiny gaps (e.g. tails, canes) : join segments separated by < 6px
    m = []
    for s, e in segs:
        if m and s - m[-1][1] < 6: m[-1] = (m[-1][0], e)
        else: m.append((s, e))
    m = [g for g in m if g[1] - g[0] >= minw]
    frames = []
    for s, e in m:
        sub = im.crop((s, 0, e, im.height))
        bb = sub.getbbox(); frames.append(sub.crop(bb))
    return frames

def main(raw, out):
    os.makedirs(out, exist_ok=True)
    for f in sorted(os.listdir(raw)):
        if not f[:2] in ('c_', 'p_', 'i_'): continue
        name = f[:-4]
        im = unwhite(Image.open(os.path.join(raw, f)))
        fr = split(im)
        print(name, len(fr), [x.size for x in fr])
        for i, x in enumerate(fr):
            x.save(os.path.join(out, f'{name}_{i}.png'))

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
