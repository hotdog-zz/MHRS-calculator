'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const D=require('../dist/data.json'),K=require('../dist/damage-data.json'),F=require('../dist/damage.js');
const meal=(id,level)=>({id,level}),near=(a,b)=>assert(Math.abs(a-b)<1e-9,a+' != '+b);
const calc=(id='HeavyBowgun:344',foods=[],context={},motion='ammo:heavy_bowgun:Normal1',skills={})=>F.calculate(D,K,F.manualLoadout(D,id,skills),{...context,dangoMeals:foods},motion);
test('Lv1～Lv4射击术分别展开触发分支，先取整再求期望；强制触发可对照跳字',()=>{
 const expected=[58.4,59,59.2,60];for(let level=1;level<=4;level++){const r=calc(undefined,[meal('marksman',level)]);near(r.totals.expected,expected[level-1]);assert.equal(r.rows[0].dangoOutcomes.length,2);near(r.rows[0].dangoOutcomes.reduce((s,b)=>s+b.probability,0),1);}
 assert.equal(calc(undefined,[meal('marksman',2)],{dangoProc:'base'}).totals.normal,58);assert.equal(calc(undefined,[meal('marksman',2)],{dangoProc:'boosted'}).totals.normal,63);assert.notEqual(calc(undefined,[meal('marksman',2)]).totals.normal,58*1.02);
});
test('暴射术Lv1/2与3/4倍率不同；只影响弩物理，不影响箭或属性伤害',()=>{
 for(const [level,expected]of [[1,60],[2,60],[3,62],[4,62]])assert.equal(calc(undefined,[meal('temper',level)]).totals.normal,expected);
 const bow0=calc('Bow:302',[],{},'bow:0:0'),bow4=calc('Bow:302',[meal('temper',4)],{},'bow:0:0');assert.equal(bow0.totals.normal,bow4.totals.normal);
 const base=calc('LightBowgun:334',[],{},'ammo:light_bowgun:IceKantsu'),buff=calc('LightBowgun:334',[meal('temper',4)],{},'ammo:light_bowgun:IceKantsu');assert.equal(base.totals.element,buff.totals.element);assert(buff.totals.raw>base.totals.raw);
});
test('短催各等级定额攻击与有效状态，火事场覆盖装备火场而不相乘，逃走仅Lv4触发加20',()=>{
 const l=F.manualLoadout(D,'DualBlades:481',{90:5});for(const [lv,add]of [[1,6],[2,9],[3,12],[4,15]]){assert.equal(F.panels(D,K,l,{dangoMeals:[meal('booster',lv)]}).attack,310+add);assert.equal(F.panels(D,K,l,{dangoMeals:[meal('booster',lv)],dangoBoosterActive:false}).attack,310);}
 assert.equal(F.panels(D,K,l,{adrenaline:true,dangoMeals:[meal('heroics',2)],dangoHeroicsActive:true}).attack,418);assert.equal(F.panels(D,K,l,{dangoMeals:[meal('heroics',1)],dangoHeroicsActive:true}).attack,403);assert.throws(()=>F.panels(D,K,l,{dangoMeals:[meal('heroics',2)],dangoHeroicsActive:true,fullHealth:true}),/不能同时/);
 for(let lv=1;lv<=4;lv++)assert.equal(F.panels(D,K,l,{dangoMeals:[meal('escape',lv)],dangoEscapeActive:true}).attack,lv===4?330:310);
});
test('五种耐性的小／大团子都计入龙转，并保留单项50上限；龙气活性覆盖其耐性',()=>{
 for(const key of ['fire','water','thunder','ice','dragon'])for(const [size,values]of [['small',[3,5,7,10]],['large',[8,10,15,20]]])for(let lv=1;lv<=4;lv++){
  const l=F.manualLoadout(D,'DualBlades:481',{229:3});const p=F.panels(D,K,l,{dangoMeals:[meal('resist_'+key+'_'+size,lv)]});assert.equal(p.resistances[key],10+values[lv-1]);near(p.conversion,(50+values[lv-1])*.25);
  l.resistances[key]=100;near(F.panels(D,K,l,{dangoMeals:[meal('resist_'+key+'_'+size,lv)]}).conversion,22.5);
 }
 const l=F.manualLoadout(D,'DualBlades:481',{229:3,102:5});assert.equal(F.panels(D,K,l,{dragonheart:true,dangoMeals:[meal('resist_fire_large',4)]}).resistances.fire,50);
});
test('炮击团子区分铳枪、榴弹瓶、彻甲与龙击弹，Lv3/4概率各自正确',()=>{
 const gun=calc('GunLance:302',[meal('bombardier',2)],{},'gun_lance:0:23',{44:3});assert.equal(gun.totals.normal,82);
 for(const [weapon,motion,prob]of [['GunLance:302','gun_lance:0:23',.2],['ChargeAxe:302','charge_axe:0:38',.2],['HeavyBowgun:302','ammo:heavy_bowgun:Tekko1',.2],['HeavyBowgun:302','ammo:heavy_bowgun:Ryugeki',.2]]){
  const r=calc(weapon,[meal('bombardier',4)],{},motion,{44:3}),affected=r.rows.filter(row=>row.dangoOutcomes.length===2);assert(affected.length);for(const row of affected){near(row.dangoOutcomes[1].probability,prob);near(row.expected,row.dangoOutcomes[0].expected*.8+row.dangoOutcomes[1].expected*.2);}
 }
 const low=calc('HeavyBowgun:302',[meal('bombardier',1)],{},'ammo:heavy_bowgun:Ryugeki'),high=calc('HeavyBowgun:302',[meal('bombardier',2)],{},'ammo:heavy_bowgun:Ryugeki');assert(high.totals.raw>low.totals.raw);assert.equal(high.totals.element,low.totals.element);
});
test('特殊弹按具体命中部分过滤；扩散着弹吃射击但不吃暴射，爆炸均不吃',()=>{
 const weapon='HeavyBowgun:302',motion='ammo:heavy_bowgun:Kakusan1',base=calc(weapon,[],{rawOverride:1000},motion),mark=calc(weapon,[meal('marksman',4)],{rawOverride:1000,dangoProc:'boosted'},motion),temp=calc(weapon,[meal('temper',4)],{rawOverride:1000},motion);
 assert(mark.rows[0].raw>base.rows[0].raw);assert.equal(temp.totals.raw,base.totals.raw);for(let i=1;i<base.rows.length;i++)assert.equal(mark.rows[i].normal,base.rows[i].normal);
 const sticky0=calc(weapon,[],{},'ammo:heavy_bowgun:Tekko1'),sticky4=calc(weapon,[meal('marksman',4),meal('temper',4)],{dangoProc:'boosted'},'ammo:heavy_bowgun:Tekko1');assert.equal(sticky0.rows[1].normal,sticky4.rows[1].normal);
 const cut0=calc('LightBowgun:302',[],{},'ammo:light_bowgun:Zanretsu'),cut4=calc('LightBowgun:302',[meal('marksman',4),meal('temper',4)],{dangoProc:'boosted'},'ammo:light_bowgun:Zanretsu');for(let i=1;i<cut0.rows.length;i++)assert.equal(cut4.rows[i].normal,cut0.rows[i].normal);
});
test('三种团子上限与重复校验，旧版定额和倍率仍可读取且新等级不会双算',()=>{
 assert.throws(()=>F.context({dangoMeals:Array(4).fill(meal('booster',4))}),/三种/);assert.throws(()=>F.context({dangoMeals:[meal('booster',1),meal('booster',2)]}),/重复/);assert.throws(()=>F.context({dangoMeals:[meal('resist_fire_small',1),meal('resist_fire_large',2)]}),/重复/);assert.throws(()=>F.context({dangoMeals:[meal('booster',5)]}),/Lv1/);
 const l=F.manualLoadout(D,'DualBlades:481');assert.equal(F.panels(D,K,l,{dangoAttack:9}).attack,319);assert.equal(F.panels(D,K,l,{dangoAttack:9,dangoMeals:[meal('booster',4)]}).attack,325);assert.equal(F.panels(D,K,l,{dangoAttack:9,dangoMeals:[meal('booster',4)],dangoBoosterActive:false}).attack,310);
 assert.equal(calc('GunLance:302',[meal('bombardier',2)],{dangoBombardier:1.4},'gun_lance:0:23',{44:3}).totals.normal,82);
});
