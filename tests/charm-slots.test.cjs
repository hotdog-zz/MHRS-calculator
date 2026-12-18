'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const data=require('../dist/data.json'),E=require('../dist/engine'),C=require('../dist/config');
const S=require('../dist/share'),M=require('../dist/mod'),template=require('./mod-template.json');
const app=fs.readFileSync(require.resolve('../dist/app.js'),'utf8');
const manual=new Function('data','ForgeEngine',app.slice(app.indexOf('function legalUserCharm('),app.indexOf('function renderCharmSkillOptions('))+';return legalUserCharm;')(data,E);
const skills=[{skill_id:229,level:3},{skill_id:45,level:1}];
const vigor=slots=>({method:'vigor',skills,slots});
test('手填龙气转换3、炮弹装填1、410，保留两个有效孔，重开后可再保存',()=>{
 const c=manual(skills,[4,1,0]);
 assert.equal(c.method,'vigor');assert.deepEqual(c.slots,[4,1]);
 assert.deepEqual(manual(c.skills,[...c.slots,0]),c);
 assert.deepEqual(manual(skills,[4,1,1]).slots,[4,1,1]);
 assert.throws(()=>manual(skills,[4,2,0]),/合法/);
});
test('霸气与圆环接受所有合法孔位的紧凑及补零写法，拒绝非法结构和技能等级',()=>{
 const pair=[{skill_id:0,level:3},{skill_id:7,level:1}];
 for(const method of ['vigor','cyclus'])for(const row of data.melding.quriousSlots.filter(x=>x.weight>0)){
  const a={method,skills:pair,slots:row.slots},b={...a,slots:a.slots.filter(Boolean)};
  E.validateCharm(data,a);E.validateCharm(data,b);
  assert.equal(E.charmSignature(a),E.charmSignature(b));
  assert.deepEqual(manual(skills,row.slots).slots,b.slots);
 }
 for(const slots of [[4,2],[4,0,1],[1,4],[4,1,0,0],[4,1,null],[4,'1'],[],[5],[-1]])
  assert.throws(()=>E.validateCharm(data,vigor(slots)),/孔位/);
 assert.throws(()=>E.validateCharm(data,{...vigor([4,1]),skills:[skills[0],{skill_id:45,level:2}]}),/等级/);
});
test('410 固定护石兼容旧条件和方案码，插珠与 Mod 导出忽略占位零',async()=>{
 for(const slots of [[4,1,0],[4,1]]){
  const q=C.normalize(data,{weaponId:'Bow:427',skills:[{id:229,level:3}],options:{fixedCharm:vigor(slots)}});
  E.validateRequest(data,q);
  const r={weaponId:q.weaponId,armors:['Head','Chest','Arm','Waist','Leg'].map(part=>({id:part+':502',atoms:[]})),charm:q.options.fixedCharm,decorations:[]};
  const encoded=await S.encode(data,q,r),decoded=await S.decode(data,encoded.token);
  assert.deepEqual(decoded.result.placement.filter(p=>p.owner==='charm').map(p=>p.level),[4,1]);
  assert.deepEqual(decoded.result.charm.slots,slots);
  assert.equal((await S.encode(data,decoded.request,decoded.result)).token,encoded.token);
  const out=M.exportLoadout(data,template,decoded.result,decoded.request,E).payload;
  assert.deepEqual(out.inventoryList[7].TalismanDecoSlotNumList,[0,1,0,0,1]);
  E.validateResult(data,q,{...r,charm:vigor([4,1])});
 }
});
test('库存和手炼能将带零的固定条件匹配到同一枚实际护石',()=>{
 const I=require('../dist/inventory'),H=require('../dist/handcraft');
 const {raw,q}=require('./inventory-fixture.cjs').fixture(),row=raw.items[7];
 Object.assign(row.item,{TalismanSkillIdList:skills.map(s=>M.skillToGame(s.skill_id)),TalismanSkillLvList:[3,1],TalismanDecoSlotNumList:[0,1,0,0,1]});
 row.fingerprint=I.fingerprint(row.item);
 const stock=I.parse(data,raw);
 q.options.fixedCharm=vigor([4,1,0]);
 assert.deepEqual(I.prepare(data,stock,q).charms.map(c=>c.slots),[[4,1]]);
 assert.equal(H.prepare(data,q,stock,{source:'inventory'}).charms[0].guideOwned,true);
 q.options.fixedCharm=vigor([4,1,1]);
 assert.throws(()=>I.prepare(data,stock,q),/没有符合条件的护石/);
});
