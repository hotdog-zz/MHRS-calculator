const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {fixture}=require('./inventory-fixture.cjs'),template=require('./mod-template.json');
function literal(v){
 if(v==null)return 'nil';
 if(Array.isArray(v))return '{'+v.map(literal).join(',')+'}';
 if(typeof v==='object')return '{'+Object.entries(v).map(([k,x])=>'['+literal(k)+']='+literal(x)).join(',')+'}';
 return JSON.stringify(v);
}
test('普通导入在确认时复核穿戴与跨组合引用，保留时只用空箱位',{skip:!process.env.FORGE_LUA},()=>{
 const source=path.resolve(__dirname,'../dist/EquipmentLoadoutsManager.lua');
 const read=name=>fs.readFileSync(path.resolve(__dirname,name),'utf8');
 const table=JSON.parse(read(source).match(/local OWNED_STATIC = json.load_string\(\[\[([\s\S]*?)\]\]\)/)[1]);
 const harness=read('inventory-game-mock.lua').split('local beforeReads=singletonReads')[0];
 const dir=fs.mkdtempSync(path.join(__dirname,'.ordinary-import-'));
 try{
  const file=path.join(dir,'test.lua');
  fs.writeFileSync(file,[
    'local RAW='+literal(fixture().raw),'local STATIC='+literal(table),'local SOURCE='+literal(source),
    'local ORDINARY='+literal(template),
    'local MOCK_INDEX={{relativePath="EquipmentLoadouts/Bow/1_x.json",weaponTypeChinese="弓",weaponName="弓",displayName="测试"}}',
    harness,read('ordinary-import-mock.lua')].join('\n'));
  const r=spawnSync(process.env.FORGE_LUA,[file],{encoding:'utf8',timeout:30000});
  assert.equal(r.status,0,r.stdout+'\n'+r.stderr);
  assert.match(r.stdout,/ORDINARY_IMPORT_OK/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
