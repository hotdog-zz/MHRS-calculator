'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const E=require('../dist/engine'),D=require('../dist/data.json'),S=require('../dist/augment-sim'),M=require('../dist/mod'),{replay}=require('./path-replay.cjs');
const q={options:{defenseFallback:true,augment:true,deleteSkills:true}},id='Leg:502';
const atom=(atomId,value,count=1,valueIndex=0,skillId)=>({atomId,value,count,valueIndex,...(skillId!=null?{skillId}:{})});
const original={id,augmentMode:'normal',atoms:[atom(73,4,4,2),atom(60,-12),atom(144,1,1,0,16)]};
function verify(p,opts={}){
 const before=JSON.stringify(p),out=E.equivalentArmors(D,q,p,opts);
 assert.equal(JSON.stringify(p),before);assert(out.items.length);
 for(const v of out.items){
  assert(E.sameArmorPanel(out.target,v));
  if(v.records){
   assert.equal(v.reachability.status,'reachable');
   replay(S.createContext(D,p.id,v.reachability.mode),v.reachability,v.atoms.map(t=>({...t,valueIndex:t.valueIndex??0})));
  }
  assert(E.sameArmorPanel(out.target,E.evaluateArmor(D,q,{id:p.id,augmentMode:p.augmentMode,atoms:v.atoms})));
 }
 return out.items;
}
test('原初护腿 6 条改 2 条，两种不同费用均可回放且面板完全相同',()=>{
 const rows=verify(original);
 assert.deepEqual(rows.slice(0,2).map(v=>[v.records,v.cost,v.finalDefense,v.levels[16]]),[[2,6,129,1],[2,8,129,1]]);
 assert.deepEqual(rows[0].slots,[4,4]);
 assert.deepEqual(rows[0].finalResistances,{fire:-2,water:2,thunder:2,ice:-1,dragon:-5});
 assert.deepEqual(rows.slice(0,2).map(v=>M.encodeAtoms(D,v,v.atoms)[0].Id),[73,74]);
 assert.equal(E.evaluateArmor({...D},q,original).reachability.status,'unknown');
});
test('超预算、超过七条、相消和合法输入可重构，原始校验保持严格',()=>{
 for(const [ts,n]of [[[atom(74,4,3)],12],[[atom(69,1,4),atom(69,1,4)],8],[[atom(59,-6),atom(74,6,1,2)],0]]){
  const piece={id,atoms:ts};assert.throws(()=>E.evaluateArmor(D,q,piece));
  const [v]=verify(piece);assert.equal(v.finalDefense,125+n);
 }
 assert.equal(verify({id,atoms:[atom(74,6,2,2)]})[0].records,1);
 assert.equal(verify({id,atoms:[atom(89,-1,2)]})[0].finalResistances.fire,-4);
 const p={id,augmentMode:'stable',atoms:[atom(74,6,2,2)]};
 assert(verify(p).every(v=>v.reachability.mode==='stable'));
});
test('仅显式切换时允许用完全相同的词条改为常规炼化',()=>{
 const p={id:'Arm:405',augmentMode:'slots',atoms:[atom(139,1)]};
 assert.throws(()=>E.evaluateArmor(D,q,p),{code:'AUGMENT_UNREACHABLE'});
 assert.equal(E.equivalentArmors(D,q,p).items.length,0);
 const [v]=verify({...p,augmentMode:'auto'},{excludeMode:'slots'});
 assert.equal(v.changes,0);assert.equal(v.reachability.mode,'normal');
});
test('词条截断、超时、库存与固定炼化均不得伪造可达结果',()=>{
 assert(E.equivalentArmors(D,q,original,{maxMs:0}).limited);
 assert.equal(E.equivalentArmors(D,q,original,{maxChecks:0}).items.length,0);
 for(const extra of [{ownedOnly:true},{fixedArmors:{leg:original}},{augment:false},{augmentLimits:{leg:0}}])
  assert.equal(E.equivalentArmors(D,{options:{...q.options,...extra}},original).items.length,0);
 assert.throws(()=>E.armorPanel(D,{id,atoms:[atom(73,4,1,40)]}));
 const panel=E.armorPanel(D,original);
 for(const change of [{id:'Leg:500'},{slots:[4,3,1]},{finalDefense:128},{levels:{...panel.levels,16:0}},{finalResistances:{...panel.finalResistances,fire:-1,water:1}}])
  assert(!E.sameArmorPanel(panel,{...panel,...change}));
});
test('配装仅修复未固定的疑难防具，检查完整技能并保留原始输入',()=>{
 const request={weaponId:'Bow:427',skills:[{id:16,level:1}],options:{...q.options,noCharm:true}};
 const armors=E.PARTS.map(part=>part==='leg'?original:{id:D.armors.find(a=>a.part===part&&a.seriesId===502).id,atoms:[]});
 const r={weaponId:request.weaponId,armors,decorations:[],charm:{id:'none',empty:true,skills:[],slots:[]}};
 const src=E.validateResult(D,request,r);assert(!src.verified);
 const v=E.validateGenerated(D,request,r,Date.now()+2000);
 assert(v.verified);assert.equal(v.records,2);assert.equal(v.defense,src.defense);assert.deepEqual(src.totals,v.totals);assert.deepEqual(src.placement,v.placement);
 assert.equal(original.atoms[0].count,4);
 assert(!E.validateGenerated(D,{...request,options:{...request.options,fixedArmors:{leg:original}}},r,Date.now()+1000).verified);
 assert.throws(()=>E.validateGenerated(D,{...request,skills:[{id:16,level:5}]},r,Date.now()+1000),/目标技能未满足/);
});
