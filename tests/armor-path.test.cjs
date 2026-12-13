'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const D=require('../dist/data.json'),S=require('../dist/augment-sim'),E=require('../dist/engine');
const {replay}=require('./path-replay.cjs');
const q={options:{defenseFallback:true,augment:true,deleteSkills:true}};
const row=(atomId,value,count=1,skillId)=>({atomId,value,count,skillId});
function prove(id,augmentMode,atoms){
 const r=E.evaluateArmor(D,q,{id,augmentMode,atoms});
 assert.equal(r.reachability.status,'reachable');
 replay(S.createContext(D,id,augmentMode),r.reachability,r.atoms.map(t=>({...t,valueIndex:t.valueIndex??0})));
 return r.reachability;
}
test('正常、稳定、两特化的见证逐步回放，保留记录与提前结束原因一致',()=>{
 for(const a of D.armors.filter(a=>a.pool)){
  for(const mode of a.pool===13?['normal','stable']:Object.keys(S.MODES)){
   const ctx=S.createContext(D,a.id,mode),r=S.roll(ctx,S.createRng(7,a.budget,mode));
   prove(a.id,mode,[...r.atoms].reverse().map(({fallback,...e})=>e));
  }
 }
});
test('常规炼化两个 +6 先耗尽预算，借临时记录再相消后才能继续',()=>{
 const proof=prove('Leg:502','normal',[row(74,6,2),row(59,-6),row(144,1,1,16)]);
 assert.equal(proof.layer,2);assert.equal(proof.termination,'budget');
 assert.ok(proof.path.length>4);
});
test('连续同 ID 拒绝可以在特化第三步结束，不能凭空接上普通防御',()=>{
 const id='Head:502',atoms=[row(149,-1,1,200),row(91,-7)];
 const proof=prove(id,'skills',atoms),last=proof.path.at(-1);
 assert.equal(last.repeat,50);assert.equal(last.skillId,200);assert.equal(last.reject,'skill');
 assert.throws(()=>E.evaluateArmor(D,q,{id,atoms:[...atoms,row(76,12)]}),{code:'AUGMENT_UNREACHABLE'});
});
test('插槽特化中 +2 的预算不足以相消 −25，同组常规结果仍可生成',()=>{
 const id='Leg:502',atoms=[row(140,2),row(89,-2)];
 assert.throws(()=>E.evaluateArmor(D,q,{id,atoms,augmentMode:'slots'}),{code:'AUGMENT_UNREACHABLE'});
 assert.deepEqual(E.evaluateArmor(D,q,{id,atoms}).compatibleModes,['normal']);
 prove(id,'normal',atoms);
 assert.equal(prove(id,'slots',[row(139,1)]).layer,2);
});
test('相消后的防御收尾允许继续抽取，无收尾标记也能找到可行路径',()=>{
 for(const [mode,seed,layer] of [['normal',7572,1],['slots',12792,2],['skills',1391,2],['skills',44,1]]){
  const id=seed===44?'Arm:504':'Leg:502',c=S.createContext(D,id,mode);
  const r=S.roll(c,S.createRng(seed,c.armor.budget,mode),{trace:true});
  if(seed===12792)assert.ok(r.trace.some(t=>t.effect?.fallback&&t.cancelled));
  const p=prove(id,mode,r.atoms.map(({fallback,...e})=>e));
  assert.equal(p.layer,layer);
 }
});
test('缺表和宽松规则单独标注，伪造结果中的证明字段不被信任',()=>{
 const piece={id:'Head:502',augmentMode:'normal',atoms:[row(76,12)],reachability:{status:'reachable',path:[]}};
 assert.equal(E.evaluateArmor({...D,augmentationLottery:null},q,piece).reachability.status,'unknown');
 assert.equal(E.evaluateArmor(D,{options:{...q.options,defenseFallback:false}},piece).reachability.status,'relaxed');
 const p=E.evaluateArmor(D,q,piece).reachability;
 assert.equal(p.path.length,1);assert.throws(()=>p.path.pop());assert.throws(()=>{p.path[0].cost=0;});
 assert.equal(prove(piece.id,'normal',piece.atoms).path[0].cost,10);
});
test('常规第二步失败计入连续50次，13号表的空技能也占一次',()=>{
 for(const id of ['Waist:374','Head:334']){
  const p=prove(id,'normal',[row(69,1)]);
  assert.equal(p.termination,'failures');
  assert.equal(p.path.reduce((n,e)=>n+(e.reject?e.repeat||1:0),0),50);
  if(id==='Head:334')assert.equal(p.path[1].reject,'empty');
 }
});
test('技能特化可借多组耐性和防御反复相消后补回超会心',()=>{
 for(const tail of [[row(94,1)],[row(94,2)],[row(104,1)],[row(104,2)]]){
  const p=prove('Leg:500','skills',[row(91,-7),row(147,1,1,1),row(89,-1),row(89,-2),...tail]);
  assert.equal(p.layer,2);assert.equal(p.termination,'budget');
  assert.ok(p.path.some(e=>e.skillId===6&&e.value===1));
 }
 prove('Leg:500','skills',[row(91,-7),row(146,1,1,210),row(69,1)]);
});
test('铬合金X腰甲可只保留孔位+2，冥渊缠铠不能用伏魔耗命临时退款',()=>{
 const p=prove('Waist:374','slots',[row(140,2)]);
 assert.ok(p.path.some((e,i)=>e.fallback&&i<p.path.length-1));
 assert.equal(p.termination,'failures');
 assert.throws(()=>E.evaluateArmor(D,q,{id:'Arm:405',augmentMode:'slots',atoms:[row(139,1)]}),{code:'AUGMENT_UNREACHABLE'});
});
test('五条结果要求存在真实的最后一步，不能保留已抵消的火耐性',()=>{
 const id='Waist:374',tail=[row(89,-1),row(94,1,2)];
 for(const [augmentMode,first] of [['slots',[row(140,2),row(61,-25)]],['skills',[row(91,-7),row(147,1,1,1)]]]){
  assert.throws(()=>E.evaluateArmor(D,q,{id,augmentMode,atoms:[...first,...tail]}),{code:'AUGMENT_UNREACHABLE'});
 }
});
test('两个不同费用的防御+6可以借耐性−3并分两次恢复',()=>{
 const p=prove('Head:430','normal',[row(59,-6),row(74,6),row(75,6)]);
 assert.equal(p.layer,2);
});
