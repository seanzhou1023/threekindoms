# Writes 群英荟萃 from tools/cast/roster.py: mods/qunying/officers.json, mods/qunying/pack.json, mods/qunying/README.md and
# assets/ai/cast.json (name -> art id, 1000 + roster index). Then run: node hd2d-mvp/tools/check_pack.mjs --all --index
#   python3 hd2d-mvp/tools/cast/build_pack.py
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from roster import R
W = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
EXP = {1: 0, 2: 1000, 3: 2000, 4: 3500}
cast = {r['name']: 1000 + k for k, r in enumerate(R)}
os.makedirs(f'{W}/mods/qunying', exist_ok=True)
json.dump({'_comment': 'The painted cast beyond the original 237: officers of no 1992 roster with a portrait and four expression busts of their own (assets/ai/portraits/<id>.webp, faces/<id>-<mood>.webp). A data pack\'s new officer wears one with "art": "<name>" (src/core/pack.js FIRST_CAST_ART, mods/README.md).',
           **cast}, open(f'{W}/assets/ai/cast.json', 'w'), ensure_ascii=False, indent=1)
# The comment key is not a cast entry (not an integer art id), so the merge ignores it.
add = []
for r in R:
    o = {'name': r['name'], 'art': r['name']}
    kind = r['appear'][0]
    if kind == 'initial': o['appear'] = 'initial'; o['city'] = r['appear'][1]
    elif kind == 'search': o['appear'] = 'search'; o['city'] = r['appear'][1]; o['year'] = r['appear'][2]
    else: o['appear'] = 'join'; o['faction'] = r['appear'][1]; o['year'] = r['appear'][2]
    for k in ('hp', 'war', 'int', 'loyalty', 'virtue'): o[k] = r[k]
    o['level'] = r['level']; o['exp'] = EXP[r['level']]
    o['weapon'] = r['weapon']; o['armor'] = r['armor']; o['army'] = r['army']; o['soldiers'] = r['soldiers']; o['death'] = r['death']
    if r['look']: o['look'] = r['look']
    o['note'] = re.sub(r'"([^"]*)"', r'「\1」', f"{r['src']}。{r['bio']}")
    add.append(o)
with open(f'{W}/mods/qunying/officers.json', 'w') as f:
    f.write('{\n  "add": [\n' + ',\n'.join('    ' + json.dumps(o, ensure_ascii=False) for o in add) + '\n  ]\n}\n')
json.dump({'id': 'qunying', 'name': '群英荟萃', 'version': '1.0.0', 'author': '三国 HD-2D', 'game': 1, 'featured': True,
           'description': '在原版 237 名武将之外加入 100 位三国人物（女性 25 位），各有自己的工笔立绘与四种表情：群雄、汉臣、奇人、南蛮、魏蜀吴晋后起之秀与三国女杰。'},
          open(f'{W}/mods/qunying/pack.json', 'w'), ensure_ascii=False, indent=2)
open(f'{W}/mods/qunying/pack.json', 'a').write('\n')
print(len(add), 'officers;', sum(r['sex'] == 'f' for r in R), 'women')

GROUPS = [('群雄', range(0, 16)), ('汉臣', range(16, 21)), ('吕布麾下与徐州', range(21, 24)), ('奇人异士', range(24, 28)), ('南蛮', range(28, 31)),
          ('晋', range(31, 33)), ('魏', range(33, 51)), ('蜀', range(51, 64)), ('吴', range(64, 75)), ('女性', range(75, 100))]
WEAP = ['短剑', '飞剑', '长剑', '破斩剑', '大剑', '青釭剑', '倚天剑', '七星剑', '薙刀', '眉尖刀', '三尖刀', '钩镰刀', '偃月刀', '凤嘴刀', '龙牙刀', '关王刀', '矛', '双戟', '单钩枪', '战斧', '双钩枪', '方天画戟', '狼牙枪', '蛇矛']
LOOK = {'f-spear': '女将·枪', 'f-blade': '女将·刀', 'f-sword': '女将·剑'}
def where(r):
    k = r['appear']
    return {'initial': lambda: f"开局在{k[1]}", 'search': lambda: f"{k[2]}年起{k[1]}搜索", 'join': lambda: f"{k[2]}年起投{k[1]}"}[k[0]]()
q = lambda s: re.sub(r'"([^"]*)"', r'「\1」', s)
out = ['# 群英荟萃', '',
 '在原版 237 名武将之外加入 100 位三国人物，其中女性 25 位。每人都有自己的工笔立绘和四种表情（平静、愤怒、喜悦、悲伤），画在 `assets/ai/portraits/` 与 `faces/` 的 1000–1099 号，名录见 `assets/ai/cast.json`；武将写法见 [`../README.md`](../README.md) 的 `art`。',
 '', '本体（不装数据包）一切照旧。标题画面「数据包」里选「群英荟萃」即可开局；装了数据包的记录与本体分开存放。', '',
 '## 选人与数值', '',
 '- **选人**：原版 237 人里没有、在正史《三国志》（含裴注）或《三国演义》中有分量的人物，加上戏曲、说唱、小说与民间传说里流传最广的几位女将（关银屏、鲍三娘、花鬘、马云騄、吕玲绮），每人注明出处。',
 '- **登场**：按史实籍贯或活动地放进原版 30 城的搜索队列，或到年份自动投奔原版势力（君主的家人、旧部）；与原版一样把后期人物的登场年份压缩到 210 年以前。新武将按年份插进队列，排在同年和更早的原版武将后面，不会被晚登场的原版武将挡住。',
 '- **寿命**：大致取史实卒年；原版规则是过了卒年逐年易病逝，六年后必逝，「武将不老」开关照旧有效。',
 '- **数值**：按原版同类武将的量级定（武力 90 以上只给孙坚、文鸯这样史有明载的猛将），等级与经验对应（1 级 0、2 级 1000、3 级 2000、4 级 3500）。',
 '- **战场外观**：新武将没有专属像素图，按手中兵器类别穿通用武将的样子；女性一律用开源仓库里的女将外观（剑、刀、枪三套，兵器与外观同类）。', '']
for title, idx in GROUPS:
    out += [f'## {title}', '', '| 编号 | 名字 | 出处 | 登场 | 卒 | 体 武 智 忠 德 | 级 | 兵器 | 兵种 | 简介 |', '|---|---|---|---|---|---|---|---|---|---|']
    for k in idx:
        r = R[k]
        w = WEAP[r['weapon']] + (f"（{LOOK[r['look']]}）" if r['look'] else '')
        out.append(f"| {1000 + k} | {r['name']} | {r['src']} | {where(r)} | {r['death']} | {r['hp']} {r['war']} {r['int']} {r['loyalty']} {r['virtue']} | {r['level']} | {w} | {r['army']} | {q(r['bio'])} |")
    out.append('')
open(f'{W}/mods/qunying/README.md', 'w').write('\n'.join(out))
