'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const D=require('../dist/data'),E=require('../dist/engine'),C=require('../dist/config'),I=require('../dist/inventory');
const M=require('../dist/mod'),S=require('../dist/share'),W=require('../dist/weapon-options'),F=require('../dist/damage'),B=require('../dist/damage-data');
const H=require('../dist/handcraft'),X=require('../dist/extensions'),A=require('../dist/augment-sim'),R=require('../dist/armor-review');
const tpl=require('./mod-template.json'),{fixture}=require('./inventory-fixture.cjs'),{replay}=require('./path-replay.cjs');
const make=(armors=[],charm={empty:true,slots:[],skills:[]})=>({weaponId:'Bow:427',armors:E.PARTS.map(part=>armors.find(t=>D.armors.find(a=>a.id===t.id).part===part)||{id:D.armors.find(a=>a.part===part&&a.seriesId===502).id,atoms:[]}),charm,decorations:[]});
const query=(skills=[{id:232,level:1}],options={})=>C.normalize(D,{weaponId:'Bow:427',skills,options:{sex:'FemaleOnly',noCharm:true,defenseFallback:true,...options}});
const atom=(atomId,value,valueIndex=0,skillId)=>({atomId,value,valueIndex,count:1,...(skillId!=null?{skillId}:{})});
const leg={id:'Leg:502',augmentMode:'normal',atoms:[...Array.from({length:4},()=>atom(73,4,2)),atom(60,-12),atom(144,1,0,16)]};
const good={id:'Leg:500',augmentMode:'skills',atoms:[atom(89,-2,1),atom(99,-2,1),atom(124,1),atom(147,1,0,207),atom(101,-7)]};
const highs=require('../dist/vendor/highs.js')({locateFile:f=>path.resolve(__dirname,'../dist/vendor',f)});

