#!/usr/bin/env python3
"""把原圖整理成遊戲素材：
  房間圖 r_<房>.png → img/rooms/<房>.webp（1500x1000，白天），另外產生 _1 傍晚、_2 晚上、_3 凌晨
    有 b_<房>_0..3.jpg（同角度的空房底圖：白天、傍晚、晚上、凌晨）時（珞珞的房間先用 compose/ 從底圖＋去背家具組出 r_、a_、m_），地板與家具範圍從底圖抓，日夜逐點打光；
    沒有底圖的房間（還是 Canva 版）用所有底圖平均的色調換時段
  角色、寵物、道具 → img/spr/*.webp（去背、切好方向）
  每間房可走範圍（以 4px 為一格的遮罩）、門、熱點的站位 → tools/museum2/rooms.json
用法：python3 tools/museum2/prep.py <原圖資料夾>
需要 numpy、scipy、Pillow、opencv-python-headless。"""
import sys, os, json, base64
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage
sys.path.insert(0, os.path.dirname(__file__))
from rooms_cfg import ROOMS, GRID, NO_DOOR, DEF, FX
from cut_sprites import unwhite, split
from screens import screen_poly
from relight import furn_mask, relight
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'compose'))
from foot import footprint

HERE = os.path.dirname(__file__)
ROOT = os.path.join(HERE, '..', '..')
W, H, K = 375, 250, 4
DIRS = {'N': (-1, 0), 'S': (1, 0), 'W': (0, -1), 'E': (0, 1)}
OPP = {'N': 'S', 'S': 'N', 'W': 'E', 'E': 'W'}


def poly_mask(polys):
    m = Image.new('L', (W, H), 0); d = ImageDraw.Draw(m)
    for p in polys: d.polygon([(x / K, y / K) for x, y in p], fill=255)
    return np.array(m) > 0


def block_mask(cfg):
    """手畫的擋路多邊形：預設只擋它的腳底範圍（等角視角下踩在地上的那塊）；solidblock=1（全部）或 [編號…] 的整塊都擋"""
    polys = cfg.get('block', [])
    sb = cfg.get('solidblock', [])
    if sb == 1: sb = range(len(polys))
    out = np.zeros((1000, 1500), bool)
    for i, p in enumerate(polys):
        if i in sb:
            m = Image.new('L', (1500, 1000), 0); ImageDraw.Draw(m).polygon([tuple(q) for q in p], fill=255); out |= np.array(m) > 0; continue
        m = Image.new('L', (1500, 1000), 0); ImageDraw.Draw(m).polygon([tuple(q) for q in p], fill=255)
        fp, _ = footprint(np.array(m) / 255.)
        if fp is not None: out |= fp
    return np.array(Image.fromarray(out.astype(np.uint8) * 255).resize((W, H), Image.BILINEAR)) > 60


def hsv_floor(im, newart):
    small = im.convert('RGB').resize((W, H), Image.BILINEAR)
    hsv = np.array(small.convert('HSV')).astype(float)
    Hh = hsv[..., 0] * 360 / 255; S = hsv[..., 1] / 255; V = hsv[..., 2] / 255
    if newart:   # 使用者自己的素材：米色牆也偏橘，條件要收緊；很亮的橘色是地上的陽光
        return ((Hh >= 13) & (Hh <= 28) & (S >= .55) & (V >= .42)) | ((Hh >= 18) & (Hh <= 45) & (S >= .5) & (V >= .95))
    return (Hh >= 10) & (Hh <= 40) & (S >= .48) & (V >= .40)


def largest(m):
    lab, n = ndimage.label(m)
    if not n: return m
    return lab == 1 + int(np.argmax(ndimage.sum(m, lab, range(1, n + 1))))


