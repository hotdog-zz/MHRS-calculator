'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const D=require('../dist/data.json'),S=require('../dist/augment-sim'),E=require('../dist/engine'),I=require('../dist/inventory'),M=require('../dist/mod'),Share=require('../dist/share'),C=require('../dist/config');
const {fixture}=require('./inventory-fixture.cjs');
const q={weaponId:'Bow:427',skills:[{id:6,level:1}],options:{sex:'FemaleOnly',noCharm:true,defenseFallback:true,augment:true,deleteSkills:true,limit:1,seconds:4}};
function roll(id,mode,seed){const c=S.createContext(D,id,mode);return S.roll(c,S.createRng(seed,c.armor.budget,mode),{trace:true});}
const result=piece=>({weaponId:q.weaponId,armors:E.PARTS.map(part=>part===D.armors.find(a=>a.id===piece.id).part?piece:{id:D.armors.find(a=>a.part===part&&a.seriesId===502).id,atoms:[]}),charm:{id:'none',empty:true,skills:[],slots:[]},decorations:[]});
const atom=(atomId,value,count=1,skillId)=>({atomId,value,count,...(skillId!=null?{skillId}:{})});
test('7572 原初护腿，允许防御先正后负，手填、固定、整套与隐式收尾一致',()=>{
 const id='Leg:502',r=roll(id,'normal',7572);
 assert.equal(r.defenseDelta,16);assert.equal(r.cost,3);
 for(const atoms of [r.atoms,r.atoms.map(({fallback,...a})=>a)]){
  const piece={id,atoms};assert.equal(E.evaluateArmor(D,q,piece).fallback.effect.value,10);
  E.validateRequest(D,{...q,options:{...q.options,fixedArmors:{leg:piece}}});assert.ok(E.validateResult(D,q,result(piece)).verified);
 }
});
test('44 健美腕部同 ID 拒绝，第三步保持，连续拒绝50次时仅留两条',()=>{
 const id='Arm:504',r=roll(id,'skills',44);assert.equal(r.defenseDelta,11);
 assert.deepEqual(r.trace.slice(2,4).map(t=>[t.effect.skillId,t.accepted]),[[0,false],[219,true]]);
 const c=S.createContext(D,id,'skills'),rng=S.createRng(44,12,'skills');let picks=0;
 const stalled=S.roll(c,rng,{trace:true,draw(ctx,state,rng){
  if(state.step<2)return S.draw(ctx,state,rng);
  assert.equal(state.step,2);return S.draw(ctx,state,{int:n=>picks++%2===0?n-1:0});
 }});
 assert.equal(stalled.termination,'failures');assert.equal(stalled.trace.length,52);assert.equal(stalled.atoms.length,2);
 assert.deepEqual(E.evaluateArmor(D,q,{id,atoms:stalled.atoms}).compatibleModes,['skills']);
});
test('1071 原初铠甲单条+3被拒绝，插槽特化与技能特化允许已经相消的固定记录',()=>{
 const r=roll('Chest:502','normal',1071);assert.equal(r.trace[2].reason,'slot');assert.equal(r.trace[2].accepted,false);
 for(const [mode,seed,missing] of [['slots',12792,61],['skills',1391,149]]){
  const id='Leg:502',v=roll(id,mode,seed);assert.ok(!v.atoms.some(t=>t.atomId===missing));
  assert.ok(E.evaluateArmor(D,q,{id,atoms:v.atoms,augmentMode:mode}).compatibleModes.includes(mode));
 }
});
test('四种方式经过固定搜索、条件、分享、预设与Mod导出，保留指定方式',async()=>{
 const highs=await require('../dist/vendor/highs.js')({locateFile:f=>require('path').resolve(__dirname,'../dist/vendor',f)});
 for(const [augmentMode,seed] of [['slots',1],['skills',1391],['normal',7572],['stable',1]]){
  const id='Leg:502',piece={id,augmentMode,atoms:roll(id,augmentMode,seed).atoms},r=result(piece);
  const request=C.normalize(D,{...q,options:{...q.options,fixedArmors:Object.fromEntries(r.armors.map((a,i)=>[E.PARTS[i],a]))}});
  E.validateRequest(D,request);const found=await E.search(D,request,highs);assert.equal(found.status,'feasible');
  const shared=await Share.encode(D,request,found.results[0]),decoded=await Share.decode(D,shared.token);
  assert.equal(decoded.request.options.fixedArmors.leg.augmentMode,augmentMode);
  assert.ok(I.validatePreset(D,request,r).verified);
  const out=M.exportLoadout(D,require('./mod-template.json'),decoded.result,decoded.request,E);
  assert.equal(out.payload.inventoryList[5].CustomBuildup.filter(t=>t.Id).length,piece.atoms.length);
 }
});
test('拒绝特化混用、错误模式和稳定型负词条',()=>{
 const id='Leg:502',reject=(augmentMode,atoms)=>assert.throws(()=>E.evaluateArmor(D,q,{id,atoms,augmentMode}));
 reject('skills',[atom(69,1)]);reject('slots',[atom(61,-25)]);reject('auto',[atom(91,-7),atom(61,-25),atom(139,1)]);
 reject('stable',[atom(69,1),atom(89,-1)]);reject('normal',[atom(91,-7)]);
 for(const augmentMode of ['skills','slots'])assert.throws(()=>E.evaluateArmor(D,q,{id:'Head:334',augmentMode,atoms:[atom(69,1)]}),/不支持/);
});
test('库存隔离非法记录，预设、方案分享与Mod导出均拒绝同样的异常',async()=>{
 const preset={...q,options:{...q.options,presetEquipment:true,defenseFallback:false}};
 for(const [i,atoms] of [[1,[atom(144,1,1,0)]],[1,[atom(148,1,1,0)]],[1,[atom(61,-25)]],[1,[atom(91,-7,2)]],[1,[atom(69,1,6)]],[1,[atom(89,-2,7)]],[1,[atom(89,-1),atom(94,1)]],[2,[atom(141,3),atom(149,-1,1,219)]]]){
  const id=i===1?'Head:502':'Chest:502',piece={id,atoms},r=result(piece),{raw}=fixture(),row=raw.items[i];
  Object.assign(row.item,{IdVal:M.equipmentToGame(id),CustomEnable:true,CustomBuildup:M.encodeAtoms(D,D.armors.find(a=>a.id===id),atoms)});
  row.fingerprint=I.fingerprint(row.item);
  const stock=I.parse(D,raw);assert.equal(stock.errors.length,1);assert.equal(stock.byKey.get('equipment:'+i).usable,false);
  assert.throws(()=>E.evaluateArmor(D,q,piece));assert.throws(()=>I.validatePreset(D,preset,r));
  await assert.rejects(()=>Share.parseText(D,JSON.stringify({application:'Sunbreak Forge',request:preset,result:r})));
  assert.throws(()=>M.exportLoadout(D,require('./mod-template.json'),r,preset,E));
 }
});