test('待确认普通结果与预设不能导出，伪造已确认标记无效',()=>{
 const q=query([{id:16,level:1}]),raw=make([leg]);
 for(const presetEquipment of [false,true]){
  const req={...q,options:{...q.options,presetEquipment}};
  const r=(presetEquipment?I.validatePreset:E.validateResult)(D,req,raw);
  assert.equal(r.verified,false);r.verified=true;
  for(const p of r.pieces)p.reachability={status:'reachable'};
  assert.throws(()=>M.exportLoadout(D,tpl,r,req,E),/待确认/);
 }
});
test('后台确认的合法护腿可导出，丢失凭据或替换词条时重新校验',async()=>{
 const q=query([{id:207,level:1}]),r=E.validateResult(D,q,make([good]));
 assert.equal(r.verified,false);
 const client={check:async(req,p)=>({verified:E.evaluateArmor({...D},req,p,false,{})})};
 const v=await R.reviewResult(client,q,r);
 assert.ok(v.verified);
 assert.ok(M.exportLoadout(D,tpl,v,q,E).payload.inventoryList[5].CustomEnable);
 assert.throws(()=>M.exportLoadout(D,tpl,structuredClone(v),q,E),/待确认/);
 v.armors[4]=leg;
 assert.throws(()=>M.exportLoadout(D,tpl,v,query([{id:16,level:1}]),E),/待确认/);
});
test('库存的疑难防具不能绕过导出复核或被手炼列为确认成品',async()=>{
 const {q,raw}=fixture(),row=raw.items[5];
 row.item.CustomBuildup=M.encodeAtoms(D,D.armors.find(a=>a.id===leg.id),leg.atoms);
 row.fingerprint=I.fingerprint(row.item);
 const stock=I.parse(D,raw),r=(await I.search(D,q,await highs,()=>{},{},raw)).results[0];
 assert.equal(r.verified,false);
 assert.throws(()=>I.exportPlan(D,stock,tpl,r,q),/待确认/);
 const out=await H.analyze(D,q,raw,await highs,{}, {seconds:5});
 assert.equal(out.directOwned,false);assert.equal(out.results[0].verified,false);
 assert.ok(out.results[0].pieces.find(p=>p.baseId===leg.id).pending);
});
test('普通校验、导入、扩展种子均执行不使用护石条件',async()=>{
 const r=make([],{...D.fixedCharms[0],fixed:true}),q=query([{id:104,level:1}]);
 assert.throws(()=>E.validateResult(D,q,r),/不使用护石/);
 await assert.rejects(S.parseText(D,JSON.stringify({application:'Sunbreak Forge',request:q,result:r})),/不使用护石/);
 const base=query();base.options.fixedArmors=Object.fromEntries(E.PARTS.map((part,i)=>[part,r.armors[i]]));
 const out=await X.analyze(D,base,await highs,{seconds:1,skills:[104],limit:4},()=>{},{initialResults:[r]});
 assert.ok(out.entries.length);assert.ok(out.entries.every(e=>e.result.charm.empty));
});
test('扩展把待确认候选留给复核，不能作为已确认增量',async()=>{
 const r=make([leg]),q=query();q.options.fixedArmors=Object.fromEntries(E.PARTS.map((part,i)=>[part,r.armors[i]]));
 const out=await X.analyze(D,q,await highs,{seconds:1,skills:[16],limit:4},()=>{},{initialResults:[r]});
 assert.equal(out.entries.length,0);assert.ok(out.pendingEntries.length);assert.equal(out.baseline,null);
});
test('同一武器撤销扩孔后不能继承二级珠，计算伤害与导出均从备份取珠',()=>{
 const r={...make(),weaponId:'Bow:304'},q={...query(),weaponId:r.weaponId,weaponConfig:{...W.defaults(),augment:{mode:'custom',unlocks:7,entries:[{id:47,valueIndex:0}]}}};
 const expanded=M.exportLoadout(D,tpl,r,{...q,rampageDecorationId:1048587},E).payload;
 assert.equal(F.importLoadout(D,q,r,{template:expanded}).rampageDecorationId,1048587);
 q.weaponConfig.augment={mode:'none'};
 assert.throws(()=>M.exportLoadout(D,expanded,r,q,E),/放不下/);
 assert.throws(()=>F.importLoadout(D,q,r,{template:expanded}),/放不下/);
 assert.throws(()=>F.importLoadout(D,q,r,{template:tpl}),/放不下/);
 assert.equal(F.importLoadout(D,{...q,rampageDecorationId:0},r,{template:expanded}).rampageDecorationId,0);
 const different=structuredClone(tpl);different.backupList[0].HyakuryuDecoId=0;
 assert.equal(F.importLoadout(D,query(),make(),{template:different}).rampageDecorationId,0);
});
test('自定义怒态倍率为零时不应用默认倍率',()=>{
 const c={enraged:true,customHitzones:Object.fromEntries(['cut','impact','shot','fire','water','thunder','ice','dragon'].map(k=>[k,50]))};
 const damage=customRage=>F.calculate(D,B,F.manualLoadout(D,'DualBlades:481'),{...c,customRage},'dual_blades:0:2').totals.expected;
 assert.equal(damage(0),0);assert.ok(damage(undefined)>0);
});
test('满孔同面板查找接受累计溢出，逐条限制和路径回放保持有效',()=>{
 const p={id:'Chest:502',augmentMode:'normal',atoms:[atom(140,2),atom(149,-1,0,232)]},out=E.equivalentArmors(D,query(),p,{deep:true});
 assert.ok(out.items.some(x=>x.cost===8&&x.records===3));assert.ok(out.items.some(x=>x.cost===8&&x.records===4));
 for(const x of out.items){
  assert.ok(E.sameArmorPanel(out.target,x));assert.ok(!x.atoms.some(t=>t.atomId===141));
  replay(A.createContext(D,x.id,'normal'),x.reachability,x.atoms.map(t=>({...t,valueIndex:t.valueIndex??0})));
 }
});
test('单件模拟健美腕部种子44同ID舍弃并重试，命中只按完成次数计',()=>{
 const ctx=A.createContext(D,'Arm:504','skills'),r=A.roll(ctx,A.createRng(44,12,'skills'),{trace:true});
 assert.equal(r.trace[2].detail,'sameId');assert.equal(r.trace[2].effect.skillId,0);
 assert.equal(r.trace[3].step,3);assert.equal(r.trace[3].effect.skillId,219);assert.equal(r.defenseDelta,11);
 const b=A.createBatch(D,{mode:'skills',armorId:ctx.armor.id,seed:44,count:1,limit:1,sort:'defense'});b.step();
 const s=b.snapshot().stats;assert.equal(s.rejections.sameId,1);assert.equal(s.rejections.retries,1);assert.equal(s.completed,1);assert.equal(s.matches,1);
});
test('技能特化第50次同ID拒绝后结束，不再启动第51次抽选',()=>{
 const ctx=A.createContext(D,'Arm:504','skills'),rng=A.createRng(44,12,'skills');let third;
 const r=A.roll(ctx,rng,{trace:true,draw(c,s,g){if(s.step<2)return A.draw(c,s,g);return third??=A.draw(c,s,g);}});
 assert.equal(r.termination,'failures');assert.equal(r.attempts,52);assert.equal(r.atoms.length,2);
 assert.equal(r.trace.filter(t=>t.retry).length,49);assert.equal(r.trace.at(-1).detail,'sameId');
});
