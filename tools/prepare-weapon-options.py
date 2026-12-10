"""Add weapon crafting and kinsect data from the attributed final MHRice dump.

Usage: python tools/prepare-weapon-options.py /path/to/mhrice.json
Only enriches already selectable weapons; rejected/unimplemented names stay out.
"""
import hashlib
import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1])
raw = json.loads(source.read_text())
target = root / 'dist/data.json'
data = json.loads(target.read_text())
weapons = {w['id']: w for w in data['weapons']}
for section in raw.values():
    if not isinstance(section, dict) or not isinstance(section.get('base_data'), dict):
        continue
    for item in section['base_data'].get('param', []):
        chain = []
        node = item
        while isinstance(node, dict):
            chain.append(node)
            node = node.get('base')
        flat = {k: v for obj in reversed(chain) for k, v in obj.items() if k != 'base'}
        identity = flat.get('id')
        if not isinstance(identity, dict) or len(identity) != 1:
            continue
        kind, number = next(iter(identity.items()))
        weapon = weapons.get(f'{kind}:{number}')
        if not weapon:
            continue
        weapon['augmentSlots'] = flat.get('custom_cost', 0)
        if 'main_element_type' in flat:
            weapon['element'] = {'type': flat['main_element_type'], 'value': flat['main_element_val']}
        if flat.get('sub_element_type', 'None') != 'None':
            weapon['subElement'] = {'type': flat['sub_element_type'], 'value': flat['sub_element_val']}
        if 'sharpness_val_list' in flat:
            weapon['sharpness'] = flat['sharpness_val_list']
            weapon['handicraft'] = flat['takumi_val_list']
        if 'gun_lance_fire_lv' in flat:
            weapon['shellingLevel'] = flat['gun_lance_fire_lv'] + 1
            weapon['shellingType'] = flat['gun_lance_fire_type']
        if 'insect_glaive_insect_lv' in flat:
            weapon['insectLevel'] = flat['insect_glaive_insect_lv']

# Chaotic Gore's negative side is a separate game table, not its signed panel rate.
for row in raw.get('weapon_chaos_critical', {}).get('param', []):
    kind, number = next(iter(row['weapon'].items()))
    weapon = weapons.get(f'{kind}:{number}')
    if weapon is not None:
        weapon['negativeAffinity'] = row['chaos_critical_num']
data['meta']['chaosAffinitySource'] = {'url': 'https://mhrise.mhrice.info/mhrice.json',
                                       'field': 'weapon_chaos_critical.param',
                                       'sha256': hashlib.sha256(source.read_bytes()).hexdigest()}

base = {(row['table_no'], row['id']): row for row in raw['custom_buildup_base']['param']}
tables = {}
for row in raw['custom_buildup_wep_table']['param']:
    for identity in row['id']:
        if not identity:
            continue
        entry = base[(row['table_no'], identity)]
        tables.setdefault(str(row['table_no']), []).append({
            'id': identity, 'category': entry['category_id'], 'level': entry['lv'],
            'cost': entry['cost'],
            'values': [{'index': i, 'value': value} for i, value in enumerate(entry['value_table'])
                       if entry['lot_table'][i] > 0],
        })
bonuses = {}
for row in raw['custom_buildup_slot_bonus']['param']:
    bonuses.setdefault(str(row['table_no']), []).append({
        'id': row['id'], 'effects': [{'category': category, 'value': value}
                                   for category, value in zip(row['category_id'], row['value_table'])
                                   if category],
    })
data['weaponAugments'] = {'tables': tables, 'bonuses': bonuses}

messages = {}
for key in ['insect_name', 'insect_name_mr', 'insect_skill', 'insect_skill_mr']:
    for entry in raw[key]['entries']:
        messages[entry['name']] = entry['content']
skill_ids = {'Heal': 0, 'DualExtractiveDef': 1, 'ReduseUseStamina': 13, 'TripleUp': 4,
             'DualExtractiveAtk': 5, 'DualExtractiveSpd': 6, 'AutoAttackSpdUp': 14,
             'StaminaRecoverUp': 15, 'MultiChargeAttack': 11, 'QuickCharge': 12,
             'OnTheSpotCharge': 100, 'ExtractPowderDrop': 101, 'Absorb': 102}
data['kinsects'] = []
for row in raw['insect']['param']:
    identity = row['base']['id']['Insect']
    name = messages[f'IG_Insect_{identity:03}_Name']
    skill = messages[f"IG_InsectSkill_{skill_ids[row['insect_skill_id']]:03}_Name"]
    data['kinsects'].append({'id': 0x08F00000 + identity, 'name': name[13], 'nameEn': name[1],
                            'attackType': row['insect_atk_type'], 'type': row['insect_buttle_type'],
                            'bonus': skill[13], 'dust': row['dust_type'],
                            'power': row['insect_atk_table_index_list'][:15],
                            'speed': row['insect_speed_table_index_list'][:15],
                            'heal': row['insect_heal_table_index_list'][:15]})
data['meta']['weaponOptionsSource'] = {'url': 'https://mhrise.mhrice.info/mhrice.json',
                                      'sha256': hashlib.sha256(source.read_bytes()).hexdigest()}
assert len(data['kinsects']) == 26
assert len(tables) == 58
target.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
print(json.dumps({'weapons': len(weapons), 'augmentTables': len(tables), 'kinsects': len(data['kinsects'])}))
