"""Generate named MR switch-skill groups and matching Lua checks.

Usage: python3 tools/prepare-switch-skills.py /path/to/mhrice.json
Save IDs are one-based; the game's message names use zero-based indices.
Reviewed group evidence: docs/switch-skills-0825.md and release-0825 benchmarks.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1])
raw = json.loads(source.read_text())
group_path = root / 'tools/switch-skill-groups.json'
groups = json.loads(group_path.read_text())
messages = {entry['name']: entry['content'][13]
            for section in ['switch_action_name', 'switch_action_name_mr', 'weapon_control', 'weapon_control_mr']
            for entry in raw[section]['entries']}

def name(identity):
    value = messages[f'PlayerSwitchAction_{identity-1:03}_Name']
    seen = set()
    for _ in range(8):
        if '<REF ' not in value:
            break
        assert value not in seen, value
        seen.add(value)
        value = re.sub(r'<REF ([^>]+)>', lambda match: messages[match[1]], value)
    assert value and '<' not in value and 'Rejected' not in value
    return value

kind = {'GreatSword': 'great_sword', 'LongSword': 'long_sword', 'ShortSword': 'short_sword',
        'DualBlades': 'dual_blades', 'Hammer': 'hammer', 'Horn': 'horn', 'Lance': 'lance',
        'GunLance': 'gun_lance', 'SlashAxe': 'slash_axe', 'ChargeAxe': 'charge_axe',
        'InsectGlaive': 'insect_glaive', 'LightBowgun': 'light_bowgun',
        'HeavyBowgun': 'heavy_bowgun', 'Bow': 'bow'}
assert set(kind) == set(groups)
ids = [i for rows in groups.values() for row in rows for i in row]
assert len(ids) == 154 and sorted(ids) == list(range(1, 155))
assert all(len(rows) == 5 and sorted(map(len, rows)) == [2, 2, 2, 2, 3] for rows in groups.values())
target = root / 'dist/data.json'
data = json.loads(target.read_text())
data['switchSkills'] = {kind[weapon]: [[{'id': identity, 'name': name(identity)} for identity in row]
                                     for row in rows] for weapon, rows in groups.items()}
data['meta']['switchSkillsSource'] = {
    'url': 'https://mhrise.mhrice.info/mhrice.json',
    'sha256': hashlib.sha256(source.read_bytes()).hexdigest(),
    'groupSha256': hashlib.sha256(group_path.read_bytes()).hexdigest(),
    'arenaUrls': [f'https://mhrise.mhrice.info/version/14.0.0/quest/{identity}.html'
                  for identity in range(325101, 325602, 100)]
}
target.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
lua = root / 'dist/EquipmentLoadoutsManager.lua'
text = lua.read_text()
value = '{' + ','.join('["' + weapon + '"]={' + ','.join('{' + ','.join(map(str, row)) + '}'
                      for row in rows) + '}' for weapon, rows in groups.items()) + '}'
text, count = re.subn(r'-- BEGIN SWITCH_SKILL_GROUPS\n.*?\n-- END SWITCH_SKILL_GROUPS',
                     '-- BEGIN SWITCH_SKILL_GROUPS\nlocal SWITCH_SKILL_GROUPS = ' + value + '\n-- END SWITCH_SKILL_GROUPS',
                     text, flags=re.S)
assert count == 1
lua.write_text(text)
print(json.dumps({'weaponTypes': len(groups), 'switchSkills': len(ids)}, ensure_ascii=False))
