"""Compile the independent graph checker; no JS runtime or engine imports."""
from pathlib import Path
import collections, json, subprocess, tempfile, time, sys
base=Path(__file__).resolve().parent
data=json.loads((base.parents[1]/'dist/data.json').read_text())
cases=[json.loads(line) for line in (base/'cases.ndjson').read_text().splitlines()]
relax='--no-marker' in sys.argv
prefix='relaxed-' if relax else ''
if relax:
    cases=[x for x in cases if x['status']=='unreachable']
    cases.extend(json.loads(line) for line in (base/'positive.ndjson').read_text().splitlines())
armors={a['id']:a for a in data['armors']}
skills={s['id']:s for s in data['skills']}
groups=collections.defaultdict(list)
for i,e in enumerate(cases):
    groups[e['id'],e['augmentMode']].append(i)

def encode(key,indices):
    armor,mode=key
    a=armors[armor]
    native={s['skill_id']:s['level'] for s in a['skills']}
    pool=a['pool']
    assert 1<=pool<=6 and all(n>0 for n in next(t for t in data['augmentationLottery'] if t['table_no']==pool)['lot_num'])
    # Build every individual draw directly from the raw weighted tables.
    effects=[]
    for row in data['atoms']:
        if row['pool']!=pool:continue
        cat,cost=row['category'],row['cost']
        assert cat in (13,14,15,19,20)
        options=[-1] if cat!=20 else list(native) if cost<0 else [i for i,s in skills.items() if s['cost']==cost]
        assert options
        for v in row['values']:
            if v['weight']<=0:continue
            for sid in options:
                effects.append((row['id'],cat,cost,v['value'],sid,row['standardWeight'],v['value_index']))
    ids={(x[0],x[3],None if x[4]==-1 else x[4]):i+1 for i,x in enumerate(effects)}
    assert len(ids)==len(effects)
    # Opposite skill cancellations are order independent in the stock table.
    skill_types=[(r[4],r[3]) for r in effects if r[1]==20]
    assert len(skill_types)==len(set(skill_types))
    rows=[(['normal','skills','slots'].index(mode),a['budget'],12-sum(a['slots']),len(native),len(skills),len(effects),len(indices))]
    rows.extend((i,native.get(i,0),s['max']) for i,s in skills.items())
    rows.extend(x[:6] for x in effects)
    for i in indices:
        values=cases[i]['atoms']
        codes=[ids[tuple(x[:3])] for x in values]
        mark=[] if relax else [j for j,x in zip(codes,values) if x[3]]
        assert len(mark)<=1
        rows.append((i,len(values),mark[0] if mark else 0,*codes))
    return '\n'.join(' '.join(map(str,row)) for row in rows),[None,*effects]

def decode(token,table):
    x,repeat=map(int,token.split(':'))
    t=table[abs(x)%256]
    return [t[0],t[3],None if t[4]<0 else t[4],x>256,x<0,repeat]

def run():
    answers={}
    totals=collections.Counter()
    records=[]
    with tempfile.TemporaryDirectory() as tmp:
        exe=Path(tmp)/'graph'
        subprocess.run(['g++','-std=c++17','-O3','-Wall','-Wextra',str(base/'oracle.cpp'),'-o',str(exe)],check=True)
        for key,indices in sorted(groups.items(),key=lambda x:x[0][1],reverse=True):
            raw,table=encode(key,indices)
            # No version labels, DP results or DP traces go to the executable.
            start=time.monotonic()
            lines=subprocess.run([str(exe)],input='1\n'+raw+'\n',text=True,check=True,capture_output=True).stdout.splitlines()
            for line in lines[:-1]:
                kind,i,*tokens=line.split()
                assert kind=='H' and int(i) in indices
                answers[int(i)]=[decode(t,table) for t in tokens]
            assert lines[-1].startswith('G ')
            nodes,edges,closing,hits,count,exhausted=map(int,lines[-1].split()[1:])
            assert hits==sum(i in answers for i in indices) and count==len(indices)
            assert exhausted or hits==count
            print(key, 'states',nodes, 'hits',hits,'/',count,round(time.monotonic()-start,2),'s',flush=True)
            totals.update(states=nodes,ordinaryAndFixedEdges=edges,mandatoryEdges=closing)
            records.append(dict(armor=key[0],mode=key[1],states=nodes,edges=edges,mandatoryEdges=closing,hits=hits,queries=count,exhausted=bool(exhausted)))
    comparison=collections.Counter()
    distinct=collections.defaultdict(set)
    out=[]
    for i,e in enumerate(cases):
        answer='reachable' if i in answers else 'unreachable'
        comparison[e['status']+' -> '+answer]+=1
        sig=(e['id'],e['augmentMode'],tuple(sorted(map(tuple,e['atoms']))))
        distinct[e['status']].add(sig)
        out.append(dict(kind=e['kind'],index=e['index'],oracle=answer,path=answers.get(i)))
    (base/(prefix+'results.ndjson')).write_text(''.join(json.dumps(x,separators=(',',':'))+'\n' for x in out))
    summary=dict(input=len(cases),comparison=comparison,unique={k:len(v) for k,v in distinct.items()},totals=totals,groups=records)
    (base/(prefix+'summary.json')).write_text(json.dumps(summary,indent=2)+'\n')
    print(comparison,totals)
    assert all(v['oracle']==e['status'] for e,v in zip(cases,out))

if __name__=='__main__':run()
