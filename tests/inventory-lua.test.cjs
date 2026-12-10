const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const I=require('../dist/inventory.js'),data=require('../dist/data.json'),template=require('./mod-template.json'),{fixture}=require('./inventory-fixture.cjs');
const lua=process.env.FORGE_LUA;
function literal(v){if(v===null||v===undefined)return 'nil';if(Array.isArray(v))return '{'+v.map(literal).join(',')+'}';if(typeof v==='object')return '{'+Object.entries(v).map(([k,x])=>'['+literal(k)+']='+literal(x)).join(',')+'}';return JSON.stringify(v);}
function verifyLua(makeCase){
 const {stock,q,modTemplate=template}=makeCase();const E=require('../dist/engine.js');const pieces=stock.entries.filter(e=>e.kind==='armor'),r=I.validateResult(data,stock,q,{weaponId:q.weaponId,owned:{version:1,inventoryId:stock.id,weapon:I.reference(stock.byKey.get(q.ownedWeaponKey)),armors:Object.fromEntries(pieces.map(e=>[e.base.part,I.reference(e)])),charm:I.reference(stock.byKey.get('equipment:7'))},decorations:[]});const plan=I.exportPlan(data,stock,modTemplate,r,q,{name:'库存模拟'}).payload;
 const source=fs.readFileSync(path.resolve(__dirname,'../dist/EquipmentLoadoutsManager.lua'),'utf8'),staticData=JSON.parse(source.match(/local OWNED_STATIC = json.load_string\(\[\[([\s\S]*?)\]\]\)/)[1]);
 const temp=fs.mkdtempSync(path.join(__dirname,'.lua-inventory-'));try{
 const script=`local RAW=${literal(stock.raw)}\nlocal STATIC=${literal(staticData)}\nlocal ORIGINAL=${literal(plan)}\nlocal SOURCE=${literal(path.resolve(__dirname,'../dist/EquipmentLoadoutsManager.lua'))}\n`+fs.readFileSync(path.resolve(__dirname,'inventory-game-mock.lua'),'utf8');
 fs.writeFileSync(path.join(temp,'test.lua'),script);const out=spawnSync(lua,[path.join(temp,'test.lua')],{encoding:'utf8',timeout:30000});assert.equal(out.status,0,out.stdout+'\n'+out.stderr);assert.match(out.stdout,/OWNED_LUA_OK/);
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
}

test('真实 Lua 运行时模拟：只读导出、已有绑定与拒绝路径不写装备箱',{skip:!lua},()=>verifyLua(fixture));
test('真实 Lua 运行时模拟：已有孔位溢出仍能绑定444装备，不改写原炼化',{skip:!lua},()=>verifyLua(()=>{
 const f=fixture(),M=require('../dist/mod.js'),raw=structuredClone(f.raw),row=raw.items.find(r=>r.item.IdType===2);
 row.item.IdVal=M.equipmentToGame('Head:502');row.item.CustomEnable=true;row.item.CustomBuildup=[...Array.from({length:3},()=>({Id:149,SkillId:112,ValueIndex:0})),...Array.from({length:2},()=>({Id:141,SkillId:0,ValueIndex:0})),{Id:73,SkillId:0,ValueIndex:2},{Id:69,SkillId:0,ValueIndex:0}];row.fingerprint=I.fingerprint(row.item);
 const stock=I.parse(data,raw),other=stock.entries.find(e=>e.kind==='armor'&&e.base.part!=='head'&&e.skills.length),q={...f.q,skills:[{id:other.skills[0].skill_id,level:1}]};
 assert.equal(stock.byKey.get('equipment:'+row.index).usable,true);return {stock,q};
}));

function weaponCase(type,bowgun){
 const f=fixture(),M=require('../dist/mod.js'),W=require('../dist/weapon-options.js'),raw=structuredClone(f.raw),w=data.weapons.find(w=>w.type===type&&w.rarity===10),item=raw.items[0].item;
 Object.assign(item,{IdVal:M.equipmentToGame(w.id),CustomEnable:false,HyakuryuDecoId:0,PairInsectInventoryIndex:type==='insect_glaive'?8:-1});
 const weaponConfig={...W.defaults(),...(bowgun===undefined?{}:{bowgun})};
 if(type==='insect_glaive'){
  for(const [index,k]of [[8,data.kinsects[0]],[9,data.kinsects.at(-1)]]){const item=M.cleanItem({IdType:1,IdVal:k.id,InventoryIndex:index});raw.items.push({box:'equipment',index,item,fingerprint:I.fingerprint(item),referencedBy:[]});}
  Object.assign(weaponConfig,{insectId:data.kinsects.at(-1).id,insectKey:'equipment:9'});
 }
 raw.items[0].fingerprint=I.fingerprint(item);const stock=I.parse(data,raw),q={...f.q,weaponId:w.id,rampageDecorationId:0,weaponConfig};
 const modTemplate=structuredClone(template);modTemplate.inventoryList[0].IdVal=item.IdVal;modTemplate.backupList[0].IdVal=item.IdVal;
 return {stock,q,modTemplate};
}
test('真实 Lua：轻弩枪管写入组合备份，装备箱保持只读',{skip:!lua},()=>verifyLua(()=>weaponCase('light_bowgun',2)));
test('真实 Lua：重弩强力枪管使用4号零件，拒绝轻弩代码',{skip:!lua},()=>verifyLua(()=>weaponCase('heavy_bowgun',4)));
test('真实 Lua：操虫棍选择另一只已有猎虫，保留武器实际配对',{skip:!lua},()=>verifyLua(()=>weaponCase('insect_glaive')));

test('真实 Lua：复用武器精确覆盖解锁阶段并清空旧解锁尾部',{skip:!lua},()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../dist/EquipmentLoadoutsManager.lua'),'utf8');
 const arrays=source.slice(source.indexOf('local function tableToArray('),source.indexOf('-- 保存怪异强化数组'));
 const loader=source.slice(source.indexOf('local function loadEquipmentInventoryData('),source.indexOf('-- 在装备箱中创建或复用空位'));
 const script=arrays+'\nlocal function loadCustomBuildup() end\n'+loader+`\nlocal open={49,50,51,52,53,54,55,1,28}\nlocal fields={_CustomOpenIdArray={call=function(_,method,i,v) if method=="get_Length" then return #open end assert(method=="Set");open[i+1]=v end}}\nlocal item={get_field=function(_,k)return fields[k]end,set_field=function(_,k,v)fields[k]=v end}\nloadEquipmentInventoryData(item,{IdType=1,IdVal=148898219,CustomEnable=true,CustomOpenIdArray={49,50}})\nassert(open[1]==49 and open[2]==50);for i=3,#open do assert(open[i]==0,"stale unlock tail") end\nloadEquipmentInventoryData(item,{IdType=1,IdVal=148898219,CustomEnable=false,CustomCount=0,CustomOpenIdArray={}})\nfor _,v in ipairs(open) do assert(v==0,"none must clear every unlock") end\nassert(fields._CustomEnable==false and fields._CustomCount==0)\nprint("EXACT_UNLOCKS_OK")\n`;
 const temp=fs.mkdtempSync(path.join(__dirname,'.lua-unlocks-'));try{const file=path.join(temp,'test.lua');fs.writeFileSync(file,script);const out=spawnSync(lua,[file],{encoding:'utf8',timeout:10000});assert.equal(out.status,0,out.stdout+'\n'+out.stderr);assert.match(out.stdout,/EXACT_UNLOCKS_OK/);}finally{fs.rmSync(temp,{recursive:true,force:true});}
});

