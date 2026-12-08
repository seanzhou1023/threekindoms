# Paints the 群英荟萃 cast (tools/cast/roster.py, art ids 1000 + index) in the shipped 铁线工笔 style with the gemini-api CLI
# (Nano Banana; https://github.com/google-gemini/gemini-api-cli), two approved portraits of the original cast as style references.
#   python3 hd2d-mvp/tools/cast/gen_art.py portraits [names…] [--force]   → assets/ai/portraits/<id>.webp (768x1152, q88)
#   python3 hd2d-mvp/tools/cast/gen_art.py faces [names…] [--force]       → assets/ai/faces/<id>-<mood>.webp (384x512, q88)
#   python3 hd2d-mvp/tools/cast/gen_art.py reframe [names…]               → the portraits again from the kept sheets, no generation
# The generated sheets are kept in $CAST_WORK (default ~/.cache/threekindoms-cast), outside the repository. Needs Pillow. Afterwards
# rebuild the indexes (tools/portrait_index.sh, tools/face_index.sh) and add the files to ASSETS.sha256. PAR=n runs n at a time.
import sys, os, subprocess, concurrent.futures as cf
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__)); from roster import R
MVP = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
HERE = os.environ.get('CAST_WORK') or os.path.expanduser('~/.cache/threekindoms-cast')
OUT = f'{MVP}/assets/ai'
# 关羽 and a veteran of the cast, for rendering style only (the prompt says not to copy face, pose or costume).
REFS = [f'{OUT}/portraits/38.webp', f'{OUT}/portraits/100.webp']
for d in ('raw', 'rawface'): os.makedirs(f'{HERE}/{d}', exist_ok=True)
FIRST = 1000
STYLE = '''Character portrait for a Romance of the Three Kingdoms strategy game (late Eastern Han and Three Kingdoms era, c. 190-260 AD).
Reference images 1 and 2 are approved portraits of OTHER characters from the same cast: match ONLY their rendering style exactly - a Chinese gongbi (工笔) court-painting look: fine, even iron-wire ink lineart with delicate hatching on hair, fabric and metal; muted mineral watercolour washes (ochre, verdigris, cinnabar, indigo, gold-leaf accents) with soft modelling; subtle aged-paper grain; a plain warm beige parchment background with a faint warm glow, no scenery and nothing else in the background. Do NOT copy their faces, poses or costumes.
Composition (critical, the same framing as the references): vertical 2:3, one figure seen from the waist or chest up and filling the frame. The HEAD is centred horizontally and sits at the top: the top of the hair or headwear just below the top edge, the chin at roughly 28% of the image height, the head and neck inside the middle 55% of the width. Body in three-quarter view, face toward the viewer or in three-quarter view. Hands and anything held stay below the chin and never cover the face. No text, no seal, no calligraphy, no border, no watermark.'''
WOMAN = 'Costume rules: historically grounded Eastern Han women\'s dress, elegant and fully clothed, no bare skin beyond face, neck and hands; no Tang high-waisted skirts, no Ming phoenix crowns, no round mirror breastplates, no fantasy armour.'
MAN = 'Costume rules: Eastern Han armour (lamellar zha jia, laced plates) and robes, guan hats and headcloths; no Japanese samurai armour, no Ming-style armour, no fantasy parts.'
ANAT = 'Anatomy: exactly two hands with five fingers each, every hand attached to a visible arm; a weapon is straight and unbroken, a polearm is held by its wooden shaft well below the blade, never pointed at the viewer and never foreshortened into a stubby cleaver.'
def aid(r): return FIRST + R.index(r)
def prompt(r): return f"{STYLE}\n{WOMAN if r['sex']=='f' else MAN}\n{ANAT}\nSubject: {r['desc']}."
def run(cmd):
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    if p.returncode: raise RuntimeError(p.stderr[-500:] or p.stdout[-500:])
    return p.stdout.strip().splitlines()[-1]
