# 素材预处理：解包、缩放、打包 AO/粗糙度/金属度、合成夜景楼面阵列。用法 python -I prep.py <缓存目录>
# 输出 <缓存目录>/out/*.raw（RGBA8，行序自下而上由编码脚本处理）与 info.json（平均反照率，供光照烘焙使用）
import sys, os, json, zipfile, io, re
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
R = sys.argv[1]; only = sys.argv[2:]; O = os.path.join(R, 'out'); os.makedirs(O, exist_ok=True); info = {}
SIZE = dict(walnut=2048, floor=2048, cement=2048, paint=1024, sofa=2048, linen=1024, rug=2048, wool=1024, knit=1024, brushed=1024, grille=512, oak=1024, oakFloor=2048, brick=1024, leather=1024, boucle=1024)
def rd(b): return Image.open(io.BytesIO(b))
def g(im, s, mode): im = im.convert('RGB') if im.mode not in ('I', 'I;16', 'F') else im; return im.convert(mode).resize((s, s), Image.LANCZOS)
def load(k):
    d = os.path.join(R, 'tex', k); o = {}
    z = os.path.join(d, 'a.zip')
    if os.path.exists(z):
        with zipfile.ZipFile(z) as f:
            for n in f.namelist():
                m = re.search(r'_(Color|NormalGL|Roughness|AmbientOcclusion|Metalness|Emission|Displacement)\.(jpg|png)$', n)
                if m: o[m[1]] = rd(f.read(n))
        return dict(color=o.get('Color'), normal=o.get('NormalGL'), rough=o.get('Roughness'), ao=o.get('AmbientOcclusion'), metal=o.get('Metalness'), emi=o.get('Emission'), h=o.get('Displacement'))
    for n in os.listdir(d): o[n.split('.')[0]] = Image.open(os.path.join(d, n))
    return dict(color=o['color'], normal=o['normal'], rough=o.get('rough'), ao=o.get('ao'), arm=o.get('arm'), metal=None)
def save(name, a): np.ascontiguousarray(np.asarray(a)[::-1], dtype=np.uint8).tofile(os.path.join(O, name + '.raw'))
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
for k, s in SIZE.items():
    if only and k not in only: continue
    m = load(k); src = m['color'].size; c = np.asarray(g(m['color'], s, 'RGB')); al = np.full((s, s, 1), 255, np.uint8)
    n = np.asarray(g(m['normal'], s, 'RGB')).astype(np.float32) / 127.5 - 1; n /= np.linalg.norm(n, axis=2, keepdims=True) + 1e-6
    if m.get('arm') is not None: arm = np.asarray(g(m['arm'], s, 'RGB'))
    else:
        r = np.asarray(g(m['rough'], s, 'L')); ao = np.asarray(g(m['ao'], s, 'L')) if m['ao'] is not None else np.full((s, s), 255, np.uint8); me = np.asarray(g(m['metal'], s, 'L')) if m['metal'] is not None else np.zeros((s, s), np.uint8); arm = np.stack([ao, r, me], 2)
    save(f'{k}_c', np.concatenate([c, al], 2)); save(f'{k}_n', np.concatenate([(n * 127.5 + 127.5).round().clip(0, 255).astype(np.uint8), al], 2)); save(f'{k}_a', np.concatenate([arm, al], 2))
    info[k] = dict(size=s, src=src, albedo=[round(float(x), 4) for x in lin(c / 255.).mean((0, 1))], rough=[round(float(np.percentile(arm[..., 1], q)) / 255, 3) for q in (5, 50, 95)], ao=round(float(arm[..., 0].mean()) / 255, 3), metal=round(float(arm[..., 2].mean()) / 255, 3), bump=round(float(np.abs(n[..., :2]).mean()), 3)); print(k, info[k])
# 夜景楼面：颜色 512（A = 玻璃遮罩），亮灯 1024。每层楼数与开间数用于按窗户随机开关灯
F = ['Facade012', 'Facade013', 'Facade017', 'Facade018B', 'Facade019B', 'Facade020B', 'Facade021B', 'Facade022B', 'Facade023B', 'Facade024B', 'Facade025B']
if not only or 'facade' in only:
    for i, f in enumerate(F):
        with zipfile.ZipFile(os.path.join(R, 'facade', f, 'a.zip')) as z: o = {re.search(r'_([A-Za-z]+)\.\w+$', n)[1]: rd(z.read(n)) for n in z.namelist() if re.search(r'_(Color|Emission|Roughness)\.(jpg|png)$', n)}
        c = np.asarray(g(o['Color'], 512, 'RGB')); r = np.asarray(g(o['Roughness'], 512, 'L')).astype(np.float32); gl = ((1 - r / 255) ** 1.5 * 255).clip(0, 255).astype(np.uint8)
        save(f'facade{i:02d}_c', np.concatenate([c, gl[..., None]], 2)); e = np.asarray(g(o['Emission'], 1024, 'RGB')); save(f'facade{i:02d}_e', np.concatenate([e, np.full((1024, 1024, 1), 255, np.uint8)], 2)); print(f, 'lit', round(float(lin(e / 255.).mean()), 4))
for k, ps in dict(plantBark='plant/textures/pachira_aquatica_01_bark', plantLeaf='plant/textures/pachira_aquatica_01_leaves', vase='vase/textures/ceramic_vase_01').items():
    if only and k not in only: continue
    # glTF 的纹理坐标以左上为原点，这里不翻转
    for t, n in (('diff', 'c'), ('nor_gl', 'n'), ('arm', 'a')): a = np.asarray(Image.open(os.path.join(R, 'model', ps + f'_{t}_1k.jpg')).convert('RGB').resize((1024, 1024) if k != 'vase' else (512, 512), Image.LANCZOS)); save(f'{k}_{n}', np.concatenate([a, np.full(a.shape[:2] + (1,), 255, np.uint8)], 2)[::-1])
p = os.path.join(O, 'info.json'); old = json.load(open(p)) if os.path.exists(p) else {}; old.update(info); json.dump(old, open(p, 'w'), indent=1)