test('真实 Lua：独立朱苍替换技写入组合，非法武器／槽位在写入前拒绝',{skip:!lua},()=>verifyLua(()=>{const f=weaponCase('light_bowgun',2),W=require('../dist/weapon-options.js');f.q.weaponConfig.switchSkills=W.initialSwitchSkills(data,f.q.weaponId);f.q.weaponConfig.switchSkills.blue=W.switchGroups(data,f.q.weaponId).map(g=>g.at(-1).id);return f;}));

test('真实 Lua：生成的14类武器替换技分组与网页完整一致',{skip:!lua},()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../dist/EquipmentLoadoutsManager.lua'),'utf8'),part=source.slice(source.indexOf('local function copyNumbers('),source.indexOf('local function applyOwnedPlan('));
 const script='local function requireInteger(v,label,lo,hi) assert(type(v)=="number" and v%1==0 and v>=lo and v<=hi,label);return v end\n'+part+'\n'+`for weapon,groups in pairs(SWITCH_SKILL_GROUPS) do local p={switchSkillsVersion=1,mySetInfo={ActionIdListMR_Red={},ActionIdListMR_Blue={}}};for i,g in ipairs(groups) do p.mySetInfo.ActionIdListMR_Red[i]=g[1];p.mySetInfo.ActionIdListMR_Blue[i]=g[#g] end;validateSwitchSkills(p,weapon);for i,g in ipairs(groups) do for _,id in ipairs(g) do p.mySetInfo.ActionIdListMR_Red[i]=id;validateSwitchSkills(p,weapon) end end;p.mySetInfo.ActionIdListMR_Red[1]=0;assert(not pcall(validateSwitchSkills,p,weapon)) end;print("ALL_SWITCH_GROUPS_OK")\n`;
 const temp=fs.mkdtempSync(path.join(__dirname,'.lua-switches-'));try{const file=path.join(temp,'test.lua');fs.writeFileSync(file,script);const out=spawnSync(lua,[file],{encoding:'utf8',timeout:10000});assert.equal(out.status,0,out.stdout+'\n'+out.stderr);assert.match(out.stdout,/ALL_SWITCH_GROUPS_OK/);}finally{fs.rmSync(temp,{recursive:true,force:true});}
});
