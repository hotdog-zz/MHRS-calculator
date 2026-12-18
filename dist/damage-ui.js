/* Chinese damage workspace. Last usable inputs persist in this browser. */
(function(root){
'use strict';
const F=root.ForgeDamage,W=root.ForgeWeaponOptions,B=root.ForgeDamageCompare;
const clone=v=>JSON.parse(JSON.stringify(v));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LABELS={cut:'切断',impact:'打击',shot:'弹',fire:'火',water:'水',thunder:'雷',ice:'冰',dragon:'龙'};
const num=n=>Number.isInteger(n)?String(n):Number(n.toFixed(2)).toLocaleString('zh-CN',{maximumFractionDigits:2});
function create({data,catalog,element,bridge={}}){
 let loadout=F.manualLoadout(data,'DualBlades:481'),c=F.defaults(),motionId='dual_blades:0:2',sequence=[],weaponSearch='',monsterSearch='',motionSearch='',skillChoice=0,lastResult=null,weaponType='dual_blades';
 let openDetails=new Set();const composing=new Set(),weaponBuffs=new Map(),searchFields=['weaponSearch','monsterSearch','motionSearch'];
 const comparison=B.create({data,catalog});let compareOpen=false,compareSort='order';
 comparison.add({name:'方案 1',loadout,context:c,selection:{id:motionId}});
 let storage=null,lastSaved='',storageWarning=false;try{storage=bridge.storage??root.localStorage;}catch{}
 const STORAGE_KEY='sunbreak-forge-damage-v1';
 const skillName=id=>data.skills.find(s=>s.id===+id)?.name||String(id);
 const options=(items,selected)=>items.map(([value,label])=>'<option value="'+esc(value)+'"'+(String(value)===String(selected)?' selected':'')+'>'+esc(label)+'</option>').join('');
 const select=(field,label,items,selected=c[field])=>'<label>'+label+'<select data-damage-field="'+field+'"'+(items.length?'':' disabled')+'>'+(items.length?options(items,selected):'<option value="">未找到匹配项</option>')+'</select></label>';
 const input=(field,label,value=c[field],min=0,max=10000,step=1)=>'<label>'+label+'<input data-damage-field="'+field+'" type="number" value="'+esc(value??'')+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
 const check=(field,label)=>'<label class="damage-check"><input type="checkbox" data-damage-field="'+field+'"'+(c[field]?' checked':'')+'><span>'+label+'</span></label>';
 const weaponCheck=(field,label)=>{
  const enabled=F.conditionAvailable(loadout,field,c),reason=F.weaponStateIssue(loadout,field,c)||'未持有对应技能';
  return '<label class="damage-check"><input type="checkbox" data-damage-field="'+field+'"'+(enabled&&c[field]?' checked':'')+(enabled?'':' disabled')+'><span>'+label+(enabled?'':'（'+esc(reason)+'）')+'</span></label>';
 };
 const rate=(min,max=min)=>num(min)+(min!==max?'～'+num(max):'')+'%';
 const probabilityText=r=>['positive','negative','normal'].map((k,i)=>['正会心','负会心','普通'][i]+' '+rate(r.chances[k].min,r.chances[k].max)).join(' · ');
 const details=(id,title,body)=>'<details id="'+id+'"'+(openDetails.has(id)?' open':'')+'><summary>'+title+'</summary>'+body+'</details>';
 function legalMotions(l=loadout,ctx=c){
  ctx=F.activeConditions(l,ctx);
  const w=data.weapons.find(w=>w.id===l.weaponId),extra=catalog.weaponExtras[w.id]||{},setup=l.weaponConfig.switchSkills;
  return F.availableMotions(data,catalog,l).filter(m=>{
   if(m.ammo&&!m.ammo.arrow&&!extra.bullet_equip_flag_list?.[m.ammo.index])return false;
   if(w.type==='dual_blades'&&m.state!=={normal:'',archdemon:'鬼人强化',demon:'鬼人化',feral:'鬼人化【兽】'}[ctx.demonMode])return false;
   if(m.rule==='bowChargeShot'&&+(m.jpName.match(/[1-4]/)?.[0]||ctx.charge)>Math.min(4,(extra.bow_default_charge_lv_limit||3)+(l.skills[28]?1:0)))return false;
   if(setup?.mode==='custom'&&m.flags?.wirebug&&W.switchGroups(data,w.id).flat().some(s=>m.name.includes(s.name)&&!setup[ctx.scroll].includes(s.id)))return false;
   return true;
  });
 }
 const matches=(query,...names)=>names.some(name=>String(name||'').toLowerCase().includes(query.trim().toLowerCase()));
 function motions(){return legalMotions().filter(m=>matches(motionSearch,m.name,m.jpName));}
 function weaponChoices(){return data.weapons.filter(v=>v.type===weaponType&&(v.rarity===10||v.id===loadout.weaponId)&&matches(weaponSearch,v.name,v.nameEn)).map(v=>[v.id,v.name]);}
 function monsterChoices(){return catalog.monsters.filter(m=>matches(monsterSearch,m.name,m.nameEn)).map(m=>[m.id,m.name]);}
 function paint(html,partial){
  if(partial&&element.ownerDocument){
   const template=element.ownerDocument.createElement('template');template.innerHTML=html;
   const fragments=[...template.content.querySelectorAll('[data-damage-fragment]')],targets=fragments.map(f=>element.querySelector('[data-damage-fragment="'+f.getAttribute('data-damage-fragment')+'"]'));
   if(fragments.length&&targets.every(Boolean)){fragments.forEach((f,i)=>{targets[i].innerHTML=f.innerHTML;});return;}
  }
  element.innerHTML=html;
 }
 function remember(){if(element.querySelectorAll)openDetails=new Set([...element.querySelectorAll('details[open]')].map(d=>d.id));}
 function render(partial=false){
  composing.clear();remember();const w=data.weapons.find(w=>w.id===loadout.weaponId),extra=catalog.weaponExtras[w.id]||{},gun=!!W.BOWGUN[w.type],melee=!gun&&w.type!=='bow';
  const monster=catalog.monsters.find(m=>m.id===c.monsterId)||catalog.monsters.find(m=>m.id==='131_00');c.monsterId=monster.id;
  const part=monster.parts.find(p=>p.id===+c.partId)||monster.parts[0];c.partId=part.id;
  const phase=part.phases.find(p=>p.index===+c.phase)||part.phases[0];c.phase=phase.index;
  const legal=legalMotions(),available=motions();if(!legal.some(m=>m.id===motionId))motionId=available[0]?.id||legal[0]?.id||'';
  if(gun&&c.rapid&&!extra.rapid_shot_list?.includes(catalog.motions.find(m=>m.id===motionId)?.ammo?.enum))c.rapid=false;
  comparison.update(comparison.snapshot().activeId,{loadout,context:c,selection:sequence.length?sequence:{id:motionId},meta:{motionId,sequence,weaponSearch,motionSearch,weaponBuffs:[...weaponBuffs]}});
  const {result,error}=comparison.evaluate(comparison.snapshot().activeId);
  lastResult=result||null;let panel=result?.panel;if(!panel){try{panel=F.panels(data,catalog,loadout,c);}catch{panel=F.panels(data,catalog,loadout,F.defaults());}}const selected=catalog.motions.find(m=>m.id===motionId),skills=Object.entries(loadout.skills).sort((a,b)=>b[1]-a[1]||a[0]-b[0]);
  let html='<div class="damage-heading"><div><span class="damage-kicker">曙光 · 最终内容版</span><h1>伤害计算</h1><p>选定配装、目标与招式，查看每一击的结果。</p></div><button class="outline-button" data-damage-action="planner">返回配装工房</button></div>';
  html+='<section class="damage-loadout-strip" data-damage-fragment="loadout"><div><span class="damage-source">'+esc((loadout.trial?'手动试算 · ':'配装已校验 · ')+loadout.source)+'</span><h2>'+esc(w.name)+'</h2><p>'+esc(w.typeName)+' · '+esc(W.label(data,{weaponId:w.id,weaponConfig:loadout.weaponConfig}))+'</p></div><div class="damage-strip-stats"><span>面板攻击<strong>'+num(panel.attack)+'</strong></span><span>'+(gun?'弹药属性系数':'面板属性')+'<strong>'+num(panel.element)+(gun?'%':'')+'</strong></span><span>'+(w.negativeAffinity<0?'面板会心（正侧）':'基础会心')+'<strong>'+num(panel.affinity)+'%</strong>'+(w.negativeAffinity<0?'<small>原生 '+w.affinity+'% / '+w.negativeAffinity+'%</small>':'')+'</span></div><div class="damage-strip-buttons"><button data-damage-action="current" class="outline-button">使用配装页武器</button><button data-damage-action="planner" class="outline-button">从结果卡导入技能</button></div></section>';
  html+=comparisonHTML();
  html+='<div class="damage-workspace"><aside class="damage-controls">';
  let weaponBody='<div class="damage-pair">'+select('weaponType','武器类型',[...new Map(data.weapons.map(w=>[w.type,w.typeName])).entries()],weaponType)+'<label>搜索武器<input type="search" data-damage-field="weaponSearch" value="'+esc(weaponSearch)+'" placeholder="输入中文名称"></label></div>';
  weaponBody+='<div data-damage-fragment="weapon">'+select('weaponId','手动更换武器（无炼化）',weaponChoices(),w.id);
  if(gun)weaponBody+=select('part','枪管／零件',W.BOWGUN[w.type],loadout.weaponConfig.bowgun);
  weaponBody+=augmentationHTML(w)+'</div>';
  html+='<section class="damage-card"><h2>配装与技能</h2>'+details('damageWeapon','更换武器、炼化与配件',weaponBody);
  html+='<div data-damage-fragment="skills"><div class="damage-skill-chips">'+(skills.length?skills.map(([id,level])=>'<span>'+esc(skillName(id))+' <b>'+level+'</b></span>').join(''):'<span class="damage-empty-chip">当前没有装备技能</span>')+'</div>';
  let skillBody=skills.map(([id,level])=>'<div class="damage-skill-row"><span>'+esc(skillName(id))+'</span><input aria-label="'+esc(skillName(id))+'等级" type="number" min="0" max="'+data.skills.find(s=>s.id===+id).max+'" value="'+level+'" data-damage-skill="'+id+'"></div>').join('');
  skillBody+='<div class="damage-skill-add"><select aria-label="添加伤害技能" data-damage-field="skillChoice">'+options(data.skills.map(s=>[s.id,s.name]),skillChoice)+'</select><button data-damage-action="add-skill">添加技能</button></div><button class="damage-text-button" data-damage-action="clear-skills">清空全部技能</button>';
  html+=details('damageSkills','手动调整技能',skillBody)+'</div></section>';
  html+='<section class="damage-card"><div class="damage-card-title"><h2>攻击目标 <small>所有方案共用</small></h2><button class="damage-text-button" data-damage-action="frog">训练场青蛙</button></div><label>搜索怪物<input type="search" data-damage-field="monsterSearch" value="'+esc(monsterSearch)+'" placeholder="怪物名称"></label>';
  html+='<div data-damage-fragment="monster">'+select('monsterId','怪物',monsterChoices());
  html+='<div class="damage-pair">'+select('partId','部位',monster.parts.map(p=>[p.id,p.name]))+select('phase','部位状态',part.phases.map(p=>[p.index,p.label==='阶段 0'?'基础阶段（0）':p.label]))+'</div>';
  html+=check('enraged','愤怒状态 · 伤害倍率 ×'+num(monster.rage.incomingDamageMultiplier));
  html+='<div class="damage-hitzones">'+Object.entries(LABELS).map(([key,name])=>'<div><span>'+name+'</span><b>'+phase.hitzones[key]+'</b></div>').join('')+'</div><p class="damage-note">状态编号对应肉质阶段；愤怒倍率独立计算。</p></div></section>';
  html+='<section class="damage-card"><h2>招式与连段</h2>';
  const weaponContext=F.activeConditions(loadout,c);
  html+='<div data-damage-fragment="stance">';if(w.type==='dual_blades')html+=select('demonMode','双刀状态',[['normal','普通'],['archdemon','鬼人强化'],['demon','鬼人化'],['feral','鬼人化【兽】']].filter(([mode])=>F.conditionAvailable(loadout,'demonMode',{...c,demonMode:mode})),weaponContext.demonMode);
  html+='</div><label>搜索招式<input data-damage-field="motionSearch" type="search" value="'+esc(motionSearch)+'" placeholder="例如：螺旋斩、通常弹"></label><div data-damage-fragment="motion">'+select('motionId','选择招式／弹药',available.map(m=>[m.id,m.name+(m.hits.length>1?' · '+m.hits.length+'段':'')]),motionId);
  if(selected?.ammo){const a=selected.ammo;if(a.piercing)html+=input('pierceHits','每颗弹实际贯穿命中次数',c.pierceHits,1,100);if(gun){const rapid=extra.rapid_shot_list?.includes(a.enum);if(rapid)html+=check('rapid','速射 · 每轮'+a.rapidCount+'颗弹');else if(c.rapid)c.rapid=false;html+=select('unit','统计单位',[['tick','单次伤害判定'],['bullet','一颗弹'],['shot','一次扣扳机／一轮速射'],['magazine','一梭子']]);if(c.unit==='magazine')html+=input('magazineOverride','本次装填数（按游戏面板填写）',c.magazineOverride||extra.bullet_num_list[a.index]||1,1,100);}}
  html+='<div class="damage-pair">'+input('shots',gun?'重复射击次数':'连段重复次数',c.shots,1,100)+(melee?select('sharpness','当前斩味',[['auto','自动：含匠与斩味炼化'],...F.SHARPNESS.map((name,i)=>[i,name])]):'')+'</div>';
  if(w.type==='bow')html+=select('coating','瓶',[['none','无'],['close','接击瓶'],...(extra.bow_bottle_equip_flag_list?.[1]?[['power','强击瓶']]:[])])+weaponCheck('bowBoltBoost','箭强化已触发')+weaponCheck('bowDodge','刃鳞打磨接击瓶强化已触发');
  let weaponState='';if(w.type==='long_sword')weaponState+=select('gauge','气刃颜色',[[0,'无色'],[1,'白'],[2,'黄'],[3,'红']]);if(w.type==='insect_glaive')weaponState+=select('extract','猎虫精华',[[0,'无'],[1,'单色'],[2,'双色'],[3,'三色']]);
  if(w.type==='gun_lance')weaponState+=weaponCheck('eruptingBuff','爆杭炮强化已触发');
  if(w.type==='charge_axe')weaponState+=check('chargedShield','盾牌强化（红盾）')+input('phialCount','实际命中瓶数',c.phialCount,0,6);
  if(w.type==='slash_axe')weaponState+=select('saMode','当前攻击模式',[['axe','斧模式'],['sword','剑模式']]);
  if(w.type==='heavy_bowgun')weaponState+=select('chargeShot','重弩蓄力',[[0,'不蓄力'],[1,'蓄力1'],[2,'蓄力2'],[3,'蓄力3']].filter(([stage])=>F.conditionAvailable(loadout,'chargeShot',{...c,chargeShot:stage})),weaponContext.chargeShot);
  if(['great_sword','light_bowgun','bow','lance'].includes(w.type))weaponState+=weaponCheck('weaponBuff',{great_sword:'强化纳刀已触发',light_bowgun:'扇旋移动已触发',bow:'刚力挽弓已触发',lance:'锚泊蓄能（黄色）已触发'}[w.type]);
  if(w.type==='light_bowgun')weaponState+=weaponCheck('elementReload','属性强化装填')+weaponCheck('criticalFirepower','有效射击法');
  if(weaponState)html+=details('damageWeaponState','武器专属状态',weaponState);
  html+='<button class="damage-secondary-button" data-damage-action="append-motion">加入自定义连段</button>';
  if(sequence.length)html+='<div class="damage-sequence">'+sequence.map((s,i)=>'<div><span>'+esc(catalog.motions.find(m=>m.id===s.id)?.name)+'</span><button aria-label="删除第'+(i+1)+'个招式" data-damage-remove="'+i+'">×</button></div>').join('')+'<button class="damage-text-button" data-damage-action="clear-sequence">使用单个招式</button></div>';
  html+='<p class="damage-note">多段招式自带完整命中序列；统计按所选斩味计算，未自动模拟磨刀与斩味随机消耗。</p></div></section>';
  html+='<section class="damage-card" data-damage-fragment="conditions"><h2>技能发动条件</h2>'+select('scroll','当前切换之书',[['red','朱之书'],['blue','苍之书']]);
  const n=id=>loadout.skills[id]||0;
  if(n(2))html+=check('fullHealth','无伤：体力全满');if(n(3)||n(233)||n(225))html+=select('redHealth','体力红色槽',n(233)?[['none','无红血'],['low','有红血，低于60%'],['high','红血达到60%']]:[['none','无红血'],['low','有红血']],n(233)?c.redHealth:c.redHealth==='none'?'none':'low');
  html+=select('frenzy',n(205)?'狂龙症【蚀】':'狂龙病毒（怪物施加）',[['off','未发动／未克服'],['infected','感染中'],['overcome','已克服']]);
  if(w.negativeAffinity<0)html+='<p class="damage-note">特殊双会心：原生正会心 '+w.affinity+'%、负会心 '+(-w.negativeAffinity)+'%。未克服先判负会心；克服后负侧转正，再加'+(n(205)?[20,25,25][n(205)-1]:15)+'%克服加成。下方实际概率包含弱点特效等；P＝0 时全部普通命中。</p>';
  if(n(219))html+=select('burst','连击',[['off','未发动'],['opening','已发动 · 未满5次'],['full','已满5次命中'],['build','从零开始逐击叠层']]);
  if(n(91))html+=select('fortify','不屈次数',[[0,'未触发'],[1,'1次'],[2,'2次']]);
  if(n(201))html+=select('qurio','伏魔噬生虫数量',[[1,'1只'],[2,'2只'],[3,'3只']]);
  if(n(232))html+=select('bloodAwakening','气血觉醒',[[0,'未发动'],[1,'第一阶段'],[2,'第二阶段']]);
  if(n(228))html+=select('frost','寒气强化档位（整段固定）',[[0,'未发动'],[1,'低档'],[2,'中档'],[3,'高档']].filter(([stage])=>stage<=n(228)));
  if(n(229))html+=check('conversionBuff','龙气转换：已在苍书叠满耐性增益');
  const bools=[[1,'enraged','挑战者：随目标愤怒状态'],[4,'resuscitate','死里逃生已发动'],[8,'latentPower','力量解放已发动'],[9,'maxMight','精神抖擞已发动'],[36,'guard','攻击守势已发动'],[37,'draw','拔刀术已发动'],[42,'sliding','滑走强化已发动'],[90,'adrenaline','火场怪力已发动'],[102,'dragonheart','龙气活性已发动'],[104,'wallRunner','墙面移动攻击提升已发动'],[105,'counterstrike','逆袭已发动'],[204,'coalescence','因祸得福已发动'],[207,'sneak','从怪物背后攻击'],[208,'adrenalineRush','巧击已发动'],[213,'foray','目标满足攻势条件'],[215,'grinder','打磨术【锐】已发动'],[224,'statusHit','本次命中触发异常累积'],[235,'inspiration','激励已发动']];
  for(const [id,key,label]of bools)if(n(id)&&id!==1)html+=check(key,label);
  if(!skills.some(([id])=>F.CONDITION_SKILLS.has(+id)))html+='<p class="damage-note">当前技能以常驻效果为主，无需额外勾选触发条件。</p>';
  html+='</section>';
  html+='<section class="damage-card" data-damage-fragment="food">'+details('damageFood','猫饭团子 · 最多3种',dangoHTML(w))+'</section>';
  let advanced='<div class="damage-pair">'+input('questMultiplier','任务整体伤害倍率',c.questMultiplier,0,10,0.01)+select('distance','远程物理距离修正',[[1,'临界距离 ×1.0'],[0.8,'近距离 ×0.8'],[0.2,'远距离 ×0.2']])+'</div>';
  advanced+='<p class="damage-note">目标、任务倍率、道具、花鸟与旋律为所有方案共用；距离、其他增加值与面板覆盖各自保留。</p>';
  if(c.dangoBombardier!==1&&!F.dangoLevel(c,'bombardier'))advanced+=input('dangoBombardier','旧版自定义炮击倍率（选择团子等级后停用）',c.dangoBombardier,1,1.4,0.01);
  if(c.dangoAttack&&!F.dangoLevel(c,'booster'))advanced+=input('dangoAttack','旧版团子攻击增加（选择短催后停用）',c.dangoAttack,0,100);
  advanced+=check('powercharm','携带力量护符 +6')+check('powertalon','携带力量之爪 +9')+select('drug','鬼人药',[[0,'无'],[5,'鬼人药 +5'],[7,'鬼人药G +7']])+check('seed','怪力种子 +10')+check('powder','鬼人粉尘 +10')+input('spiritbird','攻击鬼火鸟增加值',c.spiritbird,0,100)+select('attackSong','攻击旋律',[[1,'无'],[1.1,'攻击力提升 ×1.1']])+select('elementSong','属性旋律',[[1,'无'],[1.1,'属性攻击力提升 ×1.1']])+check('infernalMelody','气炎旋律 ×1.2');
  advanced+='<div class="damage-pair">'+input('extraRaw','其他固定攻击增加',c.extraRaw,-1000,10000)+input('extraElement','其他固定属性增加',c.extraElement,-1000,10000)+input('extraAffinity','其他会心增加（%）',c.extraAffinity,-200,200)+input('rampageSpeciesMultiplier','<span class="damage-species-label" title="种族特效倍率设为 1 时自动计算，其他值覆盖自动倍率">种族倍率（1自动）</span>',c.rampageSpeciesMultiplier||1,1,1.5,0.01)+'</div>';
  advanced+=details('damageOverrides','用游戏面板值校准',input('rawOverride','覆盖面板攻击（含技能）',c.rawOverride??'',0,100000)+input('elementOverride',gun?'覆盖弹药属性系数（%）':'覆盖面板属性（含技能）',c.elementOverride??'',0,100000)+'<p class="damage-note">仅在排查差异时填写，留空恢复自动计算。</p>');
  advanced+=check('customTarget','手动输入肉质／吸收');if(c.customTarget)advanced+='<div class="damage-hz-inputs">'+Object.entries(LABELS).map(([key,label])=>input('hz_'+key,label,c.customHitzones?.[key]??phase.hitzones[key],0,1000)).join('')+'</div>';
  html+='<section class="damage-card" data-damage-fragment="advanced">'+details('damageAdvanced','共用道具、旋律与独立高级修正',advanced)+'</section>';
  html+='</aside><div class="damage-results" data-damage-fragment="results" aria-live="polite">';
  if(error)html+='<div class="damage-error" role="alert"><strong>需要调整当前设置</strong><p>'+esc(error)+'</p></div>';
  if(result){
   const r=result;html+='<div class="damage-result-heading"><div><span class="damage-kicker">'+esc(r.target.name)+' · '+esc(r.target.partName)+'</span><h2>'+esc(r.unit)+'伤害</h2></div><span class="damage-count">'+r.hitCount+' 次命中</span></div>';
   const showNegative=w.affinity<0||w.negativeAffinity<0||r.chances.negative.max>0;
   html+='<div class="damage-metric-grid'+(showNegative?' has-negative':'')+'">'+[['normal','非会心伤害'],['critical','正会心伤害'],...(showNegative?[['negative','负会心伤害']]:[]),['expected','期望伤害']].map(([key,label])=>'<article class="damage-metric '+(key==='expected'?'primary':'')+'"><span>'+label+'</span><strong>'+num(r.totals[key])+'</strong><small>'+(key==='expected'?'按逐击会心及团子随机概率加权':key==='critical'?'所有可会心命中均为正会心':key==='negative'?'物理×0.75，属性不减；实际概率另列':'所有可会心命中均未会心')+'</small></article>').join('')+'</div>';
   html+='<section class="damage-card damage-breakdown"><div><h3>伤害组成</h3><p>非会心口径 · 物理 '+num(r.totals.raw)+' ／ 属性 '+num(r.totals.element)+'</p></div><div class="damage-composition"><span style="width:'+Math.min(100,r.totals.raw/Math.max(1,r.totals.normal)*100)+'%"></span></div><div class="damage-result-tags"><span>'+probabilityText(r)+'</span>'+(melee?'<span>计算斩味 '+F.SHARPNESS[r.panel.sharpness]+'</span>':'')+'<span>朱／苍 '+(c.scroll==='red'?'朱':'苍')+'</span><span>'+esc(selected?.name||'自定义连段')+'</span></div><p class="damage-note">会心只改变允许会心的命中；固定伤害保持相同。期望伤害以当前已指定条件为前提。</p></section>';
   if(showNegative)html+='<p class="damage-negative">负会心概率 '+rate(r.chances.negative.min,r.chances.negative.max)+'；期望值按正会心、负会心、普通命中分别加权。'+(r.chances.negative.max===0?'当前不会触发负会心，负会心伤害仅供对照。':'')+'</p>';
   if(r.warnings.length)html+='<section class="damage-warnings"><h3>当前计算边界</h3><ul>'+r.warnings.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul></section>';
   let table='<div class="damage-table-wrap"><table><thead><tr><th>命中</th><th>招式／部位</th><th>动作值</th><th>物理</th><th>属性</th><th>非会心</th><th>正会心</th><th>负会心</th><th>正／负概率</th><th>期望</th></tr></thead><tbody>'+r.rows.map(row=>'<tr><td>'+row.index+'</td><td>'+esc(row.name)+'<small>'+esc(row.partName)+(gun?' · 弹丸'+row.packet:'')+'</small></td><td>'+num(row.mv)+'</td><td>'+num(row.raw)+'</td><td>'+num(row.element)+'</td><td>'+num(row.normal)+'</td><td>'+num(row.critical)+'</td><td>'+num(row.negative)+'</td><td>'+rate(row.criticalChances.positive*100)+' / '+rate(row.criticalChances.negative*100)+'</td><td>'+num(row.expected)+'</td></tr>').join('')+'</tbody></table></div><p class="damage-note">逐击物理、属性分别取整后相加；随机团子按各触发结果取整后加权。表格列出本次全部命中，已包含所选重复次数和一梭子装填数。</p>';
   html+='<section class="damage-card">'+details('damageRows','逐击伤害明细',table)+'</section>';
   if(r.rows.some(row=>row.dangoOutcomes.length>1)){
    const opened=openDetails.has('damageFoodBranches');let body='';
    if(opened)body='<p class="damage-note">每一行是一种团子触发组合；概率不含会心判定。正／负会心列固定该会心结果，期望列再计入实际会心概率。</p><div class="damage-table-wrap"><table><thead><tr><th>命中</th><th>团子组合概率</th><th>非会心</th><th>正会心</th><th>负会心</th><th>期望</th></tr></thead><tbody>'+r.rows.filter(row=>row.dangoOutcomes.length>1).flatMap(row=>row.dangoOutcomes.map(b=>'<tr><td>'+row.index+'</td><td>'+rate(b.probability*100)+'</td><td>'+num(b.normal)+'</td><td>'+num(b.critical)+'</td><td>'+num(b.negative)+'</td><td>'+num(b.expected)+'</td></tr>')).join('')+'</tbody></table></div>';
    html+='<section class="damage-card"><details id="damageFoodBranches" data-damage-lazy="'+(opened?'ready':'pending')+'"'+(opened?' open':'')+'><summary>团子随机触发结果</summary>'+body+'</details></section>';
   }
   let allocation='<p class="damage-note">可为每次命中指定不同部位，适合贯穿路径；默认全部命中上方所选部位及状态；其他落点使用各部位基础阶段。</p>';
   allocation+=r.rows.slice(0,100).map((row,i)=>'<label class="damage-allocation-row"><span>第'+(i+1)+'击</span><select data-damage-hitpart="'+i+'">'+options([[c.partId,'同主目标 · '+part.name],...monster.parts.filter(p=>p.id!==c.partId).map(p=>[p.id,p.name])],c.hitParts?.[i]?.partId??c.partId)+'</select></label>').join('');
   html+='<section class="damage-card">'+details('damageAllocation','按命中分配部位',allocation)+'</section>';
  }
  html+='<section class="damage-method"><h3>结果如何计算</h3><p>配装导入使用实际生效技能等级，按当前武器和招式逐击计算物理、属性、会心及固定伤害。肉质、动作和规则按最终内容版整理；复杂规则尚未核验的动作不会输出猜测伤害。</p><p><a href="https://kuroyonhon.com/mhrisesb/d/dame.php" target="_blank" rel="noreferrer">公式与验证参考</a><a href="'+esc(monster.sourceUrl)+'" target="_blank" rel="noreferrer">当前怪物数据来源</a></p></section></div></div>';
  paint(html,partial);saveWorkspace();
 }
 function useCase(id){
  const entry=comparison.select(id);loadout=entry.loadout;c=comparison.context(id);weaponType=data.weapons.find(w=>w.id===loadout.weaponId).type;
  sequence=entry.selection.length>1||entry.meta.sequence?.length?clone(entry.selection):[];motionId=entry.selection[0]?.id||entry.meta.motionId||'';
  weaponSearch=entry.meta.weaponSearch||'';motionSearch=entry.meta.motionSearch||'';weaponBuffs.clear();for(const pair of entry.meta.weaponBuffs||[])weaponBuffs.set(...pair);
 }
 function restoreCase(id){useCase(id);render();}
 function savedContext(raw){
  const ctx=F.defaults(),enums={scroll:['red','blue'],redHealth:['none','low','high'],frenzy:['off','infected','overcome'],burst:['off','opening','full','build'],unit:['tick','bullet','shot','magazine'],coating:['none','close','power'],saMode:['axe','sword'],demonMode:['normal','archdemon','demon','feral'],dangoProc:['expected','base','boosted']};
  if(!raw||typeof raw!=='object')return ctx;
  for(const key of Object.keys(ctx)){
   const v=raw[key];if(v===undefined)continue;
   if(enums[key]?!enums[key].includes(v):typeof v!==typeof ctx[key])continue;
   if(typeof v==='number'&&!Number.isFinite(v))continue;
   if(key==='sharpness'&&v!=='auto'&&!/^[0-6]$/.test(v))continue;
   try{F.context({...ctx,[key]:v});ctx[key]=v;}catch{}
  }
  for(const [key,min,max,integer]of [['rawOverride',0,100000],['elementOverride',0,100000],['magazineOverride',1,100,true],['rampageSpeciesMultiplier',1,1.5],['customRage',0,10]]){
   const v=raw[key];if(typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max&&(!integer||Number.isInteger(v)))ctx[key]=v;
  }
  for(const key of ['inspiration','customTarget'])if(typeof raw[key]==='boolean')ctx[key]=raw[key];
  const monster=catalog.monsters.find(m=>m.id===ctx.monsterId)||catalog.monsters.find(m=>m.id==='131_00'),part=monster.parts.find(p=>p.id===ctx.partId)||monster.parts[0],phase=part.phases.find(p=>p.index===ctx.phase)||part.phases[0];ctx.monsterId=monster.id;ctx.partId=part.id;ctx.phase=phase.index;
  if(ctx.customTarget&&raw.customHitzones&&['cut','impact','shot','fire','water','thunder','ice','dragon'].every(k=>typeof raw.customHitzones[k]==='number'&&raw.customHitzones[k]>=0&&raw.customHitzones[k]<=1000))ctx.customHitzones=clone(raw.customHitzones);else if(ctx.customTarget!==undefined)ctx.customTarget=false;
  if(Array.isArray(raw.hitParts)&&raw.monsterId===monster.id)ctx.hitParts=raw.hitParts.slice(0,10000).map(v=>{if(!v)return null;const p=monster.parts.find(p=>p.id===v.partId);return p?{partId:p.id,phase:p.phases.some(ph=>ph.index===v.phase)?v.phase:p.phases[0].index}:null;});
  return ctx;
 }
 function restoreWorkspace(){
  if(!storage)return;
  try{
   const text=storage.getItem(STORAGE_KEY);if(!text)return;const saved=JSON.parse(text);if(saved?.schemaVersion!==1||!saved.comparison||!Array.isArray(saved.comparison.cases))return;
   const snapshot=saved.comparison,shared=savedContext(snapshot.shared),cases=[];
   for(const entry of snapshot.cases){try{
    const l=F.normalizeLoadout(data,entry.loadout),ctx=savedContext({...entry.context,...snapshot.shared}),legal=legalMotions(l,ctx),ids=new Set(legal.map(m=>m.id));
    const selected=Array.isArray(entry.selection)?entry.selection:[],retained=selected.filter(s=>s&&ids.has(s.id)&&Number.isInteger(s.repeat)&&s.repeat>=1&&s.repeat<=100).map(s=>({id:s.id,repeat:s.repeat}));
    const meta=entry.meta||{},id=ids.has(meta.motionId)?meta.motionId:retained[0]?.id||legal[0]?.id||'';if(!retained.length)retained.push({id,repeat:1});
    if(selected.length!==retained.length||selected.some((s,i)=>s?.id!==retained[i]?.id))ctx.hitParts=[];
    const extra=catalog.weaponExtras[l.weaponId]||{},w=data.weapons.find(w=>w.id===l.weaponId),motion=catalog.motions.find(m=>m.id===id);
    if(ctx.rapid&&W.BOWGUN[w.type]&&!extra.rapid_shot_list?.includes(motion?.ammo?.enum))ctx.rapid=false;
    if(w.type==='bow'&&ctx.coating==='power'&&!extra.bow_bottle_equip_flag_list?.[1])ctx.coating='none';
    if(l.skills[228]&&ctx.frost>l.skills[228])ctx.frost=l.skills[228];
    const text=v=>typeof v==='string'?v.slice(0,160):'',buffs=Array.isArray(meta.weaponBuffs)?meta.weaponBuffs.filter(p=>Array.isArray(p)&&data.weapons.some(w=>w.type===p[0])&&typeof p[1]==='boolean'):[];
    cases.push({...entry,loadout:l,context:ctx,selection:retained,meta:{motionId:id,sequence:meta.sequence?.length?retained:[],weaponSearch:text(meta.weaponSearch),motionSearch:text(meta.motionSearch),weaponBuffs:buffs}});
   }catch{}}
   if(!cases.length)cases.push({...comparison.active(),context:shared});
   comparison.restore({...snapshot,cases,shared});useCase(comparison.snapshot().activeId);
   monsterSearch=typeof saved.monsterSearch==='string'?saved.monsterSearch.slice(0,160):'';compareOpen=!!saved.compareOpen;compareSort=saved.compareSort==='expected'?'expected':'order';skillChoice=data.skills.some(s=>s.id===saved.skillChoice)?saved.skillChoice:0;
   lastSaved=text;
  }catch{ /* Ignore unreadable browser records; calculation remains available. */ }
 }
 function saveWorkspace(){
  if(!storage||!lastResult)return;
  try{
   const text=JSON.stringify({schemaVersion:1,comparison:comparison.snapshot(),monsterSearch,compareOpen,compareSort,skillChoice});
   if(text!==lastSaved){storage.setItem(STORAGE_KEY,text);lastSaved=text;}
  }catch{if(!storageWarning){storageWarning=true;bridge.toast?.('浏览器未能保存伤害页设置，本次仍可计算');}}
 }
 function editWeapon(edit){
  const config=clone(loadout.weaponConfig);edit(config);const next={...loadout,weaponConfig:W.normalize(data,loadout.weaponId,config),trial:true};
  const w=W.effective(data,{weaponId:next.weaponId,weaponConfig:next.weaponConfig}),pearl=data.rampageDecorations.find(d=>d.gameId===next.rampageDecorationId);
  if(pearl&&pearl.slot>w.rampageSlot){next.rampageDecorationId=0;bridge.toast?.('百龙孔缩小，原百龙珠已改为空置');}
  loadout=F.normalizeLoadout(data,next);render(true);
 }
 function dangoHTML(w){
  const rules=catalog.rules.dango;let html='<p class="damage-note">所有方案共用猫饭。最多选择三种，Lv1～Lv4按游戏内实际等级填写；所选团子视为进食后已发动。射击／炮击的攻击时随机强化另算。</p>';
  const family=id=>id.replace(/_(small|large)$/,'');
  for(let i=0;i<3;i++){
   const meal=c.dangoMeals[i]||{id:'none',level:2},others=c.dangoMeals.filter((_,j)=>j!==i&&_.id!=='none').map(m=>family(m.id));
   html+='<div class="damage-pair damage-dango-slot"><label>第'+(i+1)+'种团子<select data-damage-field="dangoMealId'+i+'">'+F.DANGO_MENU.map(([id,name])=>'<option value="'+id+'"'+(id===meal.id?' selected':'')+(id!=='none'&&others.includes(family(id))?' disabled':'')+'>'+esc(name)+'</option>').join('')+'</select></label>'+select('dangoMealLevel'+i,'等级',[[1,'Lv1'],[2,'Lv2'],[3,'Lv3'],[4,'Lv4']],meal.level)+'</div>';
   if(meal.id==='none')continue;const lv=meal.level;let effect='';
   if(meal.id==='booster')effect='攻击 +'+rules.boosterRaw[lv]+' · 有效期 '+rules.boosterMinutes[lv]+' 分钟';
   if(meal.id==='marksman'){const [,rate,chance]=rules.marksman[lv];effect='适用弹／箭的物理部分有 '+num(chance*100)+'% 概率 ×'+rate+'；属性部分不变';}
   if(meal.id==='temper')effect='弩的适用物理部分 ×'+rules.temperRaw[lv]+'；弓和排除的爆炸部分不生效';
   if(meal.id==='heroics')effect='剩余体力≤10且勾选发动时，攻击倍率 ×'+rules.heroics[lv]+'；覆盖装备火场怪力';
   if(meal.id==='escape')effect=lv===4?'紧急回避触发后30秒内，攻击 +20':'仅影响逃走耐力，本等级没有直接增伤';
   if(meal.id==='bombardier'){const kind=w.type==='gun_lance'?'gunlance':w.type==='charge_axe'?'impact':'sticky',[base,boost,chance]=rules.bombardier[kind][lv];effect='按武器及命中自动区分炮击／榴弹瓶／彻甲／龙击弹。当前参考 ×'+base+(chance?'，'+num(chance*100)+'%概率改为 ×'+boost:'')+'；适用范围内分别取整';}
   if(meal.id.startsWith('resist_')){const [,element,size]=meal.id.split('_');effect=LABELS[element]+'耐性 +'+rules[size==='small'?'resistSmall':'resistLarge'][lv]+'；参与龙转，每种耐性换算仍封顶50';}
   html+='<p class="damage-note">'+esc(effect)+'</p>';
  }
  if(F.dangoLevel(c,'booster'))html+=check('dangoBoosterActive','短期催眠术仍在有效期内');
  if(F.dangoLevel(c,'heroics'))html+=check('dangoHeroicsActive','团子火事场力已发动（体力≤10，取消各方案无伤）');
  if(F.dangoLevel(c,'escape')===4)html+=check('dangoEscapeActive','逃走术Lv4攻击增益已触发，仍在30秒内');
  if(F.dangoLevel(c,'marksman')||F.dangoLevel(c,'bombardier')>=3)html+=select('dangoProc','攻击时随机增伤',[['expected','按触发概率求期望'],['base','本次未触发额外强化'],['boosted','本次已触发额外强化']]);
  return html+'<p class="damage-note">短催和逃走术的时间由你按游戏状态选择，不按网页打开时间倒计时。切换武器会保留猫饭，不适用的增伤自动忽略。</p>';
 }
 function augmentationHTML(w){
  const a=loadout.weaponConfig.augment,list=W.catalog(data,w),preview=W.selection(data,{weaponId:w.id,weaponConfig:loadout.weaponConfig});
  let html=select('augmentMode','武器怪异炼化',[['none','完全无炼化（含解锁奖励）'],...(w.rarity===10&&list.length?[['custom','自定义合法炼化']]:[])],a.mode);
  if(a.mode==='custom'){
   const available=W.unlocks(data,w);html+=select('augmentUnlocks','怪异槽解锁',Array.from({length:available.length+1},(_,n)=>[n,n+'阶段 · '+(w.augmentSlots+available.slice(0,n).reduce((v,r)=>v+r.values[0].value,0))+'槽']),a.unlocks);
   for(const category of W.categories(data,w)){
    const selected=a.entries.find(e=>list.find(r=>r.id===e.id).category===category),otherCost=preview.cost-(selected?list.find(r=>r.id===selected.id).cost:0);
    html+='<label>'+esc(W.CATEGORY[category])+'<select data-damage-field="augmentCategory'+category+'"><option value="">不强化</option>';
    for(const r of list.filter(r=>r.category===category).sort((a,b)=>a.level-b.level))for(const v of r.values)html+='<option value="'+r.id+':'+v.index+'"'+(selected?.id===r.id&&selected.valueIndex===v.index?' selected':'')+(otherCost+r.cost>preview.capacity?' disabled':'')+'>Lv'+r.level+' · +'+v.value+' · 占'+r.cost+'槽</option>';
    html+='</select></label>';
   }
   html+='<p class="damage-note">已用怪异槽 '+preview.cost+' / '+preview.capacity+' · 解锁奖励已计入面板</p>';
  }
  const p=preview.weapon;html+='<p class="damage-craft-stats">炼化后：攻击 <b>'+p.attack+'</b> · 会心 <b>'+p.affinity+'%'+(p.negativeAffinity<0?' / '+p.negativeAffinity+'%':'')+'</b>'+(p.element?.type!=='None'&&p.element?' · '+esc(W.ELEMENT[p.element.type])+' <b>'+p.element.value+'</b>':'')+' · 百龙孔'+p.rampageSlot+'级</p>';
  html+=select('rampage','百龙珠',[[0,'空置百龙孔'],...data.rampageDecorations.filter(d=>d.slot<=p.rampageSlot).map(d=>[d.gameId,d.name])],loadout.rampageDecorationId);
  if(w.type==='insect_glaive')html+=select('insect','猎虫',[["",'未指定'],...data.kinsects.map(k=>[k.id,k.name+' · '+W.INSECT_TYPE[k.type]])],loadout.weaponConfig.insectId??'');
  return html+'<p class="damage-note">修改用于当前方案试算，保留已导入的防具与技能。可先复制方案，再比较不同武器炼化。</p>';
 }
 function conditionText(raw,loadout){
  const context=F.activeConditions(loadout,raw);
  const tags=[context.scroll==='blue'?'苍之书':'朱之书'];
  if(context.redHealth!=='none'){
   if(loadout.skills[233])tags.push('奋斗（'+(context.redHealth==='high'?'红血≥60%':'红血＜60%')+'）');
   if(loadout.skills[3])tags.push('怨恨（有红血）');
  }
  if(context.burst!=='off')tags.push('连击 '+({opening:'初段',full:'满层',build:'逐击叠层'}[context.burst]||context.burst));
  if(context.frenzy!=='off')tags.push('狂龙 '+(context.frenzy==='overcome'?'克服':'感染'));
  if(context.bloodAwakening)tags.push('气血觉醒阶段'+context.bloodAwakening);
  if(context.maxMight)tags.push('精神抖擞');if(context.coalescence)tags.push('因祸得福');
  if(context.rawOverride!==undefined||context.elementOverride!==undefined)tags.push('面板覆盖');
  const flags={fullHealth:loadout.skills[2]?'无伤（满血）':'满血',conversionBuff:'龙气转换耐性增益',foray:'攻势',resuscitate:'死里逃生',guard:'守势',latentPower:'力量解放',draw:'拔刀术',sliding:'滑走',counterstrike:'逆袭',adrenaline:'火场怪力',adrenalineRush:'巧击',wallRunner:'墙面移动',sneak:'背后攻击',statusHit:'异常累积',grinder:'打磨术',bladescale:'刃鳞打磨',dragonheart:'龙气活性',inspiration:'激励',weaponBuff:{GreatSword:'强化纳刀',LightBowgun:'扇旋移动',Bow:'刚力挽弓',Lance:'锚泊蓄能'}[loadout.weaponId.split(':')[0]]||'武器增益',elementReload:'属性强化装填',criticalFirepower:'有效射击法'};for(const [key,name]of Object.entries(flags))if(context[key])tags.push(name);if(context.frost)tags.push('寒气'+context.frost+'档');if(context.fortify)tags.push('不屈'+context.fortify+'次');
  const type=loadout.weaponId.split(':')[0];
  if(type==='LongSword')tags.push('气刃 '+['无色','白','黄','红'][context.gauge]);
  if(type==='InsectGlaive')tags.push('精华 '+['无','单色','双色','三色'][context.extract]);
  if(type==='DualBlades')tags.push({normal:'普通状态',archdemon:'鬼人强化',demon:'鬼人化',feral:'鬼人化【兽】'}[context.demonMode]);
  if(type==='ChargeAxe')tags.push((context.chargedShield?'红盾 · ':'')+'瓶命中 '+context.phialCount);
  if(type==='SlashAxe')tags.push(context.saMode==='sword'?'剑模式':'斧模式');
  if(type==='HeavyBowgun')tags.push(context.chargeShot?'重弩蓄力'+context.chargeShot:'重弩不蓄力');
  if(type==='GunLance'&&context.eruptingBuff)tags.push('爆杭炮强化');
  if(type==='Bow'){tags.push({none:'无瓶',close:'接击瓶',power:'强击瓶'}[context.coating]);if(context.bowBoltBoost)tags.push('箭强化');if(context.bowDodge)tags.push('刃鳞打磨接击瓶强化');}
  if(F.dangoHeroics(context))tags.push('团子火事场力');if(context.dangoEscapeActive&&F.dangoLevel(context,'escape')===4)tags.push('逃走术加攻');
  return tags.join(' · ');
 }
 function comparisonHTML(){
  const state=comparison.snapshot(),active=state.cases.find(e=>e.id===state.activeId),base=state.cases.find(e=>e.id===state.baselineId);
  let html='<section class="damage-compare" data-damage-fragment="compare"><div class="damage-compare-heading"><div><span class="damage-kicker">装备方案比较</span><h2>'+esc(active.name)+'</h2></div><div class="damage-compare-actions"><button class="outline-button" data-damage-action="compare-copy">复制当前方案</button><button class="outline-button" data-damage-action="compare-new">新增裸武器方案</button><button class="damage-text-button" data-damage-action="compare-toggle">'+(compareOpen?'收起比较':'展开比较')+' · '+state.cases.length+'套</button></div></div>';
  html+='<div class="damage-case-tabs" role="group" aria-label="选择编辑的伤害方案">'+state.cases.map(e=>'<button aria-pressed="'+(e.id===state.activeId)+'" data-damage-action="compare-select:'+e.id+'">'+esc(e.name)+(e.id===state.baselineId?' · 基准':'')+'</button>').join('')+'</div>';
  if(!compareOpen)return html+'</section>';
  html+='<div class="damage-compare-settings"><label>当前方案名称<input type="text" data-damage-field="compareName" value="'+esc(active.name)+'" maxlength="60"></label><label class="damage-check"><input type="checkbox" data-damage-field="compareSync"'+(state.syncActions?' checked':'')+'><span>同类武器同步兼容招式与命中数</span></label><button class="outline-button" data-damage-action="compare-conditions">复制条件与兼容武器状态到各方案</button>'+select('compareSort','比较表顺序',[['order','手动顺序'],['expected','期望总伤害从高到低']],compareSort)+'</div>';
  html+='<p class="damage-note">共用目标、任务倍率、道具、花鸟与旋律；技能条件、朱／苍之书、斩味、距离和面板覆盖独立保留。与基准招式、命中数或逐击落点不同的方案不显示增幅；复制条件也同步同类武器状态；按当前书检查动作类替换技，限时增益检查两本书，未指定替换技时跳过依赖它的已发动状态。这里比较本次伤害，不计算每秒输出。</p>';
  let rows=comparison.rows();if(compareSort==='expected')rows.sort((a,b)=>(b.result?.totals.expected??-1)-(a.result?.totals.expected??-1));
  const best=Math.max(...rows.filter(e=>e.comparable).map(e=>e.result.totals.expected)),comparableCount=rows.filter(e=>e.comparable).length;
  html+='<div class="damage-table-wrap"><table class="damage-compare-table"><thead><tr><th>方案／触发条件</th><th>招式与口径</th><th>人物面板／有效会心</th><th>非会心</th><th>正会心</th><th>负会心</th><th>期望伤害</th><th>较基准 '+esc(base.name)+'</th><th>操作</th></tr></thead><tbody>';
  for(const e of rows){const r=e.result,unit=e.selection.map(s=>catalog.motions.find(m=>m.id===s.id)?.name||s.id).join(' + '),delta=e.percent==null?'—':(e.percent>0?'+':'')+num(e.percent)+'%';
   html+='<tr'+(e.id===state.activeId?' class="is-active"':'')+'><td><button class="damage-text-button" data-damage-action="compare-select:'+e.id+'">'+esc(e.name)+'</button>'+(e.comparable&&comparableCount>1&&r.totals.expected===best?'<span class="damage-best">同口径最高</span>':'')+'<small>'+esc(e.loadout.trial?'手动试算':'配装已校验')+' · '+esc(conditionText(e.context,e.loadout))+'</small></td><td>'+esc(unit)+'<small>'+(r?esc(r.unit)+' · '+r.hitCount+'次命中':esc(e.error))+'</small>'+(e.syncNote?'<small>'+esc(e.syncNote)+'</small>':'')+(e.conditionSyncNote?'<small>'+esc(e.conditionSyncNote)+'</small>':'')+'</td><td>'+(r?num(r.panel.attack)+' / '+num(r.panel.element)+'<small>'+probabilityText(r)+'</small>':'—')+'</td>';
   html+=['normal','critical','negative','expected'].map(key=>'<td'+(key==='expected'?' class="damage-compare-number"':'')+'>'+(r?num(r.totals[key]):'—')+'</td>').join('');
   html+='<td>'+delta+'<small>'+(e.id===state.baselineId?'基准方案':e.comparable?'差值 '+(e.delta>0?'+':'')+num(e.delta):'招式／口径不同或设置待调整')+'</small></td><td><div class="damage-case-actions">'+(e.id!==state.baselineId?'<button data-damage-action="compare-baseline:'+e.id+'">设为基准</button>':'')+'<button data-damage-action="compare-up:'+e.id+'" aria-label="前移'+esc(e.name)+'">前移</button><button data-damage-action="compare-down:'+e.id+'" aria-label="后移'+esc(e.name)+'">后移</button>'+(rows.length>1?'<button data-damage-action="compare-delete:'+e.id+'">删除</button>':'')+'</div></td></tr>';
  }
  html+='</tbody></table></div><div class="damage-compare-bars">';
  const max=Math.max(1,...rows.map(e=>e.result?.totals.normal||0));for(const e of rows)if(e.result){const r=e.result;html+='<div><span>'+esc(e.name)+'</span><div class="damage-compare-bar" aria-label="非会心组成：物理'+num(r.totals.raw)+'，属性'+num(r.totals.element)+'"><i style="width:'+r.totals.raw/max*100+'%"></i><b style="width:'+r.totals.element/max*100+'%"></b></div><small>物理 '+num(r.totals.raw)+' · 属性 '+num(r.totals.element)+'</small></div>';}
  html+='</div><p class="damage-note">组成条使用非会心伤害：深绿为物理（含固定伤害），浅蓝为属性。</p><div class="damage-compare-details">';
  for(const e of rows){const id='damageCompare-'+e.id,opened=openDetails.has(id);let body='';if(opened){
   const w=data.weapons.find(w=>w.id===e.loadout.weaponId),eq=e.loadout.equipment;body='<p>'+esc(w.name)+' · '+esc(W.label(data,{weaponId:w.id,weaponConfig:e.loadout.weaponConfig}))+'</p>';
   if(e.loadout.trial&&eq)body+='<p class="damage-note">已手动修改。以下为原导入装备参考，技能与武器试算值以当前方案为准。</p>';
   body+='<ul class="damage-equipment-list">'+(eq?.armors||e.loadout.armors).map((a,i)=>'<li>'+esc(['头部','身体','腕部','腰部','脚部'][i])+' · '+esc(a.name)+(JSON.stringify(a)!==JSON.stringify(base.loadout.equipment?.armors?.[i]||base.loadout.armors[i])?' <b>与基准不同</b>':'')+'<small>孔位 '+esc((a.slots||[]).join('-')||'无')+' · '+esc(Object.entries(a.levels||{}).filter(([,v])=>v>0).map(([id,v])=>skillName(id)+' '+v).join(' / '))+'</small>'+'</li>').join('')+(eq?.charm?'<li>护石 · '+esc(eq.charm.name||'指定护石')+' · '+esc((eq.charm.skills||[]).map(s=>skillName(s.skill_id??s.id)+' '+s.level).join(' / '))+' · 孔位 '+esc((eq.charm.slots||[]).join('-')||'无')+(JSON.stringify(eq.charm)!==JSON.stringify(base.loadout.equipment?.charm)?' <b>与基准不同</b>':'')+'</li>':'')+'</ul>';
   if(!eq)body+='<p class="damage-note">手动武器方案，无装备快照。</p>';
   const ids=new Set([...Object.keys(e.loadout.skills),...Object.keys(base.loadout.skills)]),diff=[...ids].filter(id=>(e.loadout.skills[id]||0)!==(base.loadout.skills[id]||0));body+='<p>技能差异 · '+(diff.length?diff.map(id=>esc(skillName(id))+' '+(base.loadout.skills[id]||0)+' → '+(e.loadout.skills[id]||0)).join(' ／ '):'与基准相同')+'</p>';
   if(eq?.decorations?.length)body+='<p>装饰品 · '+esc(eq.decorations.map(d=>{const row=data.decorations.find(v=>v.id===d.id);return (row?.name||d.id)+' ×'+(d.count||1);}).join(' ／ '))+'</p>';
   if(e.result)body+='<div class="damage-table-wrap"><table><thead><tr><th>命中</th><th>招式／部位</th><th>非会心</th><th>正会心</th><th>负会心</th><th>正／负概率</th><th>期望</th></tr></thead><tbody>'+e.result.rows.map(r=>'<tr><td>'+r.index+'</td><td>'+esc(r.name)+'<small>'+esc(r.partName)+'</small></td><td>'+num(r.normal)+'</td><td>'+num(r.critical)+'</td><td>'+num(r.negative)+'</td><td>'+rate(r.criticalChances.positive*100)+' / '+rate(r.criticalChances.negative*100)+'</td><td>'+num(r.expected)+'</td></tr>').join('')+'</tbody></table></div>';
  }
   html+='<details id="'+id+'" data-damage-lazy="'+(opened?'ready':'pending')+'"'+(opened?' open':'')+'><summary>'+esc(e.name)+' · 装备差异与逐击明细</summary>'+body+'</details>';
  }
  return html+'</div></section>';
 }
 function bareWeapon(id){return {...loadout,...F.manualLoadout(data,id,loadout.skills),armors:loadout.armors,equipment:loadout.equipment,resistances:loadout.resistances,trial:true};}
 function setLoadout(next,partial=false){
  const normalized=F.normalizeLoadout(data,next),previousType=data.weapons.find(w=>w.id===loadout.weaponId).type,previousMotion=catalog.motions.find(m=>m.id===motionId),adjustments=[];
  weaponBuffs.set(previousType,c.weaponBuff);loadout=normalized;weaponType=data.weapons.find(w=>w.id===loadout.weaponId).type;
  if(weaponType!==previousType){c.weaponBuff=weaponBuffs.get(weaponType)??F.defaults().weaponBuff;weaponSearch='';motionSearch='';
   if(!!W.BOWGUN[weaponType]!==!!W.BOWGUN[previousType]&&c.elementOverride!==undefined&&c.elementOverride!==''){delete c.elementOverride;adjustments.push('属性覆盖值的单位已变化，恢复自动计算');}
  }
  if(loadout.skills[228]&&c.frost>loadout.skills[228]){c.frost=loadout.skills[228];adjustments.push('寒气档位已调整至新配装上限');}
  const legal=legalMotions(),ids=new Set(legal.map(m=>m.id));let changed=false;
  if(!ids.has(motionId)){motionId=legal.find(m=>previousMotion?.ammo?.enum&&m.ammo?.enum===previousMotion.ammo.enum)?.id||legal[0]?.id||'';changed=true;adjustments.push('原招式不可用，已选择当前武器可用招式');}
  const retained=sequence.filter(s=>ids.has(s.id));if(retained.length!==sequence.length){sequence=retained;changed=true;adjustments.push('已移除当前配装不可用的连段招式');}
  if(changed)c.hitParts=[];
  const selected=legal.find(m=>m.id===motionId),extra=catalog.weaponExtras[loadout.weaponId]||{};
  if(c.rapid&&W.BOWGUN[weaponType]&&(weaponType!=='light_bowgun'||!extra.rapid_shot_list?.includes(selected?.ammo?.enum))){c.rapid=false;adjustments.push('当前弹种不支持速射，已关闭速射');}
  if(weaponType==='bow'&&c.coating==='power'&&!extra.bow_bottle_equip_flag_list?.[1]){c.coating='none';adjustments.push('当前弓不支持强击瓶，已改为无瓶');}
  render(partial);if(adjustments.length)bridge.toast?.(adjustments.join('；'));
 }
 function chooseMonster(id){
  if(id===c.monsterId)return;
  const previous=catalog.monsters.find(m=>m.id===c.monsterId)?.parts.find(p=>p.id===+c.partId),monster=catalog.monsters.find(m=>m.id===id);
  c.monsterId=id;const part=monster.parts.find(p=>p.name===previous?.name)||monster.parts[0];c.partId=part.id;c.phase=part.phases[0].index;c.hitParts=[];
 }
 function chooseMotion(id){if(id!==motionId){motionId=id;sequence=[];c.hitParts=[];c.rapid=false;}}
 // Search fields sit outside replaceable fragments, preserving IME, focus and caret.
 function search(f,value){
  if(f==='weaponSearch'){
   if(weaponSearch===value)return;weaponSearch=value;const choices=weaponChoices();
   if(choices.length&&!choices.some(([id])=>id===loadout.weaponId)){setLoadout(bareWeapon(choices[0][0]),true);return;}
  }
  if(f==='monsterSearch'){
   if(monsterSearch===value)return;monsterSearch=value;const choices=monsterChoices();
   if(choices.length&&!choices.some(([id])=>id===c.monsterId))chooseMonster(choices[0][0]);
  }
  if(f==='motionSearch'){
   if(motionSearch===value)return;motionSearch=value;const choices=motions();
   if(choices.length&&!choices.some(m=>m.id===motionId))chooseMotion(choices[0].id);
  }
  render(true);
 }
 element.addEventListener('compositionstart',e=>{const f=e.target.dataset.damageField;if(searchFields.includes(f))composing.add(f);});
 element.addEventListener('compositionend',e=>{const f=e.target.dataset.damageField;if(!searchFields.includes(f))return;composing.delete(f);search(f,e.target.value);});
 element.addEventListener('input',e=>{const f=e.target.dataset.damageField;if(!searchFields.includes(f)||e.isComposing||composing.has(f))return;search(f,e.target.value);});
 element.addEventListener('change',e=>{
  const el=e.target,f=el.dataset.damageField;
  try{
   if(el.dataset.damageSkill!==undefined){const s=data.skills.find(s=>s.id===+el.dataset.damageSkill),v=+el.value;if(!Number.isInteger(v)||v<0||v>s.max)throw Error('技能等级超出范围');if(v)loadout.skills[s.id]=v;else delete loadout.skills[s.id];loadout.source='手动调整的配装';loadout.trial=true;render();return;}
   if(el.dataset.damageHitpart!==undefined){c.hitParts=c.hitParts||[];c.hitParts[+el.dataset.damageHitpart]=+el.value===+c.partId?null:{partId:+el.value,phase:0};render();return;}
   if(!f||searchFields.includes(f)||e.isComposing)return;
   if(f.startsWith('dango')){
    const next=clone(c),slot=f.match(/^dangoMeal(Id|Level)([0-2])$/);
    if(slot){next.dangoMeals=Array.from({length:3},(_,i)=>next.dangoMeals[i]||{id:'none',level:2});next.dangoMeals[+slot[2]][slot[1]==='Id'?'id':'level']=slot[1]==='Id'?el.value:+el.value;}
    else next[f]=el.type==='checkbox'?el.checked:el.type==='number'?el.value===''?F.defaults()[f]:+el.value:el.value;
    if(F.dangoHeroics(next))next.fullHealth=false;c=F.context(next);render(true);return;
   }
   if(f==='weaponType'){const first=data.weapons.find(w=>w.type===el.value&&w.rarity===10);setLoadout(bareWeapon(first.id));return;}
   if(f==='weaponId'){setLoadout(bareWeapon(el.value));return;}
   if(f==='part'){editWeapon(config=>{config.bowgun=+el.value;});return;}
   if(f==='augmentMode'){editWeapon(config=>{config.augment=el.value==='custom'?{mode:'custom',unlocks:0,entries:[]}:{mode:'none'};});return;}
   if(f==='augmentUnlocks'){editWeapon(config=>{config.augment.unlocks=+el.value;});return;}
   if(f.startsWith('augmentCategory')){const category=+f.slice(15);editWeapon(config=>{const list=W.catalog(data,data.weapons.find(w=>w.id===loadout.weaponId));config.augment.entries=config.augment.entries.filter(e=>list.find(r=>r.id===e.id).category!==category);if(el.value){const [id,valueIndex]=el.value.split(':').map(Number);config.augment.entries.push({id,valueIndex});}});return;}
   if(f==='rampage'){const next={...loadout,rampageDecorationId:+el.value,trial:true};loadout=F.normalizeLoadout(data,next);render();return;}
   if(f==='insect'){editWeapon(config=>{config.insectId=el.value?+el.value:null;});return;}
   if(f==='compareName'){comparison.rename(comparison.snapshot().activeId,el.value);render(true);return;}
   if(f==='compareSync'){comparison.setSync(el.checked);restoreCase(comparison.snapshot().activeId);return;}
   if(f==='compareSort'){compareSort=el.value;render(true);return;}
   if(f==='motionId'){chooseMotion(el.value);render();return;}
   if(f==='monsterId'){chooseMonster(el.value);render();return;}
   if(f==='skillChoice')skillChoice=+el.value;
   else if(f.startsWith('hz_')){c.customHitzones=c.customHitzones||{...lastResult?.target.hitzones};c.customHitzones[f.slice(3)]=+el.value;}
   else{c[f]=el.type==='checkbox'?el.checked:el.type==='number'?el.value===''?F.defaults()[f]:+el.value:['partId','phase','qurio','fortify','bloodAwakening','frost','gauge','extract','chargeShot','drug','charge','attackSong','elementSong','distance'].includes(f)?+el.value:el.value;}
   if(f==='fullHealth'&&c.fullHealth){c.redHealth='none';c.adrenaline=false;c.dragonheart=false;c.dangoHeroicsActive=false;}if(['adrenaline','dragonheart'].includes(f)&&c[f])c.fullHealth=false;if(f==='redHealth'&&c.redHealth!=='none')c.fullHealth=false;
   if(f==='partId'){c.phase=0;c.hitParts=[];}
   if(f==='demonMode'){motionSearch='';sequence=[];}
   if(f==='customTarget'){if(c.customTarget)c.customHitzones={...lastResult?.target.hitzones};else delete c.customHitzones;}
   render();
  }catch(err){bridge.toast?.(err.message);if(f?.startsWith('dango')||f?.startsWith('augment')||['part','rampage','insect'].includes(f))render(true);}
 });
 element.addEventListener('click',e=>{
  const remove=e.target.closest('[data-damage-remove]');if(remove){sequence.splice(+remove.dataset.damageRemove,1);render();return;}
  const el=e.target.closest('[data-damage-action]');if(!el)return;
  try{const [action,id]=el.dataset.damageAction.split(':');
   if(action==='compare-select'){restoreCase(id);return;}
   if(action==='compare-baseline'){comparison.baseline(id);render(true);return;}
   if(action==='compare-delete'){comparison.remove(id);restoreCase(comparison.snapshot().activeId);return;}
   if(action==='compare-up'||action==='compare-down'){comparison.move(id,action==='compare-up'?-1:1);render(true);return;}
   switch(action){
   case 'compare-toggle':compareOpen=!compareOpen;break;
   case 'compare-copy':{const id=comparison.duplicate(comparison.snapshot().activeId);compareOpen=true;restoreCase(id);return;}
   case 'compare-new':{const id=comparison.add({loadout:F.manualLoadout(data,loadout.weaponId),context:c,selection:{id:motionId},meta:{motionId,sequence:[]}});compareOpen=true;restoreCase(id);return;}
   case 'compare-conditions':{const report=comparison.syncConditions(comparison.snapshot().activeId);bridge.toast?.('已复制适用条件与同类武器状态'+(report.skipped.length?'；部分设置不兼容，跳过原因见各方案比较行':''));break;}
   case 'planner':bridge.goPlanner?.();return;
   case 'current':{const current=bridge.currentWeapon?.();if(!current)throw Error('配装页还没有有效武器');setLoadout({...loadout,...current,trial:true,source:'配装页武器设置'});return;}
   case 'frog':c.monsterId='131_00';c.partId=1;c.phase=0;c.enraged=false;monsterSearch='';c.hitParts=[];delete c.customHitzones;c.customTarget=false;break;
   case 'add-skill':loadout.skills[skillChoice]=Math.min(data.skills.find(s=>s.id===skillChoice).max,(loadout.skills[skillChoice]||0)+1);loadout.source='手动设置';loadout.trial=true;break;
   case 'clear-skills':loadout.skills={};loadout.trial=true;break;
   case 'append-motion':if(motionId)sequence.push({id:motionId,repeat:1});break;
   case 'clear-sequence':sequence=[];break;
  }render();}catch(err){bridge.toast?.(err.message);}
 });
 element.addEventListener('toggle',e=>{if(e.target.open&&e.target.dataset?.damageLazy==='pending')render(true);},true);
 restoreWorkspace();render();return {render,importResult(request,result,options){setLoadout(F.importLoadout(data,request,result,options));},addResult(request,result,options){
  const next=F.importLoadout(data,request,result,options),previousType=data.weapons.find(w=>w.id===loadout.weaponId).type;
  // Import into a new independent copy, then apply existing compatibility rules.
  const id=comparison.duplicate(comparison.snapshot().activeId);comparison.rename(id,'配装方案 '+comparison.snapshot().cases.length);compareOpen=true;
  weaponBuffs.clear();if(data.weapons.find(w=>w.id===next.weaponId).type===previousType)weaponBuffs.set(previousType,c.weaponBuff);
  setLoadout(next);
 },getState(){return cloneState();},getResult:()=>lastResult,getComparisonState:()=>comparison.snapshot(),getComparisonRows:()=>comparison.rows()};
 function cloneState(){return clone({loadout,context:c,motionId,sequence});}
}
root.ForgeDamageUI={create};
})(globalThis);