def stand_map(m):
    """與 navigation.js 同一個 8×4px 腳底橢圓與 16 個周界取樣點。"""
    ys, xs = np.mgrid[0:H * K:2, 0:W * K:2].astype(float)
    def free(x, y):
        ok = (x >= 0) & (y >= 0) & (x < W * K) & (y < H * K)
        return ok & m[np.clip((y // K).astype(int), 0, H - 1), np.clip((x // K).astype(int), 0, W - 1)]
    rx, ry = 8, 4
    samples = [(0, 0)] + [(dx, dy) for dx in range(-rx, rx + 1, 2)
                           for dy in range(-ry, ry + 1, 2) if (dx / rx) ** 2 + (dy / ry) ** 2 <= 1]
    samples += [(rx * np.cos(a), ry * np.sin(a)) for a in np.arange(16) * np.pi / 8]
    out = np.ones(xs.shape, bool)
    for dx, dy in samples: out &= free(xs + dx, ys + dy)
    return out



def drop_islands(m):
    """角色站得住、卻跟主要區域不相連的小角落（走進去會出不來）：把那些格子從地板拿掉"""
    m = m.copy()
    for _ in range(4):
        S = stand_map(m); lab, n = ndimage.label(S, structure=np.ones((3, 3)))
        if n <= 1: break
        big = 1 + int(np.argmax(ndimage.sum(S, lab, range(1, n + 1))))
        yy, xx = np.nonzero(S & (lab != big))
        m[(yy * 2) // K, (xx * 2) // K] = False
    return m


def floor_mask(im, cfg, furn=None, base=None):
    """可以走的地方（375x250，一格 4px）。
    base：同角度的空房底圖（沒有家具），有的話地板直接從底圖抓，再扣掉家具。"""
    newart = cfg.get('newart') or base is not None
    if base is not None:
        # fullquad：底圖地板顏色抓不準（大片陽光）時，直接用 quad 四個角圍出地板
        m = ndimage.binary_erosion(poly_mask([cfg['quad']]), iterations=2) if cfg.get('fullquad') else base_floor(base)
        if furn is not None:
            # 成品圖上的陽光光斑和底圖不同，會被當成家具；亮橘色的地方仍算地板
            hsv = np.array(im.convert('RGB').resize((W, H), Image.BILINEAR).convert('HSV')).astype(float)
            Hh = hsv[..., 0] * 360 / 255; S = hsv[..., 1] / 255; V = hsv[..., 2] / 255
            sun = ndimage.binary_opening((Hh >= 18) & (Hh <= 45) & (S >= .45) & (S <= .8) & (V >= .9), iterations=1)
            m &= ~(furn & ~sun)
        m |= poly_mask(cfg.get('walk', []))
    elif cfg.get('nocolor'):
        m = poly_mask([cfg.get('quad', DEF)])
    else:
        m = hsv_floor(im, newart) & poly_mask([cfg.get('quad', DEF)])
        m |= poly_mask(cfg.get('walk', []))
        m = ndimage.binary_closing(m, iterations=2)
        m = ndimage.binary_opening(m, iterations=2)
    m &= ~block_mask(cfg)
    m = largest(m)
    hol = ndimage.binary_fill_holes(m) & ~m; hl, hn = ndimage.label(hol)
    if hn:
        for i, v in enumerate(ndimage.sum(hol, hl, range(1, hn + 1))):
            if v < 40: m |= hl == i + 1
    return drop_islands(m)


def base_floor(base):
    """空房底圖的地板：顏色抓到的範圍取凸包（牆邊的陽光光斑也算進去）"""
    # 先縮 6 格去掉細細的柱子，取凸包後再放回 6 格
    m = largest(ndimage.binary_erosion(ndimage.binary_opening(hsv_floor(base, True), iterations=2), iterations=6))
    ys, xs = np.nonzero(m)
    hull = cv2.convexHull(np.stack([xs, ys], 1).astype(np.int32))
    out = np.zeros((H, W), np.uint8); cv2.fillPoly(out, [hull], 1)
    return ndimage.binary_dilation(out > 0, iterations=6) & ndimage.binary_opening(hsv_floor(base, True) | (out > 0), iterations=1)


def base_quad(base):
    """從空房底圖的地板抓四個角（後、右、前、左）"""
    ys, xs = np.nonzero(base_floor(base)); px, py = xs * K + K / 2, ys * K + K / 2
    pick = lambda sel: [int(np.median(px[sel])), int(np.median(py[sel]))]
    return [pick(py <= py.min() + 6), pick(px >= px.max() - 6), pick(py >= py.max() - 6), pick(px <= px.min() + 6)]


def auto_occ(raw, tag, me):
    """compose/export.py 算好的遮擋：只留角色真的走得到它後面的那幾塊"""
    path = os.path.join(raw, 'occ_%s.json' % tag)
    if not os.path.exists(path): return []
    out = []
    for o in json.load(open(path)):
        p = np.array(o['p']); x0, y0 = p.min(0); x1 = p.max(0)[0]
        ys, xs = np.nonzero(me[int(max(0, y0) // K):int(o['y'] // K), int(max(0, x0 - 30) // K):int((x1 + 30) // K) + 1])
        if len(ys): out.append({k:o[k] for k in ('p','y','depth','f','name') if k in o})
    return out


def rle(m):
    flat = m.flatten().astype(np.uint8); runs = []; cur = 0; n = 0
    for v in flat:
        if v == cur: n += 1
        else: runs.append(n); cur = v; n = 1
    runs.append(n)
    return ','.join(map(str, runs))


def nearest(m, x, y):
    ys, xs = np.nonzero(m)
    d = (xs * K + K / 2 - x) ** 2 + (ys * K + K / 2 - y) ** 2
    i = int(np.argmin(d)); return [int(xs[i] * K + K / 2), int(ys[i] * K + K / 2)]


def edge_point(m, dirv):
    """前方開放側的門：沿方向最外側那排地板的中間"""
    ys, xs = np.nonzero(m)
    px, py = xs * K + K / 2, ys * K + K / 2
    cx, cy = px.mean(), py.mean()
    dx, dy = dirv; dot = (px - cx) * dx + (py - cy) * dy
    sel = dot >= np.percentile(dot, 97)
    perp = (px - cx) * -dy + (py - cy) * dx
    i = np.argsort(perp[sel])[len(perp[sel]) // 2]
    return [int(px[sel][i]), int(py[sel][i])]


def toward(m, p, c, dist):
    vx, vy = c[0] - p[0], c[1] - p[1]; n = (vx * vx + vy * vy) ** .5 or 1
    return nearest(m, p[0] + vx / n * dist, p[1] + vy / n * dist)


def neighbors():
    out = {}
    for fl, g in GRID.items():
        for r, row in enumerate(g):
            for c, rid in enumerate(row):
                if not rid: continue
                nb = {}
                for d, (dr, dc) in DIRS.items():
                    rr, cc = r + dr, c + dc
                    if 0 <= rr < 3 and 0 <= cc < 3 and g[rr][cc] and (rid, d) not in NO_DOOR and (g[rr][cc], OPP[d]) not in NO_DOOR:
                        nb[d] = g[rr][cc]
                out[rid] = dict(floor=fl, row=r, col=c, nb=nb)
    return out


def hist_lut(D, T):
    """D 色調 → T 色調的對照表（每個顏色通道各一條）"""
    D = np.array(Image.fromarray(D).resize((375, 250))).reshape(-1, 3); T = np.array(Image.fromarray(T).resize((375, 250))).reshape(-1, 3)
    qs = np.linspace(0, 100, 257); out = []
    for c in range(3):
        xa = np.maximum.accumulate(np.percentile(D[:, c], qs) + np.arange(257) * 1e-6)
        out.append(np.clip(np.interp(np.arange(256), xa, np.percentile(T[:, c], qs)), 0, 255))
    return np.array(out).astype(np.uint8)


def global_luts(raw):
    """各時段的整體色調（所有空房底圖平均），給還沒有新素材的房間用"""
    acc = [[], [], []]
    for f in sorted(os.listdir(raw)):
        if not (f.startswith('b_') and f.endswith('_0.jpg')): continue
        D = np.array(Image.open(os.path.join(raw, f)).convert('RGB'))
        for t in (1, 2, 3):
            acc[t - 1].append(hist_lut(D, np.array(Image.open(os.path.join(raw, f[:-5] + '%d.jpg' % t)).convert('RGB'))).astype(float))
    if not acc[0]: return [np.tile(np.arange(256, dtype=np.uint8), (3, 1))] * 3
    return [np.clip(np.mean(a, axis=0), 0, 255).astype(np.uint8) for a in acc]


def main(raw):
    os.makedirs(os.path.join(ROOT, 'img/rooms'), exist_ok=True)
    os.makedirs(os.path.join(ROOT, 'img/spr'), exist_ok=True)
    NB = neighbors(); out = {}; done_img = set()
    global GL; GL = global_luts(raw)
    for rid, cfg in ROOMS.items():
        im = Image.open(os.path.join(raw, cfg['img'] + '.png')).convert('RGB')
        if im.size != (1500, 1000): im = im.resize((1500, 1000), Image.LANCZOS)
        a = np.array(im)
        # 背景色：取下面兩個角落；大廳上方有一條 Canva 頁面底色，換成背景色
        bg = np.median(np.concatenate([a[-30:, :30].reshape(-1, 3), a[-30:, -30:].reshape(-1, 3)]), axis=0).astype(int)
        top = a[:60, :40].reshape(-1, 3).astype(int); tc = np.median(top, axis=0)
        if np.abs(tc - bg).max() > 25:
            near = np.abs(a.astype(int) - tc).max(axis=2) < 18
            lab, _ = ndimage.label(near)
            ids = set(np.unique(np.concatenate([lab[0], lab[:, 0], lab[:, -1]]))) - {0}
            a[np.isin(lab, list(ids))] = bg; im = Image.fromarray(a)
        furn = None; base = None; tag = cfg['img'][2:]; C = np.array(im)
        bpath = os.path.join(raw, 'b_%s_0.jpg' % tag)
        Tb = [np.array(Image.open(os.path.join(raw, 'b_%s_%d.jpg' % (tag, t))).convert('RGB')) for t in (1, 2, 3)] if os.path.exists(bpath) else None
        if Tb:
            # 使用者自己的素材：有空房底圖（白天/傍晚/晚上/凌晨）
            D = np.array(Image.open(bpath).convert('RGB'))
            if np.median(np.abs(np.array(im.convert('L'), float) - np.array(Image.fromarray(D).convert('L'), float))) <= 7:
                # 成品圖和底圖對得上：用底圖抓地板、家具範圍，日夜用底圖逐點打光
                base = Image.fromarray(D)
                if 'quad' not in cfg: cfg['quad'] = base_quad(base)
                apath = os.path.join(raw, 'a_%s.png' % tag)
                if os.path.exists(apath):
                    # 房間是用底圖＋去背家具組出來的（compose.py）：家具範圍直接用圖層透明度；
                    # m_ 是會擋路的家具（地毯不算）
                    alpha = np.array(Image.open(apath).convert('L')).astype(np.float32) / 255
                    fm = np.array(Image.open(os.path.join(raw, 'm_%s.png' % tag)).convert('L')) > 128
                    fpath = os.path.join(raw, 'f_%s.png' % tag)
                    fc = np.array(Image.open(fpath).convert('L')) > 128 if os.path.exists(fpath) else fm
                else:
                    alpha = None; fm = fc = furn_mask(C, D)
                # 家具範圍含陰影、邊緣會偏大，縮 2 格讓走道不要被擠斷
                furn = np.array(Image.fromarray(fc.astype(np.uint8) * 255).resize((W, H), Image.BILINEAR))
                # 腳底範圍本來就貼著物體，不再縮；整個剪影的舊做法縮 1～2 格
                furn = furn > 60 if fc is not fm else ndimage.binary_erosion(furn > 100, iterations=cfg.get('ashrink', 1) if alpha is not None else cfg.get('shrink', 2))
                if cfg['img'] not in done_img: times = [C] + [relight(C, D, T, fm, alpha) for T in Tb]
            elif cfg['img'] not in done_img:
                # 對不上（格局改過）：只用這間底圖的整體色調
                times = [C] + [np.stack([L[c][C[..., c]] for c in range(3)], -1) for L in [hist_lut(D, T) for T in Tb]]
        elif cfg['img'] not in done_img:
            # 還沒有新素材的房間：用所有新房間平均的色調
            times = [C] + [np.stack([GL[t - 1][c][C[..., c]] for c in range(3)], -1) for t in (1, 2, 3)]
        if cfg['img'] not in done_img:
            # 房間外的底色改成透明，好讓四周房間接在一起
            a2 = np.array(im).astype(int); nb = np.abs(a2 - bg).max(axis=2) < 14
            lb, _ = ndimage.label(nb); ids2 = set(np.unique(np.concatenate([lb[0], lb[-1], lb[:, 0], lb[:, -1]]))) - {0}
            al = np.where(np.isin(lb, list(ids2)), 0, 255).astype(np.uint8)
            al = np.array(Image.fromarray(al).filter(ImageFilter.MinFilter(3)))
            for t, X in enumerate(times):
                # 檔名：<房間>.webp＝白天，_1 傍晚、_2 晚上、_3 凌晨
                rgba = Image.fromarray(np.dstack([X, al]).astype(np.uint8), 'RGBA')
                rgba.save(os.path.join(ROOT, 'img/rooms', tag + ('_%d' % t if t else '') + '.webp'), quality=80, method=6, alpha_quality=60)
            done_img.add(cfg['img'])
        m = floor_mask(im, cfg, furn, base)
        me = largest(ndimage.binary_erosion(m, iterations=2))   # 站得住的地方（離邊緣至少 8px，只取最大一塊）
        ys, xs = np.nonzero(m); cen = nearest(me, float(xs.mean() * K), float(ys.mean() * K))
        doors = {}
        for d, to in NB[rid]['nb'].items():
            if d in ('N', 'W'):
                p = cfg['doors'].get(d)
                if not p: print('!! missing door', rid, d); continue
                p = nearest(me, *p)
            else:
                # 前方的門對齊隔壁房間的後牆門（房間在畫面上是接在一起的）
                od = ROOMS[to]['doors'].get('W' if d == 'E' else 'N')
                if cfg['doors'].get(d):
                    p = nearest(me, *cfg['doors'][d])
                elif od:
                    off = (698, 318) if d == 'E' else (-693, 318)
                    p = nearest(me, od[0] + off[0], od[1] + off[1])
                else:
                    p = edge_point(me, (1, .55) if d == 'E' else (-1, .55))
            doors[d] = dict(to=to, x=p[0], y=p[1], sx=toward(me, p, cen, 110)[0], sy=toward(me, p, cen, 110)[1])
        # 熱點站位離邊緣再遠一點，尋路格子才走得到（家具後面的窄縫不算）
        mh = largest(ndimage.binary_erosion(me, iterations=2)); mh = mh if mh.any() else me
        hot = []
        for hid, x, y, lab in cfg.get('hot', []):
            ax, ay = nearest(mh, x, y)
            hot.append(dict(id=hid, x=x, y=y, ax=ax, ay=ay, lab=lab))
        out[rid] = dict(name=cfg['name'], img='img/rooms/' + cfg['img'][2:] + '.webp', bg='#%02x%02x%02x' % tuple(bg),
                        floor=NB[rid]['floor'], row=NB[rid]['row'], col=NB[rid]['col'], reserved=cfg.get('reserved', 0),
                        mask=rle(m), quad=cfg.get('quad', DEF), fx=[dict(f, poly=f.get('poly') or screen_poly(im, f['r'])) if f['t'] in ('tv', 'film', 'arcade', 'scope') else f for f in FX.get(rid, [])], doors=doors, hot=hot, center=[int(cen[0]), int(cen[1])],
                        occ=[dict(p=p, y=y) for p, y in cfg.get('occ', [])] + auto_occ(raw, tag, me),
                        npc=[dict(id=i, x=nearest(me, x, y)[0], y=nearest(me, x, y)[1], dir=d) for i, x, y, d in cfg.get('npc', [])],
                        pets=[dict(name=n, spr=s, x=nearest(me, x, y)[0], y=nearest(me, x, y)[1]) for n, s, x, y in cfg.get('pets', [])])
        # 預覽圖（檢查用，不進 repo）
        if os.environ.get('PREVIEW'):
            pv = im.copy().convert('RGB'); ov = np.array(pv).astype(float)
            mm = np.array(Image.fromarray(m.astype(np.uint8) * 255).resize((1500, 1000), Image.NEAREST)) > 0
            ov[mm] = ov[mm] * .6 + np.array([0, 255, 0]) * .4
            pv = Image.fromarray(ov.astype(np.uint8)); dr = ImageDraw.Draw(pv)
            for d, v in doors.items():
                dr.ellipse((v['x'] - 14, v['y'] - 14, v['x'] + 14, v['y'] + 14), fill=(255, 0, 255)); dr.text((v['x'] + 16, v['y'] - 8), d + '→' + v['to'], fill=(255, 255, 255))
                dr.ellipse((v['sx'] - 8, v['sy'] - 8, v['sx'] + 8, v['sy'] + 8), outline=(255, 0, 255), width=3)
            for h in hot:
                dr.ellipse((h['x'] - 10, h['y'] - 10, h['x'] + 10, h['y'] + 10), outline=(255, 0, 0), width=3)
                dr.line((h['x'], h['y'], h['ax'], h['ay']), fill=(255, 0, 0), width=2); dr.text((h['x'] + 12, h['y'] - 6), h['lab'], fill=(255, 255, 0))
            os.makedirs(os.environ['PREVIEW'], exist_ok=True)
            pv.resize((750, 500)).save(os.path.join(os.environ['PREVIEW'], rid + '.jpg'), quality=82)
    json.dump(out, open(os.path.join(HERE, 'rooms.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    # 角色：正面、左、右、背面；統一高度
    spr = {}
    for f in sorted(os.listdir(raw)):
        if f[:2] not in ('c_', 'p_', 'i_'): continue
        name = f[:-4]; fr = split(unwhite(Image.open(os.path.join(raw, f))))
        th = 300 if f.startswith('c_') else 200
        if f.startswith('c_'): k = th / fr[0].height
        elif f.startswith('p_'): k = th / max(x.height for x in fr)
        else: k = None
        sizes = []
        for i, x in enumerate(fr):
            kk = k or (200 / max(x.size))
            x = x.resize((max(1, round(x.width * kk)), max(1, round(x.height * kk))), Image.LANCZOS)
            x.save(os.path.join(ROOT, 'img/spr', f'{name}_{i}.webp'), quality=88, method=6)
            sizes.append([x.width, x.height])
        spr[name] = sizes
    json.dump(spr, open(os.path.join(HERE, 'sprites.json'), 'w'), separators=(',', ':'))
    print('rooms', len(out), 'sprites', len(spr))


if __name__ == '__main__':
    main(sys.argv[1])
