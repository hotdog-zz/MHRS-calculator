'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const D=require('../dist/data.json'),K=require('../dist/damage-data.json'),F=require('../dist/damage.js'),W=require('../dist/weapon-options.js'),B=require('../dist/damage-compare.js');
function loadout(type,red=[],blue=red,skills={}){
 const id=D.weapons.find(w=>w.rarity===10&&w.id.startsWith(type+':')).id,l=F.manualLoadout(D,id,skills),setup=W.initialSwitchSkills(D,id);
 for(const [book,ids]of [['red',red],['blue',blue]])for(const id of ids){const index=W.switchGroups(D,l.weaponId).findIndex(g=>g.some(s=>s.id===id));setup[book][index]=id;}
 l.weaponConfig.switchSkills=setup;return l;
}
const add=(model,l,c={},selection)=>model.add({loadout:l,context:{...F.defaults(),...c},selection:selection||{id:l.weaponId.startsWith('LightBowgun:')?'ammo:light_bowgun:Normal1':K.motions.find(m=>m.weaponType===D.weapons.find(w=>w.id===l.weaponId).type&&!m.unsupported&&!m.requiresRule&&!m.flags?.wirebug&&!m.state)?.id}});
test('轻弩仅复制可用状态，当前书检查装填和射击，限时扇旋允许另一书，异类不串增益',()=>{
 const m=B.create({data:D,catalog:K});m.setSync(false);
 const a=add(m,loadout('LightBowgun',[68,141,72]),{weaponBuff:true,elementReload:true,criticalFirepower:true});
 const b=add(m,loadout('LightBowgun',[68,141,71],[72]));
 const c=add(m,loadout('LightBowgun',[67,140,71]));
 const d=add(m,loadout('GreatSword',[],[88]),{weaponBuff:true});
 const before=m.get(a),report=m.syncConditions(a);
 for(const key of ['weaponBuff','elementReload','criticalFirepower'])assert.equal(m.context(b)[key],true);
 for(const key of ['weaponBuff','elementReload','criticalFirepower'])assert.equal(m.context(c)[key],false);
 assert.equal(m.context(d).weaponBuff,true);assert.match(m.get(c).conditionSyncNote,/当前朱之书未装备属性强化装填/);assert.match(m.get(c).conditionSyncNote,/两本书均未装备扇旋移动/);assert(report.skipped.some(x=>x.id===d&&x.key==='weaponType'));assert.deepEqual(m.get(a),before);
 const r=m.evaluate(c);assert.equal(r.error,null);assert.equal(r.result.panel.attack,F.panels(D,K,m.get(c).loadout,F.defaults()).attack);
});
test('未指定替换技时跳过依赖它的发动状态，仍能同步关闭状态和无依赖状态',()=>{
 const m=B.create({data:D,catalog:K});m.setSync(false);
 const a=add(m,F.manualLoadout(D,'LightBowgun:334'),{weaponBuff:true,elementReload:true,criticalFirepower:true});
 const b=add(m,loadout('LightBowgun',[68,141,72]),{weaponBuff:false});m.syncConditions(a);
 assert.equal(m.context(b).weaponBuff,false);assert.equal(m.context(b).elementReload,false);assert.match(m.get(b).conditionSyncNote,/替换技未指定/);
 m.update(a,{context:{...m.context(a),weaponBuff:false,elementReload:false,criticalFirepower:false}});m.update(b,{context:{...m.context(b),weaponBuff:true,elementReload:true,criticalFirepower:true}});m.syncConditions(a);
 for(const key of ['weaponBuff','elementReload','criticalFirepower'])assert.equal(m.context(b)[key],false);
});
test('太刀气刃、操虫棍精华、盾斧红盾瓶数、斩斧模式可以复制，其他类型原样保留',()=>{
 for(const [type,states]of [['LongSword',{gauge:3}],['InsectGlaive',{extract:3}],['ChargeAxe',{chargedShield:true,phialCount:6}],['SlashAxe',{saMode:'sword'}]]){
  const m=B.create({data:D,catalog:K});m.setSync(false);const a=add(m,loadout(type),states),b=add(m,loadout(type)),other=add(m,loadout('LightBowgun'),{chargeShot:2});m.syncConditions(a);
  for(const [key,v]of Object.entries(states))assert.equal(m.context(b)[key],v,type+' '+key);
  assert.equal(m.context(other).chargeShot,0);assert.match(m.get(other).conditionSyncNote,/武器类型不同/);
 }
});
test('弓的两种限时增益可分别来自两本书，刃鳞需技能，强击瓶需武器支持',()=>{
 const m=B.create({data:D,catalog:K});m.setSync(false);const a=add(m,loadout('Bow',[153],[154],{216:1}),{weaponBuff:true,bowBoltBoost:true,bowDodge:true,coating:'power'});
 const noBottle=D.weapons.find(w=>w.rarity===10&&w.type==='bow'&&!K.weaponExtras[w.id]?.bow_bottle_equip_flag_list?.[1]);assert(noBottle);
 const b=add(m,{...loadout('Bow',[153],[154]),weaponId:noBottle.id},{coating:'close'});m.syncConditions(a);
 assert.equal(m.context(b).weaponBuff,true);assert.equal(m.context(b).bowBoltBoost,true);assert.equal(m.context(b).bowDodge,false);assert.equal(m.context(b).coating,'close');assert.match(m.get(b).conditionSyncNote,/未持有对应技能/);assert.match(m.get(b).conditionSyncNote,/不支持强击瓶/);
 const active=F.activeConditions(m.get(b).loadout,{...m.context(b),bowDodge:true});assert.equal(active.bowDodge,false);
});
test('重弩蹲伏替换技不接受蓄力状态，自动招式同步也不能越过双刀鬼人替换技',()=>{
 const m=B.create({data:D,catalog:K});m.setSync(false);const a=add(m,loadout('HeavyBowgun',[145]),{chargeShot:3},{id:'ammo:heavy_bowgun:Normal1'}),b=add(m,loadout('HeavyBowgun',[146]),{},{id:'ammo:heavy_bowgun:Normal1'});m.syncConditions(a);assert.equal(m.context(b).chargeShot,0);assert.match(m.get(b).conditionSyncNote,/未装备蓄力射击/);
 const n=B.create({data:D,catalog:K}),normal=K.motions.find(x=>x.weaponType==='dual_blades'&&x.state===''&&!x.unsupported&&!x.requiresRule),demon=K.motions.find(x=>x.weaponType==='dual_blades'&&x.state==='鬼人化'&&!x.unsupported&&!x.requiresRule&&!x.flags?.wirebug);
 const x=add(n,loadout('DualBlades',[21]),{},{id:normal.id}),y=add(n,loadout('DualBlades',[22]),{},{id:normal.id});n.update(x,{context:{...n.context(x),demonMode:'demon'},selection:{id:demon.id}});
 assert.equal(n.context(y).demonMode,'normal');assert.equal(n.get(y).selection[0].id,normal.id);assert.match(n.get(y).syncNote,/替换技不支持/);n.syncConditions(x);assert.equal(n.context(y).demonMode,'normal');assert.match(n.get(y).conditionSyncNote,/未装备鬼人化/);
});
test('复制的书不兼容目标连段时保留原书，再按保留的书检查武器状态',()=>{
 const m=B.create({data:D,catalog:K});m.setSync(false);
 const motion=K.motions.find(x=>x.weaponType==='dual_blades'&&x.state==='鬼人化【兽】'&&x.name.includes('螺旋斩'));
 const a=add(m,loadout('DualBlades',[21,23],[22,102]),{scroll:'blue',demonMode:'feral'},{id:motion.id});
 const b=add(m,loadout('DualBlades',[22,102],[21,23]),{scroll:'red',demonMode:'feral'},{id:motion.id});m.syncConditions(a);
 assert.equal(m.context(b).scroll,'red');assert.equal(m.context(b).demonMode,'feral');assert.equal(m.evaluate(b).error,null);assert.match(m.get(b).conditionSyncNote,/保留原朱／苍之书/);
});
test('已知不适用的历史武器标记不进入计算，仍保留原始偏好；替换技ID均对应游戏数据',()=>{
 const l=loadout('LightBowgun',[67,140,71]),raw={weaponBuff:true,elementReload:true,criticalFirepower:true};
 const r=F.calculate(D,K,l,raw,'ammo:light_bowgun:Normal1'),base=F.calculate(D,K,l,{},'ammo:light_bowgun:Normal1');assert.equal(r.totals.expected,base.totals.expected);for(const key of Object.keys(raw))assert.equal(r.context[key],false);assert.deepEqual(raw,{weaponBuff:true,elementReload:true,criticalFirepower:true});
 for(const [type,ids]of [['GreatSword',[88]],['LightBowgun',[68,141,72]],['Bow',[153,154]],['Lance',[37]],['GunLance',[121]],['DualBlades',[21,22]],['HeavyBowgun',[145]]]){const l=loadout(type);for(const id of ids)assert(W.switchGroups(D,l.weaponId).flat().some(s=>s.id===id));}
});
test('复制关闭红盾不能使目标的超解连段失效，不兼容时保留整组武器状态',()=>{
 const m=B.create({data:D,catalog:K});m.setSync(false);const a=add(m,loadout('ChargeAxe'),{chargedShield:false,phialCount:2}),b=add(m,loadout('ChargeAxe'),{chargedShield:true,phialCount:5},{id:'charge_axe:0:41'});assert.equal(m.evaluate(b).error,null);m.syncConditions(a);assert.equal(m.context(b).chargedShield,true);assert.equal(m.context(b).phialCount,5);assert.equal(m.evaluate(b).error,null);assert.match(m.get(b).conditionSyncNote,/保留原武器状态.*需要盾牌强化/);
});
