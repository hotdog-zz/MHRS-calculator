'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const D=require('../dist/data.json'),K=require('../dist/damage-data.json'),F=require('../dist/damage.js'),B=require('../dist/damage-compare.js');
const training=require('./damage-training-cases.json');
const setup=(options={})=>{const model=B.create({data:D,catalog:K,...options}),loadout=F.manualLoadout(D,'DualBlades:481'),context=F.defaults(),selection={id:'dual_blades:0:2'};const first=model.add({loadout,context,selection});return {model,loadout,context,selection,first};};
test('多套独立技能、书和触发；外部花鸟共用；切换、改名不重新计算',()=>{
 let calls=0;const {model,first}=setup({calculate:(...args)=>{calls++;return F.calculate(...args);}}),second=model.duplicate(first),third=model.duplicate(first);
 let rows=model.rows();assert.deepEqual(rows.map(r=>r.result.totals.normal),[107,107,107]);assert.equal(calls,3);
 model.rename(second,'中文方案二');model.select(first);model.move(third,-1);model.rows();assert.equal(calls,3);
 const e=model.get(second);e.loadout.skills[0]=7;e.context.scroll='blue';e.context.redHealth='high';model.update(second,{loadout:e.loadout,context:{...model.context(second),...e.context}});rows=model.rows();assert.equal(calls,4);assert.equal(model.context(first).scroll,'red');assert.equal(rows.find(r=>r.id===second).result.totals.normal,118);
 model.update(first,{context:{...model.context(first),spiritbird:20}});rows=model.rows();assert.equal(calls,7);assert.equal(rows.find(r=>r.id===first).result.totals.normal,113);assert.equal(rows.find(r=>r.id===second).result.totals.normal,123);
 e.loadout.skills[0]=1;assert.equal(model.get(second).loadout.skills[0],7);model.rows();assert.equal(calls,7);
});
test('合法同类招式和命中次数同步，保留各自技能条件；可关闭同步',()=>{
 const {model,first}=setup(),second=model.duplicate(first),e=model.get(second);model.update(second,{context:{...model.context(second),scroll:'blue',redHealth:'high'}});
 const spiral=training.find(t=>t.id==='spiralDemonBaseline').motionId;model.update(first,{context:{...model.context(first),demonMode:'demon',shots:2},selection:{id:spiral}});
 assert.equal(model.get(second).selection[0].id,spiral);assert.equal(model.context(second).shots,2);assert.equal(model.context(second).scroll,'blue');assert.equal(model.context(second).redHealth,'high');assert(model.rows().every(r=>r.comparable));
 model.setSync(false);model.update(first,{context:{...model.context(first),shots:3}});assert.equal(model.context(second).shots,2);assert.equal(model.rows().find(r=>r.id===second).percent,null);
});
test('弩不支持弹药或速射时不强制同步，独立展示口径差异',()=>{
 const {model,first}=setup(),context=F.defaults(),a=model.add({loadout:F.manualLoadout(D,'LightBowgun:334'),context,selection:{id:'ammo:light_bowgun:IceKantsu'}});
 const other=D.weapons.find(w=>w.rarity===10&&w.type==='light_bowgun'&&K.weaponExtras[w.id]?.bullet_equip_flag_list[36]&&!K.weaponExtras[w.id].rapid_shot_list.includes('IceKantsu'));
 const b=model.add({loadout:F.manualLoadout(D,other.id),context,selection:{id:'ammo:light_bowgun:IceKantsu'}});
 model.update(a,{context:{...model.context(a),rapid:true,pierceHits:3}});assert.equal(model.context(b).rapid,false);assert.match(model.get(b).syncNote,/不支持/);assert.equal(model.context(first).pierceHits,1);assert.equal(model.rows().find(r=>r.id===b).percent,null);
});
test('基准可更换，删除后自动选择剩余方案；零伤害与错误基准不输出NaN',()=>{
 const {model,first}=setup(),second=model.duplicate(first);model.update(second,{loadout:{...model.get(second).loadout,skills:{0:7}}});model.baseline(second);
 assert(model.rows().find(r=>r.id===first).percent<0);model.remove(second);assert.equal(model.snapshot().baselineId,first);assert.throws(()=>model.remove(first),/至少保留/);
 model.update(first,{context:{...model.context(first),questMultiplier:0}});const zero=model.rows()[0];assert.equal(zero.result.totals.expected,0);assert.equal(zero.percent,null);
 const third=model.duplicate(first);model.update(third,{context:{...model.context(third),shots:1.5}});model.baseline(third);const rows=model.rows();assert(rows.find(r=>r.id===first).result);assert.match(rows.find(r=>r.id===third).error,/整数/);assert(rows.every(r=>r.percent===null));
});
test('导入保存防具护石和珠子快照，手动试算标记不会污染输入或其他方案',()=>{
 const {model,first}=setup(),plan=training[2].loadoutPlan,before=structuredClone(plan),l=F.importLoadout(D,plan.request,plan.result),id=model.add({loadout:l,context:F.defaults(),selection:{id:'dual_blades:0:2'}});
 assert.equal(l.trial,false);assert.equal(l.equipment.armors.length,5);assert(l.equipment.charm);const copy=model.duplicate(id),edit=model.get(copy).loadout;edit.skills[0]=1;edit.trial=true;model.update(copy,{loadout:edit});assert.equal(model.get(id).loadout.skills[0],7);assert.equal(model.get(id).loadout.trial,false);assert.deepEqual(plan,before);
 model.syncConditions(copy);assert.equal(model.get(first).loadout.skills[0],undefined);
});
test('切换共用怪物清除旧逐击落点；重排不影响稳定方案ID和基准',()=>{
 const {model,first}=setup(),second=model.duplicate(first);model.update(second,{context:{...model.context(second),hitParts:[{partId:3,phase:0}]}});const other=K.monsters.find(m=>m.id!=='131_00');model.update(first,{context:{...model.context(first),monsterId:other.id,partId:other.parts[0].id,phase:0}});assert.deepEqual(model.context(second).hitParts,[]);assert(model.rows().every(r=>r.result.target.name===other.name));model.move(second,-1);assert.equal(model.snapshot().cases[0].id,second);assert.equal(model.snapshot().baselineId,first);
});
test('复制触发条件只启用目标拥有的技能，气血觉醒等缺失时归为未发动',()=>{
 const {model,first}=setup();model.update(first,{loadout:F.manualLoadout(D,'DualBlades:481',{232:2,228:3,219:3,9:3,204:1,104:3}),context:{...F.defaults(),bloodAwakening:2,frost:3,burst:'full',maxMight:true,coalescence:true,wallRunner:true,scroll:'blue',redHealth:'high',frenzy:'overcome'}});
 const bare=model.add({loadout:F.manualLoadout(D,'DualBlades:481'),context:F.defaults(),selection:{id:'dual_blades:0:2'}}),lower=model.add({loadout:F.manualLoadout(D,'DualBlades:481',{232:1,228:1,104:2}),context:F.defaults(),selection:{id:'dual_blades:0:2'}});model.syncConditions(first);
 const c=model.context(bare);assert.equal(c.bloodAwakening,0);assert.equal(c.frost,0);assert.equal(c.burst,'off');for(const key of ['maxMight','coalescence','wallRunner'])assert.equal(c[key],false);assert.equal(c.scroll,'blue');assert.equal(c.redHealth,'high');assert.equal(c.frenzy,'overcome');const r=model.evaluate(bare).result;assert.equal(r.panel.attack,310);assert.equal(r.panel.element,40);assert.equal(r.panel.affinity,15);
 assert.equal(model.context(lower).bloodAwakening,2);assert.equal(model.context(lower).frost,1);assert.equal(model.context(lower).wallRunner,false);
});
test('来源的失效历史条件不会再次复制到有技能的方案；直接计算也忽略失效条件',()=>{
 const {model,first}=setup(),latent={...F.defaults(),bloodAwakening:2,frost:3,burst:'full',maxMight:true,coalescence:true,inspiration:true};model.update(first,{context:latent});const other=model.add({loadout:F.manualLoadout(D,'DualBlades:481',{232:3,228:3,219:3,9:3,204:3,235:1}),context:latent,selection:{id:'dual_blades:0:2'}});model.syncConditions(first);const c=model.context(other);assert.equal(c.bloodAwakening,0);assert.equal(c.frost,0);assert.equal(c.burst,'off');assert.equal(c.maxMight,false);assert.equal(c.coalescence,false);assert.equal(c.inspiration,false);
 const l=F.manualLoadout(D,'DualBlades:481'),r=F.calculate(D,K,l,latent,'dual_blades:0:2');assert.equal(r.context.bloodAwakening,0);assert.equal(r.context.frost,0);assert.equal(r.context.burst,'off');assert.equal(r.totals.normal,107);assert.equal(latent.bloodAwakening,2);assert.equal(model.context(first).bloodAwakening,2);
});
