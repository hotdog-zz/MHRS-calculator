"""Create a compact, attributed browser snapshot from the reviewed collection."""
import json,hashlib
from pathlib import Path
R=Path(__file__).resolve().parent;D=R.parent/'mhrs-data/data'
def read(name):return json.loads((D/(name+'.json')).read_text())
armor_upgrade_tables={}
for row in read('related_armor_buildup')['param']:
    armor_upgrade_tables.setdefault(row['table_type'],[]).append(row)
def armor_upgrades(armor):
    rows=sorted(armor_upgrade_tables[armor['raw']['buildup_table']],key=lambda r:r['limit_lv'])
    level=1;defense=armor['base_defense']
    for row in rows:
        assert row['limit_lv']>=level
        defense+=(row['limit_lv']-level)*row['up_val'];level=row['limit_lv']
    return {'maxUpgradeLevel':level,'maxDefense':defense}
weapon_support={};weapon_rampage_growth={}
for x in read('weapon_augment_options'):
    weapon_support.setdefault(str(x['weapon_table']),{})[str(x['augment_id'])]=[v['value_index'] for v in x['values']]
    if x['category']=='rampage_slot':
        weapon_rampage_growth.setdefault(str(x['weapon_table']),{})[str(x['augment_id'])]={str(v['value_index']):v['value'] for v in x['values']}
data={
 'meta':{'version':'Sunbreak final content / 16.x','weapons':3925,'armors':1376,'skills':147,'decorations':244,
  'sources':[{'name':'MHRice','url':'https://mhrise.mhrice.info/'},{'name':'dtlnor 16.0.0','url':'https://docs.google.com/spreadsheets/d/1iBgTZttW-ECbRUy_9zm_FFuiQbi9LT93KuY-2iK5t_g/edit'},{'name':'MH Data Lab','url':'https://mhdatalab.com/rise'}],
  'source_snapshot_sha256':hashlib.sha256((R.parent/'mhrs-data/raw/mhrice.json').read_bytes()).hexdigest()},
 'weapons':[{'id':x['id'],'type':x['weapon_type'],'typeName':x['weapon_type_zh'],'name':x['names']['zh_cn'],'nameEn':x['names']['en'],'rarity':x['rarity'],'attack':x['attack'],'affinity':x['affinity'],'defense':x['defense_bonus'],'slots':x['slots'],'augmentTable':x['augment_table'],'rampageSlot':max(x['rampage_slots'],default=0)} for x in read('weapons')],
 'weaponAugmentSupport':weapon_support,
 'weaponRampageGrowth':weapon_rampage_growth,
 'rampageDecorations':[{'gameId':0x00100001+int(x['id'].split(':')[1]),'name':x['names']['zh_cn'],'slot':x['slot_level']} for x in read('rampage_decorations')],
 'armors':[{'id':x['id'],'part':x['part'],'name':x['names']['zh_cn'],'seriesId':x['series_id'],'rank':x['rank'],'sex':x['sex'],'rarity':x['rarity'],'defense':x['base_defense'],**armor_upgrades(x),'resistances':x['resistances'],'skills':x['skills'],'slots':x['slots'],'pool':x['augment_pool'],'budget':x['augment_budget']} for x in read('armors')],
 'skills':[{'id':x['id'],'name':x['names']['zh_cn'],'nameEn':x['names']['en'],'max':x['max_level'],'cost':x['armor_augment_cost'],'description':x['description']['zh_cn'],'levels':[v['zh_cn'] for v in x['level_descriptions']]} for x in read('skills')],
 'decorations':[{'id':x['id'],'name':x['names']['zh_cn'],'slot':x['slot_level'],'skills':x['skills']} for x in read('decorations')],
 'atoms':[{'pool':x['table_no'],'id':x['id'],'category':x['category_id'],'cost':x['cost'],'standardWeight':x['standard_lot_weight'],'values':x['values']} for x in read('armor_augment_atoms')],
 'augmentationLottery':read('related_custom_buildup_armor_category_lot')['param'],
 'fixedCharms':read('fixed_talismans'),
 'melding':read('melding_complete_rules.third-party')['rules']
}
(R/'dist/data.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))
import subprocess
source=R.parent/'mhrs-data/raw/mhrice.json'
if source.exists():
 for script in ['prepare-weapon-options.py','prepare-switch-skills.py','prepare-damage-data.py']:subprocess.run([__import__('sys').executable,str(R/'tools'/script),str(source)],check=True)
print('data.json', (R/'dist/data.json').stat().st_size,'bytes')
