'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const D=require('../dist/data.json'),K=require('../dist/damage-data.json'),F=require('../dist/damage.js'),W=require('../dist/weapon-options.js');
const training=require('./damage-training-cases.json');
function page(storage){
 const {root,panels,controls}=require('./damage-dom-fixture.cjs').createRoot(),toasts=[];
 const ctx={ForgeDamage:F,ForgeWeaponOptions:W,ForgeDamageCompare:require('../dist/damage-compare.js')};vm.createContext(ctx);vm.runInContext(fs.readFileSync(require.resolve('../dist/damage-ui.js'),'utf8'),ctx);
 const ui=ctx.ForgeDamageUI.create({data:D,catalog:K,element:root,bridge:{storage,toast:s=>toasts.push(s),currentWeapon:()=>({weaponId:'LightBowgun:334',weaponConfig:W.normalize(D,'LightBowgun:334',{...W.defaults(),augment:{mode:'none'}})})}});
 const change=(f,value,type='select',checked)=>root.change({target:{dataset:{damageField:f},value,type,checked}});
 const click=action=>root.click({target:{closest:selector=>selector==='[data-damage-action]'?{dataset:{damageAction:action}}:null}});
 return {root,ui,panels,controls,change,click,toasts};
}
test('中文伤害页默认青蛙头二段斩107，复杂面板默认收起',()=>{
 const p=page();assert.equal(p.ui.getResult().totals.normal,107);assert.match(p.root.innerHTML,/非会心伤害/);assert.match(p.root.innerHTML,/期望伤害/);assert.equal([...p.panels.values()].some(x=>x.open),false);assert(!p.root.innerHTML.includes('部位 15'));
});
test('测试配装独立提供，伤害页保留目标选择而没有训练配装入口',()=>{
 const p=page();assert(!p.root.innerHTML.includes('校验输入'));assert(!p.root.innerHTML.includes('实测配装'));assert.match(p.root.innerHTML,/训练场青蛙/);assert(!('trainingTests' in K));
});
test('配装导入保留实际非目标技能，重复导入保留计算设置与详情开合',()=>{
 const p=page(),t=training[2].loadoutPlan;p.ui.importResult(t.request,t.result);assert.equal(p.ui.getState().loadout.skills[0],7);assert.equal(p.ui.getResult().totals.normal,118);
 p.panels.get('damageAdvanced').open=true;p.change('shots','2','number');assert.equal(p.ui.getResult().totals.normal,236);assert(p.panels.get('damageAdvanced').open);
 p.ui.importResult(t.request,t.result);assert.equal(p.panels.get('damageAdvanced').open,true);assert.equal(p.panels.get('damageSkills').open,false);assert.equal(p.ui.getResult().totals.normal,236);
});
test('切换鬼人化招式列表、完整螺旋斩与自定义连段实际生效',()=>{
 const p=page(),t=training.find(t=>t.id==='spiralDemonBaseline');p.change('demonMode','demon');p.change('motionId',t.motionId);assert.equal(p.ui.getResult().totals.normal,821);p.click('append-motion');p.click('append-motion');assert.equal(p.ui.getResult().totals.normal,1642);p.click('clear-sequence');assert.equal(p.ui.getResult().totals.normal,821);
});
test('轻弩只有合法弹药并显示两颗速射，修改单位和实际贯穿段数',()=>{
 const p=page();p.click('current');assert(!p.root.innerHTML.includes('当前斩味'));assert(!p.root.innerHTML.includes('计算斩味'));assert.match(p.root.innerHTML,/弹药属性系数/);p.change('motionId','ammo:light_bowgun:IceKantsu');assert.match(p.root.innerHTML,/每轮2颗弹/);p.change('rapid','', 'checkbox',true);assert.equal(p.ui.getResult().hitCount,2);p.change('pierceHits','3','number');assert.equal(p.ui.getResult().hitCount,6);p.change('unit','bullet');assert.equal(p.ui.getResult().hitCount,3);
});
test('输入清空恢复默认值，满血低血条件互斥且非法输入不崩溃',()=>{
 const p=page();p.change('shots','','number');assert.equal(p.ui.getResult().totals.normal,107);p.change('fullHealth','','checkbox',true);p.change('redHealth','high');assert.equal(p.ui.getState().context.fullHealth,false);p.change('fullHealth','','checkbox',true);assert.equal(p.ui.getState().context.redHealth,'none');p.change('shots','1.5','number');assert.match(p.root.innerHTML,/命中次数／档位必须为整数/);p.change('shots','1','number');assert.equal(p.ui.getResult().hitCount,2);
});
test('目标状态与逐击落点切换，训练蛙按钮清除自定义肉质',()=>{
 const p=page();p.change('partId','3');assert(p.ui.getResult().totals.normal<107);p.change('customTarget','','checkbox',true);p.change('hz_cut','100','number');assert(p.ui.getState().context.customHitzones);p.click('frog');assert.equal(p.ui.getState().context.customHitzones,undefined);assert.equal(p.ui.getResult().totals.normal,107);
});
test('切换同类武器配装保留目标阶段、招式连段、落点、触发条件与高级修正',()=>{
 const p=page(),t=training[2].loadoutPlan,m=K.monsters.find(m=>m.parts.some(p=>p.phases.length>1)),part=m.parts.find(p=>p.phases.length>1),spiral=training.find(t=>t.id==='spiralDemonBaseline');
 p.change('monsterId',m.id);p.change('partId',String(part.id));p.change('phase',String(part.phases[1].index));p.change('enraged','','checkbox',true);p.change('demonMode','demon');p.change('motionId',spiral.motionId);p.click('append-motion');p.click('append-motion');
 p.root.change({target:{dataset:{damageHitpart:'0'},value:String(m.parts.find(v=>v.id!==part.id).id)}});
 for(const [f,v]of Object.entries({scroll:'blue',redHealth:'high',frenzy:'overcome',burst:'full'}))p.change(f,v);
 for(const f of ['maxMight','powercharm','conversionBuff'])p.change(f,'','checkbox',true);
 p.change('questMultiplier','0.85','number');p.change('extraRaw','10','number');p.change('shots','2','number');p.panels.get('damageAdvanced').open=true;
 const before=p.ui.getState();p.ui.importResult(t.request,t.result);const after=p.ui.getState();assert.deepEqual(after.context,before.context);assert.equal(after.motionId,before.motionId);assert.deepEqual(after.sequence,before.sequence);assert(p.panels.get('damageAdvanced').open);assert.equal(after.loadout.skills[0],7);
});
test('更换武器种类仍保留目标、条件、自定义肉质和道具，只替换不兼容招式',()=>{
 const p=page();p.change('partId','4');p.change('scroll','blue');p.change('redHealth','high');p.change('extraRaw','15','number');p.change('customTarget','','checkbox',true);p.change('hz_cut','70','number');p.change('shots','3','number');p.change('weaponBuff','','checkbox',true);
 const before=p.ui.getState().context;p.click('current');const after=p.ui.getState();for(const f of ['partId','scroll','redHealth','extraRaw','customTarget','customHitzones','shots'])assert.deepEqual(after.context[f],before[f]);assert(after.motionId.startsWith('light_bowgun:')||after.motionId.startsWith('ammo:light_bowgun:'));assert.equal(after.context.weaponBuff,false);assert(p.toasts.some(t=>t.includes('原招式不可用')));
});
test('不同轻弩保留可装弹种、速射、贯穿数、单位和连段；不支持的才调整',()=>{
 const p=page();p.click('current');p.change('motionId','ammo:light_bowgun:IceKantsu');p.change('rapid','','checkbox',true);p.change('pierceHits','4','number');p.change('unit','bullet');p.click('append-motion');
 const other=D.weapons.find(w=>w.id!=='LightBowgun:334'&&w.rarity===10&&w.type==='light_bowgun'&&K.weaponExtras[w.id]?.rapid_shot_list.includes('IceKantsu'));assert(other);
 p.change('weaponId',other.id);let s=p.ui.getState();assert.equal(s.motionId,'ammo:light_bowgun:IceKantsu');assert.equal(s.context.rapid,true);assert.equal(s.context.pierceHits,4);assert.equal(s.context.unit,'bullet');assert.equal(s.sequence.length,1);
 const noRapid=D.weapons.find(w=>w.rarity===10&&w.type==='light_bowgun'&&K.weaponExtras[w.id]?.bullet_equip_flag_list[36]&&!K.weaponExtras[w.id].rapid_shot_list.includes('IceKantsu'));p.change('weaponId',noRapid.id);s=p.ui.getState();assert.equal(s.motionId,'ammo:light_bowgun:IceKantsu');assert.equal(s.context.rapid,false);assert.equal(s.context.pierceHits,4);assert.equal(s.sequence.length,1);
 const incompatible=D.weapons.find(w=>w.rarity===10&&w.type==='light_bowgun'&&!K.weaponExtras[w.id]?.bullet_equip_flag_list[36]);p.change('weaponId',incompatible.id);s=p.ui.getState();assert.notEqual(s.motionId,'ammo:light_bowgun:IceKantsu');assert.equal(s.sequence.length,0);assert.equal(s.context.pierceHits,4);
});
for(const field of ['weaponSearch','monsterSearch','motionSearch'])test('中文组词不替换输入节点，选字后自动选择匹配项并更新结果：'+field,()=>{
 const p=page(),target=p.controls.get(field),renders=p.root.renders,lookup={weaponSearch:'weaponId',monsterSearch:'monsterId',motionSearch:'motionId'}[field],select=p.controls.get(lookup),original=select.innerHTML;target.value='luo';target.selectionStart=target.selectionEnd=3;
 p.root.compositionstart({target});p.root.input({target,isComposing:true});target.value='luoxuan';p.root.input({target,isComposing:false});assert.equal(p.root.renders,renders);assert.equal(select.innerHTML,original);
 target.value=field==='weaponSearch'?'钢龙':field==='monsterSearch'?'火龙':'螺旋斩';target.selectionStart=target.selectionEnd=target.value.length;p.root.compositionend({target});assert.equal(p.root.renders,renders);assert.equal(p.controls.get(field),target);assert.equal(target.selectionStart,target.value.length);assert.notEqual(p.controls.get(lookup).innerHTML,original);assert(p.controls.get(lookup).innerHTML.includes(target.value));
 const state=p.ui.getState(),selected=field==='weaponSearch'?D.weapons.find(w=>w.id===state.loadout.weaponId).name:field==='monsterSearch'?p.ui.getResult().target.name:K.motions.find(m=>m.id===state.motionId).name;assert(selected.includes(target.value));
 const patches=p.root.patches;p.root.input({target,isComposing:false});p.root.change({target});assert.equal(p.root.renders,renders);assert.equal(p.root.patches,patches);
});
test('搜索支持中文粘贴及删除；清空后保留刚选中的匹配招式',()=>{
 const p=page(),renders=p.root.renders,target=p.controls.get('motionSearch');target.value='螺旋斩';p.root.input({target,isComposing:false});assert(p.controls.get('motionId').innerHTML.includes('螺旋斩'));const selected=p.ui.getState().motionId;
 target.value='';p.root.input({target});assert.equal(p.root.renders,renders);assert(p.controls.get('motionId').innerHTML.includes('二连斩'));assert.equal(p.ui.getState().motionId,selected);assert.equal(p.controls.get('motionSearch'),target);
});
test('搜索后切换匹配怪物保留文字，部位和计算目标同步更新',()=>{
 const p=page(),input=p.controls.get('monsterSearch');input.value='火龙';p.root.input({target:input});const matches=K.monsters.filter(m=>m.name.includes('火龙'));assert(matches.length>1);const other=matches.find(m=>m.id!==p.ui.getState().context.monsterId);p.change('monsterId',other.id);
 assert.equal(p.controls.get('monsterSearch').value,'火龙');assert.equal(p.controls.get('monsterId').value,other.id);assert.equal(p.ui.getState().context.monsterId,other.id);assert.equal(p.ui.getResult().target.name,other.name);assert(p.controls.get('monsterId').innerHTML.includes(other.name));
 const text=p.controls.get('monsterSearch');text.value='';p.root.input({target:text});assert.equal(p.ui.getState().context.monsterId,other.id);assert.equal(p.controls.get('monsterId').value,other.id);
});
test('无匹配时显示空候选并保留原计算配置，改回有效文字后恢复自动选择',()=>{
 const p=page(),before=p.ui.getState(),input=p.controls.get('monsterSearch');input.value='不存在的怪物xyz';p.root.input({target:input});assert.equal(p.controls.get('monsterId').disabled,true);assert(p.controls.get('monsterId').innerHTML.includes('未找到匹配项'));assert.equal(p.ui.getState().context.monsterId,before.context.monsterId);
 input.value='爵银龙';p.root.input({target:input});assert.equal(p.controls.get('monsterId').disabled,false);assert(p.ui.getResult().target.name.includes('爵银龙'));assert.equal(p.controls.get('monsterSearch'),input);
});
test('搜索自动选中仅更新必要目标，保留花链、条件、修正及详情开合',()=>{
 const p=page();p.change('spiritbird','20','number');p.change('scroll','blue');p.change('maxMight','','checkbox',true);p.change('questMultiplier','0.9','number');p.panels.get('damageAdvanced').open=true;const input=p.controls.get('monsterSearch');input.value='火龙';p.root.input({target:input});const s=p.ui.getState();assert.equal(s.context.spiritbird,20);assert.equal(s.context.scroll,'blue');assert.equal(s.context.maxMight,true);assert.equal(s.context.questMultiplier,.9);assert(p.panels.get('damageAdvanced').open);assert.equal(p.controls.get('monsterSearch'),input);
});
test('实时更新区域不包含三个搜索框，输入节点不会随结果刷新而销毁',()=>{
 const p=page(),fragments=require('./damage-dom-fixture.cjs').fragments(p.root.innerHTML);assert.equal(fragments.size,11);for(const f of fragments.values())for(const field of ['weaponSearch','monsterSearch','motionSearch'])assert(!f.innerHTML.includes('data-damage-field="'+field+'"'));
});
test('花链20攻击跨测试配装保留，攻击7仍按新技能计算人物面板371',()=>{
 const p=page();p.change('spiritbird','20','number');assert.equal(p.ui.getResult().totals.normal,113);const t=training[2].loadoutPlan;p.ui.importResult(t.request,t.result);assert.equal(p.ui.getState().context.spiritbird,20);assert.equal(p.ui.getResult().panel.attack,371);assert.equal(p.ui.getResult().totals.normal,123);
});
test('失去弓第四蓄力解锁时只替换不可用招式，保留目标与高级修正',()=>{
 const p=page();p.change('weaponType','bow');p.change('weaponId','Bow:302');p.root.change({target:{dataset:{damageSkill:'28'},value:'1'}});p.change('motionId','bow:0:3');p.click('append-motion');p.change('partId','4');p.change('questMultiplier','0.8','number');
 const t=structuredClone(training[0].loadoutPlan);t.request.weaponId=t.result.weaponId='Bow:302';p.ui.importResult(t.request,t.result);const s=p.ui.getState();assert.notEqual(s.motionId,'bow:0:3');assert.equal(s.sequence.length,0);assert.equal(s.context.partId,4);assert.equal(s.context.questMultiplier,.8);assert(p.ui.getResult());
});
test('新配装寒气等级下降只调整寒气档位，其他条件保留',()=>{
 const p=page();p.root.change({target:{dataset:{damageSkill:'228'},value:'3'}});p.change('frost','3');p.change('scroll','blue');p.change('maxMight','','checkbox',true);
 const t=structuredClone(training[0].loadoutPlan);t.request.skills=[{id:228,level:1}];t.request.options.fixedArmors.chest={id:'Chest:498',atoms:[]};t.result.armors.find(a=>a.id.startsWith('Chest:')).id='Chest:498';p.ui.importResult(t.request,t.result);const s=p.ui.getState();assert.equal(s.context.frost,1);assert.equal(s.context.scroll,'blue');assert.equal(s.context.maxMight,true);assert(p.ui.getResult());assert(p.toasts.some(t=>t.includes('寒气档位')));
});
test('通用增益不会在不同武器间串用；返回原武器种类恢复其状态',()=>{
 const p=page();p.change('weaponType','great_sword');p.change('weaponBuff','','checkbox',true);p.change('weaponType','light_bowgun');assert.equal(p.ui.getState().context.weaponBuff,false);p.change('weaponType','great_sword');assert.equal(p.ui.getState().context.weaponBuff,true);
});
test('伤害页直接编辑武器炼化，拒绝超预算并保留原方案、目标与搜索节点',()=>{
 const p=page(),plan=training[2].loadoutPlan;p.ui.importResult(plan.request,plan.result);p.change('spiritbird','20','number');p.change('scroll','blue');p.change('redHealth','high');p.panels.get('damageWeapon').open=true;
 const before=p.ui.getState(),input=p.controls.get('monsterSearch'),w=D.weapons.find(w=>w.id===before.loadout.weaponId),row=W.catalog(D,w).find(r=>r.category===1&&r.level===1);
 p.change('augmentMode','custom');assert.equal(p.ui.getState().loadout.weaponConfig.augment.unlocks,0);p.change('augmentCategory1',row.id+':'+row.values[0].index);let s=p.ui.getState();assert.equal(s.loadout.skills[0],7);assert.equal(s.context.spiritbird,20);assert.equal(s.context.scroll,'blue');assert.equal(s.context.redHealth,'high');assert.equal(p.controls.get('monsterSearch'),input);assert(p.panels.get('damageWeapon').open);assert.equal(s.loadout.trial,true);assert(p.ui.getResult().panel.attack>371);
 const valid=s.loadout.weaponConfig;p.change('augmentCategory1','999:0');assert.deepEqual(p.ui.getState().loadout.weaponConfig,valid);assert(p.toasts.some(x=>x.includes('不适用')));
 p.change('augmentMode','none');assert.equal(p.ui.getResult().panel.attack,371);assert.deepEqual(p.ui.getState().loadout.equipment,before.loadout.equipment);
});
test('多套方案独立更换炼化与技能、中文命名、更换基准与删除，跨方案保留共用目标',()=>{
 const p=page();p.change('spiritbird','20','number');p.click('compare-copy');let state=p.ui.getComparisonState();assert.equal(state.cases.length,2);const first=state.baselineId,second=state.activeId;
 p.change('compareName','龙属性试算');p.root.change({target:{dataset:{damageSkill:'16'},value:'5'}});p.change('scroll','blue');assert.equal(p.ui.getResult().totals.normal,123);assert.match(p.root.innerHTML,/龙属性试算/);assert.match(p.root.innerHTML,/8.85%/);
 p.click('compare-select:'+first);assert.equal(p.ui.getResult().totals.normal,113);assert.equal(p.ui.getState().context.scroll,'red');p.change('partId','3');p.click('compare-select:'+second);assert.equal(p.ui.getState().context.partId,3);assert.equal(p.ui.getState().context.scroll,'blue');assert.equal(p.ui.getState().loadout.skills[16],5);
 p.click('compare-baseline:'+second);assert.equal(p.ui.getComparisonState().baselineId,second);p.click('compare-delete:'+second);state=p.ui.getComparisonState();assert.equal(state.cases.length,1);assert.equal(state.baselineId,first);assert.equal(p.ui.getState().loadout.skills[16],undefined);
});
test('从结果卡追加多套方案，原方案不被覆盖；详情延迟生成装备和逐击差异',()=>{
 const p=page(),t=training[2].loadoutPlan;p.ui.addResult(t.request,t.result);const state=p.ui.getComparisonState();assert.equal(state.cases.length,2);assert.equal(state.cases[0].loadout.skills[0],undefined);assert.equal(state.cases[1].loadout.skills[0],7);assert.equal(p.ui.getResult().totals.normal,118);
 const id='damageCompare-'+state.activeId;assert(!p.root.innerHTML.includes('锁甲X头饰'));p.panels.get(id).open=true;p.root.toggle({target:{open:true,dataset:{damageLazy:'pending'}}});assert.match(p.root.innerHTML,/锁甲X头饰/);assert.match(p.root.innerHTML,/技能差异/);assert.match(p.root.innerHTML,/逐击明细/);
 p.ui.importResult(training[1].loadoutPlan.request,training[1].loadoutPlan.result);assert.equal(p.ui.getComparisonState().cases.length,2);assert.equal(p.ui.getComparisonState().cases[0].loadout.skills[0],undefined);assert.equal(p.ui.getState().loadout.skills[16],5);
});
test('同类招式同步后切回编辑器保持同步结果，关闭同步可以比较不同连段',()=>{
 const p=page();p.click('compare-copy');const state=p.ui.getComparisonState(),first=state.baselineId,second=state.activeId;p.change('shots','2','number');assert(p.ui.getComparisonRows().every(r=>r.result.hitCount===4));p.click('compare-select:'+first);assert.equal(p.ui.getState().context.shots,2);
 p.change('compareSync','','checkbox',false);p.change('shots','3','number');const other=p.ui.getComparisonRows().find(r=>r.id===second);assert.equal(other.result.hitCount,4);assert.equal(other.percent,null);assert.match(p.root.innerHTML,/招式／口径不同/);
});
test('降低炼化解锁阶段不会悄悄丢词条，百龙孔不足清空珠子并提示',()=>{
 const p=page();p.change('weaponType','long_sword');const w=D.weapons.find(w=>w.type==='long_sword'&&w.rarity===10&&w.rampageSlot===2&&W.catalog(D,w).some(r=>r.category===6));p.change('weaponId',w.id);p.change('augmentMode','custom');p.change('augmentUnlocks',String(W.unlocks(D,w).length));
 const rows=W.catalog(D,w),atk=rows.filter(r=>r.category===1).sort((a,b)=>b.cost-a.cost)[0];p.change('augmentCategory1',atk.id+':'+atk.values[0].index);const before=p.ui.getState().loadout.weaponConfig;p.change('augmentUnlocks','0');assert.deepEqual(p.ui.getState().loadout.weaponConfig,before);assert(p.toasts.some(t=>t.includes('怪异槽不足')));
 p.change('augmentCategory1','');const rampage=rows.find(r=>r.category===6);p.change('augmentCategory6',rampage.id+':'+rampage.values[0].index);const pearl=D.rampageDecorations.find(d=>d.slot===3);p.change('rampage',String(pearl.gameId));assert.equal(p.ui.getState().loadout.rampageDecorationId,pearl.gameId);p.change('augmentMode','none');assert.equal(p.ui.getState().loadout.rampageDecorationId,0);assert(p.toasts.some(t=>t.includes('百龙孔缩小')));
});
test('复制后换武器保留装备技能，切换独立武器类型不会串用专属增益',()=>{
 const p=page(),t=training[2].loadoutPlan;p.ui.importResult(t.request,t.result);p.click('compare-copy');const second=p.ui.getComparisonState().activeId,first=p.ui.getComparisonState().baselineId;p.change('weaponType','great_sword');assert.equal(p.ui.getState().loadout.skills[0],7);assert.equal(p.ui.getState().loadout.equipment.armors.length,5);p.change('weaponBuff','','checkbox',true);p.click('compare-select:'+first);assert.equal(p.ui.getState().context.weaponBuff,false);p.click('compare-select:'+second);assert.equal(p.ui.getState().context.weaponBuff,true);
});
const browserStore=()=>{const values=new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),values};};
test('刷新恢复两套配装、目标、连段、技能触发和高级修正，基准与独立状态保持',()=>{
 const store=browserStore(),p=page(store),t=training[2].loadoutPlan;p.ui.importResult(t.request,t.result);p.change('demonMode','demon');p.change('motionId',training.find(t=>t.id==='spiralDemonBaseline').motionId);p.click('append-motion');p.click('append-motion');
 p.change('monsterId','001_00');p.change('partId','1');p.change('spiritbird','20','number');p.change('scroll','blue');p.change('redHealth','high');p.change('frenzy','overcome');p.change('burst','full');p.change('maxMight','','checkbox',true);p.change('questMultiplier','0.85','number');p.change('extraRaw','12','number');
 p.click('compare-copy');p.change('compareName','刷新后第二套');p.change('compareSync','','checkbox',false);p.change('scroll','red');p.change('shots','3','number');p.click('compare-baseline:'+p.ui.getComparisonState().activeId);const before=p.ui.getState(),saved=p.ui.getComparisonState(),total=p.ui.getResult().totals.expected;
 const fresh=page(store);assert.deepEqual(JSON.parse(JSON.stringify(fresh.ui.getState())),JSON.parse(JSON.stringify(before)));assert.equal(fresh.ui.getComparisonState().cases.length,2);assert.equal(fresh.ui.getComparisonState().baselineId,saved.baselineId);assert.equal(fresh.ui.getComparisonState().syncActions,false);assert.equal(fresh.ui.getResult().totals.expected,total);fresh.click('compare-select:'+saved.cases[0].id);assert.equal(fresh.ui.getState().context.scroll,'blue');assert.equal(fresh.ui.getState().context.shots,1);assert.equal(fresh.ui.getState().context.spiritbird,20);
});
test('刷新保留轻弩弹种、速射和命中口径；失效的单个设置不会重置目标和道具',()=>{
 const store=browserStore(),p=page(store);p.click('current');p.change('motionId','ammo:light_bowgun:IceKantsu');p.change('rapid','','checkbox',true);p.change('pierceHits','4','number');p.change('unit','magazine');p.change('magazineOverride','5','number');p.change('spiritbird','20','number');p.change('monsterId','001_00');const before=p.ui.getState(),fresh=page(store);assert.deepEqual(JSON.parse(JSON.stringify(fresh.ui.getState())),JSON.parse(JSON.stringify(before)));assert.equal(fresh.ui.getResult().hitCount,40);
 const raw=JSON.parse(store.getItem('sunbreak-forge-damage-v1'));raw.comparison.cases[0].context.shots=1.5;raw.comparison.cases[0].selection=[{id:'removed:motion',repeat:1}];raw.comparison.cases[0].meta.motionId='removed:motion';store.setItem('sunbreak-forge-damage-v1',JSON.stringify(raw));const repaired=page(store);assert.equal(repaired.ui.getState().context.shots,1);assert.equal(repaired.ui.getState().context.monsterId,'001_00');assert.equal(repaired.ui.getState().context.spiritbird,20);assert.notEqual(repaired.ui.getState().motionId,'removed:motion');assert(repaired.ui.getResult());
});
test('存储不可用或记录损坏时仍能计算，不保存无效数字覆盖上次可用设置',()=>{
 const broken=page({getItem:()=>'{bad',setItem:()=>{throw Error('quota');}});assert.equal(broken.ui.getResult().totals.normal,107);broken.change('spiritbird','20','number');assert.equal(broken.ui.getResult().totals.normal,113);assert.equal(broken.toasts.filter(s=>s.includes('未能保存')).length,1);
 const store=browserStore(),p=page(store);p.change('spiritbird','20','number');p.change('shots','1.5','number');const fresh=page(store);assert.equal(fresh.ui.getState().context.shots,1);assert.equal(fresh.ui.getResult().totals.normal,113);
});
test('特殊双会心显示两侧原生值和实际概率，无技能也能选择怪物狂龙克服，刷新保持',()=>{
 const store=browserStore(),p=page(store);p.change('weaponType','heavy_bowgun');p.change('weaponId','HeavyBowgun:458');p.change('motionId','ammo:heavy_bowgun:Normal1');assert.match(p.root.innerHTML,/原生 15% \/ -35%/);assert.match(p.root.innerHTML,/正会心 15% · 负会心 35% · 普通 50%/);assert.match(p.root.innerHTML,/负会心伤害/);assert.match(p.root.innerHTML,/狂龙病毒（怪物施加）/);
 p.change('frenzy','overcome');assert.equal(p.ui.getResult().panel.affinity,65);assert.match(p.root.innerHTML,/正会心 65% · 负会心 0% · 普通 35%/);const fresh=page(store);assert.equal(fresh.ui.getState().context.frenzy,'overcome');assert.equal(fresh.ui.getResult().chances.negative.max,0);assert.equal(fresh.ui.getResult().panel.affinity,65);
});
test('三种猫饭Lv1～4选项立即计算，拒绝重复；共用比较方案且刷新恢复',()=>{
 const store=browserStore(),p=page(store);p.change('dangoMealId0','booster');p.change('dangoMealLevel0','4');assert.equal(p.ui.getResult().panel.attack,325);p.change('dangoMealId1','resist_fire_large');p.change('dangoMealLevel1','3');p.click('compare-copy');assert(p.ui.getComparisonRows().every(r=>r.result.panel.attack===325));
 p.change('dangoMealId2','marksman');p.change('dangoMealLevel2','2');const fresh=page(store);assert.deepEqual(JSON.parse(JSON.stringify(fresh.ui.getState())),JSON.parse(JSON.stringify(p.ui.getState())));assert.equal(fresh.ui.getComparisonState().cases.length,2);assert.match(fresh.root.innerHTML,/猫饭团子/);assert.match(fresh.root.innerHTML,/Lv4/);
 const before=fresh.ui.getState();fresh.change('dangoMealId2','booster');assert.deepEqual(fresh.ui.getState(),before);assert(fresh.toasts.some(t=>t.includes('重复')));
});
test('团子低血条件与各套无伤互斥，随机射击术可选择未强化或已强化分支',()=>{
 const p=page();p.change('fullHealth','','checkbox',true);p.click('compare-copy');p.change('dangoMealId0','heroics');p.change('dangoMealLevel0','2');p.change('dangoHeroicsActive','','checkbox',true);assert(p.ui.getComparisonRows().every(r=>r.context.fullHealth===false&&r.result.panel.attack===418));
 p.change('fullHealth','','checkbox',true);assert(p.ui.getComparisonRows().every(r=>!r.context.dangoHeroicsActive));p.change('dangoMealId0','marksman');p.change('weaponType','heavy_bowgun');p.change('weaponId','HeavyBowgun:344');p.change('motionId','ammo:heavy_bowgun:Normal1');p.change('dangoProc','base');assert.equal(p.ui.getResult().totals.normal,58);p.change('dangoProc','boosted');assert.equal(p.ui.getResult().totals.normal,63);
});
function comparisonRow(p,id){return p.root.innerHTML.match(new RegExp('<tr[^>]*><td><button[^>]*data-damage-action="compare-select:'+id+'"[\\s\\S]*?</tr>'))?.[0]||'';}
test('一套有气血觉醒另一套没有，复制后摘要与伤害仅在持有技能的方案发动',()=>{
 const store=browserStore(),p=page(store);for(const [id,lv]of [[232,2],[219,3],[9,3]])p.root.change({target:{dataset:{damageSkill:String(id)},value:String(lv)}});p.change('bloodAwakening','2');p.change('burst','full');p.change('maxMight','','checkbox',true);const first=p.ui.getComparisonState().activeId;p.click('compare-copy');const second=p.ui.getComparisonState().activeId;for(const id of [232,219,9])p.root.change({target:{dataset:{damageSkill:String(id)},value:'0'}});
 assert.match(comparisonRow(p,first),/气血觉醒阶段2/);assert(!/气血觉醒|连击|精神抖擞/.test(comparisonRow(p,second)));p.click('compare-select:'+first);p.click('compare-conditions');const row=p.ui.getComparisonRows().find(r=>r.id===second);assert.equal(row.context.bloodAwakening,0);assert.equal(row.context.burst,'off');assert.equal(row.context.maxMight,false);assert.equal(row.result.panel.attack,310);assert.equal(row.result.totals.normal,107);
 p.click('compare-select:'+second);const fresh=page(store);assert(!/气血觉醒|连击|精神抖擞/.test(comparisonRow(fresh,second)));assert.equal(fresh.ui.getState().context.bloodAwakening,0);assert.equal(fresh.ui.getResult().context.bloodAwakening,0);
});
test('旧记录和红血偏好仍保留，但比较摘要只展示当前方案适用的技能触发',()=>{
 const store=browserStore(),p=page(store);p.click('compare-copy');const state=p.ui.getComparisonState(),second=state.activeId,raw=JSON.parse(store.getItem('sunbreak-forge-damage-v1'));raw.comparison.cases.find(r=>r.id===second).context={...raw.comparison.cases.find(r=>r.id===second).context,bloodAwakening:2,frost:3,burst:'full',maxMight:true,coalescence:true,fullHealth:false,redHealth:'high',frenzy:'overcome',weaponBuff:true,elementReload:true};store.setItem('sunbreak-forge-damage-v1',JSON.stringify(raw));const fresh=page(store),html=comparisonRow(fresh,second);assert(!/气血觉醒|寒气|连击|精神抖擞|因祸得福|武器增益|属性强化装填/.test(html));assert(!/红血/.test(html));assert.match(html,/狂龙 克服/);assert.equal(fresh.ui.getResult().panel.affinity,15);assert.equal(fresh.ui.getState().context.redHealth,'high');
 const baseline=fresh.ui.getResult().panel;
 const level=(id,value)=>fresh.root.change({target:{dataset:{damageSkill:String(id)},value:String(value)}});
 level(233,3);assert.match(comparisonRow(fresh,second),/奋斗（红血≥60%）/);assert(fresh.ui.getResult().panel.element>baseline.element);assert(fresh.ui.getResult().panel.affinity>baseline.affinity);
 level(233,0);assert(!/红血|奋斗/.test(comparisonRow(fresh,second)));assert.equal(fresh.ui.getResult().panel.element,baseline.element);assert.equal(fresh.ui.getResult().panel.affinity,baseline.affinity);assert.equal(fresh.ui.getState().context.redHealth,'high');
 level(3,1);assert.match(comparisonRow(fresh,second),/怨恨（有红血）/);assert(!/60%|奋斗/.test(comparisonRow(fresh,second)));assert(fresh.ui.getResult().panel.attack>baseline.attack);
 let picker=fresh.root.innerHTML.match(/<select data-damage-field="redHealth"[\s\S]*?<\/select>/)[0];assert.match(picker,/有红血/);assert(!/60%/.test(picker));
 fresh.change('redHealth','low');assert.equal(fresh.ui.getState().context.redHealth,'low');assert.match(comparisonRow(fresh,second),/怨恨（有红血）/);
 level(3,0);level(225,2);assert(!/红血|怨恨|奋斗/.test(comparisonRow(fresh,second)));assert.equal(fresh.ui.getState().context.redHealth,'low');
 level(233,3);assert.match(comparisonRow(fresh,second),/奋斗（红血＜60%）/);const again=page(store);assert.equal(again.ui.getState().context.redHealth,'low');assert.match(comparisonRow(again,second),/奋斗（红血＜60%）/);
 again.change('redHealth','none');assert(!/红血|奋斗/.test(comparisonRow(again,second)));
});
test('复制兼容轻弩状态显示实际增益和跳过原因，刷新后各方案保留各自有效状态',()=>{
 const store=browserStore(),p=page(store);p.click('current');p.change('motionId','ammo:light_bowgun:Normal1');p.click('compare-copy');const raw=JSON.parse(store.getItem('sunbreak-forge-damage-v1')),first=raw.comparison.cases[0],second=raw.comparison.cases[1];
 const setup=W.initialSwitchSkills(D,first.loadout.weaponId);for(const id of [68,141,72]){const index=W.switchGroups(D,first.loadout.weaponId).findIndex(g=>g.some(s=>s.id===id));setup.red[index]=id;setup.blue[index]=id;}
 first.loadout.weaponConfig.switchSkills=setup;second.loadout.weaponConfig.switchSkills=W.initialSwitchSkills(D,second.loadout.weaponId);for(const key of ['weaponBuff','elementReload','criticalFirepower'])first.context[key]=true;raw.comparison.activeId=first.id;store.setItem('sunbreak-forge-damage-v1',JSON.stringify(raw));
 const fresh=page(store);fresh.click('compare-conditions');assert.match(fresh.root.innerHTML,/复制条件与兼容武器状态/);const html=comparisonRow(fresh,second.id);assert.match(html,/复制时跳过/);assert.match(html,/当前朱之书未装备属性强化装填/);assert.match(comparisonRow(fresh,first.id),/扇旋移动/);
 fresh.click('compare-select:'+second.id);const input=fresh.root.innerHTML.match(/<input[^>]*data-damage-field="elementReload"[^>]*>/)[0];assert(!/checked/.test(input));assert.match(input,/disabled/);assert.equal(fresh.ui.getResult().context.weaponBuff,false);
 const again=page(store);assert.equal(again.ui.getState().context.elementReload,false);assert.equal(again.ui.getComparisonRows().find(r=>r.id===first.id).result.context.weaponBuff,true);
});
test('太刀武器专属状态通过复制按钮同步，比较摘要和刷新恢复一致',()=>{
 const store=browserStore(),p=page(store);p.change('weaponType','long_sword');p.click('compare-copy');const first=p.ui.getComparisonState().baselineId,second=p.ui.getComparisonState().activeId;p.change('gauge','3');p.click('compare-conditions');assert(p.ui.getComparisonRows().every(r=>r.context.gauge===3));assert.match(comparisonRow(p,first),/气刃 红/);p.click('compare-select:'+first);assert.equal(p.ui.getState().context.gauge,3);const fresh=page(store);assert.equal(fresh.ui.getState().context.gauge,3);assert.equal(fresh.ui.getComparisonRows().find(r=>r.id===second).result.panel.attack,p.ui.getResult().panel.attack);
});
