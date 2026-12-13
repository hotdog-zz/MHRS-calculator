"""Write the original 748 checks and both independent verdicts for review."""
from pathlib import Path
import csv,json
base=Path(__file__).resolve().parent
root=base.parents[1]
def read(name):
    return [json.loads(line) for line in (base/(name+'.ndjson')).read_text().splitlines()]
data=json.loads((root/'dist'/'data.json').read_text())
arms={a['id']:a for a in data['armors']}
skills={s['id']:s['name'] for s in data['skills']}
def label(row):
    aid,value,sid,forced=row
    if sid is not None:name=skills[sid]
    elif aid in [139,140,141]:name='孔位'
    elif aid<89:name='防御'
    else:name=('特化' if aid%10==1 else '')+'火水雷冰龙'[(aid-89)//10]+'耐性'
    return f"{name} {value:+d}"+('（收尾）' if forced else '')
def key(e):return e['kind'],e['index']
answers=[{key(e):e['oracle'] for e in read(n)} for n in ('results','relaxed-results')]
seen={}
with (root/'docs'/'armor-audit-748.csv').open('w',encoding='utf-8-sig',newline='') as f:
    out=csv.writer(f,lineterminator='\n')
    out.writerow(['序号','首次出现序号','来源','批次序号','模拟种子','防具ID','防具名称','方式','初始预算','最终记录','条数','0.9.12 判定','独立枚举','忽略收尾标记再查','原始记录（ID/值/技能ID/收尾）'])
    n=0
    for e in read('cases'):
        if e['status']!='unreachable':continue
        n+=1
        a=arms[e['id']]
        sig=e['id'],e['augmentMode'],tuple(sorted(map(tuple,e['atoms'])))
        first=seen.setdefault(sig,n)
        result=['不可达' if d[key(e)]=='unreachable' else '可达' for d in answers]
        out.writerow([n,first,{'mixed':'混合词条','short':'短记录','cross':'跨模式'}[e['kind']],e['index'],e['seed'],a['id'],a['name'],{'skills':'技能特化','slots':'插槽特化'}[e['augmentMode']],a['budget'],'、'.join(map(label,e['atoms'])),len(e['atoms']),'不可达',*result,json.dumps(e['atoms'],separators=(',',':'))])
assert n==748 and len(seen)==719
