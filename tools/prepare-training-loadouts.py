"""Package direct game Mod files; no webpage conversion or Lua replacement."""
import json,zipfile,subprocess
from pathlib import Path
root=Path(__file__).resolve().parents[1]
version=json.loads((root/'package.json').read_text())['version']
cases=json.loads(subprocess.check_output(['node',str(root/'tools/training-mod.cjs')],text=True,cwd=root))
archive=root/'dist'/('training-loadouts-'+version.replace('.','')+'.zip')
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as z:
 for case in cases:
  z.writestr(case['directory']+case['filename'],json.dumps(case['payload'],ensure_ascii=False,indent=2)+'\n')
 z.write(root/'docs/training-guide-092.md','README.md')
print(archive)
