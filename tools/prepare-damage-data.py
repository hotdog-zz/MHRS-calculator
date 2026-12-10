"""Compose versioned damage facts from reviewed numeric inputs and MHRice weapons.
Usage: python3 tools/prepare-damage-data.py /path/to/mhrice.json
Inputs carry source URLs; no third-party article paragraphs or application code.
"""
import hashlib,json,re,sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
inputs=root/'tools/damage-inputs'
read=lambda n:json.loads((inputs/n).read_text())
raw_path=Path(sys.argv[1]);raw=json.loads(raw_path.read_text());game=json.loads((root/'dist/data.json').read_text())
ids={w['id'] for w in game['weapons']};extras={}
for kind in ['horn','slash_axe','charge_axe','light_bowgun','heavy_bowgun','bow']:
 for row in raw[kind]['base_data']['param']:
  flat={}
  while isinstance(row,dict):
   flat.update({k:v for k,v in row.items() if k!='base'});row=row.get('base')
  name,number=next(iter(flat['id'].items()));identity=f'{name}:{number}'
  if identity not in ids:continue
  fields=['horn_melody_type_list','slash_axe_bottle_type','slash_axe_bottle_element_val','charge_axe_bottle_type','rapid_shot_list','unique_bullet','heavy_bowgun_unique_bullet_type','bullet_equip_flag_list','bullet_num_list','bullet_type_list','bow_bottle_power_up_type_list','bow_bottle_equip_flag_list','bow_default_charge_lv_limit','bow_charge_type_list','fluctuation','reload','recoil']
  extras[identity]={k:flat[k] for k in fields if k in flat}
source_motions=read('motions.json');ammo=read('ammunition.json')['ammunition'];ammo_names={a.get('jpName') for a in ammo if a.get('damage')}
motions=[m for m in source_motions['motions'] if not (m['weaponType'] in ['light_bowgun','heavy_bowgun'] and any(name and len(name)>1 and name in m['jpName'] for name in ammo_names))]
for kind in ['light_bowgun','heavy_bowgun']:
 for a in ammo:
  if not a.get('damage') or not a.get('hits'):continue
  hits=json.loads(json.dumps(a['hits']))
  element=None
  for h in hits:
   if isinstance(h.get('ammoElement'),dict):element=h['ammoElement']['type'];h['ammoElement']=h['ammoElement']['value']
   if (a['id'].startswith('Tekko') or a['id']=='Ryugeki') and h.get('kind')=='fixed':h['shell']=True
  category='normal' if a['id'].startswith('Normal') else 'pierce' if a['id'].startswith('Kantsu') else 'spread' if a['id'].startswith('SanW') else 'shrapnel' if a['id'].startswith('SanO') else None
  motions.append({'id':f'ammo:{kind}:{a["id"]}','weaponType':kind,'name':a['name'],'jpName':a['jpName'],'state':'','hits':hits,'flags':{'specialShot':a['id'] in ['Setti','Gatling','Snipe','GatlingHeal','SnipeHeal']},'source':'https://kuroyonhon.com/mhrisesb/memo/'+('13.php' if kind=='light_bowgun' else '14.php'),'ammo':{'enum':a['id'],'index':a['index'],'category':category,'element':element,'piercing':a['piercing'],'rapidCount':a['rapidProjectiles']}})
arrows={a['id']:{'name':a['name'],'mv':a['hits'][0]['mv'],'count':len(a['hits']),'piercing':a['piercing'],'category':'rapid' if a['id'].startswith('Burst') else 'spread' if a['id'].startswith('Diffusion') else 'pierce'} for a in read('arrows.json')['arrows']}
cases=read('training-tests.json')['cases']
for case in cases:
 case['skills']={str(next(s['id'] for s in game['skills'] if s['name']==name)):level for name,level in case['skills'].items()}
 if case['id']=='spiralDemonBaseline':case['motionId']=next(m['id'] for m in motions if m['weaponType']=='dual_blades' and m['spiral'] and m['state']=='鬼人化')
 elif case['weaponId']=='HeavyBowgun:344':case['motionId']='ammo:heavy_bowgun:Normal1'
 else:case['motionId']=next(m['id'] for m in motions if m['weaponType']=='dual_blades' and m['jpName']=='二段斬り' and not m['state'])
 case['title']={'baseline':'裸武器 · 二段斩','dragon5':'仅龙属性强化5','attack7':'仅攻击7','critical100':'100%会心 · 超会心3','elementCritical100':'会心与属性组合','spiralDemonBaseline':'鬼人完整螺旋斩','hbgNormal1':'重弩通常弹1'}.get(case['id'],case['id'])
 case['conditions']={'maxMight':bool(case['skills'].get('9'))}
 case['source']='https://kuroyonhon.com/mhrisesb/d/dame.php'
 if case['id'] in ['baseline','dragon5','attack7','critical100','elementCritical100']:
  case['loadoutPlan']=read('training-loadouts.json')[['baseline','dragon5','attack7','critical100','elementCritical100'].index(case['id'])]
  case['loadoutPlan']['version']=json.loads((root/'package.json').read_text())['version']
monsters=read('monsters.json')['monsters']
for monster in monsters:monster['parts']=[p for p in monster['parts'] if not p.get('invalid')]
result={'schema':1,'gameVersion':'Sunbreak final 16.x','meta':{'mhriceUrl':'https://mhrise.mhrice.info/mhrice.json','mhriceSha256':hashlib.sha256(raw_path.read_bytes()).hexdigest(),'referenceUrl':'https://kuroyonhon.com/mhrisesb/d/dame.php','inputHashes':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(inputs.glob('*.json'))}},'monsters':monsters,'motions':motions,'rules':{'dango':read('dango.json'),**read('rules.json'),**{k:v for k,v in read('special-rules.json').items() if k in ['chargeMaster','frostcraft','criticalFirepower']}},'weaponExtras':extras,'arrows':arrows,'shelling':read('gunlance-shelling.json')['shelling'],'phials':read('charge-blade-phials.json')['phials'],'rampageTypes':read('rampage-types.json')['monsters'],'chargeMaster':read('charge-master-eligibility.json')}
assert len(result['monsters'])==79
assert len(set(m['id'] for m in motions))==len(motions)
(root/'tests/damage-training-cases.json').write_text(json.dumps(cases,ensure_ascii=False,indent=2)+'\n')
(root/'dist/damage-data.json').write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')))
print(json.dumps({'monsters':len(result['monsters']),'motions':len(motions),'weapons':len(extras),'trainingTests':len(cases),'bytes':(root/'dist/damage-data.json').stat().st_size}))
