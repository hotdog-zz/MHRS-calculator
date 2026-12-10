/* Weapon customization is a fixed, validated search input, shared by all exports. */
(function(root){
'use strict';
const clone=v=>JSON.parse(JSON.stringify(v));
const CATEGORY={1:'攻击强化',2:'会心率强化',3:'属性强化',4:'异常状态强化',5:'斩味强化',6:'百龙插槽强化',7:'扩展怪异槽',8:'属性／异常强化',9:'炮击等级强化'};
const ELEMENT={Fire:'火',Water:'水',Thunder:'雷',Ice:'冰',Dragon:'龙',Poison:'毒',Paralyze:'麻痹',Sleep:'睡眠',Bomb:'爆破',None:'无'};
const INSECT_TYPE={Normal:'普通',JointStruggle:'共斗',Dust:'粉尘',Quick:'速攻'};
const BOWGUN={light_bowgun:[[0,'无零件'],[1,'消音器'],[2,'长枪管']],heavy_bowgun:[[0,'无零件'],[3,'盾牌'],[4,'强力枪管']]};
function check(ok,message){if(!ok)throw new Error(message);}
function integer(n,label,min=0,max=100){check(Number.isSafeInteger(n)&&n>=min&&n<=max,label+'无效');return n;}
function weapon(data,id){const w=data.weapons.find(w=>w.id===id);check(w,'未知武器');return w;}
function catalog(data,w){return data.weaponAugments?.tables?.[w.augmentTable]||[];}
function unlocks(data,w){return catalog(data,w).filter(x=>x.category===7).sort((a,b)=>a.level-b.level);}
function categories(data,w){return [...new Set(catalog(data,w).filter(x=>x.category!==7).map(x=>x.category))].sort((a,b)=>a-b);}
function switchGroups(data,id){return data.switchSkills?.[weapon(data,id).type]||[];}
function normalizeSwitchSkills(data,id,raw){
 if(raw==null)return undefined;
 check(raw&&typeof raw==='object'&&!Array.isArray(raw)&&['template','custom'].includes(raw.mode),'替换技设置无效');
 if(raw.mode==='template')return {mode:'template'};
 const groups=switchGroups(data,id);check(groups.length===5,'当前武器没有完整替换技数据');
 const result={mode:'custom'};
 for(const book of ['red','blue']){
  check(Array.isArray(raw[book])&&raw[book].length===5,'朱／苍之书各需五项替换技');
  result[book]=Array.from(raw[book],(id,index)=>{check(Number.isSafeInteger(id)&&groups[index].some(s=>s.id===id),'替换技不适用于当前武器的第'+(index+1)+'项');return id;});
 }
 return result;
}
function templateMatches(data,id,template){
 const w=weapon(data,id),item=template?.inventoryList?.[0],prefix={great_sword:135266304,short_sword:136314880,hammer:137363456,lance:138412032,long_sword:139460608,slash_axe:140509184,gun_lance:141557760,dual_blades:142606336,horn:143654912,insect_glaive:144703488,charge_axe:145752064,light_bowgun:146800640,heavy_bowgun:147849216,bow:148897792}[w.type];
 return !!item&&item.IdVal>=prefix&&item.IdVal<prefix+65536;
}
function switchFromTemplate(data,id,template){
 if(!templateMatches(data,id,template))return undefined;
 try{return normalizeSwitchSkills(data,id,{mode:'custom',red:template.mySetInfo?.ActionIdListMR_Red,blue:template.mySetInfo?.ActionIdListMR_Blue});}catch{return undefined;}
}
function initialSwitchSkills(data,id,template){
 const saved=switchFromTemplate(data,id,template);if(saved)return saved;
 const groups=switchGroups(data,id);check(groups.length===5,'当前武器没有完整替换技数据');
 const ids=groups.map(g=>g[0].id);return {mode:'custom',red:[...ids],blue:[...ids]};
}
function applyToMySet(data,request,info){
 const value=normalizeSwitchSkills(data,request.weaponId,request.weaponConfig?.switchSkills);
 if(value?.mode==='custom'){info.ActionIdListMR_Red=[...value.red];info.ActionIdListMR_Blue=[...value.blue];return true;}return false;
}
function switchLabels(data,request){
 const s=normalizeSwitchSkills(data,request.weaponId,request.weaponConfig?.switchSkills);if(s?.mode!=='custom')return [];
 const groups=switchGroups(data,request.weaponId);
 return [['red','朱之书'],['blue','苍之书']].map(([key,name])=>name+'：'+s[key].map((id,index)=>groups[index].find(s=>s.id===id).name).join(' · '));
}
function defaults(){return {augment:{mode:'template'},bowgun:-1,insectId:null};}
function normalize(data,id,raw){
 if(raw==null)return undefined;
 check(raw&&typeof raw==='object'&&!Array.isArray(raw),'武器设置结构无效');const w=weapon(data,id),a=raw.augment||{mode:'template'};
 check(a&&['template','none','custom'].includes(a.mode),'请选择有效的武器炼化方式');
 let augment={mode:a.mode};
 if(a.mode==='custom'){
  const list=catalog(data,w),available=unlocks(data,w);
  check(w.rarity===10&&w.augmentTable>0&&w.augmentSlots>0&&list.length,'这把武器不能进行怪异炼化');
  const count=integer(a.unlocks??0,'怪异槽解锁数量',0,available.length);
  check(Array.isArray(a.entries)&&a.entries.length<=7,'武器炼化条目最多七项');
  const seen=new Set();let cost=0;
  const entries=a.entries.map(e=>{
   integer(e.id,'武器炼化ID',1,1000);integer(e.valueIndex??0,'武器炼化数值索引',0,19);
   const row=list.find(x=>x.id===e.id&&x.category!==7),value=row?.values.find(v=>v.index===(e.valueIndex??0));
   check(row&&value,'武器炼化条目或数值不适用于'+w.name);check(!seen.has(row.category),'同类武器强化只能选择一个等级');
   seen.add(row.category);cost+=row.cost;return {id:row.id,valueIndex:value.index};
  }).sort((a,b)=>a.id-b.id||a.valueIndex-b.valueIndex);
  const capacity=w.augmentSlots+available.slice(0,count).reduce((n,r)=>n+r.values[0].value,0);
  check(cost<=capacity,'武器怪异槽不足：需要'+cost+'，当前只有'+capacity);
  augment={mode:'custom',unlocks:count,entries};
 }
 const bowgun=raw.bowgun??-1;
 check(Number.isSafeInteger(bowgun)&&(bowgun===-1||(BOWGUN[w.type]||[]).some(([n])=>n===bowgun)),'弩炮零件不适用于当前武器');
 const insectId=raw.insectId??null;
 check(insectId===null||w.type==='insect_glaive'&&data.kinsects?.some(k=>k.id===insectId),'猎虫不适用于当前武器或不在数据表中');
 const result={augment,bowgun,insectId},switchSkills=normalizeSwitchSkills(data,id,raw.switchSkills);if(switchSkills)result.switchSkills=switchSkills;
 if(raw.insectKey!==undefined){check(w.type==='insect_glaive'&&insectId!==null&&typeof raw.insectKey==='string'&&/^equipment:\d+$/.test(raw.insectKey),'库存猎虫索引无效');result.insectKey=raw.insectKey;}
 return result;
}
function fromItem(data,id,item){
 const w=weapon(data,id);if(!item?.CustomEnable)return {mode:'none'};
 const available=unlocks(data,w),opened=new Set(item.CustomOpenIdArray||[]);let count=0;
 for(const u of available){if(!opened.has(u.id))break;count++;}
 check(available.slice(count).every(u=>!opened.has(u.id)),'模板的武器怪异槽解锁顺序不完整');
 const entries=(item.CustomBuildup||[]).filter(e=>e.Id).map(e=>({id:e.Id,valueIndex:e.ValueIndex||0}));
 return normalize(data,id,{augment:{mode:'custom',unlocks:count,entries}}).augment;
}
function resolveRequest(data,request,template){
 const q=clone(request),c=normalize(data,q.weaponId,q.weaponConfig);if(!c)return q;
 if(!c.switchSkills||c.switchSkills.mode==='template'){const saved=switchFromTemplate(data,q.weaponId,template);if(saved)c.switchSkills=saved;}
 if(q.options?.ownedOnly){check(c.augment.mode==='template','已有装备模式保留武器实际炼化；请切换普通配装后修改');q.weaponConfig=c;return q;}
 if(c.augment.mode==='template'){
  const item=template?.inventoryList?.[0];
  c.augment=templateMatches(data,q.weaponId,template)?fromItem(data,q.weaponId,item):{mode:'none'};
 }
 q.weaponConfig=c;return q;
}
function selection(data,request,template){
 const w=weapon(data,request.weaponId),q=resolveRequest(data,request,template),c=q.weaponConfig;
 if(!c)return {weapon:w,config:undefined,cost:0,capacity:0,bonuses:[],entries:[]};
 let attack=w.attack,affinity=w.affinity,rampage=w.rampageSlot||0,sharpnessBonus=0,shellingLevel=w.shellingLevel;
 const element=w.element?clone(w.element):null,subElement=w.subElement?clone(w.subElement):null,list=catalog(data,w),entries=[],bonuses=[];
 const add=(category,value)=>{
  if(category===1)attack+=value;else if(category===2)affinity+=value;
  else if(category===3||category===4||category===8){if(element&&element.type!=='None')element.value+=value;if(subElement)subElement.value+=value;}
  else if(category===5)sharpnessBonus+=value;else if(category===6)rampage+=value;else if(category===9)shellingLevel=Math.min(8,(shellingLevel||0)+value);
 };
 let cost=0,capacity=0;
 if(c.augment.mode==='custom'){
  const opened=unlocks(data,w).slice(0,c.augment.unlocks);capacity=w.augmentSlots+opened.reduce((n,u)=>n+u.values[0].value,0);const ids=new Set(opened.map(u=>u.id));
  for(const row of data.weaponAugments.bonuses[w.augmentTable]||[])if(ids.has(row.id))for(const effect of row.effects){add(effect.category,effect.value);bonuses.push({...effect});}
  for(const e of c.augment.entries){const row=list.find(x=>x.id===e.id),v=row.values.find(v=>v.index===e.valueIndex);add(row.category,v.value);cost+=row.cost;entries.push({...row,valueIndex:e.valueIndex,value:v.value});}
 }
 return {weapon:{...w,attack,affinity,rampageSlot:Math.min(3,rampage),...(element?{element}:{}),...(subElement?{subElement}:{}),sharpnessBonus,...(shellingLevel?{shellingLevel}:{})},config:c,cost,capacity,entries,bonuses};
}
function effective(data,request){return selection(data,request).weapon;}
function label(data,request){
 const w=weapon(data,request.weaponId),c=normalize(data,w.id,request.weaponConfig);if(!c)return '';
 const parts=[];
 if(c.augment.mode==='none')parts.push('武器无怪异炼化');
 else if(c.augment.mode==='template')parts.push(request.options?.ownedOnly?'保留库存实际武器炼化':'武器炼化沿用模板');
 else{const s=selection(data,request);parts.push('怪异槽 '+s.cost+' / '+s.capacity,...s.entries.map(e=>CATEGORY[e.category]+' Lv'+e.level));}
 if(c.bowgun!==-1)parts.push(BOWGUN[w.type].find(([n])=>n===c.bowgun)[1]);
 if(c.insectId!==null)parts.push('猎虫：'+data.kinsects.find(k=>k.id===c.insectId).name);
 return parts.join(' · ');
}
function applyToItem(data,request,item,backup){
 const w=weapon(data,request.weaponId),c=normalize(data,w.id,request.weaponConfig);if(!c)return;
 if(c.augment.mode==='none')Object.assign(item,{CustomEnable:false,CustomCount:0,CustomBuildupType:0,CustomOpenIdArray:[],CustomBuildup:Array.from({length:7},()=>({Id:0,SkillId:0,ValueIndex:0}))});
 else if(c.augment.mode==='custom'){
  const list=catalog(data,w),selected=c.augment.entries.map(e=>list.find(r=>r.id===e.id));
  const ids=[...unlocks(data,w).slice(0,c.augment.unlocks).map(u=>u.id),...list.filter(r=>r.category!==7&&selected.some(s=>s.category===r.category&&s.level>=r.level)).map(r=>r.id)];
  Object.assign(item,{CustomEnable:true,CustomCount:c.augment.entries.length,CustomBuildupType:0,CustomOpenIdArray:[...new Set(ids)],CustomBuildup:[...c.augment.entries.map(e=>({Id:e.id,SkillId:0,ValueIndex:e.valueIndex})),...Array.from({length:7-c.augment.entries.length},()=>({Id:0,SkillId:0,ValueIndex:0}))]});
 }
 if(c.bowgun!==-1){item.BowgunCustomizeType=c.bowgun;if(backup)backup.BowgunCustomizeType=c.bowgun;}
 if(c.insectId!==null){
  const z=()=>({Id:0,SkillId:0,ValueIndex:0});
  item.PairedInsectData={Type:131072,InventoryIndex:-1,IdType:1,IdVal:c.insectId,BowgunCustomizeType:0,PairInsectInventoryIndex:-1,BuildupPoint:0,IsLock:false,HyakuryuDecoId:0,HyakuryuModelId:1048576,HyakuryuSkillIdList:Array(6).fill(0),PrevHyakuryuSkillId:Array(6).fill(0),TalismanDecoSlotNumList:Array(5).fill(0),TalismanSkillIdList:[0,0],TalismanSkillLvList:[0,0],CustomOpenIdArray:[],DecoIdList:[0,0,0],CustomBuildupType:0,CustomEnable:false,CustomCount:0,CustomBuildup:Array.from({length:7},z)};
  item.PairInsectInventoryIndex=-1;
  if(backup){backup.InsectIdVal=c.insectId;backup.InsectInventoryIndex=-1;}
 }
}
const api={switchGroups,normalizeSwitchSkills,switchFromTemplate,initialSwitchSkills,applyToMySet,switchLabels,CATEGORY,ELEMENT,INSECT_TYPE,BOWGUN,defaults,normalize,catalog,unlocks,categories,fromItem,resolveRequest,selection,effective,label,applyToItem};
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.ForgeWeaponOptions=api;
})(globalThis);
