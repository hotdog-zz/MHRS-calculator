/* Final-content damage calculation. Pure numeric rules; browser/Node share this module. */
(function(root){
'use strict';
const W=root.ForgeWeaponOptions||(typeof require==='function'?require('./weapon-options.js'):null);
const E=root.ForgeEngine||(typeof require==='function'?require('./engine.js'):null);
const C=root.ForgeConfig||(typeof require==='function'?require('./config.js'):null);
const M=root.ForgeMod||(typeof require==='function'?require('./mod.js'):null);
const I=root.ForgeInventory||(typeof require==='function'?require('./inventory.js'):null);
const clone=v=>JSON.parse(JSON.stringify(v));
const SHARPNESS=['红','橙','黄','绿','蓝','白','紫'],ELEMENT={Fire:'fire',Water:'water',Thunder:'thunder',Ice:'ice',Dragon:'dragon'};
const ELEMENT_SKILL={Fire:12,Water:13,Ice:14,Thunder:15,Dragon:16};
const RANGED=new Set(['light_bowgun','heavy_bowgun','bow']);
const CONDITION_SKILLS=new Set([1,2,3,4,8,9,36,37,38,42,90,91,102,104,105,201,203,204,205,207,208,212,213,215,216,218,219,222,224,225,227,228,229,232,233,235]);
function check(ok,message){if(!ok)throw Error(message);}
function finite(value,label,min=0,max=1e6){check(Number.isFinite(value)&&value>=min&&value<=max,label+'超出范围');return value;}
function panelRound(n){return Math.floor(n+0.100000001);}
function hitRound(n){return Math.floor(Math.max(0,n)+0.500000001);}
function cap(n,min,max){return Math.min(max,Math.max(min,n));}
function attackRoll(record,index){const v=record>>>0,s=index&31;return ((s?((v>>>s)|(v<<(32-s))):v)>>>0)%100;}
function criticalOutcome(w,P,c,r,canCrit=true){
 if(!canCrit||P===0)return 'normal';
 if(w.negativeAffinity<0){const negative=c.frenzy==='overcome'?0:-w.negativeAffinity;if(r<negative)return 'negative';return r<negative+Math.max(P,0)?'critical':'normal';}
 return P<0?(r<-P?'negative':'normal'):(r<P?'critical':'normal');
}
function criticalChances(w,P,c,canCrit=true){
 P=cap(P,-100,100);
 if(!canCrit||P===0)return {positive:0,negative:0,normal:1};
 if(w.negativeAffinity<0){const count={critical:0,negative:0,normal:0};for(let r=0;r<100;r++)count[criticalOutcome(w,P,c,r)]++;return {positive:count.critical/100,negative:count.negative/100,normal:count.normal/100};}
 const positive=Math.max(P,0)/100,negative=Math.max(-P,0)/100;return {positive,negative,normal:1-positive-negative};
}

function value(rows,index,fallback=0){return rows?.[index]??fallback;}
const DANGO_MENU=[['none','不选择'],['marksman','团子射击术'],['temper','团子暴射术'],['booster','团子短期催眠术'],['bombardier','团子炮击术'],['heroics','团子火事场力'],['escape','团子逃走术'],...Object.entries({fire:'火',water:'水',thunder:'雷',ice:'冰',dragon:'龙'}).flatMap(([id,name])=>[['resist_'+id+'_small','团子'+name+'耐性【小】'],['resist_'+id+'_large','团子'+name+'耐性【大】']])];
const DANGO_SHARED=['dangoMeals','dangoBoosterActive','dangoHeroicsActive','dangoEscapeActive','dangoProc'];
function dangoLevel(c,id){return c.dangoMeals?.find(m=>m.id===id)?.level||0;}
function dangoHeroics(c){return c.dangoHeroicsActive&&dangoLevel(c,'heroics')>0;}
function dangoBranches(w,hit,c,r){
 let out=[{raw:1,element:1,probability:1}];
 function apply(base,boost=base,chance=0,element=false){
  const branches=chance>0&&c.dangoProc==='expected'?[[base,1-chance],[boost,chance]]:[[c.dangoProc==='boosted'?boost:base,1]];
  out=out.flatMap(a=>branches.filter(([,p])=>p>0).map(([v,p])=>({raw:a.raw*v,element:a.element*(element?v:1),probability:a.probability*p})));
 }
 const ammo=hit.ammo?.enum||'',gun=!!W.BOWGUN[w.type],kind=hit.shell&&w.type==='gun_lance'?'gunlance':hit.phialImpact?'impact':gun&&hit.kind==='fixed'&&/^Tekko/.test(ammo)?'sticky':gun&&hit.kind==='fixed'&&ammo==='Ryugeki'?'wyvern':null;
 if(kind){const lv=dangoLevel(c,'bombardier');if(lv)apply(...r.bombardier[kind][lv],kind==='gunlance');else apply(c.dangoBombardier,c.dangoBombardier,0,kind==='gunlance');}
 const gunShot=gun&&!!hit.ammo&&(hit.kind==='shot'||(hit.kind==='fixed'&&['Ryugeki','Setti'].includes(ammo))),marksman=(w.type==='bow'&&hit.kind==='shot')||gunShot;
 if(marksman)apply(...r.marksman[dangoLevel(c,'marksman')]);
 if(gunShot&&!/^Kakusan/.test(ammo))apply(r.temperRaw[dangoLevel(c,'temper')]);
 return out;
}
function defaults(){return {scroll:'red',monsterId:'131_00',partId:1,phase:0,enraged:false,questMultiplier:1,sharpness:'auto',distance:1,rapid:false,unit:'shot',pierceHits:1,shots:1,charge:3,coating:'none',fullHealth:false,redHealth:'none',frenzy:'off',burst:'off',qurio:1,bloodAwakening:0,frost:0,conversionBuff:false,foray:false,resuscitate:false,coalescence:false,guard:false,latentPower:false,maxMight:false,draw:false,sliding:false,counterstrike:false,adrenaline:false,adrenalineRush:false,wallRunner:false,backswing:false,sneak:false,statusHit:false,grinder:false,bladescale:false,fortify:0,dragonheart:false,attackSong:1,elementSong:1,infernalMelody:false,powercharm:false,powertalon:false,drug:0,seed:false,powder:false,spiritbird:0,dangoAttack:0,dangoBombardier:1,dangoMeals:Array.from({length:3},()=>({id:'none',level:2})),dangoBoosterActive:true,dangoHeroicsActive:false,dangoEscapeActive:false,dangoProc:'expected',extraRaw:0,extraElement:0,extraAffinity:0,weaponBuff:false,weaponBuff2:false,gauge:0,extract:0,phialCount:5,chargedShield:false,powerMode:false,airLevel:0,saMode:'axe',eruptingBuff:false,bowDodge:false,bowBoltBoost:false,elementReload:false,criticalFirepower:false,chargeShot:0,demonMode:'normal'};}
// Stored input preferences may survive a loadout change; only applicable triggers are active.
const SKILL_CONDITIONS={burst:[219],qurio:[201],bloodAwakening:[232],frost:[228],conversionBuff:[229],foray:[213],resuscitate:[4],coalescence:[204],guard:[36],latentPower:[8],maxMight:[9],draw:[37,38],sliding:[42],counterstrike:[105],adrenaline:[90],adrenalineRush:[208],wallRunner:[104],sneak:[207],statusHit:[224],grinder:[215],bladescale:[216],bowDodge:[216],fortify:[91],dragonheart:[102],inspiration:[235]};
const WEAPON_STATES={GreatSword:['weaponBuff'],LongSword:['gauge'],DualBlades:['demonMode'],Lance:['weaponBuff'],GunLance:['eruptingBuff'],ChargeAxe:['chargedShield','phialCount'],SlashAxe:['saMode'],InsectGlaive:['extract'],LightBowgun:['weaponBuff','elementReload','criticalFirepower'],HeavyBowgun:['chargeShot'],Bow:['weaponBuff','bowBoltBoost','bowDodge','coating']};
const WEAPON_CONDITIONS=Object.fromEntries([...new Set(Object.values(WEAPON_STATES).flat())].map(key=>[key,Object.keys(WEAPON_STATES).filter(type=>WEAPON_STATES[type].includes(key))]));
const WEAPON_STATE_LABELS={weaponBuff:'武器增益',gauge:'气刃颜色',demonMode:'双刀状态',eruptingBuff:'爆杭炮强化',chargedShield:'盾牌强化',phialCount:'实际命中瓶数',saMode:'斩斧模式',extract:'猎虫精华',elementReload:'属性强化装填',criticalFirepower:'有效射击法',chargeShot:'重弩蓄力',bowBoltBoost:'箭强化',bowDodge:'刃鳞打磨接击瓶强化',coating:'弓瓶'};
// Timed buffs can originate from either scroll; action modes require the active scroll.
const WEAPON_SWITCH_STATES={weaponBuff:{GreatSword:[88,'强化纳刀','either'],LightBowgun:[72,'扇旋移动','either'],Bow:[153,'刚力挽弓','either'],Lance:[37,'锚泊蓄能','either']},eruptingBuff:{GunLance:[121,'爆杭炮','either']},bowBoltBoost:{Bow:[154,'箭强化','either']},elementReload:{LightBowgun:[68,'属性强化装填','current']},criticalFirepower:{LightBowgun:[141,'有效射击法','current']}};
function weaponStateIssue(loadout,key,raw={},strict=false){
 const type=loadout.weaponId?.split(':')[0],types=WEAPON_CONDITIONS[key];
 if(types&&!types.includes(type))return '武器类型不适用';
 let required=WEAPON_SWITCH_STATES[key]?.[type];
 if(key==='demonMode'&&['demon','feral'].includes(raw.demonMode))required=raw.demonMode==='feral'?[22,'鬼人化【兽】','current']:[21,'鬼人化','current'];
 if(key==='chargeShot'&&raw.chargeShot>0)required=[145,'蓄力射击','current'];
 if(!required)return '';
 const setup=loadout.weaponConfig?.switchSkills;
 if(setup?.mode!=='custom')return strict?'替换技未指定，无法确认'+required[1]:'';
 const [id,name,scope]=required,book=raw.scroll==='blue'?'blue':'red',ids=scope==='either'?[...setup.red,...setup.blue]:setup[book];
 return ids.includes(id)?'':scope==='either'?'两本书均未装备'+name:'当前'+(book==='blue'?'苍':'朱')+'之书未装备'+name;
}
function conditionAvailable(loadout,key,raw={}){
 const skills=loadout.skills||{},required=SKILL_CONDITIONS[key],types=WEAPON_CONDITIONS[key];
 if(required&&!required.some(id=>(skills[id]||0)>0))return false;
 if(key==='wallRunner'&&(skills[104]||0)<3)return false;
 return (!types||types.includes(loadout.weaponId?.split(':')[0]))&&!weaponStateIssue(loadout,key,raw);
}
function activeConditions(loadout,raw={}){
 const active={...raw},fallback=defaults();
 for(const key of new Set([...Object.keys(SKILL_CONDITIONS),...Object.keys(WEAPON_CONDITIONS)]))if(key in active&&!conditionAvailable(loadout,key,raw))active[key]=fallback[key]??false;
 return active;
}
function normalizeLoadout(data,input){
 check(input&&data.weapons.some(w=>w.id===input.weaponId),'伤害计算需要有效武器');
 const levels={};for(const [id,v]of Object.entries(input.skills||{})){const s=data.skills.find(s=>s.id===+id);check(s&&Number.isInteger(v)&&v>=0&&v<=s.max,'伤害技能等级无效');if(v)levels[id]=v;}
 const config=W.normalize(data,input.weaponId,input.weaponConfig||{...W.defaults(),augment:{mode:'none'}});
 check(config.augment.mode!=='template','请先解析模板中的实际武器炼化');
 return {version:1,source:String(input.source||'手动设置').slice(0,160),weaponId:input.weaponId,weaponConfig:config,rampageDecorationId:M.checkRampage(data,W.effective(data,{weaponId:input.weaponId,weaponConfig:config}),input.rampageDecorationId??0),skills:levels,resistances:{fire:0,water:0,thunder:0,ice:0,dragon:0,...clone(input.resistances||{})},armors:clone(input.armors||[]),equipment:clone(input.equipment||null),trial:input.trial===undefined?!input.equipment:!!input.trial,warnings:clone(input.warnings||[])};
}
function manualLoadout(data,weaponId,skills={}){return normalizeLoadout(data,{weaponId,skills,weaponConfig:{...W.defaults(),augment:{mode:'none'}}});}
function importLoadout(data,request,result,{template,inventory}={}){
 const q=C.normalize(data,request);let r;
 if(q.options.ownedOnly){check(inventory,'已有配装需要对应库存快照');const stock=inventory.byKey?inventory:I.parse(data,inventory);r=I.validateResult(data,stock,q,result);}
 else r=q.options.presetEquipment?I.validatePreset(data,q,result):E.validateResult(data,q,result);
 let config=r.weaponConfig?clone(r.weaponConfig):W.resolveRequest(data,{...q,options:{...q.options,ownedOnly:false},weaponConfig:q.weaponConfig||W.defaults()},template).weaponConfig;
 let item=template?.inventoryList?.[0],stock=inventory?.byKey?inventory:inventory?I.parse(data,inventory):null;
 if(q.options.ownedOnly&&stock)item=I.resolve(stock,r.owned.weapon).item;
 const weapon=data.weapons.find(w=>w.id===r.weaponId);
 if(item&&!q.options.ownedOnly&&data.weapons.find(v=>M.equipmentToGame(v.id)===item.IdVal)?.type!==weapon.type)item=null;
 if(q.options.ownedOnly&&item)config.augment=W.fromItem(data,r.weaponId,item);
 if(config.augment.mode==='template')config.augment=item?W.fromItem(data,r.weaponId,item):{mode:'none'};
 if(config.bowgun===-1)config.bowgun=W.BOWGUN[weapon.type]?(item?.BowgunCustomizeType||0):-1;
 if(weapon.type==='insect_glaive'&&config.insectId==null){const paired=stock?.entries.find(e=>e.kind==='insect'&&e.item.InventoryIndex===item?.PairInsectInventoryIndex);config.insectId=paired?.item.IdVal||item?.PairedInsectData?.IdVal||null;}
 delete config.insectKey;
 const totals={...r.totals};if(r.stormsoulConservative){const bonus=(totals[110]||0)>=5?2:1,kinds=new Set();for(const p of r.pieces)for(const s of p.skills||[])if((p.levels[s.skill_id]||0)>0&&s.skill_id!==110)kinds.add(s.skill_id);for(const id of kinds)totals[id]=(totals[id]||0)+bonus;}
 const skills={};for(const s of data.skills)if(totals[s.id]>0)skills[s.id]=Math.min(s.max,totals[s.id]);
 return normalizeLoadout(data,{source:q.options.ownedOnly?'已有装备配装结果':'配装工房结果',weaponId:r.weaponId,weaponConfig:config,rampageDecorationId:q.options.ownedOnly?(item?.HyakuryuDecoId||0):M.selectedRampage(q,item?template:null),skills,resistances:r.resistances,armors:r.pieces.map(p=>({id:p.id,name:p.name})),equipment:{armors:r.pieces.map(p=>({id:p.id,name:p.name,part:p.part,slots:p.slots,levels:p.levels,atoms:p.atoms})),charm:r.charm,decorations:r.decorations},trial:false,warnings:[]});
}
function context(raw={}){
 const c={...defaults(),...clone(raw)};
 check(Array.isArray(c.dangoMeals)&&c.dangoMeals.length<=3,'一餐最多选择三种团子');const seenDango=new Set();
 c.dangoMeals=Array.from({length:3},(_,i)=>c.dangoMeals[i]||{id:'none',level:2}).map(m=>{check(m&&DANGO_MENU.some(([id])=>m.id===id)&&Number.isInteger(m.level)&&m.level>=1&&m.level<=4,'请选择有效的团子与Lv1～Lv4');const family=m.id.replace(/_(small|large)$/,'');check(m.id==='none'||!seenDango.has(family),'同一种团子或同属性耐性团子不能重复选择');if(m.id!=='none')seenDango.add(family);return {id:m.id,level:m.level};});
 check(['expected','base','boosted'].includes(c.dangoProc),'请选择团子随机效果的计算方式');
 for(const key of ['dangoBoosterActive','dangoHeroicsActive','dangoEscapeActive'])check(typeof c[key]==='boolean','团子触发状态无效');
 finite(c.dangoAttack,'旧版团子攻击增加',0,100);finite(c.dangoBombardier,'旧版团子炮击倍率',1,1.4);
 check(!(c.fullHealth&&dangoHeroics(c)),'无伤满血与团子火事场力不能同时发动');
 check(['red','blue'].includes(c.scroll),'请选择朱之书或苍之书');
 for(const [key,min,max]of [['questMultiplier',0,10],['distance',0,3],['pierceHits',1,100],['shots',1,100],['qurio',1,3],['bloodAwakening',0,2],['frost',0,3],['fortify',0,2],['charge',1,4],['gauge',0,3],['extract',0,3],['phialCount',0,6],['airLevel',0,3],['chargeShot',0,3],['extraRaw',-1000,10000],['extraElement',-1000,10000],['extraAffinity',-200,200],['spiritbird',0,100]])finite(c[key],key,min,max);
 for(const key of ['pierceHits','shots','qurio','bloodAwakening','frost','fortify','charge','gauge','extract','phialCount','airLevel','chargeShot'])check(Number.isInteger(c[key]),'命中次数／档位必须为整数');
 check(!(c.fullHealth&&(c.adrenaline||c.dragonheart)),'满血与低血触发条件不能同时选择');
 check(['none','low','high'].includes(c.redHealth),'红血状态无效');check(['off','opening','full','build'].includes(c.burst),'连击状态无效');
 check(!(c.fullHealth&&c.redHealth!=='none'),'满血与红血状态不能同时选择');
 return c;
}
function sharpnessIndex(w,loadout,c){
 if(c.sharpness!=='auto'){const n=+c.sharpness;check(Number.isInteger(n)&&n>=0&&n<=6,'斩味无效');return n;}
 const list=[...(w.sharpness||[])];let index=Math.max(0,list.findLastIndex(v=>v>0)),baseIndex=index,budget=(loadout.skills[21]||0)*10+(w.sharpnessBonus||0);
 for(const [offset,length]of (w.handicraft||[]).entries()){const gain=Math.min(budget,length);if(gain>0)index=Math.min(6,baseIndex+offset);budget-=gain;if(budget<=0)break;}
 return index;
}
function burstBonus(rules,w,level,mode,previousHits){
 if(!level||mode==='off'||(mode==='build'&&previousHits===0))return {raw:0,element:0};
 if(mode==='opening'||(mode==='build'&&previousHits<5))return rules.burst.firstFour;
 const group=w.type==='dual_blades'?'dual_blades':w.type==='bow'?'bow':W.BOWGUN[w.type]?'bowguns':'other';return {raw:value(rules.burst.fivePlus[group].raw,level-1),element:value(rules.burst.fivePlus[group].element,level-1)};
}
function panels(data,catalog,loadout,rawContext,options={}){
 const c=context(activeConditions(loadout,rawContext)),q={weaponId:loadout.weaponId,weaponConfig:loadout.weaponConfig},base=data.weapons.find(w=>w.id===q.weaponId),w=W.effective(data,q),r=catalog.rules,n=id=>loadout.skills[id]||0,ranged=RANGED.has(w.type),bowgun=!!W.BOWGUN[w.type],b=burstBonus(r,w,n(219),c.burst,options.previousHits||0),st=c.redHealth==='high'?'high':c.redHealth==='low'?'low':null;
 let barrel=1;const part=loadout.weaponConfig.bowgun;
 if(w.type==='light_bowgun'&&part===2)barrel=n(214)>=2?r.bowgun.lbgLongBarrelTune2:r.bowgun.lbgLongBarrel;
 if(w.type==='heavy_bowgun'&&part===4)barrel=n(214)>=2?r.bowgun.hbgPowerBarrelTune2:r.bowgun.hbgPowerBarrel;
 const nativeAttack=barrel===1?base.attack:(n(214)>=2?panelRound(base.attack*barrel):Math.floor(base.attack*barrel));
 let attack=nativeAttack+w.attack-base.attack,affinity=w.affinity+value(r.critical.critEye,n(5))+c.extraAffinity;
 let flat=value(r.attackBoost.add,n(0))+c.extraRaw+b.raw+(c.powercharm?6:0)+(c.powertalon?9:0)+c.drug+(c.seed?10:0)+(c.powder?10:0)+c.spiritbird+(dangoLevel(c,'booster')?(c.dangoBoosterActive?r.dango.boosterRaw[dangoLevel(c,'booster')]:0):c.dangoAttack)+(c.dangoEscapeActive?r.dango.escapeRaw[dangoLevel(c,'escape')]:0);
 let skillRate=value(r.attackBoost.multiply,n(0),1);
 if(c.enraged){flat+=value(r.agitator.raw,n(1));affinity+=value(r.agitator.affinity,n(1));}
 if(c.fullHealth)flat+=value(r.peakPerformanceRaw,n(2));
 if(st)flat+=value(r.resentmentRaw,n(3));
 if(c.resuscitate)flat+=value(r.resuscitateRaw,n(4));
 if(c.guard)skillRate*=value(r.offensiveGuard,n(36),1);
 if(dangoHeroics(c))skillRate*=r.dango.heroics[dangoLevel(c,'heroics')];else if(c.adrenaline)skillRate*=value([1,1,1.05,1.05,1.1,1.3],n(90),1);
 if(c.dragonheart)skillRate*=value([1,1,1,1,1.05,1.1],n(102),1);
 if(c.counterstrike)flat+=value(r.counterstrikeRaw,n(105));
 if(c.adrenalineRush)flat+=value([0,10,15,30],n(208));
 if(c.wallRunner&&n(104)>=3)flat+=20;
 if(c.coalescence)flat+=value(r.coalescence.raw,n(204));
 if(c.foray)flat+=value(r.foray.raw,n(213));
 if(c.frenzy==='infected'&&n(205))flat+=value(r.frenzy.infectedRaw,n(205)-1);
 if(c.frenzy==='overcome'){affinity+=n(205)?value(r.frenzy.curedAffinity,n(205)-1):15;if(w.negativeAffinity<0)affinity-=w.negativeAffinity;}
 if(c.latentPower)affinity+=10*n(8);
 if(c.maxMight)affinity+=value(r.critical.maxMight,n(9));
 if(c.sliding&&n(42))affinity+=30;
 if(st){affinity+=value(r.strife[st+'Affinity'],n(233));}
 if(c.scroll==='red')flat+=value(r.mailOfHellfire.redRaw,n(203));
 if(c.scroll==='blue'&&n(201))flat+=value(r.dereliction.blueRaw[n(201)-1],c.qurio-1);
 const blood=r.bloodAwakening[ranged?'ranged':'melee'];if(c.bloodAwakening&&n(232))flat+=value(blood['tier'+c.bloodAwakening+'Raw'],n(232)-1);
 if(c.inspiration&&n(235))flat+=10;
 let mode=c.demonMode;if(options.motion?.weaponType==='dual_blades')mode=options.motion.state==='鬼人化【兽】'?'feral':options.motion.state==='鬼人化'?'demon':options.motion.state==='鬼人强化'?'archdemon':'normal';
 if(w.type==='dual_blades'&&loadout.rampageDecorationId===1048581&&['demon','feral'].includes(mode))affinity+=20;
 let weaponRaw=1,weaponElement=1;
 if(w.type==='dual_blades'){weaponRaw=r.dual_blades[mode]?.raw||1;weaponElement=r.dual_blades[mode]?.element||1;}
 if(w.type==='long_sword'){weaponRaw=value(r.long_sword.gaugeRaw,c.gauge,1);weaponElement=weaponRaw;}
 if(w.type==='great_sword'&&c.weaponBuff)weaponRaw*=1.1;
 if(w.type==='insect_glaive'&&c.extract>=2)weaponRaw*=c.extract===3?1.2:1.15;
 if(w.type==='lance'&&c.weaponBuff)weaponRaw*=1.15;
 if(w.type==='light_bowgun'&&c.weaponBuff)weaponRaw*=1.1;
 if(w.type==='bow'&&c.weaponBuff)weaponRaw*=1.1;
 const sharpness=sharpnessIndex(w,loadout,c);if(n(27)&&sharpness<=(n(27)===3?3:2))weaponRaw*=n(27)===1?1.05:1.1;
 if(w.type==='gun_lance'&&c.eruptingBuff){weaponRaw*=1.3;weaponElement*=1.3;}
 const melody=c.attackSong*(c.infernalMelody?1.2:1);
 attack=panelRound((attack*weaponRaw*skillRate*Math.pow(1.1,n(91)?c.fortify:0)+flat)*melody)+(c.draw?value([0,3,5,7],n(38)):0);
 if(c.rawOverride!==undefined&&c.rawOverride!=='')attack=finite(+c.rawOverride,'覆盖面板攻击',0,1e5);
 let elementType=options.ammoElementType||w.element?.type||'None',elementBase=options.ammoElement??w.element?.value??0;
 let elementFlat=c.extraElement+b.element+value(r.elementAttack.add,n(ELEMENT_SKILL[elementType]));
 if(c.coalescence)elementFlat+=value(r.coalescence.element,n(204));
 if(c.frenzy==='infected'&&n(205))elementFlat+=value(r.frenzy.infectedElement,n(205)-1);
 if(c.scroll==='red'&&n(201))elementFlat+=value(r.dereliction.redElement[n(201)-1],c.qurio-1);
 if(c.bloodAwakening&&n(232))elementFlat+=value(blood['tier'+c.bloodAwakening+'Element'],n(232)-1);
 let elementRate=value(r.elementAttack.multiply,n(ELEMENT_SKILL[elementType]),1);
 if(c.scroll==='blue')elementRate*=value(r.mailOfHellfire.blueElement,n(203),1);
 if(st)elementRate*=value(r.strife[st+'Element'],n(233),1);
 let resistances={...loadout.resistances};for(const [key,id]of [['fire',66],['water',67],['ice',68],['thunder',69],['dragon',70]])resistances[key]=(resistances[key]||0)+value([0,6,12,20],n(id))+value([0,0,0,0,3,3,5,5],n(55))+value(r.dragonConversion.passiveAllResist,n(229))+(c.conversionBuff?value(r.dragonConversion.blueBuffAllResist,n(229)):0)+(c.scroll==='red'?value(r.furiousRedAllResist,n(202)):0);
 for(const key of ['fire','water','thunder','ice','dragon'])resistances[key]+=r.dango.resistSmall[dangoLevel(c,'resist_'+key+'_small')]+r.dango.resistLarge[dangoLevel(c,'resist_'+key+'_large')];
 resistances.thunder+=(n(109)||0);resistances.dragon+=(n(108)||0);
 if(c.dragonheart&&n(102))for(const key of Object.keys(resistances))resistances[key]=n(102)===1?30:50;
 const conversion=c.scroll==='red'?Object.values(resistances).reduce((sum,v)=>sum+cap(v,0,50),0)*value(r.dragonConversion[ranged?'redRangedConversion':'redMeleeConversion'],n(229)):0;
 if(['Ice','Water'].includes(elementType))elementRate*=value(r.kushalaBlessingWaterIce,Math.min(2,n(100)),1);
 if(elementType==='Fire')elementRate*=value(r.teostraBlessingFire,Math.min(2,n(101)),1);
 if(['Thunder','Dragon'].includes(elementType))elementRate*=value(r.stormSoulElementThunderDragon,Math.min(3,n(110)),1);
 let element=elementBase*weaponElement*elementRate+elementFlat+conversion;
 if(c.dragonheart&&elementType!=='Dragon')element=0;
 if(!bowgun)element=panelRound(element);
 if(w.type==='bow')element=panelRound(element*value([0,0.8,1,1.1,1.2],c.charge,1));
 element=bowgun?element*c.elementSong:panelRound(element*c.elementSong);
 if(c.elementOverride!==undefined&&c.elementOverride!=='')element=finite(+c.elementOverride,'覆盖面板属性',0,1e5);
 return {attack,affinity:cap(affinity,-100,100),affinityUncapped:affinity,element,elementType,sharpness,resistances,weapon:w,barrel,burst:b,mode,conversion,rawDetails:{native:base.attack,augments:w.attack-base.attack,barrelNative:nativeAttack,skillRate,flat,weaponRaw}};
}
function target(catalog,c){
 if(c.customHitzones){const hitzones={};for(const key of ['cut','impact','shot','fire','water','thunder','ice','dragon'])hitzones[key]=finite(+c.customHitzones[key],'自定义肉质',0,1000);return {name:'自定义目标',partName:'自定义部位',phaseLabel:'自定义',hitzones,rageMultiplier:c.enraged?finite(+(c.customRage??1),'自定义怒态倍率',0,10):1};}
 const monster=catalog.monsters.find(m=>m.id===c.monsterId);check(monster,'请选择怪物');const part=monster.parts.find(p=>p.id===+c.partId);check(part,'请选择有效部位');const phase=part.phases.find(p=>p.index===+c.phase);check(phase,'请选择部位状态');
 return {monster,name:monster.name,partName:part.name,phaseLabel:phase.label,hitzones:phase.hitzones,rageMultiplier:c.enraged?monster.rage.incomingDamageMultiplier:1};
}
function availableMotions(data,catalog,loadout){const w=data.weapons.find(w=>w.id===loadout.weaponId);return catalog.motions.filter(m=>m.weaponType===w.type&&!m.unsupported);}
function shellingHits(w,loadout,c,m,catalog){
 const type={Long:'Radial',Wide:'Diffusion'}[w.shellingType]||w.shellingType,s=catalog.shelling[type+':'+w.shellingLevel];check(s,'当前铳枪缺少炮击参数');
 const fixed=(base,ground=false)=>({mv:0,kind:'fixed',fixedDamage:base.fixedBase,fixedElement:{type:'Fire',value:base.fire},elementMultiplier:0,canCrit:false,sharpness:false,shell:true,groundSplitter:ground}),name=m.jpName,ground=name.includes('地裂'),count=s.capacity+((loadout.skills[45]||0)>=2?1:0);
 if(name.includes('フルバレット')){
  const shell=Array.from({length:count},()=>fixed(s.fullBurstPerShell,ground)),wyvern=Array.from({length:s.wyvernFire.hits},()=>fixed(s.wyvernFire,ground));
  if(name.includes('爆杭'))return [...shell,...wyvern,fixed(s.eruptingCannon,ground)];
  throw Error('龙杭版超级全弹发射尚未核验，请选择爆杭版或普通全弹');
 }
 if(name.includes('竜杭')||name.includes('爆杭')){
  const base=[{mv:28,kind:'slash',elementMultiplier:1,canCrit:true,sharpness:true}];
  if(name.includes('爆杭'))return [...base,fixed(s.eruptingCannon,ground)];
  return [...base,...Array.from({length:s.wyrmstake.tickCount},()=>({mv:0,kind:'fixed',hzDamage:{base:s.wyrmstake.tickBase,type:s.wyrmstake.tickHitzone==='slash'?'cut':'impact'},elementMultiplier:0,canCrit:false,sharpness:false,groundSplitter:ground})),fixed(s.wyrmstake.explosion,ground)];
 }
 if(name.includes('竜撃'))return Array.from({length:s.wyvernFire.hits},()=>fixed(s.wyvernFire,ground));
 if(name.includes('フルバースト'))return Array.from({length:name.includes('全発')?count+(name.includes('全発+1')&&(loadout.skills[45]||0)<2?1:0):1},()=>fixed(s.fullBurstPerShell,ground));
 if(name.includes('溜め2')){check(s.charged2,'该炮击类型没有二段蓄力');return [fixed(s.charged2,ground)];}
 if(name.includes('溜め'))return [fixed(s.charged,ground)];
 return [fixed(s.normal,ground)];
}
function phialHits(w,loadout,c,m,catalog){
 const jp=m.jpName,counter=jp.includes('反撃重視'),key=jp.includes('超高')?(counter?'saedCounterGP':'saed'):jp.includes('高出力')?(counter?'aedCounterGP':'aed'):jp.includes('エアダッシュ')?'airDash':jp.includes('解放斬りII')||jp.includes('解放斬りⅡ')?'ed2':jp.includes('解放斬りI')||jp.includes('解放斬りⅠ')?'ed1':jp.includes('撃針')?'firingPin':'swordCharge',rule=catalog.phials[key];
 check(rule,'该瓶爆炸公式缺失');if(key.startsWith('saed'))check(c.chargedShield,'超高输出属性解放斩需要盾牌强化');
 const extras=catalog.weaponExtras[w.id]||{},elemental=extras.charge_axe_bottle_type!=='Power',count=rule.count==='selectedPhials'?c.phialCount:rule.count;
 const base=m.hits.filter(h=>h.mv>0&&!h.expression).map(h=>({...h,cbAxe:jp.includes('斧')||jp.includes('高出力')}));
 const red=c.chargedShield;
 const effect=elemental?{mv:0,kind:'fixed',canCrit:false,sharpness:false,rawFactor:rule.elementRawFixed*(red?rule.redElementRaw:1),elementMultiplier:rule.element*(red?rule.redElement:1),phialElement:true}:{mv:0,kind:'fixed',canCrit:false,sharpness:false,rawFactor:rule.impactRaw*(red?rule.redImpact:1),elementMultiplier:0,phialImpact:true};
 return [...base,...Array.from({length:count},()=>({...effect}))];
}
function expandMotion(data,catalog,loadout,c,selection){
 const w=data.weapons.find(w=>w.id===loadout.weaponId),extra=catalog.weaponExtras[w.id]||{};
 for(const key of ['demonMode','chargeShot'])if((WEAPON_STATES[loadout.weaponId.split(':')[0]]||[]).includes(key)){const issue=weaponStateIssue(loadout,key,c);check(!issue,issue);}
 const entries=Array.isArray(selection)?selection:[{id:selection.id||selection,repeat:1}],out=[];
 for(const item of entries){const m=catalog.motions.find(m=>m.id===item.id&&m.weaponType===w.type);check(m,'请选择当前武器的招式');check(!m.unsupported,'该招式的特殊公式尚未核验');const repeat=finite(+(item.repeat||1),'连段重复次数',1,100);check(Number.isInteger(repeat),'连段重复次数必须为整数');
  const switchSetup=loadout.weaponConfig.switchSkills;if(switchSetup?.mode==='custom'&&m.flags?.wirebug){const needed=W.switchGroups(data,w.id).flat().filter(s=>m.name.includes(s.name));for(const skill of needed)check(switchSetup[c.scroll].includes(skill.id),'当前'+(c.scroll==='red'?'朱':'苍')+'之书未装备'+skill.name);}
  if(switchSetup?.mode==='custom'&&w.type==='dual_blades'&&['鬼人化','鬼人化【兽】'].includes(m.state)){const issue=weaponStateIssue(loadout,'demonMode',{...c,demonMode:m.state==='鬼人化【兽】'?'feral':'demon'});check(!issue,issue);}
  check(!m.requiresRule||['bowChargeShot','gunlanceShelling','chargeBladePhial'].includes(m.rule),'该招式的特殊公式尚未核验');
  let hits=clone(m.hits),ammo=m.ammo;
  const cm=catalog.chargeMaster.eligibility[m.id],conditional=catalog.chargeMaster.conditional[m.id];let cmValues=cm;if(conditional?.condition==='previousMotionCharged')cmValues=out.length?(out.at(-1).chargeMasterEligible?conditional.whenTrue:conditional.whenFalse):m.hits.map(()=>null);
  if(conditional?.condition==='heavyBowgunChargeLevel > 0')cmValues=c.chargeShot>0?conditional.whenTrue:conditional.whenFalse;
  hits.forEach((h,i)=>h.chargeMasterEligible=cmValues?.[i]??null);
  if(m.rule==='gunlanceShelling'){hits=shellingHits(w,loadout,c,m,catalog);hits.forEach((h,i)=>h.chargeMasterEligible=cmValues?.[i]??null);}
  if(m.rule==='chargeBladePhial'){hits=phialHits(w,loadout,c,{...m,hits},catalog);}
  if(m.rule==='bowChargeShot'){
   const charge=+(m.jpName.match(/[1-4]/)?.[0]||c.charge),max=(extra.bow_default_charge_lv_limit||3)+(loadout.skills[28]?1:0);check(charge<=Math.min(4,max),'该武器尚未解锁这个蓄力阶段');
   const key=extra.bow_charge_type_list?.[charge-1],arrow=catalog.arrows?.[key];check(arrow,'缺少当前武器箭型参数');hits=Array.from({length:arrow.piercing?c.pierceHits:arrow.count},()=>({mv:arrow.mv,kind:'shot',elementMultiplier:1,canCrit:true,sharpness:false}));hits.forEach(h=>h.chargeMasterEligible=true);ammo={arrow:true,charge,key,category:arrow.category};
  }
  if(ammo&&!ammo.arrow){
   if(w.type==='heavy_bowgun')hits.forEach(h=>h.chargeMasterEligible=c.chargeShot>0&&(h.ammoElement!==undefined||ammo.enum==='Ryugeki'));
   const index=ammo.index;check(index==null||extra.bullet_equip_flag_list?.[index],'这把武器不能装填该弹种');
   const rapid=c.rapid&&w.type==='light_bowgun';if(rapid)check(extra.rapid_shot_list?.includes(ammo.enum),'这把轻弩不支持该弹速射');
   const packets=rapid&&!['bullet','tick'].includes(c.unit)?ammo.rapidCount:1;check(Number.isInteger(packets)&&packets>0,'该弹种没有经过核验的速射连发数');
   if(ammo.piercing)hits=Array.from({length:c.unit==='tick'?1:c.pierceHits},()=>clone(hits[0]));
   const perBullet=clone(hits);hits=[];for(let packet=0;packet<packets;packet++)for(const h of perBullet)hits.push({...h,packet:packet+1,rapid});
  }
  const magazine=ammo&&!ammo.arrow&&c.unit==='magazine'?(c.magazineOverride||extra.bullet_num_list?.[ammo.index]||1):1;check(Number.isInteger(magazine)&&magazine>=1&&magazine<=100,'装填数无效');
  for(let j=0;j<repeat*c.shots*magazine;j++)for(const [index,h]of hits.entries())out.push({...h,motion:m,motionHit:index,ammo});
 }
 check(out.length&&out.length<=10000,'命中数量过多');return out;
}
function calculate(data,catalog,input,rawContext,selection){
 const loadout=normalizeLoadout(data,input),c=context(activeConditions(loadout,rawContext)),t=target(catalog,c),w=data.weapons.find(w=>w.id===loadout.weaponId),rules=catalog.rules,n=id=>loadout.skills[id]||0,hits=expandMotion(data,catalog,loadout,c,selection),rows=[],warnings=[...(loadout.warnings||[])];let previousHits=0;
 for(const hit of hits){
  const hc={...c},m=hit.motion;if(hit.ammo?.arrow)hc.charge=hit.ammo.charge;
  const p=panels(data,catalog,loadout,hc,{previousHits,motion:m,ammoElement:hit.ammoElement,ammoElementType:hit.ammo?.element||hit.elementType});
  const ht=c.hitParts?.[rows.length]?target(catalog,{...c,...c.hitParts[rows.length]}):t;
  const hz=ht.hitzones[{slash:'cut',impact:'impact',shot:'shot',fixed:'cut'}[hit.kind]||'cut'];
  if(m.spiral&&ht.hitzones.cut<45&&hit.motionHit>0)continue;
  const elHZ=ht.hitzones[ELEMENT[p.elementType]]||0,canCrit=hit.canCrit!==false&&hit.kind!=='fixed';let affinity=canCrit?p.affinityUncapped:0;if(canCrit){if(hz>=45)affinity+=value(rules.critical.weaknessExploitAffinity,n(7));if(c.foray)affinity+=value(rules.foray.affinity,n(213));if(c.draw&&m.flags?.draw)affinity+=value([0,15,30,60],n(37));if(hit.forcedCritical)affinity=100;}affinity=cap(affinity,-100,100);const chances=criticalChances(w,affinity,c,canCrit);
  const sharpRaw=hit.sharpness||hit.rawFactorSharpness?rules.sharpness.raw[p.sharpness]:1,sharpElement=hit.sharpness||(hit.rawFactorSharpness&&w.type==='slash_axe')?rules.sharpness.element[p.sharpness]:1;
  let raw=p.attack*(hit.mv||0)/100*hz/100*sharpRaw*(hit.sharpnessMultiplier||1),element=p.element*(hit.elementMultiplier??1)*elHZ/100*sharpElement;
  if(!ELEMENT[p.elementType])element=0;
  if(hit.rawFactor!==undefined)raw=p.attack*hit.rawFactor*(hit.rawFactorSharpness?rules.sharpness.raw[p.sharpness]:1);
  if(hit.fixedDamage!==undefined)raw=hit.fixedDamage;
  if(hit.hzDamage)raw=hit.hzDamage.base*(ht.hitzones[hit.hzDamage.type]||0)/100;
  if(hit.fixedElement){element=hit.fixedElement.value*(ht.hitzones[ELEMENT[hit.fixedElement.type]||hit.fixedElement.type.toLowerCase()]||0)/100;}
  if(W.BOWGUN[w.type]&&hit.ammoElement!==undefined)element=p.attack/100*p.element*(hit.elementMultiplier??1)*elHZ/100;
  if(hit.rapid){raw*=rules.bowgun.rapidRaw*value(rules.bowgun.rapidSkill,n(54),1);element*=rules.bowgun.rapidElement*value(rules.bowgun.rapidSkill,n(54),1);}
  if(hit.kind==='shot')raw*=c.distance;
  const category=hit.ammo?.category;
  if(category)raw*=value(rules.ammoStrength,n({normal:47,rapid:47,pierce:48,spread:49,shrapnel:49}[category]),1);
  if(w.type==='bow'&&hit.ammo?.arrow){raw*=value([0,0.65,1,1.25,1.35],hit.ammo.charge,1);if(c.coating==='power'){check((catalog.weaponExtras[w.id]?.bow_bottle_equip_flag_list||[])[1],'这把弓不能使用强击瓶');raw*=1.35;}if(c.coating==='close')raw*=1.2;if(c.bowBoltBoost){raw*=1.15;element*=1.1;}if(c.bowDodge&&c.coating==='close'&&n(216))raw*=1.1;}
  if(w.type==='light_bowgun'&&c.criticalFirepower&&c.distance===1&&hit.ammo&&hit.kind==='shot'){const rate={normal:1.3,pierce:1.1,spread:1.2,shrapnel:1.1}[category]||(hit.ammoElement!==undefined?1.1:/^(Poison|Paralyze|Sleep|Genki|Tekko|Zanretsu)/.test(hit.ammo.enum)?1.2:1);raw*=rate;}
  if(w.type==='light_bowgun'&&c.elementReload&&hit.ammoElement!==undefined)element*=1.1;
  if(w.type==='light_bowgun'&&c.weaponBuff&&hit.ammoElement!==undefined)element*=1.1;
  if(w.type==='charge_axe'&&c.chargedShield&&(hit.cbAxe||m.jpName.startsWith('斧')))raw*=1.1;
  if(w.type==='slash_axe'&&c.saMode==='sword'){const bottle=catalog.weaponExtras[w.id]?.slash_axe_bottle_type;if(bottle==='Power')raw*=1.15;if(bottle==='StrongElement'||bottle==='Element')element*=1.45;}
  if(w.type==='heavy_bowgun'&&hit.ammo&&c.chargeShot){const amount=[1,1.3,1.5,1.8][c.chargeShot];raw*=amount;element*=amount;}
  if(w.type==='bow'&&m.name.includes('飞翔瞪射')){raw*=1.3;element*=1.3;}
  if(m.flags?.specialShot)raw*=value([1,1.1,1.2],n(46),1);
  if(hit.sharpness&&hz*sharpRaw*(hit.sharpnessMultiplier||1)<45&&n(25)>=2)raw*=value([1,1.1,1.15,1.3],n(25),1);
  if(c.sneak)raw*=value(rules.sneakAttack,n(207),1);
  if(c.statusHit)raw*=value(rules.statusTriggerDamage,n(224),1);
  if(c.grinder&&n(215)){raw*=1.1;element*=1.075;}
  if(c.frost&&n(228)){check(c.frost<=n(228),'寒气档位超过技能解锁上限');const specialAmmo=hit.ammo&&(/^(Kakusan|Ryugeki|Setti)/.test(hit.ammo.enum))&&hit.kind==='fixed',group=specialAmmo?'cluster_wyvern_wyvernblast_counterWyvernblast':W.BOWGUN[w.type]?'bowgun':w.type==='bow'?'bow':'melee',frost=rules.frostcraft.multipliersByGaugeStage[group][c.frost];raw*=frost;element*=frost;}
  if(c.draw&&m.flags?.draw)raw+=0;
  if(m.flags?.morph)raw*=value([1,1,1.1,1.2],n(106),1);
  if(n(212)&&hit.chargeMasterEligible){const key=w.type==='heavy_bowgun'?(hit.ammo?.enum==='Ryugeki'?'HeavyBowgunWyvernAmmo':'HeavyBowgunElementAmmo'):{great_sword:'GreatSword',long_sword:'LongSword',short_sword:'SwordAndShield',hammer:'Hammer',lance:'Lance',gun_lance:'GunLance',charge_axe:'ChargeBlade',bow:'Bow'}[w.type];element*=value(rules.chargeMaster.elementByLevel[key],n(212),1);}
  if(n(212)&&hit.chargeMasterEligible==null&&element>0)warnings.push('蓄力大师：'+m.name+'的部分命中或前招蓄力条件尚未核验，未自动计入该加成。');
  
  if(elHZ>=rules.elementExploitSkill.minHZ)element*=value(rules.elementExploitSkill.multiply,n(218),1);
  if(loadout.rampageDecorationId===1048578&&elHZ>=rules.elementExploitRampage.minHZ)element*=rules.elementExploitRampage.multiply;
  const species=catalog.rampageTypes?.[t.monster?.id]?.applicable||{},rampage=loadout.rampageDecorationId,autoSpecies=rampage===1048586&&species.antiWyvern?1.05:rampage===1048587&&species.antiAerial?1.05:rampage===1048588&&species.antiAquatic?1.1:rampage===1048604&&species.fangedExploit?1.1:1;
  raw*=c.rampageSpeciesMultiplier&&c.rampageSpeciesMultiplier!==1?finite(+c.rampageSpeciesMultiplier,'种族特效倍率',1,1.5):autoSpecies;
  if(w.type==='horn'&&hit.rawFactor!==undefined&&n(43))raw*=1.1;
  if(hit.shell&&w.type==='gun_lance')check(p.sharpness>=2,'低斩味炮击修正尚未核验，请选择黄色及以上斩味');
  if(hit.shell||hit.phialImpact){const shellMultiplier=value([1,1.1,1.2,1.3],n(44),1);raw*=shellMultiplier;if(hit.shell&&w.type==='gun_lance')element*=shellMultiplier;}
  if(hit.groundSplitter){raw*=1.2;element*=1.2;}
  const targetRate=ht.rageMultiplier*c.questMultiplier;raw*=targetRate;element*=targetRate;
  const mindEyeRandom=hit.sharpness&&hz*sharpRaw*(hit.sharpnessMultiplier||1)<45&&n(25)===1,roundRaw=x=>mindEyeRandom?(hitRound(x)+hitRound(x*1.1))/2:hitRound(x);
  const foodBranches=dangoBranches(w,hit,c,rules.dango),dangoOutcomes=foodBranches.map(f=>{
   const baseRaw=roundRaw(raw*f.raw),baseElement=hitRound(element*f.element),criticalRaw=roundRaw(raw*f.raw*(canCrit?value(rules.critical.positiveRaw,n(6),1.25):1)),criticalElement=hitRound(element*f.element*(canCrit?value(rules.critical.element,n(10),1):1)),negativeRaw=roundRaw(raw*f.raw*(canCrit?rules.critical.negativeRaw:1));
   const normal=baseRaw+baseElement,critical=criticalRaw+criticalElement,negative=negativeRaw+baseElement;
   return {...f,normal,critical,negative,rawDamage:baseRaw,elementDamage:baseElement,criticalRaw,criticalElement,expected:normal*chances.normal+critical*chances.positive+negative*chances.negative};
  });
  const weighted=key=>dangoOutcomes.reduce((n,b)=>n+b[key]*b.probability,0),normal=weighted('normal'),critical=weighted('critical'),negative=weighted('negative'),expected=weighted('expected'),baseRaw=weighted('rawDamage'),baseElement=weighted('elementDamage'),criticalRaw=weighted('criticalRaw'),criticalElement=weighted('criticalElement');
  rows.push({index:rows.length+1,motionId:m.id,name:m.name,kind:hit.kind,mv:hit.mv||0,elementMultiplier:hit.elementMultiplier??1,packet:hit.packet||1,affinity,criticalChances:chances,normal,critical,negative,expected,raw:baseRaw,element:baseElement,criticalRaw,criticalElement,dangoOutcomes,unroundedRaw:raw,unroundedElement:element,panelAttack:p.attack,panelElement:p.element,sharpness:p.sharpness,partName:ht.partName});previousHits++;
 }
 check(rows.length,'当前配置没有可计算的命中');
 if(hits.some(h=>h.motion.spiral)&&t.hitzones.cut<45)warnings.push('该部位切断肉质不足45，螺旋斩仅计算接触段。');
 if(w.subElement)throw Error('混合属性／异常双刀的左右手分配尚未核验，请选择单属性武器。');
 if(!ELEMENT[w.element?.type]&&w.element?.value)warnings.push('异常属性仅影响累积；毒、爆破等额外伤害未叠加到本次攻击。');
 if(c.criticalFirepower&&c.distance!==1)warnings.push('当前距离不在临界距离，有效射击法的伤害倍率未应用。');
 if(c.frost&&n(228))warnings.push('寒气按选定档位固定计算，未自动推算连段中的槽消耗。');
 if(n(227))warnings.push('粉尘绕爆炸独立于本次命中，未自动叠加到连段。');
 if(n(223)>=2)warnings.push('刚心爆炸不属于本次主动攻击，未自动叠加。');

 if(rows.some(r=>r.dangoOutcomes.length>1))warnings.push('团子随机增伤按每种触发结果分别取整后求期望，所示数值可能为小数；实际跳字对应其中一种结果。');
 if(missingRampage(loadout.rampageDecorationId))warnings.push('当前百龙珠的条件特效尚未自动应用；可在高级设置中明确指定种族倍率。');
 if(n(25)===1)warnings.push('心眼1按50%发动分别取整后加权，所示伤害可能含小数；单次游戏跳字对应其中一个分支。');
 const totals={normal:0,critical:0,negative:0,expected:0,raw:0,element:0,criticalRaw:0,criticalElement:0};for(const row of rows)for(const key of Object.keys(totals))totals[key]+=row[key];
 const perTrigger=clone(totals),ammo=hits[0].ammo,chances=Object.fromEntries(['positive','negative','normal'].map(k=>[k,{min:Math.min(...rows.map(r=>r.criticalChances[k]*100)),max:Math.max(...rows.map(r=>r.criticalChances[k]*100))}]));
 if(ammo&&!ammo.arrow&&c.unit==='magazine')warnings.push('一梭子按所填装填数逐发相加，不计装填时间和弹丸节约随机返还。');
 return {weapon:w,loadout,context:c,target:t,panel:panels(data,catalog,loadout,{...c,...(hits[0].ammo?.arrow?{charge:hits[0].ammo.charge}:{})},{motion:hits[0].motion,ammoElement:hits[0].ammoElement,ammoElementType:hits[0].ammo?.element}),rows,totals,perTrigger,chances,hitCount:rows.length,affinityMin:Math.min(...rows.map(r=>r.affinity)),affinityMax:Math.max(...rows.map(r=>r.affinity)),warnings:[...new Set(warnings)],unit:ammo&&!ammo.arrow?(c.unit==='magazine'?'一梭子':c.unit==='tick'?'单次判定':c.unit==='bullet'?'一颗弹':c.rapid?'一轮速射':'单发'):hits[0].motion.hits.length>1?'完整招式／连段':'单次招式'};
}
function missingRampage(id){return id&&![1048576,1048578,1048581,1048586,1048587,1048588,1048604,1048589].includes(id);}
const api={defaults,context,manualLoadout,normalizeLoadout,importLoadout,panels,target,availableMotions,expandMotion,calculate,SKILL_CONDITIONS,WEAPON_STATES,WEAPON_STATE_LABELS,weaponStateIssue,conditionAvailable,activeConditions,attackRoll,criticalOutcome,criticalChances,DANGO_MENU,DANGO_SHARED,dangoLevel,dangoHeroics,dangoBranches,panelRound,hitRound,SHARPNESS,ELEMENT,CONDITION_SKILLS};
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.ForgeDamage=api;
})(globalThis);
