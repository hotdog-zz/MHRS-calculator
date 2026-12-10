/* Independent in-memory damage cases; formulas remain in ForgeDamage. */
(function(root){
'use strict';
const F=root.ForgeDamage||(typeof require==='function'?require('./damage.js'):null);
const clone=v=>JSON.parse(JSON.stringify(v));
const SHARED=['monsterId','partId','phase','enraged','questMultiplier','customTarget','customHitzones','customRage','powercharm','powertalon','drug','seed','powder','spiritbird','dangoAttack','dangoBombardier','attackSong','elementSong','infernalMelody',...F.DANGO_SHARED];
const ACTION=['demonMode','rapid','unit','pierceHits','shots','charge','chargeShot','coating','magazineOverride','hitParts'];
const CONDITIONS=['scroll','fullHealth','redHealth','frenzy','burst','qurio','bloodAwakening','frost','conversionBuff','foray','resuscitate','coalescence','guard','latentPower','maxMight','draw','sliding','counterstrike','adrenaline','adrenalineRush','wallRunner','sneak','statusHit','grinder','bladescale','fortify','dragonheart','inspiration'];
const pick=(value,keys)=>Object.fromEntries(keys.filter(k=>value[k]!==undefined).map(k=>[k,clone(value[k])]));
function create({data,catalog,calculate=F.calculate}){
 let cases=[],serial=0,activeId='',baselineId='',shared=pick(F.defaults(),SHARED),syncActions=true;
 const cache=new Map();
 const type=e=>data.weapons.find(w=>w.id===e.loadout.weaponId).type;
 const find=id=>{const e=cases.find(e=>e.id===id);if(!e)throw Error('比较方案不存在');return e;};
 const context=e=>({...F.defaults(),...clone(e.context),...clone(shared)});
 const selection=v=>clone(Array.isArray(v)?v:[typeof v==='string'?{id:v,repeat:1}:{...v,repeat:v?.repeat||1}]);
 function add({name,loadout,context:c={},selection:s,meta={}}){
  const id='case'+(++serial),e={id,name:String(name||'方案 '+serial).slice(0,60),loadout:F.normalizeLoadout(data,loadout),context:pick(c,Object.keys(c).filter(k=>!SHARED.includes(k))),selection:selection(s),meta:clone(meta),syncNote:'',conditionSyncNote:''};
  cases.push(e);activeId=id;if(!baselineId)baselineId=id;return id;
 }
 function actionKey(e){return JSON.stringify([type(e),e.selection,pick(context(e),ACTION)]);}
 function update(id,{loadout,context:c,selection:s,meta}={}){
  const e=find(id),oldKey=actionKey(e);if(loadout)e.loadout=F.normalizeLoadout(data,loadout);
  if(c){const changed=shared.monsterId!==c.monsterId;shared=pick(c,SHARED);e.context=pick(c,Object.keys(c).filter(k=>!SHARED.includes(k)));if(changed)for(const dest of cases)dest.context.hitParts=[];}
  if(c&&F.dangoHeroics(c))for(const dest of cases)dest.context.fullHealth=false;
  if(s)e.selection=selection(s);if(meta)e.meta=clone(meta);e.syncNote='';e.conditionSyncNote='';
  if(syncActions&&oldKey!==actionKey(e))synchronize(e);return clone(e);
 }
 function synchronize(source){
  for(const dest of cases){if(dest===source||type(dest)!==type(source))continue;
   const draft={...context(dest),...pick(context(source),ACTION)};
   try{F.context(draft);F.expandMotion(data,catalog,dest.loadout,draft,source.selection);dest.context={...dest.context,...pick(draft,ACTION)};for(const k of ACTION)if(draft[k]===undefined)delete dest.context[k];dest.selection=clone(source.selection);dest.syncNote='';}
   catch{dest.syncNote='当前武器／替换技不支持同步招式，保留原设置';}
  }
 }
 function evaluate(id){
  const e=find(id),c=context(e),key=JSON.stringify([e.loadout,c,e.selection]),cached=cache.get(id);if(cached?.key===key)return cached.value;
  let value;try{if(!e.selection[0]?.id)throw Error('没有可用招式');value={result:calculate(data,catalog,e.loadout,c,e.selection),error:null};}catch(err){value={result:null,error:err.message};}cache.set(id,{key,value});return value;
 }
 function signature(e,r){return JSON.stringify([type(e),e.selection,pick(context(e),ACTION),r?.hitCount,r?.unit]);}
 function rows(){
  const base=find(baselineId),b=evaluate(base.id).result,baseSig=signature(base,b);
  return cases.map(e=>{const v=evaluate(e.id),r=v.result,comparable=!!r&&!!b&&signature(e,r)===baseSig;return {...clone(e),context:context(e),...v,comparable,delta:comparable?r.totals.expected-b.totals.expected:null,percent:comparable&&b.totals.expected>0?(r.totals.expected/b.totals.expected-1)*100:null};});
 }
 return {
  add,update,evaluate,rows,
  restore(raw){
   if(!raw||!Array.isArray(raw.cases)||!raw.cases.length)throw Error('没有可恢复的比较方案');
   const ids=new Set(),nextShared=pick(raw.shared||{},SHARED),next=raw.cases.map(e=>{
    if(!/^case[1-9]\d{0,8}$/.test(e.id)||ids.has(e.id))throw Error('比较方案标识无效');ids.add(e.id);
    const loadout=F.normalizeLoadout(data,e.loadout),c=F.context({...e.context,...nextShared});
    return {id:e.id,name:String(e.name||'方案').slice(0,60),loadout,context:pick(c,Object.keys(c).filter(k=>!SHARED.includes(k))),selection:selection(e.selection),meta:clone(e.meta||{}),syncNote:'',conditionSyncNote:''};
   });
   cases=next;shared=nextShared;serial=Math.max(...next.map(e=>+e.id.slice(4)));activeId=ids.has(raw.activeId)?raw.activeId:next[0].id;baselineId=ids.has(raw.baselineId)?raw.baselineId:next[0].id;syncActions=raw.syncActions!==false;cache.clear();
  },
  active:()=>clone(find(activeId)),get:id=>clone(find(id)),context:id=>context(find(id)),
  select(id){find(id);activeId=id;return this.active();},
  duplicate(id){const e=find(id);return add({...e,name:e.name+' 副本'});},
  rename(id,name){name=String(name).trim().slice(0,60);if(!name)throw Error('请输入方案名称');find(id).name=name;},
  remove(id){find(id);if(cases.length===1)throw Error('至少保留一个方案');cases=cases.filter(e=>e.id!==id);cache.delete(id);if(baselineId===id)baselineId=cases[0].id;if(activeId===id)activeId=cases[0].id;},
  move(id,offset){const i=cases.indexOf(find(id)),j=i+offset;if(j>=0&&j<cases.length)[cases[i],cases[j]]=[cases[j],cases[i]];},
  baseline(id){find(id);baselineId=id;},
  setSync(value){syncActions=!!value;if(syncActions)synchronize(find(activeId));else for(const e of cases)e.syncNote='';},
  syncConditions(id){
   const e=find(id),source=context(e),c=F.activeConditions(e.loadout,source),keys=F.WEAPON_STATES[e.loadout.weaponId.split(':')[0]]||[],fallback=F.defaults(),report={copied:0,skipped:[]};
   for(const d of cases)if(d!==e){
    const before=context(d),draft={...d.context,...pick(c,CONDITIONS)},notes=[],copiedKeys=[];
    // Keep the scroll when copying it would invalidate the retained action or sequence.
    try{F.expandMotion(data,catalog,d.loadout,F.context({...before,...draft}),d.selection);}
    catch(err){if(draft.scroll!==before.scroll){draft.scroll=before.scroll;notes.push('保留原朱／苍之书：'+err.message);report.skipped.push({id:d.id,key:'scroll',reason:err.message});}}
    if(type(d)===type(e))for(const key of keys){
     const candidate={...before,...draft,[key]:source[key]},isActive=source[key]!==fallback[key];
     let reason=isActive?(F.weaponStateIssue(e.loadout,key,source,true)||F.weaponStateIssue(d.loadout,key,candidate,true)):'';
     if(!reason&&isActive&&(!F.conditionAvailable(e.loadout,key,source)||!F.conditionAvailable(d.loadout,key,candidate)))reason='未持有对应技能';
     if(!reason&&key==='coating'&&candidate.coating==='power'&&!catalog.weaponExtras[d.loadout.weaponId]?.bow_bottle_equip_flag_list?.[1])reason='目标武器不支持强击瓶';
     if(!reason&&key==='demonMode'){
      const state={normal:'',archdemon:'鬼人强化',demon:'鬼人化',feral:'鬼人化【兽】'}[candidate.demonMode];
      if(d.selection.some(s=>catalog.motions.find(m=>m.id===s.id)?.state!==state))reason='当前招式与双刀状态不同，保留原状态';
     }
     if(reason){notes.push(F.WEAPON_STATE_LABELS[key]+'：'+reason);report.skipped.push({id:d.id,key,reason});}
     else{draft[key]=clone(source[key]);copiedKeys.push(key);report.copied++;}
    }else if(keys.length){notes.push('武器类型不同，保留武器专属状态');report.skipped.push({id:d.id,key:'weaponType',reason:'武器类型不同'});}
    try{F.expandMotion(data,catalog,d.loadout,F.context({...before,...draft}),d.selection);}
    catch(err){if(copiedKeys.length){for(const key of copiedKeys){draft[key]=clone(before[key]);report.copied--;report.skipped.push({id:d.id,key,reason:err.message});}notes.push('当前招式不兼容，保留原武器状态：'+err.message);}}
    d.context=F.activeConditions(d.loadout,draft);d.context.frost=Math.min(d.context.frost,d.loadout.skills[228]||0);
    d.conditionSyncNote=notes.length?'复制时跳过 · '+notes.join('；'):keys.length?'已复制适用条件与兼容武器状态':'已复制适用条件';
   }
   return report;
  },
  snapshot:()=>clone({cases,activeId,baselineId,shared,syncActions})
 };
}
const api={create,SHARED,ACTION,CONDITIONS};root.ForgeDamageCompare=api;if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
