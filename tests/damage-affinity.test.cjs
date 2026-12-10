'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const D=require('../dist/data.json'),K=require('../dist/damage-data.json'),F=require('../dist/damage.js'),W=require('../dist/weapon-options.js');
const go=(id='HeavyBowgun:458',skills={},context={},motion='ammo:heavy_bowgun:Normal1')=>F.calculate(D,K,F.manualLoadout(D,id,skills),context,motion);
const near=(a,b)=>assert(Math.abs(a-b)<1e-9,a+' != '+b);
test('14把双会心来自独立游戏数据表，普通负会心不误标为双会心',()=>{
 const evidence=require('../tools/damage-inputs/chaos-affinity.json');assert.equal(Object.keys(evidence.weapons).length,14);for(const [id,negative]of Object.entries(evidence.weapons))assert.equal(D.weapons.find(w=>w.id===id).negativeAffinity,negative);
 assert.equal(D.weapons.find(w=>w.id==='HeavyBowgun:458').negativeAffinity,-35);assert.equal(D.weapons.find(w=>w.id==='DualBlades:477').negativeAffinity,-25);assert.equal(D.weapons.find(w=>w.id==='GreatSword:424').negativeAffinity,undefined);
});
test('创世or终焉未克服35%负、15%正、50%普通；逐击取整后三分支期望54.85',()=>{
 const r=go(),row=r.rows[0];assert.deepEqual([row.normal,row.critical,row.negative],[58,72,43]);assert.deepEqual(row.criticalChances,{positive:.15,negative:.35,normal:.5});near(row.expected,54.85);
 const w=D.weapons.find(w=>w.id==='HeavyBowgun:458');for(const [roll,outcome]of [[0,'negative'],[34,'negative'],[35,'critical'],[49,'critical'],[50,'normal'],[99,'normal']])assert.equal(F.criticalOutcome(w,15,{},roll),outcome);
 for(let roll=0;roll<100;roll++)assert.equal(F.criticalOutcome(w,0,{},roll),'normal');assert.deepEqual(go(undefined,{}, {extraAffinity:-15}).rows[0].criticalChances,{positive:0,negative:0,normal:1});
 assert.deepEqual(go(undefined,{}, {extraAffinity:100}).rows[0].criticalChances,{positive:.65,negative:.35,normal:0});
});
test('克服转正再加普通15或狂龙症20/25/25，武器炼化会心只增加一次',()=>{
 for(const [level,affinity]of [[0,65],[1,70],[2,75],[3,75]]){const r=go(undefined,level?{205:level}:{},{frenzy:'overcome'});assert.equal(r.panel.affinity,affinity);near(r.rows[0].criticalChances.positive,affinity/100);assert.equal(r.rows[0].criticalChances.negative,0);}
 const l=F.manualLoadout(D,'HeavyBowgun:458'),w=D.weapons.find(w=>w.id===l.weaponId),row=W.catalog(D,w).find(r=>r.category===2&&r.level===1);l.weaponConfig.augment={mode:'custom',unlocks:7,entries:[{id:row.id,valueIndex:row.values[0].index}]};const r=F.calculate(D,K,l,{frenzy:'overcome'},'ammo:heavy_bowgun:Normal1');assert.equal(r.panel.affinity,70);assert.equal(r.chances.negative.max,0);
});
test('弱点特效与攻势逐击生效；固定伤害不参与正负判定，属性负会心不减',()=>{
 const weak=go(undefined,{7:3});assert.equal(weak.chances.positive.max,65);assert.equal(weak.chances.negative.max,35);
 const foray=go(undefined,{213:3},{foray:true});assert.equal(foray.panel.affinity,15);assert.equal(foray.rows[0].affinity,35);assert.equal(foray.chances.positive.max,35);
 const shell=go('GunLance:478',{}, {},'gun_lance:0:23');assert(shell.rows.every(r=>r.criticalChances.normal===1&&r.normal===r.negative&&r.normal===r.critical));
 const db=go('DualBlades:477',{10:3,6:3},{},'dual_blades:0:2');for(const row of db.rows){assert.equal(row.negative,F.hitRound(row.unroundedRaw*.75)+row.element);near(row.expected,row.normal*.55+row.negative*.25+row.critical*.2);assert(row.criticalElement>row.element);}
});
test('普通负会心按最终带符号会心率计算，技能抵消至0再转正不会残留固定负侧',()=>{
 const id='GreatSword:424',m='great_sword:0:0',base=go(id,{}, {},m);assert.equal(base.chances.negative.max,15);for(const r of base.rows)near(r.expected,r.normal*.85+r.negative*.15);
 const zero=go(id,{}, {extraAffinity:15},m);assert.equal(zero.chances.negative.max,0);assert.equal(zero.chances.positive.max,0);assert.equal(zero.totals.expected,zero.totals.normal);
 const positive=go(id,{}, {extraAffinity:25},m);assert.equal(positive.chances.negative.max,0);assert.equal(positive.chances.positive.max,10);for(const r of positive.rows)near(r.expected,r.normal*.9+r.critical*.1);
 const stronglyNegative=go(id,{7:3},{extraAffinity:-200},m);assert.equal(stronglyNegative.chances.negative.max,100);
 const overcome=go(id,{}, {frenzy:'overcome'},m);assert.equal(overcome.panel.affinity,0);assert.equal(overcome.chances.positive.max,0);
});
test('同一32位记录循环右移后取余100，正负判定共用r且边界为严格小于',()=>{
 assert.equal(F.attackRoll(0x12345678,0),96);assert.equal(F.attackRoll(0x80000000,1),24);assert.equal(F.attackRoll(0x80000000,33),24);assert.equal(F.attackRoll(0xffffffff,31),95);
 const w=D.weapons.find(w=>w.id==='HeavyBowgun:458');assert.equal(F.criticalOutcome(w,15,{},F.attackRoll(35,0)),'critical');assert.equal(F.criticalOutcome(w,15,{},F.attackRoll(34,0)),'negative');assert.equal(F.criticalOutcome(w,15,{},34,false),'normal');assert.equal(F.criticalOutcome(w,65,{frenzy:'overcome'},64),'critical');assert.equal(F.criticalOutcome(w,65,{frenzy:'overcome'},65),'normal');
});
