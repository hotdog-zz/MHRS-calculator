'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {buildPlans}=require('../tools/training-mod.cjs'),D=require('../dist/data.json'),K=require('../dist/damage-data.json'),M=require('../dist/mod.js'),F=require('../dist/damage.js'),W=require('../dist/weapon-options.js');
const plans=buildPlans();
test('五套测试文件直接使用完整Mod格式、独立组合栏位和合法双刀替换技',()=>{
 assert.equal(plans.length,5);for(const [i,p]of plans.entries()){
  assert.equal(p.directory,'reframework/data/EquipmentLoadouts/DualBlades/');assert.equal(p.filename,(220+i)+'_Training0'+(i+1)+'.json');assert(!p.payload.request);assert(!p.payload.result);assert.equal(p.payload.inventoryList.length,8);assert.equal(p.payload.backupList.length,8);
  const parsed=M.parse(D,p.payload);assert.equal(parsed.uiInfo.weaponType,'DualBlades');assert(parsed.inventoryList.every(item=>item.IdVal>0));assert.equal(parsed.inventoryList[7].IdVal,269484041);assert.deepEqual(parsed.inventoryList[7].TalismanSkillIdList,[33,58]);assert.deepEqual(parsed.inventoryList[7].TalismanSkillLvList,[1,2]);
  const switches=W.switchFromTemplate(D,'DualBlades:481',parsed);assert.equal(switches.red[1],21);assert.equal(switches.blue[1],21);assert.equal(switches.red[3],102);assert.equal(switches.blue[3],102);
  for(const item of parsed.inventoryList)assert.equal(item.CustomEnable,false);assert.deepEqual(parsed.inventoryList[0].CustomOpenIdArray,[]);assert.equal(parsed.backupList[0].HyakuryuDecoId,0);assert.equal(p.payload.weaponCustomization.explicitAugment,true);assert(p.result.pieces.every(piece=>D.armors.find(a=>a.id===piece.id).sex==='Both'));
 }
});
for(const p of plans)test('真实Mod文件回读及鬼香花链20攻击下的实测预期：'+p.id,()=>{
 const read=M.readLoadout(D,p.payload,require('../dist/engine.js')),levels=Object.fromEntries(read.skills.map(s=>[s.id,s.level]));
 const l=F.manualLoadout(D,'DualBlades:481',levels),r=F.calculate(D,K,l,p.conditions,'dual_blades:0:2');assert.deepEqual(r.rows.map(row=>row.expected),p.expectedHits);assert.equal(r.totals.expected,p.expectedTotal);assert.equal(levels[32],1);assert.equal(levels[57],2);assert.equal(r.panel.attack,p.id==='attack7'?371:330);assert.equal(r.panel.element,['dragon5','elementCritical100'].includes(p.id)?52:40);assert.equal(p.payload.inventoryList[6].IdVal,403701771);
});
test('直接导入包内只有五份游戏JSON及说明，不夹带Lua或网页方案',()=>{
 const archive=path.resolve(__dirname,'../dist/training-loadouts-092.zip');assert(fs.existsSync(archive));
 const report=JSON.parse(execFileSync('python3',['-c',"import zipfile,json,sys;z=zipfile.ZipFile(sys.argv[1]);print(json.dumps({'files':z.namelist(),'plans':[json.loads(z.read(n)) for n in z.namelist() if n.endswith('.json')]}))",archive],{encoding:'utf8'}));
 assert.equal(report.files.length,6);assert(report.files.every(f=>f==='README.md'||f.startsWith('reframework/data/EquipmentLoadouts/DualBlades/')));assert(report.plans.every(p=>p.inventoryList.length===8&&!p.request));assert(report.files.every(f=>!f.endsWith('.lua')));
});