def frame(path):
    # The 2:3 portrait from a generated sheet: cut to 2:3, then pushed in by ZOOM from the top centre, as the model draws the figure
    # smaller than the shipped cast (theirs: cropped at the waist, shoulders across the frame, the head about 2/5 of the height).
    im = Image.open(path).convert('RGB'); W, H = im.size
    if W / H > 2 / 3: w = round(H * 2 / 3); im = im.crop(((W - w) // 2, 0, (W - w) // 2 + w, H))
    else: im = im.crop((0, 0, W, round(W * 3 / 2)))
    W, H = im.size; cw, ch = W / ZOOM, H / ZOOM
    return im.crop((round((W - cw) / 2), 0, round((W + cw) / 2), round(ch)))
ZOOM = 1.2
def portrait(r, force=False):
    i = aid(r); raw = f'{HERE}/raw/{i}.jpg'; out = f'{OUT}/portraits/{i}.webp'
    if os.path.exists(out) and not force: return f'skip {i}'
    for attempt in range(3):
        try:
            got = run(['gemini-api', 'image', prompt(r), '-i', REFS[0], '-i', REFS[1], '--aspect-ratio', '2:3', '--image-size', '2K',
                       '--body', '{"response_format": {"mime_type": "image/jpeg"}}', '--out', raw]); break
        except Exception as e:
            err = e
    else: return f'FAIL {i} {r["name"]} {err}'
    frame(got).resize((768, 1152), Image.LANCZOS).save(out, quality=88)
    return f'ok {i} {r["name"]}'
# The busts: the game's calm face is the portrait's top-centre crop (x 158, y 0, 450 x 600 of 768 x 1152), the other three moods
# repaint only the expression on that crop. The image filter now and then refuses an edit of a young woman's face; each try
# below is then made again on the other model with gentler wording. For the shipped set, five busts that still would not pass
# (1076-joy, 1083-angry, 1085-angry, 1085-grief, 1086-angry) were repainted from her whole portrait or from another of her moods.
BOX = (158 / 768, 0, 608 / 768, 600 / 1152)
MOODS = {
    'angry': 'ANGRY: a furious glare, brows knitted hard, eyes wide, mouth open in a shout showing teeth',
    'joy': 'JOYFUL: a broad delighted laugh, eyes squeezed into happy crescents, mouth open in a grin',
    'grief': 'GRIEF: worried and dejected, brows raised and drawn together, eyes lowered and glistening, mouth turned down',
}
def crop_src(i):
    im = frame(f'{HERE}/raw/{i}.jpg'); W, H = im.size
    return im.crop((round(BOX[0] * W), 0, round(BOX[2] * W), round(BOX[3] * H)))
def faces(r, force=False):
    i = aid(r); src = f'{HERE}/rawface/{i}-calm.png'
    c = crop_src(i); c.save(src); c.resize((384, 512), Image.LANCZOS).save(f'{OUT}/faces/{i}-calm.webp', quality=88)
    res = []
    for m, how in MOODS.items():
        out = f'{OUT}/faces/{i}-{m}.webp'
        if os.path.exists(out) and not force: continue
        who = 'her' if r['sex'] == 'f' else 'his'
        p = (f'Edit this bust portrait: change ONLY the facial expression, to {how}. Keep everything else exactly the same: the same person and face shape, '
             f'{who} hair, headwear, jewellery, costume and colours, the same framing, head position, size and lighting, the same gongbi ink-line and '
             f'mineral-watercolour painting style and the same plain parchment background. Do not add hands, weapons, text or borders.')
        soft = {'angry': 'a stern, angry frown with knitted brows and a firm, displeased mouth, as in a classical painting of an indignant adult',
                'joy': 'a warm, happy laugh with smiling eyes', 'grief': 'a sad, sorrowful expression with lowered eyes and drooping brows'}[m]
        tries = [(p, []), (p, ['-m', 'gemini-3-pro-image']),
                 (p.replace(how, soft) + f' This is an adult {"woman" if r["sex"] == "f" else "man"} in a traditional Chinese ink painting.', ['-m', 'gemini-3-pro-image'])]
        for p_, extra in tries:
            try:
                got = run(['gemini-api', 'image', p_, *extra, '-i', src, '--aspect-ratio', '3:4', '--image-size', '1K',
                           '--body', '{"response_format": {"mime_type": "image/jpeg"}}', '--out', f'{HERE}/rawface/{i}-{m}.jpg']); break
            except Exception as e: err = e
        else: res.append(f'FAIL {i}-{m} {err}'); continue
        im = Image.open(got).convert('RGB'); W, H = im.size
        if W / H > 3 / 4: w = round(H * 3 / 4); im = im.crop(((W - w) // 2, 0, (W - w) // 2 + w, H))
        elif W / H < 3 / 4: h = round(W * 4 / 3); im = im.crop((0, (H - h) // 2, W, (H - h) // 2 + h))
        im.resize((384, 512), Image.LANCZOS).save(out, quality=88)
        res.append(f'ok {i}-{m}')
    return f'{i} {r["name"]}: ' + ' '.join(res)
if __name__ == '__main__':
    what, names = sys.argv[1], sys.argv[2:]
    force = '--force' in names; names = [n for n in names if n != '--force']
    todo = [r for r in R if not names or r['name'] in names]
    if what == 'reframe':  # redo the 768x1152 portraits from raw/ (no generation)
        for r in todo:
            i = aid(r)
            if os.path.exists(f'{HERE}/raw/{i}.jpg'): frame(f'{HERE}/raw/{i}.jpg').resize((768, 1152), Image.LANCZOS).save(f'{OUT}/portraits/{i}.webp', quality=88)
        sys.exit()
    fn = portrait if what == 'portraits' else faces
    with cf.ThreadPoolExecutor(int(os.environ.get('PAR', '6'))) as ex:
        for s in ex.map(lambda r: fn(r, force), todo): print(s, flush=True)
