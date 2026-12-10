'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const D=require('../dist/data.json'),K=require('../dist/damage-data.json'),F=require('../dist/damage.js'),E=require('../dist/engine.js'),S=require('../dist/share.js');
const training=require('./damage-training-cases.json');
test('用户首套实测人物攻击330与52／61跳字对应鬼香花链20攻击',()=>{
 const t=training[0].loadoutPlan,l=F.importLoadout(D,t.request,t.result),r=F.calculate(D,K,l,{spiritbird:20},'dual_blades:0:2');assert.equal(r.panel.attack,330);assert.deepEqual(r.rows.map(row=>row.normal).sort((a,b)=>a-b),[52,61]);assert.equal(r.totals.normal,113);
 const s=training.find(t=>t.id==='spiralDemonBaseline'),spiral=F.calculate(D,K,l,{spiritbird:20},s.motionId);assert.deepEqual(spiral.rows.map(row=>row.normal),[9,52,52,52,74,74,74,74,74,74,124,124]);assert.equal(spiral.totals.normal,857);
});
const bare=(id='DualBlades:481',skills={})=>F.manualLoadout(D,id,skills);
const calc=(id='DualBlades:481',skills={},context={},motion='dual_blades:0:2')=>F.calculate(D,K,bare(id,skills),context,{id:motion});
for(const t of training)test('独立参考向量与真实配装：'+t.id,async()=>{
 const l=t.loadoutPlan?F.importLoadout(D,t.loadoutPlan.request,t.loadoutPlan.result):bare(t.weaponId,t.skills),before=JSON.stringify(l),r=F.calculate(D,K,l,t.conditions,{id:t.motionId});
 assert.deepEqual(r.rows.map(x=>x.expected),t.expectedHits);assert.equal(r.totals.expected,t.expectedTotal);assert.equal(JSON.stringify(l),before);
 if(t.loadoutPlan){const p=await S.parseText(D,JSON.stringify(t.loadoutPlan));assert.equal(p.request.weaponId,t.weaponId);assert(t.loadoutPlan.result.armors.every(a=>!a.atoms.length));assert.equal(t.loadoutPlan.request.options.noCharm,true);}
});
test('怪物与阶段数据完整，训练蛙五个部位各自有物理与属性吸收',()=>{
 assert.equal(K.monsters.length,79);let phases=0;
 for(const m of K.monsters)for(const p of m.parts)for(const phase of p.phases){phases++;for(const x of Object.values(phase.hitzones))assert(Number.isFinite(x)&&x>=0);}
 assert.equal(phases,1111);const frog=K.monsters.find(m=>m.id==='131_00');assert.equal(frog.parts.length,5);assert.equal(frog.parts.find(p=>p.id===1).phases[0].hitzones.dragon,30);
 assert(K.monsters.find(m=>m.id==='132_05').name.includes('原初'));
});
test('面板乘算、加算和八舍九入按最终版顺序处理',()=>{
 const p=F.panels(D,K,bare('DualBlades:481',{0:7,36:3}),{guard:true});assert.equal(p.attack,402);
 assert.equal(F.panelRound(10.89),10);assert.equal(F.panelRound(10.9),11);
 assert.equal(F.panels(D,K,bare('DualBlades:481',{16:5,203:3}),{scroll:'blue'}).element,61);
 assert.equal(F.panels(D,K,bare('DualBlades:481',{16:5,203:3,233:3}),{scroll:'blue',redHealth:'high'}).element,73);
});
test('会心期望在逐击取整以后计算，负会心只影响物理',()=>{
 const r=calc('DualBlades:481',{}, {extraAffinity:-30});for(const row of r.rows){assert.equal(row.expected,row.normal*.7+row.negative*.3);assert.equal(row.negative,F.hitRound(row.unroundedRaw*.75)+row.element);}
 const positive=calc('DualBlades:481',{6:3,10:3},{extraAffinity:35});for(const row of positive.rows)assert.equal(row.expected,row.normal*.65+row.critical*.35);
});
test('逐击落点分别应用肉质和属性吸收；螺旋斩低肉质只算接触',()=>{
 const head=calc(),split=calc('DualBlades:481',{}, {hitParts:[null,{partId:3,phase:0}]});assert.equal(split.rows[0].normal,head.rows[0].normal);assert(split.rows[1].normal<head.rows[1].normal);
 const t=training.find(t=>t.id==='spiralDemonBaseline'),r=calc(t.weaponId,{}, {partId:3},t.motionId);assert.equal(r.hitCount,1);assert(r.warnings.some(w=>w.includes('不足45')));
});
test('轻弩贯穿冰结弹速射严格每轮两颗，统计单位与实际命中数相乘',()=>{
 const go=c=>calc('LightBowgun:334',{},c,'ammo:light_bowgun:IceKantsu');assert.equal(go({rapid:true}).hitCount,2);assert.equal(go({rapid:true}).totals.normal,68);
 assert.equal(go({rapid:true,pierceHits:3}).totals.normal,204);assert.equal(go({rapid:true,pierceHits:3,unit:'bullet'}).hitCount,3);assert.equal(go({rapid:true,pierceHits:3,unit:'tick'}).hitCount,1);
 assert.equal(go({rapid:true,unit:'magazine',magazineOverride:4}).hitCount,8);
 assert.throws(()=>calc('LightBowgun:334',{}, {rapid:true},'ammo:light_bowgun:Dragon'),/不能装填|不支持/);
});
test('炮击分别取整固定伤与火伤，炮术地裂和团子同时作用两部分',()=>{
 const go=(skills,c={},m='gun_lance:0:22')=>calc('GunLance:302',skills,c,m).totals.normal;
 assert.equal(go({}),48);assert.equal(go({44:3}),62);assert.equal(go({}, {},'gun_lance:0:23'),57);assert.equal(go({44:3},{},'gun_lance:0:23'),75);assert.equal(go({44:3},{dangoBombardier:1.1},'gun_lance:0:23'),82);
});
test('盾斧红盾只增斧物理，强属性瓶固定物理与属性分别取整',()=>{
 const go=(c={},m='charge_axe:0:22')=>calc('ChargeAxe:453',{},c,m).totals.normal;
 assert.equal(go(),175);assert.equal(go({chargedShield:true}),190);assert.equal(go({},'charge_axe:0:38'),659);assert.equal(go({chargedShield:true},'charge_axe:0:38'),768);
 const hz={cut:100,impact:100,shot:100,fire:0,water:0,thunder:0,ice:0,dragon:0};assert.equal(go({chargedShield:true,customHitzones:hz},'charge_axe:0:38'),452);
 assert.throws(()=>go({},'charge_axe:0:41'),/盾牌强化/);
});
test('种族特效查游戏分类；蛙不会被误判成龙种',()=>{
 const l=bare();l.rampageDecorationId=1048586;const r=F.calculate(D,K,l,{},'dual_blades:0:2');assert.equal(r.totals.normal,107);
 const ctx={monsterId:'002_00',partId:0,phase:0},a=F.calculate(D,K,l,ctx,'dual_blades:0:2'),b=F.calculate(D,K,bare(),ctx,'dual_blades:0:2');assert(a.totals.raw>b.totals.raw);
});
test('非法小数判定数、矛盾触发、混合双刀与未核验招式明确拒绝',()=>{
 assert.throws(()=>calc(undefined,{}, {pierceHits:1.5}),/整数/);assert.throws(()=>calc(undefined,{}, {fullHealth:true,redHealth:'high'}),/满血/);
 const mixed=D.weapons.find(w=>w.type==='dual_blades'&&w.subElement);assert.throws(()=>calc(mixed.id),/混合/);
 const unsupported=K.motions.find(m=>m.unsupported);const w=D.weapons.find(w=>w.type===unsupported.weaponType&&w.rarity===10);assert.throws(()=>calc(w.id,{}, {},unsupported.id),/未核验/);
});
test('导入实际技能保留非目标技能、封顶和防具最终耐性，不修改原方案',()=>{
 const t=training[0].loadoutPlan,before=JSON.stringify(t),r=E.validateResult(D,t.request,t.result),l=F.importLoadout(D,t.request,t.result);
 assert.equal(l.skills[55],7);assert.equal(l.skills[33],3);assert.deepEqual(l.resistances,r.resistances);assert.equal(l.armors.length,5);assert.equal(JSON.stringify(t),before);
});
test('已有装备路径始终读取实际武器炼化，兼容未携带weaponConfig的旧方案',()=>{
 const I=require('../dist/inventory.js'),W=require('../dist/weapon-options.js'),f=require('./inventory-fixture.cjs').fixture();
 const r=I.validateResult(D,f.stock,f.q,{weaponId:f.q.weaponId,owned:{version:1,inventoryId:f.stock.id,weapon:I.reference(f.stock.byKey.get('equipment:0')),armors:Object.fromEntries(f.stock.entries.filter(e=>e.kind==='armor').map(e=>[e.base.part,I.reference(e)])),charm:I.reference(f.stock.byKey.get('equipment:7'))},decorations:[]});
 const before=JSON.stringify(f.stock.raw),l=F.importLoadout(D,f.q,r,{inventory:f.stock});assert.deepEqual(l.weaponConfig.augment,W.fromItem(D,f.q.weaponId,f.stock.entries[0].item));assert.equal(l.rampageDecorationId,f.stock.entries[0].item.HyakuryuDecoId);assert.equal(JSON.stringify(f.stock.raw),before);
});
test('蓄力大师按具体命中与武器倍率计算，锤勇追加段不加成',()=>{
 const w=D.weapons.find(w=>w.type==='great_sword'&&w.rarity===10&&F.ELEMENT[w.element?.type]),id=Object.keys(K.chargeMaster.eligibility).find(id=>id.startsWith('great_sword:')&&K.chargeMaster.eligibility[id].every(x=>x===true)&&!K.motions.find(m=>m.id===id)?.unsupported);
 const a=calc(w.id,{}, {},id),b=calc(w.id,{212:3},{},id);assert.equal(b.rows[0].unroundedElement,a.rows[0].unroundedElement*1.5);assert.equal(b.rows[0].raw,a.rows[0].raw);
 const hw=D.weapons.find(w=>w.type==='hammer'&&w.rarity===10&&F.ELEMENT[w.element?.type]);const x=calc(hw.id,{}, {},'hammer:0:34'),y=calc(hw.id,{212:3},{},'hammer:0:34');assert.equal(y.rows[0].unroundedElement,x.rows[0].unroundedElement*1.2);assert.equal(y.rows[1].unroundedElement,x.rows[1].unroundedElement);
});
test('有效射击法只改变轻弩临界距离物理，寒气按远程组与槽档判断',()=>{
 const m='ammo:light_bowgun:IceKantsu',a=calc('LightBowgun:334',{}, {},m),b=calc('LightBowgun:334',{}, {criticalFirepower:true},m);assert.equal(b.rows[0].unroundedRaw,a.rows[0].unroundedRaw*1.1);assert.equal(b.rows[0].element,a.rows[0].element);
 const off=calc('LightBowgun:334',{}, {criticalFirepower:true,distance:.8},m),plain=calc('LightBowgun:334',{}, {distance:.8},m);assert.equal(off.totals.normal,plain.totals.normal);
 const frost=calc('LightBowgun:334',{228:3},{frost:3},m);assert.equal(frost.rows[0].unroundedRaw,a.rows[0].unroundedRaw*1.25);assert.throws(()=>calc('LightBowgun:334',{228:1},{frost:3},m),/解锁上限/);
});
test('特殊弩弹：扩散弹不吃炮术、彻甲只加固定物理、速射火伤单独0.5',()=>{
 const kw=D.weapons.find(w=>w.type==='light_bowgun'&&w.rarity===10&&K.weaponExtras[w.id]?.bullet_equip_flag_list[16]),m='ammo:light_bowgun:Kakusan1';assert.equal(calc(kw.id,{}, {},m).totals.normal,calc(kw.id,{44:3},{},m).totals.normal);
 const tw=D.weapons.find(w=>w.type==='light_bowgun'&&w.rarity===10&&K.weaponExtras[w.id]?.rapid_shot_list.includes('Tekko1')),tm='ammo:light_bowgun:Tekko1',a=calc(tw.id,{}, {},tm),b=calc(tw.id,{44:3},{},tm),rapid=calc(tw.id,{}, {rapid:true},tm);
 assert.equal(b.rows[1].unroundedRaw,a.rows[1].unroundedRaw*1.3);assert.equal(b.rows[1].element,a.rows[1].element);assert.equal(rapid.hitCount,4);assert.equal(rapid.rows[1].unroundedRaw,a.rows[1].unroundedRaw*.7);assert.equal(rapid.rows[1].unroundedElement,a.rows[1].unroundedElement*.5);
});
test('鬼激龙珠增加鬼人会心20，不给虫技添加虚构物理倍率',()=>{
 const t=training.find(t=>t.id==='spiralDemonBaseline'),l=bare();l.rampageDecorationId=1048581;const a=calc(t.weaponId,{}, {},t.motionId),b=F.calculate(D,K,l,{},t.motionId);assert.equal(b.panel.affinity,20);assert.equal(b.totals.normal,a.totals.normal);assert(b.totals.expected>a.totals.expected);
});
test('14类武器常用动作返回有限逐击数据，特殊公式有明确限制',()=>{
 let computed=0;for(const type of [...new Set(D.weapons.map(w=>w.type))]){const w=D.weapons.find(w=>w.type===type&&w.rarity===10&&!w.subElement),l=bare(w.id);let count=0;
  for(const m of F.availableMotions(D,K,l)){try{const r=F.calculate(D,K,l,{},m.id);assert(Number.isFinite(r.totals.normal));assert(r.rows.every(x=>Number.isFinite(x.expected)));count++;}catch(e){assert.match(e.message,/不能装填|未解锁|尚未|没有二段|盾牌强化|命中数量|不支持|未装备|缺少当前/);}}
  assert(count>0,type);computed+=count;}assert(computed>500);
});
