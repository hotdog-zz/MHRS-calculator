/* Sunbreak final-state set search. Plain JS shared by browser Worker and Node tests. */
(function(root){
'use strict';
const W=root.ForgeWeaponOptions||(typeof require==='function'?require('./weapon-options.js'):null);
const PARTS=['head','chest','arm','waist','leg'];
const HUNTER_DEFENSE=1;
const PART_NAMES={head:'头部',chest:'身体',arm:'腕部',waist:'腰部',leg:'脚部'};
const METHOD_NAMES={Alchemy1:'水镜',Alchemy2:'阳炎',Alchemy3:'月虹',Alchemy4:'幽玄',Alchemy5:'轮回',AlchemyShinki:'神气',AlchemyTensei:'转生',AlchemyKyokkou:'极光',AlchemyHaki:'霸气',AlchemyEnkan:'圆环'};
const sid=n=>n>=10000?n-10000+200:n;
const sum=a=>a.reduce((s,v)=>s+v,0);
const nativeMap=a=>Object.fromEntries(a.skills.map(s=>[s.skill_id,s.level]));
const caps=s=>[1,2,3,4].map(r=>s.filter(v=>v>=r).length);
const slotDominates=(a,b)=>[0,1,2].every(i=>(a[i]||0)>=(b[i]||0));
function upgradeSlots(initial,points){
 const a=[...initial,0,0,0].slice(0,3).sort((a,b)=>b-a);
 for(let p=0;p<points;p++){
  let i=a.indexOf(0);if(i<0)i=a.findIndex(v=>v<4);
  if(i<0)break;a[i]++;
 }
 return a.filter(Boolean);
}
function maxLevel(rows){return Math.max(0,...rows.filter(v=>v.weight>0).map(v=>v.level));}
function ordinarySlotShapes(rules,method,g1,g2){
 const tables=rules.meldingTables.slots.param;
 let states=[[]];
 for(let i=0;i<3;i++){
  const row=tables[i].slotParam.find(x=>x.skill1Grade===g1&&x.skill2Grade===g2);
  const weights=row?.['table'+method.slotTableIndex+'ProbabilityList']||[];
  const next=[];
  for(const state of states){
   if(state.done){next.push(state);continue;}
   for(let lv=0;lv<weights.length;lv++)if(weights[lv]>0){
    const a=lv?[...state,lv]:[...state];a.done=lv===0||lv===4;next.push(a);
   }
  }states=next;
 }
 const unique=new Map();
 for(const a of states){const s=[...a].sort((a,b)=>b-a);if(s.includes(4)&&s.length!==1)continue;unique.set(s.join(','),s);}
 return [...unique.values()];
}
function secondChance(rules,method,grade){
 return rules.meldingTables.secondSkill.param.find(x=>x.skill1Grade===grade)?.probabilityList[method.tableIndex]||0;
}
function firstLevel(method,s){
 const first=maxLevel(s.first),miss=maxLevel(s.missed);
 // Positive support only. Targeted methods can emit first or missed levels.
 return Math.max(first,miss);
}
function generateCharms(data,requirements,{fixed=true}={}){
 const req=new Map(requirements.map(x=>[x.id,x.level]));const rules=data.melding;const unique=new Map();
 const emit=c=>{
  const signature=c.skills.filter(x=>req.has(x.skill_id)).map(x=>[x.skill_id,Math.min(x.level,req.get(x.skill_id))]).sort((a,b)=>a[0]-b[0]);
  const key=JSON.stringify(signature)+'|'+c.slots.join(',');if(!unique.has(key))unique.set(key,c);
 };
 const slotCache=new Map();
 for(const [methodId,m] of Object.entries(rules.methods)){
  // Cyclus is contained by Vigor for the unrestricted final-state search. Keeping
  // Vigor witnesses removes a duplicate search domain without inventing a charm.
  if(m.pattern==='AlchemyEnkan')continue;
  const q=m.pattern==='AlchemyHaki';
  const first=m.skills.filter(s=>firstLevel(m,s)>0&&(!q||s.firstPickWeight>0));
  const seconds=m.skills.filter(s=>maxLevel(s.second)>0&&(!q||s.secondPickWeight>0));
  for(const a of first){
   const chance=secondChance(rules,m,a.grade);
   const options=chance>0?seconds.filter(s=>s.skillId!==a.skillId):[];
   if(chance<100)options.push(null);
   for(const b of options){
    const cacheKey=m.pattern+'|'+a.grade+'|'+(b?.grade||'None');
    if(!slotCache.has(cacheKey)){
     let shapes=q?rules.quriousSlots.filter(x=>x.weight>0).map(x=>x.slots):ordinarySlotShapes(rules,m,a.grade,b?.grade||'None');
     // Strict slot dominance with identical skills is safe for generic decoration fit.
     shapes=shapes.filter((x,i)=>!shapes.some((y,j)=>i!==j&&slotDominates(y,x)&&!slotDominates(x,y)));
     slotCache.set(cacheKey,shapes);
    }
    const skills=[{skill_id:sid(a.skillId),level:firstLevel(m,a)}];if(b)skills.push({skill_id:sid(b.skillId),level:maxLevel(b.second)});
    for(const slots of slotCache.get(cacheKey))emit({id:methodId+':'+a.skillId+':'+(b?.skillId??'-')+':'+slots.join('.'),name:METHOD_NAMES[m.pattern]+'护石',method:methodId,pattern:m.pattern,skills,slots});
   }
  }
 }
 if(fixed)for(const c of data.fixedCharms)emit({id:c.id,name:c.name_zh,fixed:true,skills:c.skills,slots:c.slots,acquisition:c.acquisition});
 // Remove weaker slot vectors for the same projected skill contribution, across methods.
 const groups=new Map();for(const c of unique.values()){
  const k=JSON.stringify(c.skills.filter(x=>req.has(x.skill_id)).map(x=>[x.skill_id,Math.min(x.level,req.get(x.skill_id))]).sort((a,b)=>a[0]-b[0]));
  if(!groups.has(k))groups.set(k,[]);groups.get(k).push(c);
 }
 const result=[];for(const g of groups.values())for(const c of g)if(!g.some(d=>d!==c&&slotDominates(d.slots,c.slots)&&!slotDominates(c.slots,d.slots)))result.push(c);
 return result;
}
function skillWeights(data,req){
 const result={};for(const r of req){const ds=data.decorations.filter(d=>d.skills.some(s=>s.skill_id===r.id));result[r.id]=!ds.length?1.5:ds.some(d=>d.slot===1)?0.25:1;}
 return result;
}
function equivalentScore(a,req,data,weights=skillWeights(data,req)){
 const wanted=new Map(req.map(x=>[x.id,x.level]));
 const native=sum(a.skills.map(s=>Math.min(s.level,wanted.get(s.skill_id)||0)*(weights[s.skill_id]||0)));
 if(!weights.slotScores)Object.defineProperty(weights,'slotScores',{value:[0,...[1,2,3,4].map(lv=>Math.max(0,...data.decorations.filter(d=>d.slot<=lv).map(d=>sum(d.skills.map(s=>Math.min(s.level,wanted.get(s.skill_id)||0)*(weights[s.skill_id]||0))))))]});
 const slot=sum(a.slots.map(lv=>weights.slotScores[lv]));
 const refundable=sum(a.skills.filter(s=>!wanted.has(s.skill_id)).map(s=>s.level));
 return {total:native+slot+Math.min(refundable,3)*0.08+a.budget*0.005,native,slot,refundable};
}
class LP{
 constructor(){this.vars=[];this.rows=[];this.objective=[];this.index=0;this.indices=new Map();}
 variable(prefix,ub=1,objective=0){const n=prefix+'_'+this.index++;this.indices.set(n,this.vars.length);this.vars.push({n,ub});if(objective)this.objective.push([objective,n]);return n;}
 expression(terms){const list=terms.filter(x=>Math.abs(x[0])>1e-12);return list.length?list.map(([c,n],i)=>(c<0?' - ':i?' + ':' ')+Math.abs(c)+' '+n).join(''):' 0 dummy';}
 constraint(t,op,rhs){const terms=new Map();for(const [v,n] of t)terms.set(n,(terms.get(n)||0)+v);this.rows.push({terms:[...terms].filter(([,v])=>Math.abs(v)>1e-12).map(([n,v])=>[v,n]),op,rhs});}
 text(){return 'Minimize\n obj:'+this.expression(this.objective)+'\nSubject To\n'+this.rows.map((x,i)=>' c'+i+':'+this.expression(x.terms)+' '+x.op+' '+x.rhs).join('\n')+'\nBounds\n dummy = 0\n'+this.vars.filter(v=>v.ub!==1).map(v=>' 0 <= '+v.n+' <= '+v.ub).join('\n')+'\nGeneral\n'+this.vars.filter(v=>v.ub!==1).map(v=>' '+v.n).join('\n')+'\nBinary\n'+this.vars.filter(v=>v.ub===1).map(v=>' '+v.n).join('\n')+'\nEnd\n';}
}
function numericAttribute(atom){if(atom.category===13)return 'defense';const i=Math.floor((atom.id-89)/10);return ['fire','water','thunder','ice','dragon'][i];}
const RESISTANCE_KEYS=['fire','water','thunder','ice','dragon'];
function resistanceScore(result){return sum(RESISTANCE_KEYS.map(key=>result.resistances?.[key]||0));}
function isResistanceOrder(order){return order==='resistanceSumDesc'||order==='resistanceSumAsc';}
function isDedicatedFallback(atom){return atom?.category===13&&[70,71,72].includes(atom.id);}
function isOrdinaryAtom(atom){return !!atom&&[13,14,19,20].includes(atom.category)&&!isDedicatedFallback(atom)&&atom.id!==61&&(atom.standardWeight==null||atom.standardWeight>0);}
function orderedAtoms(data,armor,atoms,{introduceSkills=false}={}){
 let expanded=atoms.flatMap(a=>Array.from({length:a.count},()=>({...a,count:1})));
 if(introduceSkills){
  const native=new Set(armor.skills.map(s=>s.skill_id)),seen=new Set(),first=[],rest=[];
  const foreign=a=>a.skillId!=null&&a.value>0&&!native.has(a.skillId);
  for(const a of expanded.filter(foreign)){if(seen.has(a.skillId))rest.push(a);else{seen.add(a.skillId);first.push(a);}}
  const sequence=[...first,...rest];let i=0;expanded=expanded.map(a=>foreign(a)?sequence[i++]:a);
 }
 const key=a=>{const raw=data.atoms.find(v=>v.pool===armor.pool&&v.id===a.atomId);if(!raw)throw new Error('未知炼化词条');return [raw.category,raw.cost,a.value];};
 return expanded.map((a,i)=>({a,i,k:key(a)})).sort((a,b)=>a.k[0]-b.k[0]||a.k[1]-b.k[1]||a.k[2]-b.k[2]||a.i-b.i).map(v=>v.a);
}
function fallbackSummary(f){if(!f)return '';if(f.effect)return '自由 '+f.freeRecords+' / 6条 · 兜底前预算 '+f.before+' → '+f.after+' · 末条防御 +'+f.effect.value;if(f.termination==='unaugmented')return '未炼化';return f.termination==='budget'?'记录 '+f.freeRecords+' / 7条 · 预算耗尽结束':'记录 '+f.freeRecords+' / 7条 · 剩余预算 '+f.after+' · 可连续失败结束';}
function fallbackEffects(data,pool,remaining){
 if(!Number.isInteger(remaining)||remaining<0)throw new Error('防御兜底前预算非法');
 if(remaining===0)return [];
 // Keep source-table order on equal cost. Only the selected entry rolls values.
 const raw=data.atoms.filter(a=>a.pool===pool&&a.category===13&&a.id>=69&&a.id<=76&&a.cost>0&&a.cost<=remaining).map((a,i)=>({a,i})).sort((a,b)=>b.a.cost-a.a.cost||a.i-b.i)[0]?.a;
 if(!raw)throw new Error('该炼化池缺少预算内的防御兜底候选');
 return raw.values.filter(v=>v.value>0&&v.weight>0).map(v=>({atomId:raw.id,value:v.value,valueIndex:v.value_index,attribute:'defense',count:1,fallback:true,cost:raw.cost})).sort((a,b)=>b.value-a.value||a.valueIndex-b.valueIndex);
}
function fallbackEffect(data,pool,remaining){return fallbackEffects(data,pool,remaining)[0]||null;}
// Saved rows are sorted. Check the net DEF at each known boundary only.
function validDefenseTotal(data,armor,atoms){
 const defense=atoms.filter(a=>data.atoms.find(v=>v.pool===armor.pool&&v.id===a.atomId)?.category===13);
 return !defense.length||sum(defense.map(a=>a.value*a.count))!==0;
}
const AUGMENT_MODES={auto:'自动判断',normal:'常规炼化',skills:'技能特化',slots:'插槽特化',stable:'稳定型'};
function specialAtom(raw){return raw?.category===15||raw?.category===13&&raw.id===61;}
function modeAllowed(raw,mode,pool){
 if(!raw)return false;
 if(specialAtom(raw))return pool>=1&&pool<=6&&(mode==='auto'||mode===(raw.category===15?'skills':'slots'));
 if(mode==='stable'&&(![13,14,19].includes(raw.category)||raw.cost<=0))return false;
 return isOrdinaryAtom(raw)||isDedicatedFallback(raw);
}
// Compatible final states, not a reconstruction of the generation sequence.
function finalModes(armor,atoms,mode){
 if(typeof mode!=='string'||!Object.hasOwn(AUGMENT_MODES,mode))throw Error('未知防具炼化方式');
 const special=armor.pool>=1&&armor.pool<=6;
 if(!special&&['skills','slots'].includes(mode))throw Error('该防具不支持技能特化或插槽特化');
 if(!atoms.length)return [];
 const count=fn=>sum(atoms.filter(fn).map(t=>t.count));
 const penalty=count(t=>t.category===15),minus25=count(t=>t.category===13&&t.atomId===61);
 const growth=count(t=>t.category===19&&(t.value===1||t.value===2));
 if(penalty>1||minus25>1||penalty&&minus25)throw Error('特化专用记录只能有一条，不能混用技能特化和插槽特化');
 if(minus25&&!growth)throw Error('防御 −25 仅适用于插槽特化，须同时保留孔位 +1 或 +2');
 const compatible=[];
 if(!penalty&&!minus25)compatible.push('normal');
 if(special&&penalty)compatible.push('skills');
 // The -25 group and a native loss may have cancelled. Positive slots cannot cancel.
 if(special&&!penalty&&growth)compatible.push('slots');
 if(atoms.every(t=>[13,14,19].includes(t.category)&&t.value>0)&&atoms.some(t=>t.category===13&&!t.fallback&&!t.dedicated))compatible.push('stable');
 if(mode!=='auto'&&!compatible.includes(mode)){
  const hint={normal:'常规炼化不允许特化专用词条',skills:'技能特化需要一条专用耐性 −7',slots:'插槽特化须含孔位 +1 或 +2，不能含特化耐性',stable:'稳定型须含普通正防御，只允许正防御、正耐性或孔位增长'};
  throw Error(hint[mode]);
 }
 if(!compatible.length)throw Error('炼化方式与当前词条不匹配');
 return compatible;
}
function finishFreeArmor(data,request,piece){
 const armor=data.armors.find(a=>a.id===piece.id),pool=data.atoms.filter(a=>a.pool===armor.pool),raw=new Map(pool.map(a=>[a.id,a]));
 const records=sum(piece.atoms.map(a=>a.count)),cost=sum(piece.atoms.map(a=>raw.get(a.atomId).cost*a.count)),net=sum(piece.atoms.filter(a=>raw.get(a.atomId).category===13).map(a=>a.value*a.count));
 if(records>6||cost>armor.budget)throw new Error('自由词条超过六条或预算');
 const existingDefense=piece.atoms.filter(a=>raw.get(a.atomId).category===13),maxExistingNet=sum(existingDefense.map(a=>a.count*Math.max(...raw.get(a.atomId).values.filter(v=>v.weight>0).map(v=>v.value))));
 let rerolls;
 const repairDefense=added=>{
  // Build this small DP only after an actual cancellation. Reroll individual
  // existing records, keeping their IDs, signed costs and record counts intact.
  if(!rerolls){
   const base=piece.atoms.flatMap(a=>Array.from({length:a.count},()=>({...a,count:1})));let states=new Map([['0|',{net:0,positive:[],changes:0,atoms:base}]]);
   for(let i=0;i<base.length;i++){
    const a=base[i],row=raw.get(a.atomId);if(row.category!==13)continue;const next=new Map();
    for(const state of states.values())for(const v of row.values.filter(v=>v.weight>0)){
     const n=state.net+v.value,positive=v.value>0?[...state.positive,v.value].sort((a,b)=>a-b):state.positive,key=n+'|'+positive.join(','),changes=state.changes+Number(v.value!==a.value||a.valueIndex!=null&&v.value_index!==a.valueIndex),old=next.get(key);
     if(old&&old.changes<=changes)continue;const atoms=state.atoms.slice();atoms[i]={...a,value:v.value,valueIndex:v.value_index};next.set(key,{net:n,positive,changes,atoms});
    }
    states=next;
   }
   rerolls=[...states.values()].filter(s=>s.changes>0).sort((a,b)=>b.net-a.net||a.changes-b.changes);
  }
  const extra=sum(added.map(a=>a.value*a.count));
  for(const state of rerolls){
   if(state.net+extra===0)continue;
   try{return evaluateArmor(data,request,{id:piece.id,atoms:[...state.atoms,...added]},true);}catch{}
  }
  return null;
 };
 const ordinary=pool.filter(a=>a.category===13&&a.cost>0&&isOrdinaryAtom(a)).flatMap(a=>a.values.filter(v=>v.value>0&&v.weight>0).map(v=>({atomId:a.id,value:v.value,valueIndex:v.value_index,attribute:'defense',count:1,cost:a.cost})));
 let best=null,frontier=[{atoms:[],cost,net}],lastError;
 const consider=(state,number,effect)=>{
  const added=effect?[...state.atoms,effect]:state.atoms,atoms=[...piece.atoms,...added.map(({cost,...a})=>a)];
  // Avoid rebuilding skill maps for candidates which cannot beat a known finish.
  const finalDefense=armor.defense+state.net+(effect?.value||0),finished=!!effect||state.cost===armor.budget;
  const ceiling=existingDefense.length&&(state.net+(effect?.value||0)===0||!validDefenseTotal(data,armor,[...piece.atoms,...state.atoms]))?Math.max(finalDefense,armor.defense+maxExistingNet+state.net-net+(effect?.value||0)):finalDefense;
  if(best&&(Number(finished)<Number(best.finished)||finished===best.finished&&(ceiling<best.value.finalDefense||ceiling===best.value.finalDefense&&state.cost+(effect?.cost||0)<=best.value.cost)))return;
  let value;try{value=evaluateArmor(data,request,{id:piece.id,atoms},true);}catch(e){if(e.code==='DEFENSE_CANCELLED')value=repairDefense(added.map(({cost,...a})=>a));if(!value){lastError=e;return;}}
  if(!best||Number(finished)>Number(best.finished)||finished===best.finished&&(value.finalDefense>best.value.finalDefense||value.finalDefense===best.value.finalDefense&&(value.cost>best.value.cost||value.cost===best.value.cost&&value.records<best.value.records)))best={finished,value};
 };
 for(let count=records;count<=6&&frontier.length;count++){
  const next=new Map();
  for(const state of frontier){
   if(count===6&&state.cost<armor.budget){for(const effect of fallbackEffects(data,armor.pool,armor.budget-state.cost))consider(state,count+1,effect);continue;}
   consider(state,count);
   if(state.cost>=armor.budget||count===6)continue;
   for(const effect of ordinary){const nextCost=state.cost+effect.cost,nextNet=state.net+effect.value;if(nextCost>armor.budget)continue;const candidate={atoms:[...state.atoms,effect],cost:nextCost,net:nextNet};next.set(nextCost+':'+nextNet+'|'+candidate.atoms.map(a=>a.value).sort((a,b)=>a-b).join(','),candidate);}
  }
  frontier=[...next.values()];
 }
 if(!best)throw lastError||new Error('这组自由词条无法得到合法防御收尾');
 return {id:piece.id,atoms:best.value.atoms};
}
function completeCountDefense(data,request,result){
 // Finish generated count-mode results without changing skills, slots or refunds.
 // Timed searches and actual/fixed inventory must retain their existing behavior.
 const options=request.options||{};
 if(options.searchMode==='time'||options.ownedOnly||options.augment===false)return result;
 const armors=result.armors.map(piece=>{
  const armor=data.armors.find(a=>a.id===piece.id);
  if(!armor?.pool||Array.isArray(options.fixedArmors?.[armor.part]?.atoms))return piece;
  const initial=evaluateArmor(data,request,piece);
  if(initial.records>=7||initial.cost>=armor.budget)return piece;
  const ordinary=data.atoms.filter(a=>a.pool===armor.pool&&a.category===13&&a.cost>0&&isOrdinaryAtom(a)).flatMap(a=>a.values.filter(v=>v.value>0&&v.weight>0).map(v=>({atomId:a.id,value:v.value,valueIndex:v.value_index,attribute:'defense',count:1,cost:a.cost})));
  const baseDefense=initial.finalDefense-armor.defense;
  let best={atoms:piece.atoms,cost:initial.cost,defense:0,records:initial.records,finished:false},frontier=[{atoms:[],cost:initial.cost,defense:0}];
  const consider=(state,records)=>{
   if(baseDefense+state.defense===0&&(state.atoms.length||initial.atoms.some(a=>data.atoms.find(v=>v.pool===armor.pool&&v.id===a.atomId)?.category===13)))return;
   const atoms=[...piece.atoms,...state.atoms.map(({cost,...a})=>a)];
   let termination;
   if(options.defenseFallback){try{termination=splitFallback(data,armor,atoms,records,state.cost).termination;}catch{return;}}
   const finished=options.defenseFallback?termination==='budget'||termination==='full':state.cost===armor.budget||records===7;
   if(Number(finished)>Number(best.finished)||finished===best.finished&&(state.cost>best.cost||state.cost===best.cost&&(state.defense>best.defense||state.defense===best.defense&&records<best.records)))best={atoms,cost:state.cost,defense:state.defense,records,finished};
  };
  for(let records=initial.records;records<=7&&frontier.length;records++){
   const next=new Map();
   for(const state of frontier){
    consider(state,records);
    if(state.cost>=armor.budget||records===7)continue;
    const closing=options.defenseFallback&&records===6;
    const effects=closing?fallbackEffects(data,armor.pool,armor.budget-state.cost):ordinary;
    for(const effect of effects){
     const cost=state.cost+effect.cost,defense=state.defense+effect.value;
     if(cost>armor.budget||baseDefense+defense===0)continue;
     // At six records the next accepted entry must be the selected closing tier.
     const candidate={atoms:[...state.atoms,effect],cost,defense};
     next.set(cost+':'+defense+(options.defenseFallback?'|'+candidate.atoms.map(a=>(a.fallback?'f':'o')+a.value).sort().join(','):''),candidate);
    }
   }
   frontier=[...next.values()];
  }
  if(best.atoms===piece.atoms)return piece;
  // Recheck the complete armor under the same public legality rules.
  return {id:piece.id,atoms:evaluateArmor(data,request,{id:piece.id,atoms:best.atoms}).atoms};
 });
 return {...result,armors};
}
function canFailOrdinaryDraw(data,armor,atoms,remaining){
 const pool=data.atoms.filter(a=>a.pool===armor.pool&&isOrdinaryAtom(a)&&[13,14,19,20].includes(a.category));
 if(pool.some(a=>a.cost>remaining))return true;
 const space=12-sum(armor.slots);
 if(pool.some(a=>a.category===19&&a.values.some(v=>v.weight>0&&v.value>space)))return true;
 const skillPool=pool.filter(a=>a.category===20),levels=nativeMap(armor),introduced=new Set();let capacity=armor.skills.length;
 for(const a of atoms)if(a.skillId!=null){levels[a.skillId]=(levels[a.skillId]||0)+a.value*a.count;if(a.value>0&&!armor.skills.some(s=>s.skill_id===a.skillId)){introduced.add(a.skillId);capacity+=a.count;}}
 if(skillPool.some(a=>a.cost<0)&&(!armor.skills.length||armor.skills.some(s=>!levels[s.skill_id])))return true;
 return data.skills.some(s=>skillPool.some(a=>a.cost===s.cost&&a.cost>0)&&((levels[s.id]||0)>=s.max||(capacity>=5&&!armor.skills.some(v=>v.skill_id===s.id)&&!introduced.has(s.id))));
}
function splitFallback(data,armor,atoms,records,cost){
 const remaining=armor.budget-cost,marked=atoms.filter(a=>a.fallback===true),dedicated=atoms.find(a=>isDedicatedFallback(data.atoms.find(v=>v.pool===armor.pool&&v.id===a.atomId)));
 if(records<7){
  if(marked.length||dedicated)throw new Error('防御收尾只能在六条自由记录之后产生第七条');
  if(records===0)return {atoms,freeRecords:0,before:remaining,after:remaining,effect:null,termination:'unaugmented'};
  if(remaining===0)return {atoms,freeRecords:records,before:0,after:0,effect:null,termination:'budget'};
  // The skills-only third draw can repeatedly reject the just-deleted ID.
  const retry=records===2&&atoms.some(t=>t.value===-7&&data.atoms.some(r=>r.pool===armor.pool&&r.id===t.atomId&&r.category===15))&&atoms.some(t=>t.value===-1&&t.skillId!=null&&[9,12,15].includes(data.skills.find(s=>s.id===t.skillId)?.cost));
  if(records<6&&(retry||canFailOrdinaryDraw(data,armor,atoms,remaining)))return {atoms,freeRecords:records,before:remaining,after:remaining,effect:null,termination:'failed'};
  throw new Error('炼化尚未满足结束条件：六条且有预算时必须防御收尾；短记录须预算耗尽或可连续失败结束');
 }
 let cancelledFree=false;
 for(let i=0;i<atoms.length;i++){
  const t=atoms[i];if(marked.length&&t.fallback!==true)continue;if(dedicated&&t!==dedicated)continue;
  const raw=data.atoms.find(a=>a.pool===armor.pool&&a.id===t.atomId);if(raw?.category!==13||raw.cost<=0)continue;
  const before=remaining+raw.cost,expected=fallbackEffects(data,armor.pool,before).find(e=>e.atomId===t.atomId&&e.value===t.value&&e.valueIndex===t.valueIndex);
  if(!expected)continue;
  const free=atoms.flatMap((a,j)=>j!==i?[{...a,fallback:false}]:a.count>1?[{...a,count:a.count-1,fallback:false}]:[]);
  if(sum(free.map(a=>a.count))!==6||free.some(a=>!modeAllowed(data.atoms.find(v=>v.pool===armor.pool&&v.id===a.atomId),'auto',armor.pool)))continue;
  // The closing draw cannot restore an already cancelled group.
  if(!validDefenseTotal(data,armor,free)){cancelledFree=true;continue;}
  const effect={...expected};delete effect.cost;return {atoms:[...free,effect],freeRecords:6,before,after:remaining,effect,termination:'full'};
 }
 if(cancelledFree){const error=new Error(PART_NAMES[armor.part]+'防御兜底前的自由防御合计为0，抵消记录不能保留到第七条收尾');error.code='DEFENSE_CANCELLED';error.defensePhase='before-fallback';error.defenseFailure='zero';error.armorId=armor.id;throw error;}
 throw new Error(PART_NAMES[armor.part]+'固定炼化与防御兜底冲突：七条结果须包含六条自由记录及正确的防御收尾');
}
function buildModel(data,request,armors,charms,excluded=[]){
 const lp=new LP(),skillIndex=new Map(data.skills.map(s=>[s.id,s]));
 const skillTerms=Object.fromEntries(request.skills.map(s=>[s.id,[]]));const capacity=[[],[],[],[]];const pieces=[];
 const options={augment:true,deleteSkills:true,...request.options};
 const resistanceObjective=isResistanceOrder(options.resultSort),fullFallback=options.defenseFallback&&options.searchMode==='time'&&((options.resultSort||'defense')==='defense'||resistanceObjective);
 for(const a of armors){
  const x=lp.variable('a',1,a.ownedMetrics?.records||0);const fixed=request.options?.fixedArmors?.[a.part];
  if(fixed&&fixed.id!==a.id)throw new Error('固定防具候选不一致');
  if(fixed&&Array.isArray(fixed.atoms)){
   const evaluated=evaluateArmor(data,request,fixed);
   for(const r of request.skills)if(evaluated.levels[r.id])skillTerms[r.id].push([evaluated.levels[r.id],x]);
   caps(evaluated.slots).forEach((v,i)=>{if(v)capacity[i].push([v,x]);});
   pieces.push({x,a,fixed:fixed.atoms});continue;
  }
  const native=nativeMap(a);const rec=[],cost=[],def=[[a.defense,x]];const edits=[];const numeric=[];const types=[];
  for(const r of request.skills)if(native[r.id])skillTerms[r.id].push([native[r.id],x]);
  const active=options.augment&&a.pool>0;const pool=data.atoms.filter(v=>v.pool===a.pool);const allowSkills=active&&pool.some(v=>v.category===20&&v.cost>0)&&a.pool!==13;
  if(allowSkills){
   for(const s of a.skills){
    if(!options.deleteSkills)continue;
    const atom=pool.find(v=>v.category===20&&v.cost<0&&v.values.some(o=>o.value===-1));if(!atom)continue;
    const n=lp.variable('del',Math.min(s.level,7),1.03);rec.push([1,n]);cost.push([atom.cost,n]);
    if(skillTerms[s.skill_id])skillTerms[s.skill_id].push([-1,n]);edits.push({n,skill:s.skill_id,sign:-1,atom:atom.id});
   }
   for(const r of request.skills){
    const s=skillIndex.get(r.id);if(s.cost==null)continue;
    const atom=pool.find(v=>v.category===20&&v.cost===s.cost&&v.values.some(o=>o.value===1));if(!atom)continue;
    const max=Math.min(7,s.max-(native[r.id]||0));if(max<=0)continue;
    const n=lp.variable('add',max,1);rec.push([1,n]);cost.push([s.cost,n]);skillTerms[r.id].push([1,n]);edits.push({n,skill:r.id,sign:1,atom:atom.id});
    const gate=lp.variable('gate');edits[edits.length-1].gate=gate;lp.constraint([[1,n],[-max,gate]],'<=',0);lp.constraint([[1,gate],[-1,x]],'<=',0);
    if(native[r.id]){
     const del=edits.find(e=>e.skill===r.id&&e.sign===-1);if(del)lp.constraint([[1,del.n],[native[r.id],gate],[-native[r.id],x]],'<=',0);
    }else{types.push([1,gate]);lp.constraint([[1,gate],[-1,n]],'<=',0);}
   }
   lp.constraint([...types,[a.skills.length-5,x]],'<=',0);
  }
  const resistanceRefunds=new Set();
  if(active)for(const atom of pool){
   if(!isOrdinaryAtom(atom)||![13,14].includes(atom.category)||atom.cost===0)continue;
   // A resistance objective needs every (cost,value) class, including gains.
   // Attributes remain exchangeable and are restored by balanceResistances.
   // Other objectives keep their existing refund-only projection.
   if(atom.category===14&&atom.cost>0&&!resistanceObjective)continue;
   for(const v of atom.values){
    if(!v.value||v.weight<=0)continue;
    if(atom.category===14&&(atom.cost<0||resistanceObjective)){const key=resistanceObjective?atom.cost+':'+v.value:atom.cost;if(resistanceRefunds.has(key))continue;resistanceRefunds.add(key);}
    const n=lp.variable('num',7,1+Math.abs(Math.min(0,v.value))*0.001);rec.push([1,n]);cost.push([atom.cost,n]);if(atom.category===13)def.push([v.value,n]);numeric.push({n,atom:atom.id,value:v.value,valueIndex:v.value_index,attribute:numericAttribute(atom)});
   }
  }
  const slotAtoms=active?pool.filter(v=>v.category===19):[];
  const choices=[];let fallbackSelectors,failureWitnesses;const maxPoints=slotAtoms.length?12-sum(a.slots):0;
  for(let p=0;p<=maxPoints;p++){
   const atoms=[];let remaining=p;
   for(const atom of [...slotAtoms].sort((a,b)=>b.values[0].value-a.values[0].value)){
    const point=atom.values[0].value;if(point<=0)continue;
    const count=Math.floor(remaining/point);for(let j=0;j<count;j++)atoms.push({atom:atom.id,value:point,cost:atom.cost});remaining-=count*point;
   }
   if(remaining||atoms.length>7)continue;
   const n=lp.variable('slot',1,atoms.length);const final=upgradeSlots(a.slots,p);const cap=caps(final);choices.push({n,points:p,slots:final,atoms});
   rec.push([atoms.length,n]);cost.push([sum(atoms.map(x=>x.cost)),n]);cap.forEach((v,i)=>{if(v)capacity[i].push([v,n]);});
  }
  lp.constraint([...choices.map(c=>[1,c.n]),[-1,x]],'=',0);
  if((request.options?.augmentLimits?.[a.part]??7)<7)lp.constraint([...edits.filter(e=>e.sign>0).map(e=>[1,e.n]),...choices.map(c=>[c.atoms.length,c.n]),[-request.options.augmentLimits[a.part],x]],'<=',0);
  if(active&&fullFallback){
   const freeRec=[...rec],upper=a.budget+6*Math.max(0,...pool.map(v=>-v.cost));
   const remaining=[[a.budget,x],...cost.map(([c,n])=>[-c,n])];
   const thresholds=[0,...new Set(pool.filter(v=>v.category===13&&v.id>=69&&v.id<=76&&v.cost>0&&v.cost<=upper&&v.values.some(o=>o.value>0&&o.weight>0)).map(v=>v.cost))].sort((a,b)=>a-b);
   const states=[{kind:'budget',lower:0,upper:0,min:0,max:6,effect:null},{kind:'unaugmented',lower:a.budget,upper:a.budget,min:0,max:0,effect:null}];
   if(upper>0)states.push({kind:'failed',lower:1,upper,min:0,max:5,effect:null});
   for(let i=1;i<thresholds.length;i++)for(const effect of fallbackEffects(data,a.pool,thresholds[i]))states.push({kind:'full',lower:thresholds[i],upper:i+1<thresholds.length?thresholds[i+1]-1:upper,min:6,max:6,effect});
   const selectors=states.map(state=>({...state,n:lp.variable('finish',1,state.effect?1:0)}));fallbackSelectors=selectors;
   lp.constraint([...selectors.map(v=>[1,v.n]),[-1,x]],'=',0);
   lp.constraint([...freeRec,...selectors.map(v=>[-v.min,v.n])],'>=',0);
   lp.constraint([...freeRec,...selectors.map(v=>[-v.max,v.n])],'<=',0);
   lp.constraint([...remaining,...selectors.map(v=>[-v.lower,v.n])],'>=',0);
   lp.constraint([...remaining,...selectors.map(v=>[-v.upper,v.n])],'<=',0);
   const failed=selectors.find(s=>s.kind==='failed');failureWitnesses=[];
   if(failed){
    const ordinary=pool.filter(isOrdinaryAtom),skillPool=ordinary.filter(v=>v.category===20),space=12-sum(a.slots);
    const hasSkill=s=>skillPool.some(v=>v.cost===s.cost&&v.cost>0);
    const always=ordinary.some(v=>v.category===19&&v.values.some(o=>o.weight>0&&o.value>space))||skillPool.some(v=>v.cost<0)&&!a.skills.length||a.skills.some(s=>hasSkill(skillIndex.get(s.skill_id))&&s.level>=skillIndex.get(s.skill_id).max&&!edits.some(e=>e.skill===s.skill_id&&e.sign<0))||a.skills.length>=5&&skillPool.some(v=>v.cost>0);
    const witness=(label,terms,threshold,test)=>{const n=lp.variable('fail_'+label);lp.constraint([[1,n],[-1,failed.n]],'<=',0);lp.constraint([...terms,[-threshold,n]],'>=',0);failureWitnesses.push({n,test});};
    if(!always){
     const maxCost=Math.max(0,...ordinary.filter(v=>[13,14,19,20].includes(v.category)).map(v=>v.cost));
     if(maxCost>0){const n=lp.variable('fail_budget');lp.constraint([[1,n],[-1,failed.n]],'<=',0);lp.constraint([...remaining,[upper,n]],'<=',upper+maxCost-1);failureWitnesses.push({n,test:p=>p.budget-p.cost<maxCost});}
     for(const s of a.skills)if(hasSkill(skillIndex.get(s.skill_id))&&s.level>=skillIndex.get(s.skill_id).max){
      const del=edits.find(e=>e.skill===s.skill_id&&e.sign<0);if(del){const n=lp.variable('fail_native_max');lp.constraint([[1,n],[-1,failed.n]],'<=',0);lp.constraint([[1,del.n],[s.level,n]],'<=',s.level);failureWitnesses.push({n,test:p=>(p.levels[s.skill_id]||0)>=skillIndex.get(s.skill_id).max});}
     }
     for(const e of edits){
      if(e.sign<0)witness('deleted',[[1,e.n]],native[e.skill],p=>!(p.levels[e.skill]||0));
      else {const threshold=skillIndex.get(e.skill).max-(native[e.skill]||0);if(threshold>0)witness('max',[[1,e.n]],threshold,p=>(p.levels[e.skill]||0)>=skillIndex.get(e.skill).max);}
     }
     if(skillPool.some(v=>v.cost>0)&&a.skills.length<5)witness('capacity',edits.filter(e=>e.sign>0&&!native[e.skill]).map(e=>[1,e.n]),5-a.skills.length,p=>a.skills.length+sum(p.atoms.filter(t=>t.skillId!=null&&t.value>0&&!native[t.skillId]).map(t=>t.count))>=5);
     lp.constraint([[1,failed.n],...failureWitnesses.map(v=>[-1,v.n])],'<=',0);
    }
   }
   for(const v of selectors)if(v.effect){const e=v.effect;rec.push([1,v.n]);cost.push([e.cost,v.n]);def.push([e.value,v.n]);numeric.push({n:v.n,atom:e.atomId,value:e.value,valueIndex:e.valueIndex,attribute:'defense',fallback:true});}
  }
  const postFallback=active&&options.defenseFallback&&!fullFallback;
  lp.constraint([...rec,[-(postFallback?6:7),x]],'<=',0);lp.constraint([...cost,[-a.budget,x]],'<=',0);
  // Closure is checked after solving. Keep a safe free-defense lower bound so
  // a valid positive closing effect can rescue a negative intermediate value.
  const closingMax=postFallback?Math.max(0,...pool.filter(v=>v.category===13&&v.cost>0).flatMap(v=>v.values.filter(o=>o.weight>0).map(o=>o.value))):0;
  lp.constraint([...def,[closingMax,x]],'>=',0);
  pieces.push({x,a,edits,numeric,choices,postFallback,fallbackSelectors,failureWitnesses,resistanceAggregate:resistanceObjective});
 }
 for(const part of PARTS)lp.constraint(pieces.filter(p=>p.a.part===part).map(p=>[1,p.x]),'=',1);
 const charmVars=charms.map(c=>{
  const n=lp.variable('charm');for(const s of c.skills)if(skillTerms[s.skill_id])skillTerms[s.skill_id].push([s.level,n]);caps(c.slots).forEach((v,i)=>{if(v)capacity[i].push([v,n]);});return {n,c};
 });lp.constraint(charmVars.map(x=>[1,x.n]),'=',1);
 for(const ids of excluded)addExclusion({lp,pieces,charms:charmVars},ids);
 const decos=[];
 for(const d of data.decorations){
  if(!d.skills.some(s=>skillTerms[s.skill_id]))continue;
  const maximum=d.ownedCount===undefined?21:Math.min(21,d.ownedCount);if(maximum<=0)continue;
  const n=lp.variable('deco',maximum,0.001);for(const s of d.skills)if(skillTerms[s.skill_id])skillTerms[s.skill_id].push([s.level,n]);decos.push({n,d});
 }
 const weapon=data.weapons.find(w=>w.id===request.weaponId);if(!weapon)throw new Error('请选择数据表中存在的武器。');
 const wc=caps(weapon.slots);
 for(let i=0;i<4;i++)lp.constraint([...decos.filter(v=>v.d.slot>=i+1).map(v=>[1,v.n]),...capacity[i].map(([v,n])=>[-v,n])],'<=',wc[i]);
 for(const s of request.skills)lp.constraint(skillTerms[s.id],'>=',s.level);
 const model={lp,pieces,charms:charmVars,decos,weapon,skillTerms};
 if(options.searchMode==='time')applySearchObjective(data,request,model);
 return model;
}
function applySearchObjective(data,request,model){
 const order=request.options.resultSort||'defense',resistanceObjective=isResistanceOrder(order),defense=[],adds=[],costs=[],resistance=[],records=[],upper={};
 for(const p of model.pieces){
  if(p.a.ownedMetrics){const m=p.a.ownedMetrics;defense.push([p.a.defense,p.x]);adds.push([m.skillAdds,p.x]);costs.push([m.skillAddCost,p.x]);resistance.push([resistanceScore(p.a),p.x]);records.push([m.records||0,p.x]);upper[p.a.part]=Math.max(upper[p.a.part]||0,p.a.defense);continue;}
  if(p.fixed){const v=evaluateArmor(data,request,{id:p.a.id,atoms:p.fixed});defense.push([v.finalDefense,p.x]);adds.push([v.skillAdds,p.x]);costs.push([v.skillAddCost,p.x]);resistance.push([resistanceScore({resistances:v.finalResistances}),p.x]);records.push([v.records,p.x]);upper[p.a.part]=Math.max(upper[p.a.part]||0,v.finalDefense);continue;}
  defense.push([p.a.defense,p.x]);
  for(const n of p.numeric)if(n.attribute==='defense')defense.push([n.value,n.n]);
  resistance.push([resistanceScore(p.a),p.x],...p.numeric.filter(n=>RESISTANCE_KEYS.includes(n.attribute)).map(n=>[n.value,n.n]));
  records.push(...p.edits.map(e=>[1,e.n]),...p.numeric.map(n=>[1,n.n]),...p.choices.map(c=>[c.atoms.length,c.n]));
  for(const e of p.edits)if(e.sign>0){adds.push([1,e.n]);costs.push([data.skills.find(s=>s.id===e.skill).cost,e.n]);}
  upper[p.a.part]=Math.max(upper[p.a.part]||0,p.a.defense+7*Math.max(0,...p.numeric.filter(n=>n.attribute==='defense').map(n=>n.value)));
 }
 // One unit of the primary integer metric dominates the entire defense range.
 const scale=sum(Object.values(upper))+(resistanceObjective?2:1);
 let primary=order==='skillsAsc'||order==='skillsDesc'?adds:costs;
 const sign=order==='skillsDesc'||order==='skillCostDesc'||order==='unusedSlotsDesc'||order==='resistanceSumDesc'?-1:1;
 if(resistanceObjective){
  primary=resistance;const groups=new Map();model.seriesResistanceSelectors=[];
  for(const p of model.pieces)if(Number.isInteger(p.a.seriesId)&&p.a.seriesId>=0){if(!groups.has(p.a.seriesId))groups.set(p.a.seriesId,[]);groups.get(p.a.seriesId).push(p);}
  for(const [seriesId,pieces]of groups){const maximum=new Set(pieces.map(p=>p.a.part)).size,count=pieces.map(p=>[1,p.x]);
   for(let threshold=3;threshold<=maximum;threshold++){const n=model.lp.variable('series_resistance');
    // iff count >= threshold: both directions are needed when minimizing too.
    model.lp.constraint([...count,[-threshold,n]],'>=',0);
    model.lp.constraint([...count,[-(maximum-threshold+1),n]],'<=',threshold-1);
    primary.push([5,n]);model.seriesResistanceSelectors.push({seriesId,threshold,n});
   }
  }
 }
 if(order==='unusedSlotsDesc'){
  // Count occupied whole holes, not the requested level of the jewel in them.
  // Four integer occupancy counts suffice: exact supply at each level, total
  // jewel count, and cumulative matching requirements for larger jewels.
  const supply=Array.from({length:4},()=>[]),count=(slots,level)=>slots.filter(s=>s===level).length;
  const addSupply=(slots,n)=>{for(let level=1;level<=4;level++){const c=count(slots,level);if(c)supply[level-1].push([c,n]);}};
  for(const p of model.pieces){
   if(p.a.ownedMetrics)addSupply(p.a.slots,p.x);
   else if(p.fixed)addSupply(evaluateArmor(data,request,{id:p.a.id,atoms:p.fixed}).slots,p.x);
   else for(const c of p.choices)addSupply(c.slots,c.n);
  }
  for(const c of model.charms)addSupply(c.c.slots,c.n);
  model.slotUsage=Array.from({length:4},(_,i)=>({level:i+1,n:model.lp.variable('occupied',21)}));
  for(const {level,n} of model.slotUsage)model.lp.constraint([[1,n],...supply[level-1].map(([v,key])=>[-v,key])],'<=',count(model.weapon.slots,level));
  model.lp.constraint([...model.slotUsage.map(v=>[1,v.n]),...model.decos.map(v=>[-1,v.n])],'=',0);
  for(let level=2;level<=4;level++)model.lp.constraint([...model.decos.filter(v=>v.d.slot>=level).map(v=>[1,v.n]),...model.slotUsage.filter(v=>v.level>=level).map(v=>[-1,v.n])],'<=',0);
  // Weapon supply is constant for this search and can be omitted from the objective.
  primary=[...supply.flatMap((terms,i)=>terms.map(([v,n])=>[(i+1)*v,n])),...model.slotUsage.map(v=>[-v.level,v.n])];
 }
 // For the new objective use exact record count as the tertiary metric.
 // Each set has <=35 records; their entire tie range is smaller than 1 DEF.
 const recordBound=sum(PARTS.map(part=>Math.max(7,...model.pieces.filter(p=>p.a.part===part).map(p=>p.a.ownedMetrics?.records||0))));
 const tie=resistanceObjective?records.map(([v,n])=>[v/(recordBound+1),n]):model.lp.objective.map(([v,n])=>[v*0.0001,n]);
 model.lp.objective=[...defense.map(([v,n])=>[-v,n]),...tie];
 if(order!=='defense')model.lp.objective.push(...primary.map(([v,n])=>[sign*scale*v,n]));
 // LP readers need one combined coefficient for variables shared by objectives.
 const combined=new Map();for(const [v,n] of model.lp.objective)combined.set(n,(combined.get(n)||0)+v);
 model.lp.objective=[...combined].map(([n,v])=>[v,n]);
}
function equipmentStats(data,result,request){
 const resistances={fire:0,water:0,thunder:0,ice:0,dragon:0},series=new Map();
 let maxDefense=HUNTER_DEFENSE+(data.weapons.find(w=>w.id===result.weaponId)?.defense||0),complete=true;
 for(const p of result.pieces){
  const base=data.armors.find(a=>a.id===p.id)||p;
  if(Number.isInteger(base.seriesId)&&base.seriesId>=0)series.set(base.seriesId,(series.get(base.seriesId)||0)+1);
  if(Number.isFinite(base.maxDefense))maxDefense+=base.maxDefense+(p.finalDefense-p.defense);else complete=false;
  for(const key of Object.keys(resistances))resistances[key]+=(p.finalResistances||p.resistances)?.[key]||0;
 }
 const seriesResistanceBonus=Math.max(0,Math.min(3,Math.max(0,...series.values())-2));
 for(const key of Object.keys(resistances))resistances[key]+=seriesResistanceBonus;
 return {maxDefense:complete?maxDefense:null,resistances,seriesResistanceBonus,resistanceTotal:resistanceScore({resistances}),...(request?.weaponConfig?{weaponStats:W.effective(data,request)}:{})};
}
function resultIdentity(r){if(r.owned)return JSON.stringify([r.owned.inventoryId,r.owned.weapon,r.owned.armors,r.owned.charm]);return r.armors.map(a=>a.id).sort().join('|')+'::'+charmSignature(r.charm);}
// Allocate whole resistance records across the entire set. The MILP keeps one
// representative per refund cost; this exact, bounded search restores elements.
function balanceResistances(data,request,result){
 if(request.options?.ownedOnly||result.owned||result.presetEquipment)return result;
 const elements=['fire','water','thunder','ice','dragon'],values=elements.map(()=>0),tasks=[],groups=[];
 const armors=result.armors.map(piece=>{
  const a=data.armors.find(a=>a.id===piece.id),fixed=request.options?.fixedArmors?.[a.part];
  const locked=Array.isArray(fixed?.atoms),atoms=[],group={sums:[0,0,0,0,0],counts:[0,0,0,0,0],signs:new Set()};groups.push(group);
  for(let i=0;i<5;i++)values[i]+=a.resistances[elements[i]]||0;
  for(const atom of piece.atoms){
   const raw=data.atoms.find(t=>t.pool===a.pool&&t.id===atom.atomId);
   if(!locked&&raw?.category===14&&atom.value!==0){
    const choices=elements.map((element,i)=>{
     const candidate=data.atoms.find(t=>t.pool===a.pool&&t.category===14&&t.cost===raw.cost&&isOrdinaryAtom(t)&&numericAttribute(t)===element&&t.values.some(v=>v.value===atom.value&&v.weight>0));
     const v=candidate?.values.find(v=>v.value===atom.value&&v.weight>0);
     return candidate?{i,atom:{...atom,atomId:candidate.id,valueIndex:v.value_index,attribute:element,count:1}}:null;
    }).filter(Boolean);
    if(choices.length){group.signs.add(Math.sign(atom.value));for(let n=0;n<atom.count;n++){const t={choices,delta:atom.value,group,atoms,index:atoms.length};atoms.push(null);tasks.push(t);}continue;}
   }
   atoms.push({...atom});
   if(raw?.category===14||raw?.category===15){const i=elements.indexOf(numericAttribute(raw));values[i]+=atom.value*atom.count;if(raw.category===14){group.sums[i]+=atom.value*atom.count;group.counts[i]+=atom.count;group.signs.add(Math.sign(atom.value));}}
  }
  return {...piece,atoms};
 });
 if(!tasks.length)return result;
 tasks.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||a.choices.length-b.choices.length);
 const score=v=>[...v].sort((a,b)=>a-b),compare=(a,b)=>{for(let i=0;i<5;i++)if(a[i]!==b[i])return a[i]-b[i];return 0;};
 // Splitting remaining losses into units gives an optimistic leximin bound.
 const lowerHigh=(v,loss)=>{
  const a=[...v].sort((a,b)=>b-a);let width=1;
  while(width<5){const need=(a[width-1]-a[width])*width;if(loss<need)break;loss-=need;for(let j=0;j<width;j++)a[j]=a[width];width++;}
  const q=Math.floor(loss/width),rem=loss%width;for(let j=0;j<width;j++)a[j]-=q+(j<rem?1:0);return a;
 };
 const tracked=groups.filter(g=>g.signs.size>1),valid=()=>tracked.every(g=>g.counts.every((count,i)=>!count||g.sums[i]!==0));
 const apply=(t,c,sign)=>{values[c.i]+=sign*t.delta;t.group.sums[c.i]+=sign*t.delta;t.group.counts[c.i]+=sign;};
 const choices=t=>[...t.choices].sort((a,b)=>Math.sign(t.delta)*(values[a.i]-values[b.i])||a.i-b.i);
 const initial=[];for(const t of tasks){const c=choices(t)[0];apply(t,c,1);initial.push(c);}
 let best=valid()?score(values):null,assignment=valid()?initial:null;
 for(let i=tasks.length-1;i>=0;i--)apply(tasks[i],initial[i],-1);
 // Keep a second legal incumbent for mixed signs: grouping each armor's gains
 // and losses avoids the zero-sum pairs that a record-by-record greedy creates.
 const grouped=[];
 for(const group of groups){
  const entries=tasks.map((t,i)=>({t,i})).filter(e=>e.t.group===group);if(!entries.length)continue;
  let chosen=null,localBest=null;
  for(let positive=0;positive<5;positive++)for(let negative=0;negative<5;negative++){
   const picks=entries.map(({t})=>t.choices.find(c=>c.i===(t.delta>0?positive:negative)));if(picks.some(c=>!c))continue;
   entries.forEach(({t},i)=>apply(t,picks[i],1));
   if(group.counts.every((n,i)=>!n||group.sums[i]!==0)){const s=score(values);if(!localBest||compare(s,localBest)>0){localBest=s;chosen=picks;}}
   entries.forEach(({t},i)=>apply(t,picks[i],-1));
  }
  if(!chosen)break;entries.forEach(({t,i},j)=>{apply(t,chosen[j],1);grouped.push({t,i,c:chosen[j]});});
 }
 if(grouped.length===tasks.length&&valid()&&(!best||compare(score(values),best)>0)){best=score(values);assignment=[];for(const {i,c}of grouped)assignment[i]=c;}
 for(let i=grouped.length-1;i>=0;i--)apply(grouped[i].t,grouped[i].c,-1);
 const selected=[],loss=new Array(tasks.length+1).fill(0),gain=[...loss],seen=new Set();
 for(let i=tasks.length-1;i>=0;i--){loss[i]=loss[i+1]+Math.max(0,-tasks[i].delta);gain[i]=gain[i+1]+Math.max(0,tasks[i].delta);}
 const symmetric=tasks.every(t=>t.choices.length===5);
 const column=i=>[values[i],...tracked.flatMap(g=>[g.sums[i],g.counts[i]])].join(',');
 function visit(index){
  const optimistic=score(lowerHigh(lowerHigh(values,loss[index]).map(v=>-v),gain[index]).map(v=>-v));
  if(best&&compare(optimistic,best)<=0)return;
  if(index===tasks.length){if(valid()){best=score(values);assignment=[...selected];}return;}
  const columns=elements.map((_,i)=>column(i)),key=index+':'+(symmetric?columns.sort():columns).join(';');if(seen.has(key))return;seen.add(key);
  const t=tasks[index],tried=new Set();
  for(const c of choices(t)){
   const signature=column(c.i);if(symmetric&&tried.has(signature))continue;tried.add(signature);
   apply(t,c,1);selected.push(c);visit(index+1);selected.pop();apply(t,c,-1);
  }
 }
 visit(0);if(!assignment)return result;tasks.forEach((t,i)=>{t.atoms[t.index]=assignment[i].atom;});
 return {...result,armors};
}
function reconstruct(model,solution,data,request){
 const value=n=>solution.Values?solution.Values[model.lp.indices.get(n)]||0:solution.Columns?.[n]?.Primal||0;
 const get=n=>Math.round(value(n));
 if(model.lp.vars.some(v=>Math.abs(value(v.n)-get(v.n))>1e-4))throw new Error('求解尚未得到整数可行解');
 const armors=model.pieces.filter(p=>get(p.x)===1).map(p=>{
  if(p.fixed)return {id:p.a.id,atoms:JSON.parse(JSON.stringify(p.fixed))};
  const atoms=[];for(const e of p.edits){const count=get(e.n);if(count)atoms.push({atomId:e.atom,skillId:e.skill,value:e.sign,count});}
  for(const e of p.numeric){const count=get(e.n);if(count)atoms.push({atomId:e.atom,value:e.value,valueIndex:e.valueIndex,attribute:e.attribute,count,...(e.fallback?{fallback:true}:{})});}
  const choice=p.choices.find(c=>get(c.n));if(!choice)throw new Error('缺少孔位状态');
  for(const v of choice.atoms)atoms.push({atomId:v.atom,value:v.value,count:1});
  atoms.sort((a,b)=>(a.fallback===true)-(b.fallback===true));
  return {id:p.a.id,atoms};
 });
 const charm=model.charms.find(c=>get(c.n))?.c;
 const decorations=model.decos.filter(d=>get(d.n)>0).map(d=>({id:d.d.id,count:get(d.n)}));
 const freeArmors=armors.map(p=>({id:p.id,atoms:p.atoms.map(a=>({...a}))}));
 const completed=armors.map(piece=>{
  const p=model.pieces.find(p=>p.a.id===piece.id);if(!p.postFallback)return piece;
  try{return finishFreeArmor(data,request,piece);}catch(error){error.code='POST_FALLBACK_INVALID';error.armorId=piece.id;throw error;}
 });
 return balanceResistances(data,request,{weaponId:request.weaponId,armors:completed,charm,decorations,_freeArmors:freeArmors});
}
function sparseRows(lp,from=0,infinity=Infinity){
 const rows=lp.rows.slice(from),starts=[0],indices=[],values=[],lower=[],upper=[];
 for(const row of rows){for(const [v,n] of row.terms){indices.push(lp.indices.get(n));values.push(v);}starts.push(values.length);lower.push(row.op==='<='?-infinity:row.rhs);upper.push(row.op==='>='?infinity:row.rhs);}
 return {lower:new Float64Array(lower),upper:new Float64Array(upper),matrix:{format:'csr',numRows:rows.length,numCols:lp.vars.length,starts:new Int32Array(starts),indices:new Int32Array(indices),values:new Float64Array(values)}};
}
function modelSeed(data,model,result){
 if(!result||!model.pieces.some(p=>p.a.id===result.pieces[0].id))return null;
 const values=new Float64Array(model.lp.vars.length),set=(n,v)=>{if(n)values[model.lp.indices.get(n)]=v;};
 for(const displayed of result.pieces){
  const p=model.pieces.find(p=>p.a.id===displayed.id);if(!p)return null;set(p.x,1);if(p.fixed)continue;
  let piece=displayed;
  if(p.postFallback){
   let atoms=result._freeArmors?.find(a=>a.id===displayed.id)?.atoms;
   if(!atoms&&displayed.fallback?.effect)atoms=displayed.fallback.atoms.filter(a=>!a.fallback);
   atoms=atoms||displayed.atoms;if(sum(atoms.map(a=>a.count))>6)return null;
   piece={...displayed,atoms,cost:sum(atoms.map(a=>data.atoms.find(v=>v.pool===displayed.pool&&v.id===a.atomId).cost*a.count)),finalDefense:displayed.defense+sum(atoms.filter(a=>data.atoms.find(v=>v.pool===displayed.pool&&v.id===a.atomId)?.category===13).map(a=>a.value*a.count)),fallback:null};
  }
  for(const e of p.edits){const count=sum(piece.atoms.filter(a=>a.skillId===e.skill&&Math.sign(a.value)===e.sign).map(a=>a.count));set(e.n,count);set(e.gate,count?1:0);}
  const points=sum(piece.atoms.filter(a=>data.atoms.find(v=>v.pool===piece.pool&&v.id===a.atomId)?.category===19).map(a=>a.value*a.count));
  const choice=p.choices.find(c=>c.points===points);if(!choice)return null;set(choice.n,1);
  for(const e of p.numeric){const target=data.atoms.find(a=>a.pool===piece.pool&&a.id===e.atom);const count=sum(piece.atoms.filter(a=>{
   if(a.value!==e.value||!!a.fallback!==!!e.fallback)return false;
   const raw=data.atoms.find(t=>t.pool===piece.pool&&t.id===a.atomId);
   if(target?.category===14&&(target.cost<0||p.resistanceAggregate))return raw?.category===14&&raw.cost===target.cost;
   return a.atomId===e.atom&&(a.valueIndex??0)===(e.valueIndex??0);
  }).map(a=>a.count));set(e.n,count);}
  if(p.fallbackSelectors){const f=piece.fallback;if(!f)return null;const state=p.fallbackSelectors.find(s=>s.kind===f.termination&&f.before>=s.lower&&f.before<=s.upper&&(!f.effect?!s.effect:s.effect?.atomId===f.effect.atomId&&s.effect?.valueIndex===f.effect.valueIndex));if(!state)return null;set(state.n,1);if(state.kind==='failed')for(const w of p.failureWitnesses||[])set(w.n,w.test(piece)?1:0);}
  for(const [field,before]of [['defenseCancellationVars',false],['defenseBeforeFallbackVars',true]])if(p[field]){const atoms=piece.atoms.filter(a=>(!before||!a.fallback)&&data.atoms.find(v=>v.pool===piece.pool&&v.id===a.atomId)?.category===13),net=sum(atoms.map(a=>a.value*a.count)),has=atoms.length>0;set(p[field].has,has?1:0);set(p[field].positive,has&&net>0?1:0);}
 }
 const charm=model.charms.find(c=>charmSignature(c.c)===charmSignature(result.charm));if(!charm)return null;set(charm.n,1);
 for(const d of model.decos)set(d.n,result.decorations.find(v=>v.id===d.d.id)?.count||0);
 if(model.seriesResistanceSelectors){const selected=new Set(result.armors.map(p=>p.id)),counts=new Map();for(const p of model.pieces)if(selected.has(p.a.id))counts.set(p.a.seriesId,(counts.get(p.a.seriesId)||0)+1);for(const selector of model.seriesResistanceSelectors)set(selector.n,(counts.get(selector.seriesId)||0)>=selector.threshold?1:0);}
 if(model.slotUsage){
  if(!Array.isArray(result.placement))return null;
  for(const {level,n} of model.slotUsage)set(n,result.placement.filter(p=>p.decorationId&&p.level===level).length);
 }
 // A changed candidate set or refund representative may make a seed inapplicable.
 if(model.lp.rows.some(row=>{const n=sum(row.terms.map(([v,key])=>v*values[model.lp.indices.get(key)]));return row.op==='='?Math.abs(n-row.rhs)>1e-6:row.op==='<='?n>row.rhs+1e-6:n<row.rhs-1e-6;}))return null;
 return values;
}
function persistentSolver(highs,model,data,seed){
 let native,cols=0,rows=0;
 return {
  solve(options,onCandidate,until){
   const lp=model.lp;
   if(!native||cols!==lp.vars.length){
    native?.dispose();const sparse=sparseRows(lp,0,highs.infinity),cost=new Float64Array(lp.vars.length);
    for(const [v,n] of lp.objective)cost[lp.indices.get(n)]+=v;
    native=highs.createModel({numCols:lp.vars.length,numRows:lp.rows.length,sense:1,colCost:cost,colLower:new Float64Array(lp.vars.length),colUpper:Float64Array.from(lp.vars,v=>v.ub),rowLower:sparse.lower,rowUpper:sparse.upper,integrality:new Int32Array(lp.vars.length).fill(1),matrix:sparse.matrix});
    cols=lp.vars.length;rows=lp.rows.length;const initial=modelSeed(data,model,seed);if(initial)native.setSolution({colValue:initial});seed=null;
   }else if(rows<lp.rows.length){native.addRows(sparseRows(lp,rows,highs.infinity));rows=lp.rows.length;}
   // The solve budget includes sparse matrix conversion and warm start.
   if(until!=null){
    const left=(until-Date.now())/1000;
    if(left<=.005)return {Status:'NoTime'};
    options={...options,time_limit:Math.min(options.time_limit,left)};
   }
   native.zeroAllClocks();native.options.set(options);
   const callbacks=onCandidate?{[highs.constants.callbackType.mipImprovingSolution]:event=>{if(event.data.mip_solution)onCandidate({Status:'Feasible',Values:event.data.mip_solution});}}:{};
   native.run(callbacks);const status=native.getModelStatus();
   return {Status:status===highs.constants.modelStatus.optimal?'Optimal':status===highs.constants.modelStatus.infeasible?'Infeasible':'Stopped',Values:native.getSolution().colValue};
  },dispose(){native?.dispose();native=null;}
 };
}
function packDecorations(containers,decorations){
 const slots=containers.flatMap(c=>c.slots.map((level,index)=>({owner:c.id,index,level,decorationId:null})));
 const items=decorations.flatMap(({d,count})=>Array.from({length:count},()=>d)).sort((a,b)=>b.slot-a.slot);
 for(const d of items){const candidates=slots.filter(s=>s.decorationId===null&&s.level>=d.slot).sort((a,b)=>a.level-b.level);if(!candidates.length)throw new Error('实际孔位无法容纳珠子');candidates[0].decorationId=d.id;}
 return slots;
}
// Qurious tables pad missing slots with zeros. Keep imported records intact for sharing.
function charmSlots(slots){
 let n=slots.length;
 while(n>0&&slots[n-1]===0)n--;
 return n===slots.length?slots:slots.slice(0,n);
}
function sameCharmSlots(a,b){
 if(a.length>3||b.length>3)return false;
 const left=charmSlots(a),right=charmSlots(b);
 return left.length===right.length&&left.every((level,i)=>level===right[i]);
}
function validateCharm(data,c){
 if(!c||!Array.isArray(c.skills)||!Array.isArray(c.slots)||c.skills.length<1||c.skills.length>2||new Set(c.skills.map(s=>s.skill_id)).size!==c.skills.length)throw new Error('护石技能结构非法');
 if(c.fixed){const f=data.fixedCharms.find(x=>x.id===c.id);if(!f||JSON.stringify(f.skills)!==JSON.stringify(c.skills)||JSON.stringify(f.slots)!==JSON.stringify(c.slots))throw new Error('固定护石数据不符');return;}
 const method=data.melding.methods[c.method];if(!method)throw new Error('未知炼金方式');
 const rows=c.skills.map(s=>method.skills.find(r=>sid(r.skillId)===s.skill_id));if(rows.some(x=>!x))throw new Error('护石技能不在对应炼金池');
 c.skills.forEach((s,i)=>{const levels=i===0?[...rows[i].first,...rows[i].missed]:rows[i].second;if(!levels.some(x=>x.level===s.level&&x.weight>0))throw new Error('护石技能等级非法');});
 const chance=secondChance(data.melding,method,rows[0].grade);if((c.skills.length===2&&chance===0)||(c.skills.length===1&&chance===100))throw new Error('护石第二技能概率为零');
 const shapes=method.pattern==='AlchemyHaki'||method.pattern==='AlchemyEnkan'?data.melding.quriousSlots.filter(s=>s.weight>0).map(s=>s.slots):ordinarySlotShapes(data.melding,method,rows[0].grade,rows[1]?.grade||'None');
 if(!shapes.some(s=>sameCharmSlots(s,c.slots)))throw new Error('护石孔位不在该技能档位的合法支持中');
}
function atomSignature(atoms){
 const map=new Map();for(const t of atoms||[]){const key=[t.atomId,t.skillId??'',t.value,t.valueIndex??0].join(':');map.set(key,(map.get(key)||0)+t.count);}
 return JSON.stringify([...map].sort((a,b)=>a[0].localeCompare(b[0])));
}
function charmSignature(c){const signature=[c?.empty===true,c?.fixed?c.id:null,c?.method||null,c?.skills?.map(s=>[s.skill_id,s.level]),c?.slots&&charmSlots(c.slots)];if(c?.ownedKey)signature.push(c.ownedKey);return JSON.stringify(signature);}
function validateArmorSelection(data,request,piece){
 const a=data.armors.find(a=>a.id===piece?.id);if(!a)throw new Error('未知防具');
 if((request.options?.sex==='MaleOnly'&&a.sex==='FemaleOnly')||(request.options?.sex==='FemaleOnly'&&a.sex==='MaleOnly'))throw new Error('防具性别不符');
 if(request.options?.rank==='Master'&&a.rank!=='Master')throw new Error('防具位阶不符');return a;
}
// Reachability concerns the weighted draw support, not a particular PRNG seed.
// Pool data is immutable for one loaded game database. Never cache user objects.
const pathContexts=new WeakMap(),defenseBounds=new WeakMap();
function pathContext(data,a,mode){
 let cache=pathContexts.get(data);
 if(!cache){cache=new WeakMap();pathContexts.set(data,cache);}
 let modes=cache.get(a);
 if(!modes){modes=new Map();cache.set(a,modes);}
 if(modes.has(mode))return modes.get(mode);
 const stable=mode==='stable',pool=stable&&a.pool<=6?a.pool+6:a.pool;
 const weights=data.augmentationLottery?.find(t=>t.table_no===pool)?.lot_num;
 const rows=data.atoms.filter(r=>r.pool===pool);
 if(!weights||!rows.length||weights.slice(0,3).some(x=>!(x>0))||
    (pool!==13&&!(weights[3]>0))||rows.some(r=>r.standardWeight==null))return null;
 const skills=new Map(data.skills.map(s=>[s.id,s])),native=new Map(a.skills.map(s=>[s.skill_id,s.level]));
 const space=12-sum(a.slots),byId=new Map(),ordinary=[],closing=[];
 for(const r of rows){
  const vs=r.values.filter(v=>v.weight>0).map(v=>({category:r.category,atomId:r.id,cost:r.cost,value:v.value,valueIndex:v.value_index,count:1,
   ...([13,14,15].includes(r.category)?{attribute:numericAttribute(r)}:{})}));
  byId.set(r.id,vs);
  if(isOrdinaryAtom(r)&&(!stable||r.category!==20&&r.cost>0))ordinary.push(...vs);
  if(r.category===13&&r.cost>0&&vs.length)closing.push(vs);
 }
 closing.sort((x,y)=>y[0].cost-x[0].cost);
 const normalIds=new Set(ordinary.map(e=>e.atomId));
 const defs=ordinary.filter(e=>e.category===13),res=ordinary.filter(e=>e.category===14);
 const skillRows=ordinary.filter(e=>e.category===20);
 const skillChoices=skillRows.flatMap(e=>(e.cost<0?[...native.keys()]:data.skills.filter(s=>s.cost===e.cost).map(s=>s.id)).map(skillId=>({...e,skillId})));
 const nativeChoices=skillChoices.filter(e=>native.has(e.skillId));
 const third=skillChoices.filter(e=>[9,12,15].includes(e.cost));
 const reversible=nativeChoices.filter(e=>nativeChoices.some(t=>t.skillId===e.skillId&&t.value===-e.value));
 const positive=ordinary.filter(e=>e.category!==20&&e.cost>0).sort((a,b)=>b.cost-a.cost);
 let bounds=defenseBounds.get(data);
 if(!bounds){bounds=new Map();defenseBounds.set(data,bounds);}
 const ctx={byId,normalIds,defs,res,closing,space,native,skills,skillChoices,third,reversible,positive,answers:new Map(),bounds,pool,
  skillRefund:Math.min(0,...skillRows.map(e=>e.cost)),resRefund:Math.min(0,...res.map(e=>e.cost))};
 // On all stock tables a normal opener can return to empty after its two
 // fixed draws. This makes the unrestricted ordinary stage an exact start.
 if(mode==='normal'){
  const values=({1:[18,-12,-6],3:[12,-12]})[pool]||[6,-6];
  const effects=values.map(v=>defs.find(e=>e.value===v));
  if(effects.some(e=>!e)||effects[0].cost>=a.budget||effects.some((_,i)=>sum(effects.slice(0,i+1).map(e=>e.cost))>a.budget))return null;
  const fail=skillChoices.find(e=>effects[0].cost+e.cost>a.budget);
  if(skillRows.length&&!fail)return null;
  ctx.open=[effects[0],{...(fail||{}),reject:fail?'budget':'empty'},...effects.slice(1)];
 }
 if(['skills','slots'].includes(mode)&&(!native.size||!byId.get(149)?.length||space<2||!third.length||a.budget+10<15))return null;
 modes.set(mode,ctx);return ctx;
}
function pathSkillAllowed(c,rows,e){
 if(e.category!==20)return true;
 const id=e.skillId;let level=c.native.get(id)||0,foreign=0;
 for(const t of rows)if(t.category===20){
  if(t.skillId===id)level+=t.value;
  if(t.value>0&&!c.native.has(t.skillId))foreign++;
 }
 return e.value<0?c.native.has(id)&&level>0:level<c.skills.get(id).max&&(c.native.has(id)||level>0||c.native.size+foreign<5);
}
function pathFailure(c,rows,left,third=false){
 if(!third){
  const high=c.positive[0];
  if(high?.cost>left)return {...high,reject:'budget',repeat:50};
  const slot=c.positive.find(e=>e.category===19&&e.value>c.space);
  if(slot)return {...slot,reject:'slot',repeat:50};
 }
 for(const e of third?c.third:c.skillChoices){
  if(e.cost>left){if(!third)return {...e,reject:'budget',repeat:50};continue;}
  if(third&&rows.some(t=>t.skillId===e.skillId&&t.value<0)||!pathSkillAllowed(c,rows,e))return {...e,reject:'skill',repeat:50};
 }
 return null;
}
function armorPath(data,a,atoms,mode,review){
 const c=pathContext(data,a,mode),unknown={status:'unknown',reason:'table'};
 if(!c)return unknown;
 const key=atoms.map(t=>[t.atomId,t.value,t.valueIndex,t.skillId,!!t.fallback].join('/')).join('|');
 const fast=c.answers.get(key);
 if(fast&&(!review||fast.status!=='unknown'))return fast;
 const target=atoms.map(t=>{
  const e=c.byId.get(t.atomId)?.find(x=>x.value===t.value&&(t.valueIndex==null||x.valueIndex===t.valueIndex));
  return e&&{...e,...(t.skillId!=null?{skillId:t.skillId}:{}),...(t.fallback?{fallback:true}:{})};
 });
 if(target.some(t=>!t))return unknown;
 let answer=fast||solveArmorPath(a,c,target,mode);
 if(review&&answer.status==='unknown'&&answer.reason==='limit'){
  review.progress?.(2,mode);
  answer={...solveArmorPath(a,c,target,mode,32768),tier:2};
  if(answer.status==='unknown'&&review.enumerate){
   review.progress?.(3,mode);
   answer=review.enumerate(data,a,target,mode);
  }
  // Resource limits must not suppress a later retry or replace the fast answer.
  if(answer.status==='unknown')return answer;
 }
 if(c.answers.size>=256)c.answers.delete(c.answers.keys().next().value);
 if(answer.path){answer.path.forEach(Object.freeze);Object.freeze(answer.path);}
 c.answers.set(key,Object.freeze(answer));return answer;
}
// Optimistic lower bound at the instant a temporary defense group clears.
// Allow every remaining native level to refund cost and every other slot
// to roll the worst resistance. Include every closing value.
function canEraseDefense(c,net,positions,left,levels){
 let minima=c.bounds.get(c.pool);
 if(!minima){
  const draws=c.defs.concat(c.closing.flat());
  minima=[new Map([[0,0]])];
  for(let n=1;n<=6;n++){
   const m=new Map();
   for(const [v,cost] of minima[n-1])for(const e of draws){
    if((m.get(v+e.value)??Infinity)>cost+e.cost)m.set(v+e.value,cost+e.cost);
   }
   minima.push(m);
  }
  c.bounds.set(c.pool,minima);
 }
 for(let n=1;n<=positions;n++){
  const cost=minima[n].get(-net),losses=Math.min(levels,positions-n);
  if(cost!=null&&cost+losses*Math.min(c.resRefund,c.skillRefund)+(positions-n-losses)*c.resRefund<=left)return true;
 }
 return false;
}
// Fast witness for a disappearing defense group. Search positive draws
// to zero, including the forced last draw. Only a shortcut: failure falls
// through to the complete temporary-state search.
function defenseRun(c,n,left,need=25){
 c.runs??=new Map();
 const key=n+'/'+left+'/'+need;
 if(c.runs.has(key))return c.runs.get(key);
 const forced=n===6,choices=forced?c.closing.find(v=>v[0].cost<=left):c.defs;
 let result=null;
 for(const e of choices||[]){
  if(e.cost>left||e.value<=0||e.value>need)continue;
  if(e.value===need){result=[forced?{...e,fallback:true}:e];break;}
  if(forced||e.cost===left)continue;
  const rest=defenseRun(c,n+1,left-e.cost,need-e.value);
  if(rest&&(!result||rest.length+1<result.length))result=[e,...rest];
 }
 c.runs.set(key,result);return result;
}
function solveArmorPath(a,c,target,mode,stateLimit=4096){
 const full=(1<<target.length)-1,budget=a.budget,marked=target.some(e=>e.fallback);
 const path=[],initial=mode==='normal'?c.open:[],seen=new Set(),direct=new Uint8Array(128);
 let visited=0,limited=false,truncated=false,pass=0,termination;
 const same=(x,y)=>x.category===y.category&&(x.category===20?x.skillId===y.skillId:x.attribute===y.attribute);
 const duplicate=(x,y)=>x.atomId===y.atomId&&x.value===y.value&&x.skillId===y.skillId&&!!x.fallback===!!y.fallback;
 const loss=c.reversible.filter(e=>e.value<0);
 // A native skill outside the positive draw pool can never be restored.
 // Count only losses that can be reversed or are present in the final mask.
 const usableLosses=sum([...c.native].map(([id,n])=>loss.some(t=>t.skillId===id)?n:
  target.filter(t=>t.skillId===id&&t.value<0).length));
 const defLimit=Math.max(...c.defs.map(e=>e.value),...c.closing.flat().map(e=>e.value));
 const freeRes=c.res.filter(e=>e.value===-1&&!target.some(t=>same(e,t)));
 const heavyRes=c.res.filter(e=>e.value===-3&&!target.some(t=>same(e,t)));
 // At the last restoration of a temporary loss, the draw must be ordinary:
 // at most five records precede it. All other skill losses must be final.
 // A temporary defense refund is usable only if the whole group can clear
 // later, even allowing optimistic resistance and final-skill refunds.
 function canRestoreLast(locked){
  const room=4-locked.length,left=budget-sum(locked.map(t=>t.cost));
  const price=Math.min(...loss.map(t=>c.skills.get(t.skillId).cost))+c.skillRefund;
  if(left>=price)return true;
  const negative=target.filter(e=>e.cost<0&&!locked.includes(e));
  const maxLosses=negative.filter(e=>e.category===20).length;
  let refund=c.resRefund;
  if(!locked.some(e=>e.category===13)){
   for(const e of c.defs)if(e.cost<refund&&(mode==='slots'||canEraseDefense(c,e.value,6-locked.length,left-e.cost,maxLosses)))refund=e.cost;
  }
  const best=negative.map(t=>t.cost).concat(Array(room).fill(refund)).sort((x,y)=>x-y);
  return left-sum(best.slice(0,room))>=price;
 }
 // Five retained rows can be reached by adding the last permanent row
 // or by a six-row forced close cancelling exactly one temporary defense.
 // Every ordinary cancellation leaves at most four rows.
 function canFinishFive(locked){
  if(target.length!==5)return true;
  const left=budget-sum(target.map(t=>t.cost));
  if(!target.some(e=>e.category===13)){
   for(const e of c.defs){
    const before=left-e.cost;
    if(before>0&&c.closing.find(group=>group[0].cost<=before)?.some(t=>t.value===-e.value))return true;
   }
  }
  return target.some(e=>{
   if(locked.includes(e)||left+e.cost<=0)return false;
   if(e.category!==13&&e.category!==14)return true;
   const earlier=target.filter(t=>t!==e&&same(t,e));
   return !earlier.length||sum(earlier.map(t=>t.value))!==0;
  });
 }
 // A node contains final rows (mask) and rows that must disappear (temp).
 // Apart from the fixed prefix, a rejected draw can only matter at the end:
 // one possible rejection can be repeated 50 times. A success resets it.
 function visit(mask,rows,temp,cost){
  const n=rows.length,left=budget-cost;
  if(left<0)return false; // restart discards the whole branch
  if(mask===full&&!temp.length){
   if(n===7||!left){termination=n===7?'records':'budget';return true;}
   if(n<6){const f=pathFailure(c,rows,left);if(f){path.push(f);termination='failures';return true;}}
   return false;
  }
  if(n>=7||!left||limited)return false;
  if(!pass){
   if(direct[mask])return false;
   direct[mask]=1;
  }else{
   const key=mask+'|'+temp.map(e=>e.atomId+','+e.value+','+(e.skillId??'')).sort().join(';');
   if(seen.has(key))return false;
   if(path.length>60){truncated=true;return false;}
   if(seen.size>=stateLimit){limited=true;return false;}
   seen.add(key);
  }
  visited++;
  const forced=n===6?c.closing.find(v=>v[0].cost<=left):null;
  if(n===6&&!forced)return false;
  function take(e,i,after){
   if(e.cost>left||!pathSkillAllowed(c,rows,e))return false;
   const remove=after?.length;
   const without=list=>e.category===20?list.filter((_,k)=>k!==list.indexOf(after[0])):list.filter(t=>!after.includes(t));
   const kept=remove?without(rows):[...rows,e];
   const pending=remove?without(temp):i<0?[...temp,e]:temp;
   const nextCost=remove?sum(kept.map(t=>t.cost)):cost+e.cost;
   path.push(forced?{...e,fallback:true}:e);
   if(visit(i<0?mask:mask|(1<<i),kept,pending,nextCost))return true;
   path.pop();return false;
  }
  const td=temp.filter(t=>t.category===13),net=sum(td.map(t=>t.value));
  if(pass===1&&net<0&&(n===3&&path.length===3||!temp.some(t=>t.category===20))){
   const available=temp.some(t=>t.category===14&&t.value===-3)?[]:heavyRes.filter(e=>!rows.some(t=>same(t,e)));
   for(let count=0;count<=Math.min(6-n,available.length);count++){
    const extra=available.slice(0,count);
    const run=defenseRun(c,n+count,left-sum(extra.map(e=>e.cost)),-net);
    if(!run)continue;
    const kept=rows.filter(t=>t.category!==13).concat(extra);
    path.push(...extra,...run);
    if(visit(mask,kept,temp.filter(t=>t.category!==13).concat(extra),sum(kept.map(t=>t.cost))))return true;
    path.length-=extra.length+run.length;
   }
  }
  // Temporary skill pairs remove the oldest opposite. Never cancel a final row.
  if(temp.length&&!forced){
   for(const e of c.reversible){
    const t=rows.find(t=>same(t,e)&&t.value===-e.value);
    if(t&&temp.includes(t)&&take(e,-1,[t]))return true;
   }
   for(const t of temp)if(t.category===14){
    const group=temp.filter(x=>same(x,t)),net=sum(group.map(x=>x.value));
    const e=c.res.find(x=>same(x,t)&&x.value===-net);
    if(e&&take(e,-1,group))return true;
   }
  }
  // A deleted high-cost native may require two separate refunds before
  // restoration. Clear a -3 using +1 then +2 when no single +3 exists.
  if(pass&&!forced&&n<5){
   const debt=temp.find(t=>t.category===20&&t.value<0&&c.skills.get(t.skillId).cost>left);
   if(debt){
    const missing=c.skills.get(debt.skillId).cost-left;
    // When two resistance draws cannot cover the price, borrow defense
    // first. The whole group can be cleared after restoring the native.
    if(!rows.some(t=>t.category===13)&&missing>3*(5-n)){
     const strong=c.defs.find(e=>e.cost<0&&-e.cost+3*(4-n)>=missing);
     if(strong&&take(strong,-1))return true;
    }
    const unused=freeRes.find(e=>!rows.some(t=>same(t,e)));
    if(unused){
     const big=missing>2*(5-n)&&c.res.find(e=>e.value===-3&&same(e,unused));
     if(take(big||unused,-1))return true;
    }
   }
   for(const t of temp)if(t.category===14&&t.value===-3&&temp.filter(x=>same(x,t)).length===1){
    const one=c.res.find(x=>same(x,t)&&x.value===1);
    const two=c.res.find(x=>same(x,t)&&x.value===2);
    if(one&&two&&n<4&&one.cost+two.cost>left&&!rows.some(e=>e.category===13)){
     const loan=c.defs.find(e=>e.cost<0&&left-e.cost>=one.cost+two.cost);
     if(loan&&take(loan,-1))return true;
    }
    if(one&&take(one,-1))return true;
   }
  }
  if(td.length){
   const finish=(forced||c.defs).find(e=>e.value===-net&&e.cost<=left);
   if(finish&&take(finish,-1,td))return true;
   if(forced)return false;
   // Other temporary groups can disappear before this one does.
   const locked=rows.filter(t=>t.category===13||!temp.includes(t));
   if(!canEraseDefense(c,net,7-locked.length,budget-sum(locked.map(t=>t.cost)),usableLosses-locked.filter(t=>t.category===20&&t.value<0).length))return false;
  }
  if(forced&&temp.length)return false;
  for(let i=0;i<target.length;i++){
   const e=target[i];if(mask&(1<<i)||e.cost>left)continue;
   if(i&&duplicate(target[i-1],e)&&!(mask&(1<<(i-1))))continue;
   if(forced?e.atomId!==forced[0].atomId||marked&&!e.fallback:e.fallback||!c.normalIds.has(e.atomId))continue;
   if(e.category===13||e.category===14){
    if(temp.some(t=>same(e,t))||e.value+sum(rows.filter(t=>same(e,t)).map(t=>t.value))===0)continue;
   }else if(e.category===20&&temp.some(t=>same(e,t)&&t.value!==e.value))continue;
   if(take(e,i))return true;
  }
  if(!pass||forced||limited)return false;
  // A pair of +6 draws can require a refund of three before a -6
  // is safe. Use an untouched resistance, then restore it in two draws.
  if(pass===1&&!temp.length&&n<4&&heavyRes.length&&take(heavyRes[0],-1))return true;
  // Try the smallest refund first. Pass 1 uses cheap reversible pairs and
  // clears the slot opener. Pass 2 expands all reversible draw categories.
  if((n<5||td.length)&&(pass===2||!temp.length||td.length)){
   for(const e of loss)if(!rows.some(t=>same(t,e)&&(!temp.includes(t)||t.value>0))&&take(e,-1))return true;
   if(freeRes.length&&!temp.some(t=>same(t,freeRes[0]))&&take(freeRes[0],-1))return true;
  }
  if(td.length||pass===2&&!rows.some(t=>t.category===13)){
   for(const e of c.defs){
    if(!e.value||net+e.value===0||pass===1&&(e.value<0||net+e.value>0))continue;
    if(-net-e.value>(6-n+temp.length-td.length)*defLimit)continue;
    if(take(e,-1))return true;
   }
  }
  if(pass===2&&(n<5||td.length)){
   for(const e of c.res){
    const group=rows.filter(t=>same(t,e));
    if(group.every(t=>temp.includes(t))&&sum(group.map(t=>t.value))+e.value!==0&&take(e,-1))return true;
   }
   for(const e of c.reversible)if(e.value>0&&!rows.some(t=>same(t,e)&&(!temp.includes(t)||t.value<0))&&take(e,-1))return true;
  }
  return false;
 }
 function start(){
  if(mode==='normal')return visit(0,[],[],0);
  if(mode==='stable')return target.some((e,i)=>e.category===13&&!e.fallback&&c.normalIds.has(e.atomId)&&begin([i]));
  // Only native skills can disappear. The special resistance and slots
  // cannot disappear. The -25 defense may vanish with its entire group.
  function begin(indices){
   const rows=indices.map(i=>typeof i==='number'?target[i]:i);
   const temp=indices.filter(i=>typeof i!=='number');
   const locked=rows.filter(t=>!temp.includes(t));
   if(!canFinishFive(locked)||temp.some(t=>t.category===20&&t.value<0)&&!canRestoreLast(locked))return false;
   const mask=indices.reduce((m,i)=>typeof i==='number'?m|(1<<i):m,0);
   path.push(...rows);
   if(visit(mask,rows,temp,sum(rows.map(t=>t.cost))))return true;
   path.length=0;return false;
  }
  const indexes=fn=>target.flatMap((e,i)=>fn(e)?[i]:[]);
  const losses=indexes(e=>e.atomId===149),high=indexes(e=>e.category===20&&[9,12,15].includes(e.cost));
  const minus=indexes(e=>e.atomId===61),slot=indexes(e=>e.category===19&&e.value<=2);
  if(pass){losses.push(...loss);high.push(...c.reversible.filter(e=>[9,12,15].includes(e.cost)));}
  for(const l of losses){
   const first=typeof l==='number'?target[l]:l;
   if(mode==='skills'){
    const second=target.findIndex(e=>e.category===15);
    if(target.length===2&&typeof l==='number'){
     const rows=[first,target[second]],fail=pathFailure(c,rows,budget-first.cost,true);
     if(fail){path.push(...rows,fail);termination='failures';return true;}
    }
    for(const h of high){
     const add=typeof h==='number'?target[h]:h;
     if(add.skillId!==first.skillId&&pathSkillAllowed(c,[first],add)&&begin([l,second,h]))return true;
    }
   }else if(minus.length||pass){
    for(const s of slot)if(begin([l,minus[0]??c.byId.get(61)[0],s]))return true;
   }
  }
  return false;
 }
 for(;pass<=(mode==='stable'?0:2);pass++){
  seen.clear();limited=false;truncated=false;
  if(start()){
   // Prefer a short natural opener when the successful sequence already
   // begins with defense; a failed second skill draw advances the stage.
   let witness=[...initial,...path];
   if(mode==='normal'&&path[0].category===13){
    if(path.length===1||path[1].category===20)witness=path;
    else{
     const fail=c.skillChoices.find(e=>e.cost+path[0].cost>budget);
     // The rejected fixed draw already counts towards a terminal streak.
     if(fail&&path[1].repeat===50)witness=[path[0],{...fail,reject:'budget',repeat:50}];
     else if(fail||!c.skillChoices.length)witness=[path[0],fail?{...fail,reject:'budget'}:{reject:'empty'},
      ...(path[1].repeat===50?[{...path[1],repeat:49}]:path.slice(1))];
    }
   }
   return {status:'reachable',mode,layer:pass?2:1,visited,termination,path:witness};
  }
 }
 return limited||truncated?{status:'unknown',mode,visited,reason:'limit'}:{status:'unreachable',mode,visited};
}

function evaluateArmor(data,request,piece,oneProof=false,review=null){
 const skillIndex=new Map(data.skills.map(s=>[s.id,s]));
 if(!piece||!Array.isArray(piece.atoms))throw new Error('防具炼化记录无效');
  const a=validateArmorSelection(data,request,piece);
  if(request.options?.augment===false&&piece.atoms.length)throw new Error('已禁用炼化');
  piece={...piece,atoms:piece.atoms.map(t=>{
   if(!t||!Number.isSafeInteger(t.atomId)||!Number.isSafeInteger(t.value)||!Number.isSafeInteger(t.count)||t.count<1||t.count>7)throw new Error('炼化词条数值或计数非法');
   const raw=data.atoms.find(v=>v.pool===a.pool&&v.id===t.atomId);if(!raw||!a.pool)throw new Error('词条不在装备炼化池中');
   if(!modeAllowed(raw,'auto',a.pool))throw new Error('该词条仅适用于其他炼化模式或其他防具');
   if(t.valueIndex!=null&&(!Number.isSafeInteger(t.valueIndex)||t.valueIndex<0))throw new Error('炼化数值索引非法');
   const value=raw.values.find(v=>v.value===t.value&&v.weight>0&&(t.valueIndex==null||v.value_index===t.valueIndex));if(!value)throw new Error('炼化数值或ValueIndex不在有效数值表中');
   if(raw.category===20){if(!Number.isSafeInteger(t.skillId))throw new Error('技能炼化缺少有效技能ID');}
   else if(t.skillId!=null)throw new Error('非技能词条不能携带技能ID');
   if(t.fallback!=null&&typeof t.fallback!=='boolean')throw new Error('兜底标记非法');
   const c={atomId:t.atomId,value:t.value,count:t.count};
   if(raw.category===20)c.skillId=t.skillId;else {c.valueIndex=value.value_index;if([13,14,15].includes(raw.category))c.attribute=numericAttribute(raw);}
   if(t.fallback===true)c.fallback=true;return c;
  })};
  const dedicatedCount=sum(piece.atoms.filter(t=>isDedicatedFallback(data.atoms.find(v=>v.pool===a.pool&&v.id===t.atomId))).map(t=>t.count));
  const marked=piece.atoms.filter(t=>t.fallback);
  if(dedicatedCount>1)throw new Error('专用防御兜底词条70／71／72合计最多出现1次');
  if(marked.length>1||marked.some(t=>t.count!==1))throw new Error('防御兜底只能标记1条且数量必须为1');
  if(!request.options?.defenseFallback&&(dedicatedCount||marked.length))throw new Error('专用词条或兜底标记需要开启执行防御兜底；也可解除固定炼化');
  let records=0,cost=0,points=0,def=a.defense,defenseRecords=0;const resistanceGroups=new Map();const res={...a.resistances};const levels=nativeMap(a),signs=new Map(),removed={},added=new Set();
  for(const atom of piece.atoms){
   if(!Number.isInteger(atom.count)||atom.count<1)throw new Error('炼化词条计数非法');
   const raw=data.atoms.find(v=>v.pool===a.pool&&v.id===atom.atomId);if(!raw||!a.pool)throw new Error('词条不在装备炼化池中');
   records+=atom.count;cost+=atom.count*raw.cost;
   if(raw.category===20){
    if(a.pool===13)throw new Error('该装备禁止技能炼化');
    if(!skillIndex.has(atom.skillId)||!raw.values.some(v=>v.value===atom.value))throw new Error('技能炼化词条非法');
    if(atom.value>0&&skillIndex.get(atom.skillId).cost!==raw.cost)throw new Error('新增技能cost不匹配');
    if(atom.value<0&&raw.cost!==-10)throw new Error('技能删除cost非法');
    const old=signs.get(atom.skillId);if(old&&old!==Math.sign(atom.value))throw new Error('同一技能同时增加和删除');signs.set(atom.skillId,Math.sign(atom.value));
    levels[atom.skillId]=(levels[atom.skillId]||0)+atom.value*atom.count;
    if(atom.value<0){if(request.options?.deleteSkills===false)throw new Error('已禁止技能删除');removed[atom.skillId]=(removed[atom.skillId]||0)+atom.count;}
    else if(!a.skills.some(s=>s.skill_id===atom.skillId))added.add(atom.skillId);
   }else if(raw.category===19){if(!raw.values.some(v=>v.value===atom.value)||atom.value>12-sum(a.slots))throw new Error('单条孔位增长超过该防具原始孔位容量');points+=atom.value*atom.count;}
   else if([13,14,15].includes(raw.category)){
    if(!raw.values.some(v=>v.value===atom.value&&v.value_index===atom.valueIndex))throw new Error('防御/耐性变化不在有效数值表中');
    const attribute=numericAttribute(raw);if(raw.category===13){def+=atom.value*atom.count;defenseRecords+=atom.count;}else {res[attribute]+=atom.value*atom.count;const key=raw.category+':'+attribute;resistanceGroups.set(key,(resistanceGroups.get(key)||0)+atom.value*atom.count);}
   }else throw new Error('当前结果含未支持的词条类别');
  }
  if(records>7)throw new Error('炼化条数超过7条');
  if(cost>a.budget)throw new Error('炼化cost '+cost+' 超过防具预算 '+a.budget);
  if(def<0)throw new Error('炼化后基础防御低于0');
  if([...resistanceGroups.values()].some(v=>v===0)){const error=new Error('同类别同属性的耐性记录合计为0，须移除抵消记录并重新计算');error.code='RESISTANCE_CANCELLED';error.armorId=a.id;throw error;}
  if(defenseRecords&&def===a.defense){const error=new Error(PART_NAMES[a.part]+'防御炼化词条之和为0，正负防御不能完全抵消');error.code='DEFENSE_CANCELLED';error.armorId=a.id;throw error;}
  if(a.skills.length+added.size>5)throw new Error('原生技能种类＋新增技能种类超过5');
  for(const [id,lv] of Object.entries(removed))if(lv>(nativeMap(a)[id]||0))throw new Error('删除超过原生技能等级');
  for(const [id,lv] of Object.entries(levels)){if(lv<0||lv>skillIndex.get(+id).max)throw new Error('单件技能等级越界');}
  const fixedMode=request.options?.fixedArmors?.[a.part]?.augmentMode;
  const augmentMode=piece.augmentMode??fixedMode??'auto';
  const details=piece.atoms.map(t=>{const r=data.atoms.find(x=>x.pool===a.pool&&x.id===t.atomId);return {...t,category:r.category,dedicated:isDedicatedFallback(r)};});
  let compatibleModes=finalModes(a,details,augmentMode);
  if(fixedMode&&fixedMode!=='auto'&&records&&!compatibleModes.includes(fixedMode))throw Error('固定炼化方式与结果不符');
  const fallback=request.options?.defenseFallback&&request.options?.augment!==false&&a.pool>0?splitFallback(data,a,piece.atoms,records,cost):null;
  if(fallback?.effect&&compatibleModes.includes('stable')&&!fallback.atoms.some(t=>!t.fallback&&t.attribute==='defense')){
   compatibleModes=compatibleModes.filter(m=>m!=='stable');
   if(augmentMode==='stable'||fixedMode==='stable')throw Error('稳定型需要收尾以外的正防御记录');
  }
  if(fallback?.termination==='failed'&&compatibleModes.includes('stable')){
   const space=12-sum(a.slots);
   const mayFail=data.atoms.some(r=>r.pool===a.pool&&isOrdinaryAtom(r)&&modeAllowed(r,'stable',a.pool)&&(r.cost>fallback.after||r.category===19&&r.values.some(v=>v.weight>0&&v.value>space)));
   if(!mayFail){compatibleModes=compatibleModes.filter(m=>m!=='stable');if(augmentMode==='stable'||fixedMode==='stable')throw Error('稳定型尚未满足结束条件');}
  }
  let finalAtoms=orderedAtoms(data,a,fallback?.atoms||piece.atoms,{introduceSkills:true});
  let reachability={status:records?'relaxed':'unaugmented'};
  if(records&&fallback){
   const required=fixedMode&&fixedMode!=='auto'?fixedMode:augmentMode;
   if(required!=='auto'&&augmentMode!=='auto'&&required!==augmentMode)throw Error('指定炼化方式与固定条件不符');
   const modes=required==='auto'?compatibleModes:[required];
   const proofs=[],pending=[];let unresolved;
   // Without an explicit marker, every eligible closing record is considered.
   const input=marked.length?finalAtoms:finalAtoms.map(t=>t.fallback?{...t,fallback:false}:t);
   for(const mode of modes){
    const proof=armorPath(data,a,input,mode,review);
    if(proof.status==='reachable'){proofs.push(proof);if(oneProof)break;}
    if(proof.status==='unknown'){pending.push(mode);unresolved=proof;}
   }
   compatibleModes=proofs.map(p=>p.mode).concat(pending);
   if(!compatibleModes.length){
    const error=new Error(PART_NAMES[a.part]+'炼化记录无法按'+modes.map(m=>AUGMENT_MODES[m]).join('或')+'的抽取、相消和结束规则生成');
    error.code='AUGMENT_UNREACHABLE';error.armorId=a.id;throw error;
   }
   reachability={...(proofs[0]||unresolved),pending};
   if(fallback.effect&&proofs.length){
    const last=reachability.path.at(-1);
    if(last.atomId!==fallback.effect.atomId||last.value!==fallback.effect.value){
     const idx=input.findIndex(t=>t.atomId===last.atomId&&t.value===last.value);
     Object.assign(fallback,splitFallback(data,a,input.map((t,i)=>({...t,fallback:i===idx})),records,cost));
     finalAtoms=orderedAtoms(data,a,fallback.atoms,{introduceSkills:true});
    }
   }
  }
  const slots=upgradeSlots(a.slots,points);
  const skillAdds=sum(piece.atoms.filter(t=>data.atoms.find(v=>v.pool===a.pool&&v.id===t.atomId)?.category===20&&t.value>0).map(t=>t.count));
  const skillAddCost=sum(piece.atoms.filter(t=>data.atoms.find(v=>v.pool===a.pool&&v.id===t.atomId)?.category===20&&t.value>0).map(t=>t.count*skillIndex.get(t.skillId).cost));
  const slotAdds=sum(piece.atoms.filter(t=>data.atoms.find(v=>v.pool===a.pool&&v.id===t.atomId)?.category===19).map(t=>t.count));
  const additions=skillAdds+slotAdds,limit=request.options?.augmentLimits?.[a.part]??7;
  if(additions>limit)throw new Error(PART_NAMES[a.part]+'新增技能与孔位词条超过上限'+limit);
  return {...a,augmentMode,compatibleModes,reachability,atoms:finalAtoms,levels,slots,records,cost,fallback,finalDefense:def,finalResistances:res,skillAdds,skillAddCost,slotAdds,additions};
}
// Read the requested effects without claiming that the source rolls are legal.
// Never use this projection to validate a save, an import or a search result.
function armorPanel(data,piece){
 const a=data.armors.find(x=>x.id===piece?.id);
 if(!a?.pool||!Array.isArray(piece.atoms))throw Error('无法识别防具或词条');
 const levels=nativeMap(a),finalResistances={...a.resistances};
 let finalDefense=a.defense,points=0,records=0,cost=0;
 for(const t of piece.atoms){
  const r=data.atoms.find(x=>x.pool===a.pool&&x.id===t?.atomId);
  if(!r||!Number.isSafeInteger(t.count)||t.count<1||t.count>7||
    !r.values.some(v=>v.weight>0&&v.value===t.value&&(t.valueIndex==null||v.value_index===t.valueIndex)))throw Error('请先检查词条数值与数量');
  const n=t.value*t.count;
  if(r.category===20){
   const s=data.skills.find(s=>s.id===t.skillId);
   if(!s||r.cost!==(t.value<0?-10:s.cost))throw Error('请先检查技能与费用');
   levels[t.skillId]=(levels[t.skillId]||0)+n;
  }else if(t.skillId!=null)throw Error('非技能词条不能指定技能');
  else if(r.category===13)finalDefense+=n;
  else if(r.category===19)points+=n;
  else if([14,15].includes(r.category))finalResistances[numericAttribute(r)]+=n;
  else throw Error('未知词条');
  records+=t.count;cost+=t.count*r.cost;
 }
 return {id:a.id,levels,finalDefense,finalResistances,slots:upgradeSlots(a.slots,points),records,cost};
}
function sameArmorPanel(a,b){
 return a.id===b.id&&a.finalDefense===b.finalDefense&&
  RESISTANCE_KEYS.every(k=>a.finalResistances[k]===b.finalResistances[k])&&
  a.slots.length===b.slots.length&&a.slots.every((n,i)=>n===b.slots[i])&&
  [...new Set([...Object.keys(a.levels),...Object.keys(b.levels)])].every(k=>(a.levels[k]??0)===(b.levels[k]??0));
}
// A suffix DP proves only that a sum is possible, never that a multiset is
// drawable. Enumerate all matching multiset identities within the work limit.
function equivalentGroup(rows,target,specialZero=false,saturate=false){
 const memo=new Map();
 function possible(start,n,left){
  if(!n)return left===0||(saturate&&left<0);
  if(start>=rows.length)return false;
  const key=start+'/'+n+'/'+left;
  if(!memo.has(key)){
   let ok=false;
   for(let j=start;j<rows.length&&!ok;j++)ok=possible(j,n-1,left-rows[j].value);
   memo.set(key,ok);
  }
  return memo.get(key);
 }
 function* variants(n,left=target,start=0){
  if(!n){if(!left||(saturate&&left<0))yield [];return}
  for(let i=start;i<rows.length;i++){
   const r=rows[i];
   if(possible(i,n-1,left-r.value))for(const rest of variants(n-1,left-r.value,i))yield [r,...rest];
  }
 }
 return {possible:n=>(!specialZero||!n||n>=5)&&possible(0,n,target),variants:function*(n){
  for(const rows of variants(n))if(!specialZero||!n||rows.some(r=>r.special))yield rows;
 }};
}
function equivalentArmors(data,request,piece,{limit=6,maxMs=900,maxChecks=800,deep=false,first=false,excludeMode,allowOverflow=true}={}){
 const end=Date.now()+maxMs,target=armorPanel(data,piece),a=data.armors.find(x=>x.id===piece.id);
 const options=request.options||{},fixed=options.fixedArmors?.[a.part];
 const mode=piece.augmentMode||fixed?.augmentMode||'auto';
 const result={target,items:[],checked:0,limited:false,unresolved:0};
 if(options.ownedOnly||a.ownedMetrics||fixed?.atoms||options.augment===false||!target.records)return result;
 if(fixed?.augmentMode&&fixed.augmentMode!=='auto'&&fixed.augmentMode!==mode)return result;
 // Even in relaxed input mode, suggestions require a real path with closing rules.
 const q=options.defenseFallback?request:{...request,options:{...options,defenseFallback:true}};
 const pool=data.atoms.filter(r=>r.pool===a.pool&&modeAllowed(r,mode,a.pool));
 const skills=[],native=nativeMap(a);
 let skillCost=0;
 for(const [key,level]of Object.entries(target.levels)){
  const id=+key,delta=level-(native[key]||0),s=data.skills.find(v=>v.id===id);
  if(!delta)continue;
  const raw=pool.find(r=>r.category===20&&r.cost===(delta<0?-10:s?.cost));
  if(!raw||level<0||level>s.max||skills.length+Math.abs(delta)>7||delta<0&&options.deleteSkills===false)return result;
  for(let i=0;i<Math.abs(delta);i++)skills.push({atomId:raw.id,value:Math.sign(delta),skillId:id,count:1});
  skillCost+=raw.cost*Math.abs(delta);
 }
 const groups=[],original=atomSignature(piece.atoms),from=new Map();
 const key=t=>[t.atomId,t.value,t.valueIndex??0,t.skillId??''].join('/');
 for(const t of piece.atoms)from.set(key(t),(from.get(key(t))||0)+t.count);
 function group(rows,delta,saturate=false){
  const choices=rows.flatMap(r=>r.values.filter(v=>v.weight>0).map(v=>({atomId:r.id,value:v.value,valueIndex:v.value_index,count:1,cost:r.cost,special:r.category===15})));
  choices.sort((x,y)=>Number(from.has(key(y)))-Number(from.has(key(x)))||x.cost-y.cost);
  groups.push(equivalentGroup(choices.filter(r=>!saturate||r.value<=delta),delta,delta===0,saturate));
 }
 const points=sum(target.slots)-sum(a.slots);
 // Only a capped panel can hide extra growth. Each draw must still fit the original slots.
 if(points)group(pool.filter(r=>r.category===19),points,allowOverflow&&sum(target.slots)===12);
 for(const k of RESISTANCE_KEYS){
  const delta=target.finalResistances[k]-a.resistances[k];
  // A special -7 and ordinary resistance are separate cancellation groups.
  if(delta||(['skills','auto'].includes(mode)&&a.pool<=6&&skills.length<=2))group(pool.filter(r=>[14,15].includes(r.category)&&numericAttribute(r)===k),delta);
 }
 if(target.finalDefense!==a.defense)group(pool.filter(r=>r.category===13),target.finalDefense-a.defense);
 const counts=groups.map(g=>Array.from({length:8-skills.length},(_,i)=>i).filter(g.possible));
 if(counts.some(c=>!c.length))return result;
 const min=counts.map(c=>c[0]),max=counts.map(c=>c.at(-1)),remaining=i=>sum(min.slice(i));
 const picks=[],deferred=[];
 let stop=false;
 function expired(){
  if(stop)return true;
  return result.limited=Date.now()>=end||result.checked>=maxChecks;
 }
 function check(atoms,review){
  result.checked++;
  let v;
  try{
   v=evaluateArmor(data,q,{id:a.id,augmentMode:mode,atoms},true,review);
   if(excludeMode&&v.reachability.mode===excludeMode){
    // oneProof stops at the first mode, so explicitly try the remaining ones.
    for(const m of Object.keys(AUGMENT_MODES)){
     if(m==='auto'||m===excludeMode)continue;
     try{
      const alt=evaluateArmor(data,q,{id:a.id,augmentMode:m,atoms},true,review);
      if(alt.reachability.status==='reachable'){v=alt;break}
     }catch{}
    }
    if(v.reachability.mode===excludeMode)return;
   }
  }
  catch{return}
  if(v.reachability.status==='unknown'){
   if(!review&&deep&&deferred.length<12)deferred.push(atoms);
   result.unresolved++;return;
  }
  if(!['reachable','unaugmented'].includes(v.reachability.status)||!sameArmorPanel(target,v))return;
  if(!options.defenseFallback&&v.fallback?.effect)return;
  if(!v.records&&(mode!=='auto'||excludeMode))return;
  if(!excludeMode&&piece.atoms.some(t=>t.fallback)&&atomSignature(v.atoms)===original&&atomSignature(v.atoms.filter(t=>t.fallback))===atomSignature(piece.atoms.filter(t=>t.fallback)))return;
  const seen=new Map();let common=0;
  for(const t of v.atoms){const k=key(t),n=(seen.get(k)||0)+1;seen.set(k,n);if(n<=(from.get(k)||0))common++}
  result.items.push({...v,changes:Math.max(target.records,v.records)-common});
  if(first||result.items.length>=Math.max(32,limit)){stop=true;result.limited=true}
 }
 function combine(i,n,cost){
  if(expired())return;
  if(i===groups.length){
   if(n||cost>a.budget)return;
   const atoms=skills.concat(picks);
   if(!excludeMode&&atomSignature(atoms)===original&&!piece.atoms.some(t=>t.fallback))return;
   check(atoms);return;
  }
  for(const size of counts[i]){
   if(size>n-remaining(i+1))break;
   if(n-size>sum(max.slice(i+1)))continue;
   for(const rows of groups[i].variants(size)){
    if(expired())return;
    picks.push(...rows);combine(i+1,n-size,cost+sum(rows.map(r=>r.cost)));picks.length-=size;
   }
  }
 }
 for(let n=remaining(0);n+skills.length<=7&&!expired();n++)combine(0,n,skillCost);
 for(const atoms of deferred){
  if(expired()||result.items.length>=limit)break;
  result.unresolved--;check(atoms,{});
 }
 result.items.sort((x,y)=>(excludeMode?x.changes-y.changes:0)||x.records-y.records||x.changes-y.changes||x.cost-y.cost||(x.reachability.path?.length||0)-(y.reachability.path?.length||0));
 if(result.items.length>limit)result.limited=true;
 result.items=result.items.slice(0,limit);
 return result;
}
// Only generated results can be rewritten. Validators still reject the original
// multiset; a replacement must pass the complete loadout check independently.
function validateGenerated(data,request,result,deadline){
 if(!request.options?.defenseFallback||request.options.ownedOnly)return validateResult(data,request,result);
 const attempted=new Set();
 let current=result;
 for(;;){
  let checked,failure;
  try{checked=validateResult(data,request,current)}
  catch(e){
   if(!['AUGMENT_UNREACHABLE','RESISTANCE_CANCELLED','DEFENSE_CANCELLED'].includes(e.code))throw e;
   failure=e;
  }
  if(checked?.verified)return checked;
  const id=failure?.armorId||checked.pieces.find(p=>p.reachability.status==='unknown'&&!attempted.has(p.id)&&!p.ownedMetrics&&!request.options.fixedArmors?.[p.part]?.atoms)?.id;
  const p=current.armors.find(x=>x.id===id);
  const a=p&&data.armors.find(x=>x.id===id);
  const canTry=a&&!attempted.has(id)&&!a.ownedMetrics&&!request.options.fixedArmors?.[a.part]?.atoms&&Date.now()<deadline;
  if(!canTry){if(failure)throw failure;return checked}
  attempted.add(id);
  const alternative=equivalentArmors(data,request,p,{maxMs:Math.min(10,deadline-Date.now()),maxChecks:28,limit:1,first:true,allowOverflow:false}).items[0];
  if(!alternative){if(failure)throw failure;continue}
  current={...current,armors:current.armors.map(x=>x.id===id?{...x,atoms:alternative.atoms}:x),
   _freeArmors:current._freeArmors?.filter(x=>x.id!==id)};
 }
}

function compareResults(a,b,order='defense'){
 const skillAdds=r=>r.skillAdds??sum(r.pieces.map(p=>p.skillAdds||0));
 const skillCost=r=>r.skillAddCost??sum((r.pieces||[]).map(p=>p.skillAddCost||0));
 let score=order==='resistanceSumDesc'?resistanceScore(b)-resistanceScore(a):order==='resistanceSumAsc'?resistanceScore(a)-resistanceScore(b):order==='unusedSlotsDesc'?unusedSlotScore(b)-unusedSlotScore(a):order==='skillCostAsc'?skillCost(a)-skillCost(b):order==='skillCostDesc'?skillCost(b)-skillCost(a):order==='skillsAsc'?skillAdds(a)-skillAdds(b):order==='skillsDesc'?skillAdds(b)-skillAdds(a):b.defense-a.defense;
 return score||b.defense-a.defense||a.records-b.records||a.armors.map(x=>x.id).join('|').localeCompare(b.armors.map(x=>x.id).join('|'));
}
function unusedSlotScore(result){return sum(result.unusedSlots||[]);}
function validateResult(data,request,result){
 const skillIndex=new Map(data.skills.map(s=>[s.id,s]));const totals={};const add=(id,lv)=>{totals[id]=(totals[id]||0)+lv;};
 const weapon=data.weapons.find(w=>w.id===result.weaponId);if(!weapon||weapon.id!==request.weaponId)throw new Error('武器与请求不一致');
 if(result.armors.length!==5||new Set(result.armors.map(v=>data.armors.find(a=>a.id===v.id)?.part)).size!==5)throw new Error('必须恰好选择五个不同部位');
 const containers=[{id:weapon.id,slots:weapon.slots}],pieces=[];let defense=HUNTER_DEFENSE+(weapon.defense||0);
 for(const piece of result.armors){
  const evaluated=evaluateArmor(data,request,piece,true);
  if(evaluated.ownedMetrics){
   for(const field of ['skillAddCost','skillAdds','slotAdds','records','additions','reachability']){
    evaluated[field]=evaluated.ownedMetrics[field]??evaluated[field];
   }
  }
  const fixed=request.options?.fixedArmors?.[evaluated.part];
  if(fixed&&(fixed.id!==piece.id||(Array.isArray(fixed.atoms)&&atomSignature(fixed.atoms)!==atomSignature(piece.atoms))))throw new Error('固定防具或炼化被改变');
  containers.push({id:evaluated.id,slots:evaluated.slots});defense+=evaluated.finalDefense;
  for(const [id,lv] of Object.entries(evaluated.levels))if(lv)add(+id,lv);
  pieces.push(evaluated);
 }
 if(result.charm?.empty){if(!request.options?.noCharm||result.charm.skills.length||result.charm.slots.length)throw new Error('空护石状态非法');}
 else {
  if(request.options?.noCharm)throw new Error('已选择不使用护石，方案中不能包含护石');
  validateCharm(data,result.charm);
 }
 if(request.options?.fixedCharm&&charmSignature(request.options.fixedCharm)!==charmSignature(result.charm))throw new Error('固定护石被改变');
 for(const s of result.charm.skills)add(s.skill_id,s.level);containers.push({id:'charm',slots:charmSlots(result.charm.slots)});
 const ds=result.decorations.map(x=>{const d=data.decorations.find(d=>d.id===x.id);if(!d||!Number.isInteger(x.count)||x.count<=0)throw new Error('珠子不存在或数量非法');for(const s of d.skills)add(s.skill_id,s.level*x.count);return {d,count:x.count};});
 const placement=packDecorations(containers,ds);
 for(const r of request.skills)if((totals[r.id]||0)<r.level)throw new Error('目标技能未满足：'+skillIndex.get(r.id).name);
 return {...result,...equipmentStats(data,{weaponId:result.weaponId,pieces},request),pieces,totals,placement,defense,verified:pieces.every(p=>p.reachability.status!=='unknown'),skillAddCost:sum(pieces.map(p=>p.skillAddCost)),skillAdds:sum(pieces.map(p=>p.skillAdds)),slotAdds:sum(pieces.map(p=>p.slotAdds)),additions:sum(pieces.map(p=>p.additions)),records:sum(pieces.map(p=>p.records)),decoCount:sum(ds.map(x=>x.count)),unusedSlots:placement.filter(p=>!p.decorationId).map(p=>p.level),stormsoulConservative:(totals[110]||0)>=4};
}
function addExclusion(model,excluded){
 const ids=Array.isArray(excluded)?excluded:excluded.armors;
 const terms=model.pieces.filter(p=>ids.includes(p.a.id)).map(p=>[1,p.x]);
 if(!Array.isArray(excluded)){
  const charm=model.charms.find(v=>charmSignature(v.c)===excluded.charm);if(!charm)return;terms.push([1,charm.n]);
  model.lp.constraint(terms,'<=',5);
 }else model.lp.constraint(terms,'<=',4);
}
function excludeDefenseCancellation(model,armorId,beforeFallback=false){
 const checked=beforeFallback?'defenseBeforeFallbackChecked':'defenseCancellationChecked',variables=beforeFallback?'defenseBeforeFallbackVars':'defenseCancellationVars';
 const p=model.pieces.find(p=>p.a.id===armorId);if(!p||p.fixed||p[checked])return false;
 const terms=(p.numeric||[]).filter(v=>v.attribute==='defense'&&(!beforeFallback||!v.fallback));if(!terms.length)return false;
 // Add this disjunction only after a candidate fails the post-solve check.
 // Permit no DEF records, net DEF <= -1, or net DEF >= 1 on this same armor.
 // A pre-closing failure constrains ordinary records, excluding the closer.
 const {lp}=model,has=lp.variable('def_used'),positive=lp.variable('def_positive');
 const negativeBound=7*Math.max(1,...terms.map(v=>-v.value)),positiveBound=7*Math.max(1,...terms.map(v=>v.value));
 lp.constraint([...terms.map(v=>[1,v.n]),[-7,has]],'<=',0);
 lp.constraint([...terms.map(v=>[1,v.n]),[-1,has]],'>=',0);
 lp.constraint([[1,has],[-1,p.x]],'<=',0);lp.constraint([[1,positive],[-1,has]],'<=',0);
 const net=terms.map(v=>[v.value,v.n]);
 lp.constraint([...net,[-negativeBound-1,positive],[negativeBound,has]],'>=',0);
 lp.constraint([...net,[-positiveBound-1,positive],[1,has]],'<=',0);
 p[checked]=true;p[variables]={has,positive};return true;
}
function excludeFreePattern(model,armorId,solution,allowFull=false,localOnly=false){
 const p=model.pieces.find(p=>p.a.id===armorId);if(!p||p.fixed||!p.postFallback&&!allowFull)return false;
 const value=n=>Math.round(solution.Values?solution.Values[model.lp.indices.get(n)]||0:solution.Columns?.[n]?.Primal||0);
 // Pending is not a proof of illegality. Defer that pattern only with its
 // current armor/charm identity, so other loadouts still get a chance.
 const guard=localOnly?[...model.pieces.filter(t=>t!==p&&value(t.x)).map(t=>[1,t.x]),...model.charms.filter(c=>value(c.n)).map(c=>[1,c.n])]:[];
 const names=[...p.edits.map(e=>e.n),...p.numeric.map(e=>e.n),...p.choices.map(c=>c.n)],key=names.map(value).join(',')+'|'+guard.map(t=>t[1]).join(',');
 p.rejectedFreePatterns=p.rejectedFreePatterns||new Set();if(p.rejectedFreePatterns.has(key))return false;p.rejectedFreePatterns.add(key);
 const witnesses=[];
 for(const name of names){const c=value(name),ub=model.lp.vars[model.lp.indices.get(name)].ub;
  if(c>0){const n=model.lp.variable('retry_lower');model.lp.constraint([[1,name],[ub-c+1,n]],'<=',ub);model.lp.constraint([[1,n],[-1,p.x]],'<=',0);witnesses.push([-1,n]);}
  if(c<ub){const n=model.lp.variable('retry_upper');model.lp.constraint([[1,name],[-c-1,n]],'>=',0);model.lp.constraint([[1,n],[-1,p.x]],'<=',0);witnesses.push([-1,n]);}
 }
 model.lp.constraint([[1,p.x],...witnesses,...guard],'<=',guard.length);return true;
}
function validateRestrictions(data,request){
 const options=request.options||{};
 for(const [part,limit] of Object.entries(options.augmentLimits||{}))if(!PARTS.includes(part)||!Number.isInteger(limit)||limit<0||limit>7)throw new Error('逐件新增上限必须为0至7');
 for(const [part,piece] of Object.entries(options.fixedArmors||{})){
  if(!PARTS.includes(part)||data.armors.find(a=>a.id===piece?.id)?.part!==part)throw new Error('固定防具部位不符');
  validateArmorSelection(data,request,piece);
  if(piece.atoms!==undefined)evaluateArmor(data,request,piece);
 }
 if(options.fixedCharm){if(options.noCharm)throw new Error('固定护石与不使用护石冲突');validateCharm(data,options.fixedCharm);}
}
function validateRequest(data,request){
 if(!data.weapons.some(w=>w.id===request.weaponId))throw new Error('请先选择武器');
 if(request.weaponConfig){const c=W.normalize(data,request.weaponId,request.weaponConfig);if(c.augment.mode!=='template'&&request.rampageDecorationId){const d=data.rampageDecorations?.find(d=>d.gameId===request.rampageDecorationId);if(d&&d.slot>W.effective(data,request).rampageSlot)throw new Error('当前武器百龙孔放不下'+d.name);}}
 validateRestrictions(data,request);
 if(!Array.isArray(request.skills)||!request.skills.length)throw new Error('请至少选择一个目标技能');
 if(new Set(request.skills.map(s=>s.id)).size!==request.skills.length)throw new Error('目标技能重复');
 for(const r of request.skills){const s=data.skills.find(s=>s.id===r.id);if(!s||!Number.isInteger(r.level)||r.level<1||r.level>s.max)throw new Error('目标技能等级无效');}
}
// Optimistic single-piece resource envelopes. Keep nondominated (cost,gain)
// pairs at each record cap. This relaxation permits every closing value and
// ignores draw order, so it can bound the objective but cannot certify a roll.
const frontiers=new WeakMap();
function armorFrontier(data,pool,order){
 let cache=frontiers.get(data);if(!cache){cache=new Map();frontiers.set(data,cache)}
 const key=pool+'/'+order;if(cache.has(key))return cache.get(key);
 const rows=data.atoms.filter(x=>x.pool===pool),options=new Map([[0,0]]);
 let refund=0;
 for(const r of rows){
  if(r.category===20&&r.cost<0){refund=Math.max(refund,-r.cost);continue}
  for(const v of r.values)if(v.weight>0){
   let gain=0;
   if(order==='defense'&&r.category===13)gain=v.value;
   if(isResistanceOrder(order)&&[14,15].includes(r.category))gain=v.value*(order==='resistanceSumAsc'?-1:1);
   if(order==='unusedSlotsDesc'&&r.category===19)gain=v.value;
   if(r.category===20&&r.cost>0)gain=order==='skillsDesc'?v.value:order==='skillCostDesc'?r.cost:0;
   options.set(r.cost,Math.max(options.get(r.cost)??-Infinity,gain));
  }
 }
 const levels=[[[0,0]]];
 for(let k=1;k<=7;k++){
  const m=new Map();
  for(const [p,g]of levels[k-1])for(const [cost,gain]of options)m.set(p+cost,Math.max(g+gain,m.get(p+cost)??-Infinity));
  let best=-Infinity;
  levels.push([...m].sort((a,b)=>a[0]-b[0]).filter(([,v])=>{if(v<=best)return false;best=v;return true}));
 }
 const frontier={refund,levels};cache.set(key,frontier);return frontier;
}
function metric(result,order){
 if(isResistanceOrder(order))return resistanceScore(result);
 if(order==='unusedSlotsDesc')return unusedSlotScore(result);
 if(order.startsWith('skillCost'))return result.skillAddCost;
 if(order.startsWith('skills'))return result.skillAdds;
 return result.defense;
}
function potential(data,request,a,order){
 const fixed=request.options?.fixedArmors?.[a.part],exact=a.ownedMetrics||(fixed?.atoms&&evaluateArmor(data,request,fixed));
 if(exact){
  if(isResistanceOrder(order))return resistanceScore({resistances:exact.finalResistances||a.resistances});
  if(order==='unusedSlotsDesc')return sum(exact.slots||a.slots);
  if(order==='defense')return exact.finalDefense??a.defense;
  return order.startsWith('skillCost')?exact.skillAddCost:exact.skillAdds;
 }
 const base=order==='defense'?a.defense:isResistanceOrder(order)?resistanceScore(a):order==='unusedSlotsDesc'?sum(a.slots):0;
 if(!a.pool||request.options.augment===false||order==='skillsAsc'||order==='skillCostAsc')return base;
 const {refund,levels}=armorFrontier(data,a.pool,order);
 const losses=request.options.deleteSkills===false||!refund?0:Math.min(7,sum(a.skills.map(s=>s.level)));
 let gain=0;
 for(let d=0;d<=losses;d++)for(const [price,value] of levels[7-d]){
  if(price>a.budget+refund*d)break;
  gain=Math.max(gain,value);
 }
 const limit=request.options.augmentLimits?.[a.part]??7;
 if(order==='skillsDesc')gain=Math.min(gain,limit);
 if(order==='unusedSlotsDesc')gain=Math.min(gain,12-base);
 return base+(order==='resistanceSumAsc'?-gain:gain);
}
function objectiveBound(data,request,groups,charms){
 const order=request.options.resultSort||'defense',minimize=order.endsWith('Asc'),pick=minimize?Math.min:Math.max;
 const weapon=data.weapons.find(w=>w.id===request.weaponId);
 let value=sum(groups.map(g=>pick(...g.map(v=>potential(data,request,v.a,order)))));
 if(order==='skillsAsc'||order==='skillCostAsc'){
  // For a skill without decorations, even the most generous independent
  // native/charm ceilings can leave a mandatory amount of new skill.
  for(const r of request.skills){
   if(data.decorations.some(d=>d.skills.some(s=>s.skill_id===r.id)))continue;
   const supplied=c=>c.skills.find(s=>s.skill_id===r.id)?.level||0;
   const maxPerPart=groups.map(g=>g.reduce((n,{a})=>{
    const fixed=request.options.fixedArmors?.[a.part];
    const level=fixed?.atoms?evaluateArmor(data,request,fixed).levels[r.id]||0:supplied(a);
    return Math.max(n,level);
   },0));
   const missing=Math.max(0,r.level-sum(maxPerPart)-charms.reduce((top,c)=>Math.max(top,supplied(c)),0));
   value+=missing*(order==='skillsAsc'?1:(data.skills.find(s=>s.id===r.id)?.cost||0));
  }
 }
 if(order==='defense')value+=HUNTER_DEFENSE+(weapon.defense||0);
 if(order==='unusedSlotsDesc')value+=sum(weapon.slots)+charms.reduce((top,c)=>Math.max(top,sum(c.slots)),0);
 if(order==='resistanceSumDesc')value+=15;
 return {order,minimize,value};
}
// Assign the at most three native holes jointly. The same missing level
// cannot be credited twice, even if several holes fit the same decoration.
function candidateScorer(data,request,eligible){
 const req=request.skills,unit=skillWeights(data,req),defs=new Map(data.skills.map(s=>[s.id,s]));
 const weights=req.map(({id})=>{
  const count=eligible.filter(a=>a.skills.some(s=>s.skill_id===id)).length;
  return unit[id]+(defs.get(id)?.cost==null ? .65:0)+Math.min(.6,6/(count+1));
 });
 const gems=data.decorations.map(d=>({slot:d.slot,gains:req.map(r=>sum(d.skills.filter(s=>s.skill_id===r.id).map(s=>s.level)))})).filter(d=>d.gains.some(Boolean));
 const memo=new Map();
 function fit(slots,gap){
  if(!slots.length)return 0;
  const key=slots.join('.')+'|'+gap.join('.');
  if(memo.has(key))return memo.get(key);
  let best=0;
  for(const g of gems)if(g.slot<=slots[0]){
   let score=0;
   const left=gap.map((n,i)=>{const used=Math.min(n,g.gains[i]);score+=weights[i]*used;return n-used});
   if(score>0)best=Math.max(best,score+fit(slots.slice(1),left));
  }
  memo.set(key,best);return best;
 }
 const order=request.options.resultSort||'defense';
 return (a,needs=req.map(r=>r.level))=>{
  const native=nativeMap(a),gap=needs.map((n,i)=>Math.max(0,n-(native[req[i].id]||0)));
  const hit=sum(needs.map((n,i)=>(n-gap[i])*weights[i]));
  const slot=fit([...a.slots].sort((a,b)=>b-a),gap);
  const free=request.options.deleteSkills===false?0:sum(a.skills.map(s=>Math.max(0,s.level-(needs[req.findIndex(r=>r.id===s.skill_id)]||0))));
  const capacity=a.pool&&request.options.augment!==false?(a.budget+Math.min(free,4)*armorFrontier(data,a.pool,'defense').refund)/45:0;
  const bound=potential(data,request,a,order);
  const target=order==='defense'?bound/58:isResistanceOrder(order)?(order.endsWith('Asc')?-bound:bound)/6:order==='unusedSlotsDesc'?bound/9:order==='skillCostDesc'?bound/45:order==='skillsDesc'?bound/5:0;
  return {hit,slot,capacity,target,total:hit+slot+capacity+target};
 };
}
function rankElite(rows,order,limit=6){
 const sorted=[...rows].filter(r=>r.verified===true).sort((a,b)=>compareResults(a,b,order)),picked=[],rest=[],seen=new Set();
 for(const r of sorted){
  const key=r.armors.map(a=>a.id).sort().join('|');
  if(!seen.has(key)){picked.push(r);seen.add(key)}else rest.push(r);
  if(picked.length>=limit)break;
 }
 return picked.concat(rest).slice(0,limit);
}
function stageDeadline(end,stage,full,timed,improved=false){
 const now=Date.now(),left=end-now;
 if(full||!timed)return end;
 if(left<180)return now;
 // Keep room for larger domains. Re-evaluate the remaining clock after
 // bootstrap, refinement, model building and each completed tier.
 const fraction=stage===0?(improved ? .24:.16):(improved ? .42:.28);
 return Math.min(end,now+Math.max(80,left*fraction));
}

// Fix armor identities, never rolls that the player left open. Each subproblem
// jointly solves all rolls, decorations and (on rotation) a shortlist of charms.
async function searchNeighborhoods({data,request,highs,execution,groups,charms,score,order,deadline,progress,accept,exchange,elite,attempts}){
 const parts=PARTS.filter((part,i)=>groups[i].length>1&&!request.options.fixedArmors?.[part]&&!request.options.locked?.[part]);
 const canCharm=charms.length>1&&!request.options.fixedCharm&&!request.options.noCharm;
 if(!parts.length&&!canCharm)return;
 const pairs=parts.flatMap((p,i)=>parts.slice(i+1).map(q=>[p,q]));
 const triples=pairs.flatMap(([p,q])=>parts.slice(parts.indexOf(q)+1).map(r=>[p,q,r]));
 const singles=parts.map(p=>[p]),steps=[...singles,...singles,...pairs,...triples];
 if(!steps.length)steps.push([]);
 const visited=new Set(),alternate=execution.profile==='alternate';
 let stale=0,round=0;
 const stopAt=deadline-55;
 while(Date.now()<stopAt-110){
  await exchange();
  const top=elite();if(!top.length)break;
  const i=round++,cycle=Math.floor(i/steps.length),open=steps[i%steps.length];
  const anchor=top[stale>=4&&top.length>1?1+Math.floor((stale-4)/3)%(top.length-1):0];
  const ids=new Set(anchor.armors.map(a=>a.id)),fixedArmors={...request.options.fixedArmors};
  for(const a of anchor.pieces)if(!open.includes(a.part)&&!fixedArmors[a.part])fixedArmors[a.part]={id:a.id};
  const rotate=canCharm&&(!parts.length||i%4===3||stale>=5);
  const collateral=anchor.pieces.filter(p=>!open.includes(p.part));
  const gap=request.skills.map(r=>Math.max(0,r.level-sum(collateral.map(p=>p.skills.find(s=>s.skill_id===r.id)?.level||0))-(rotate?0:anchor.charm.skills.find(s=>s.skill_id===r.id)?.level||0)));
  const width=open.length===1?6:open.length===2?4:3;
  const start=cycle*width;
  for(const part of open){
   const ranked=groups[PARTS.indexOf(part)].filter(v=>!ids.has(v.a.id)).map(v=>{
    const a=v.a;
    const value=order==='defense'&&i<2*parts.length?
      a.defense+v.score.total*(i<parts.length?1:6):
      v.rank+score(a,gap).total+(isResistanceOrder(order)&&collateral.some(p=>p.seriesId===a.seriesId)?(order==='resistanceSumAsc'?-1:1):0);
    return {a,value};
   }).sort((a,b)=>b.value-a.value||a.a.id.localeCompare(b.a.id));
   for(const v of ranked.slice(start,start+width))ids.add(v.a.id);
  }
  let subset=[anchor.charm];
  if(rotate){
   const value=c=>sum(c.slots)/4+sum(c.skills.map(s=>Math.min(s.level,gap[request.skills.findIndex(r=>r.id===s.skill_id)]||0)));
   const ranked=charms.filter(c=>charmSignature(c)!==charmSignature(anchor.charm)).map(c=>({c,value:value(c)})).sort((a,b)=>b.value-a.value);
   const from=((parts.length?Math.floor(i/4):i)*24)%ranked.length;
   subset.push(...ranked.slice(from,from+24).map(v=>v.c));
  }
  const key=JSON.stringify([[...ids].sort(),subset.map(charmSignature).sort()]);
  if(visited.has(key)||ids.size===5&&subset.length===1){
   if((i>=2*steps.length&&cycle*3>=Math.max(...groups.map(g=>g.length)))||i>steps.length*5)break;
   continue;
  }
  visited.add(key);
  const left=stopAt-Date.now();if(left<100)break;
  const slice=Math.min(left,open.length===1?(stale>=4?750:1000):stale>=6?1050:1500);
  const opts={...request.options,fixedArmors,seconds:slice/1000};
  const q={...request,options:opts};
  const sub={profile:alternate?'alternate':'balanced',seed:execution.seed||0,bootstrap:false,refine:false,subproblem:true,
   initialResults:[anchor],charms:subset,restrictIds:ids,deadline:Date.now()+slice,firstOnly:true};
  const tag=open.map(p=>PART_NAMES[p]).concat(rotate?['护石']:[]).join('、');
  const r=await search(data,q,highs,p=>{
   if(p.phase==='result')accept(validateResult(data,request,p.result));
   else progress({...p,neighborhood:open,message:'局部优化 · '+tag});
  },sub);
  attempts.push(...r.attempts.map(t=>({...t,phase:'neighborhood',parts:open,rotate})));
  stale=compareResults(elite()[0],top[0],order)<0?0:stale+1;
 }
}


async function search(data,request,highs,progress=()=>{},execution={}){
 request={...request,options:request.options||{}};
 validateRequest(data,request);
 const started=Date.now(),budget=Math.max(execution.subproblem ? .05:1,Math.min(180,request.options?.seconds||45))*1000;
 const deadline=Math.min(started+budget,execution.deadline??Infinity);
 const timed=request.options?.searchMode==='time',limit=request.options?.limit||3,alternate=execution.profile==='alternate';
 const topLevel=!execution.subproblem&&!execution.transformModel,order=request.options?.resultSort||'defense';
 const weights=skillWeights(data,request.skills),eligible=data.armors.filter(a=>(!execution.restrictIds||execution.restrictIds.has(a.id))&&!(request.options?.sex==='MaleOnly'&&a.sex==='FemaleOnly')&&!(request.options?.sex==='FemaleOnly'&&a.sex==='MaleOnly')&&!(request.options?.rank==='Master'&&a.rank!=='Master')&&(!request.options?.fixedArmors?.[a.part]||request.options.fixedArmors[a.part].id===a.id)&&(!request.options?.locked?.[a.part]||request.options.locked[a.part]===a.id));
 const score=v=>v.score.total+(isResistanceOrder(order)?(order==='resistanceSumDesc'?1:-1)*resistanceScore(v.a)/5:0)+(alternate?(order==='defense'?v.a.defense/20:v.score.native*0.3)+v.score.refundable*0.1:0);
 const groups=PARTS.map(p=>eligible.filter(a=>a.part===p).map(a=>({a,score:equivalentScore(a,request.skills,data,weights)})).sort((a,b)=>score(b)-score(a)||a.a.id.localeCompare(b.a.id)));
 if(groups.some(g=>!g.length))throw new Error('某个部位没有符合条件的防具');
 progress({phase:'charms',message:'整理合法护石与孔位组合…'});
 const charms=request.options?.fixedCharm?[request.options.fixedCharm]:request.options?.noCharm?[{id:'none',name:'不使用护石',skills:[],slots:[],empty:true}]:(execution.charms||generateCharms(data,request.skills,{fixed:request.options?.fixedCharms!==false}));
 if(!charms.length)throw new Error('没有可用护石候选');
 const results=[],resultIndices=new Map(),excluded=[],attempts=[],tiers=alternate?[24,64,Infinity]:[12,32,Infinity];
 let exhaustive=false,domainExhausted=false,seed,solveCount=0,confirmed=0,bound,scorer,previousBest,hasDeferred=false;
 const armorsInFirstTier=sum(groups.map(g=>Math.min(g.length,tiers[0])));
 const elite=()=>rankElite(results,order);
 const accept=(verified,shared=false)=>{
  const key=resultIdentity(verified),old=resultIndices.get(key),prior=results[old];
  // An unresolved variant must never overwrite a certified incumbent.
  if(!prior||verified.verified&&!prior.verified||verified.verified===prior.verified&&compareResults(verified,prior,order)<0){
   verified.scores=Object.fromEntries(verified.pieces.map(a=>[a.id,equivalentScore(a,request.skills,data,weights)]));
   if(verified.verified&&!prior?.verified)confirmed++;
   if(old==null){resultIndices.set(key,results.length);results.push(verified);}else results[old]=verified;
   if(verified.verified&&(!seed||compareResults(verified,seed,order)<0))seed=verified;
   if(!shared)progress({phase:'result',result:verified,key,index:old??results.length-1,message:'已确认 '+confirmed+' 套方案，正在继续搜索…'});
  }else if(!verified.verified&&!shared)progress({phase:'result',result:verified,key});
  return verified;
 };
 const exchange=async()=>{
  if(!execution.exchange||!timed||!topLevel)return;
  const incoming=await execution.exchange();
  for(const candidate of incoming||[]){
   try{
    if(!candidate.armors.every(a=>eligible.some(x=>x.id===a.id))||!charms.some(c=>charmSignature(c)===charmSignature(candidate.charm)))continue;
    const r=validateResult(data,request,candidate);
    if(r.verified)accept(r,true);
   }catch{/* Stale or incompatible suggestions are never solver inputs. */}
  }
 };
 const record=(model,raw)=>{const result=reconstruct(model,raw,data,request),verified=request.options.defenseFallback&&!execution.transformModel&&!execution.onVerifiedResult?validateGenerated(data,request,result,deadline):validateResult(data,request,!timed&&!request.options?.defenseFallback&&execution.completeDefense!==false?completeCountDefense(data,request,result):result);execution.onVerifiedResult?.(verified);return accept(verified);};
 for(const initial of execution.initialResults||[])try{accept(validateResult(data,request,initial));}catch{}
 // Secure a legal incumbent before spending the budget on the ranking objective.
 if(timed&&execution.bootstrap!==false&&!seed&&Date.now()<deadline-80){
  const initialRequest={...request,options:{...request.options,searchMode:'count',limit:1,seconds:Math.min(12,(deadline-Date.now())/1000)}};
  const initial=await search(data,initialRequest,highs,p=>{if(p.phase==='result')accept(p.result);else progress({...p,message:p.message?'寻找初始配装 · '+p.message:p.message});},{...execution,bootstrap:false,completeDefense:false,subproblem:true,charms,deadline,exchange:null});
  attempts.push(...initial.attempts.map(a=>({...a,phase:'bootstrap'})));
  for(const r of initial.results)accept(r);
 }
 // Improve the known armor/charm combination in a small exact subproblem first.
 if(timed&&seed&&execution.refine!==false&&Date.now()<deadline-250){
  const focusedOptions={...request.options,searchMode:'time',seconds:Math.min(2,budget/1000*0.1,(deadline-Date.now())/1000*0.2),fixedArmors:Object.fromEntries(seed.pieces.map(p=>[p.part,request.options?.fixedArmors?.[p.part]||{id:p.id}]))};
  if(seed.charm.empty){focusedOptions.noCharm=true;delete focusedOptions.fixedCharm;}else{focusedOptions.noCharm=false;focusedOptions.fixedCharm=seed.charm;}
  const focused=await search(data,{...request,options:focusedOptions},highs,p=>{if(p.phase==='result')accept(validateResult(data,request,p.result));else progress({...p,message:p.message?'优化已知配装 · '+p.message:p.message});},{...execution,bootstrap:false,refine:false,subproblem:true,initialResults:[],firstOnly:true,deadline,exchange:null});
  attempts.push(...focused.attempts.map(a=>({...a,phase:'refine'})));
  for(const r of focused.results)accept(validateResult(data,request,r));
 }
 if(topLevel&&timed){
  bound=objectiveBound(data,request,groups,charms);
  progress({phase:'bound',bound});
 }
 const prepareRanking=()=>{
  if(!scorer){
   scorer=candidateScorer(data,request,eligible);
   for(const g of groups)for(const v of g)v.rank=scorer(v.a).total;
  }
  return scorer;
 };
 if(topLevel&&alternate&&!timed&&Date.now()<deadline-250){
  prepareRanking();
  for(const g of groups)g.sort((a,b)=>b.rank-a.rank||score(b)-score(a));
 }
 if(timed&&topLevel&&execution.neighborhood&&Date.now()<deadline-250){
  await exchange();
  if(seed&&(eligible.length>5||charms.length>1)){
   await searchNeighborhoods({data,request,highs,execution,groups,charms,score:prepareRanking(),order,deadline,progress,accept,exchange,elite,attempts});
  }
 }
 for(let stage=0;stage<tiers.length&&Date.now()<deadline-40;stage++){
  if(timed&&topLevel)await exchange();
  const improved=!!(seed&&previousBest&&compareResults(seed,previousBest,order)<0);
  previousBest=seed;
  if(topLevel&&eligible.length>200&&deadline-Date.now()<(stage===2?500:120))break;
  if(stage===1&&topLevel&&eligible.length>armorsInFirstTier){
   prepareRanking();
   // Only reorder the unvisited tail. The next domain must contain the old one.
   for(const g of groups)g.splice(tiers[0],g.length,...g.slice(tiers[0]).sort((a,b)=>b.rank-a.rank||score(b)-score(a)));
  }
  const armors=groups.flatMap(g=>g.slice(0,tiers[stage]).map(v=>v.a));
  if(stage>0&&armors.length===groups.flatMap(g=>g.slice(0,tiers[stage-1])).length)continue;
  const full=armors.length===eligible.length,stageEnd=stageDeadline(deadline,stage,full,timed,improved);
  if(stageEnd-Date.now()<50)continue;
  progress({phase:'model',stage:stage+1,armors:armors.length,charms:charms.length,message:'按'+(alternate?'防御与技能互补':'等效')+'优先搜索 '+armors.length+' 件防具 · '+charms.length+' 枚护石候选'});
  const model=buildModel(data,request,armors,charms,timed?[]:excluded);
  execution.transformModel?.(model,request);
  if(Date.now()>=stageEnd-35)continue;
  const solver=typeof highs.createModel==='function'?persistentSolver(highs,model,data,seed):null;
  try{while(Date.now()<stageEnd&&(timed||confirmed<limit)){
   const remaining=(stageEnd-Date.now())/1000;if(remaining<0.05)break;
   const seconds=timed||full?remaining:Math.min(remaining,Math.max(.25,remaining*(stage===0 ? .34:.53)));
   progress({phase:'solve',stage:stage+1,message:`正在求解第 ${results.length+1} 套方案…`,variables:model.lp.vars.length});
   const options={output_flag:false,time_limit:seconds,mip_rel_gap:timed?0:0.02,mip_abs_gap:timed?0:0.0001,random_seed:(execution.seed||0)+solveCount++};
   if(solver)options.mip_max_improving_sols=timed?2147483647:1;
   let lastCallback=0;
   const until=Math.min(stageEnd,Date.now()+seconds*1000);
   const raw=solver?solver.solve(options,timed?candidate=>{if(Date.now()-lastCallback<200)return;try{record(model,candidate);lastCallback=Date.now();}catch{}}:null,until):highs.solve(model.lp.text(),options);
   if(raw.Status==='NoTime')break;
   const attempt={stage:stage+1,armors:armors.length,status:raw.Status,variables:model.lp.vars.length};attempts.push(attempt);
   try{
    if(raw.Status==='Infeasible')throw new Error('当前候选范围已枚举完毕');
    const verified=record(model,raw);
    // A timed-out incumbent is kept for improvement, not declared the best of its armor combination.
    if(execution.firstOnly||timed&&raw.Status!=='Optimal')break;
    if(!verified.verified){
     hasDeferred=true;
     const uncertain=verified.pieces.find(p=>!p.ownedMetrics&&p.reachability?.status==='unknown'&&p.reachability.reason!=='table'&&!request.options?.fixedArmors?.[p.part]?.atoms);
     if(uncertain&&excludeFreePattern(model,uncertain.id,raw,true,true))continue;
    }
    const ids=verified.armors.map(a=>a.id);
    // Keep distinct charms available at full scope. A temporary armor-only
    // cut diversifies the second count worker's reduced domain.
    const exact=charms.length>1&&!execution.transformModel?{armors:ids,charm:charmSignature(verified.charm)}:ids;
    excluded.push(exact);
    addExclusion(model,!timed&&alternate&&!full?ids:exact);
    if(timed&&!full)break;
   }catch(e){
    attempt.validation=e.message;if(e.code==='POST_FALLBACK_INVALID'&&excludeFreePattern(model,e.armorId,raw))continue;if(['RESISTANCE_CANCELLED','AUGMENT_UNREACHABLE'].includes(e.code)&&excludeFreePattern(model,e.armorId,raw,true))continue;if(e.code==='DEFENSE_CANCELLED'&&excludeDefenseCancellation(model,e.armorId,e.defensePhase==='before-fallback'))continue;
    if(raw.Status==='Infeasible'&&full&&!hasDeferred){exhaustive=results.length===0;domainExhausted=true;}break;
   }
  }}finally{solver?.dispose();}
  if((!timed&&confirmed>=limit)||domainExhausted)break;
 }
 results.sort((a,b)=>Number(b.verified)-Number(a.verified)||compareResults(a,b,order));
 return {status:confirmed?'feasible':'unknown',results,bound,confirmed,elapsedMs:Date.now()-started,attempts,eligible:eligible.length,charms:charms.length,fullModelInfeasible:exhaustive,domainExhausted,completeDomain:false,searchMode:timed?'time':'count',profile:alternate?'alternate':'balanced',
  note:'双Worker互补候选搜索；限时模式持续优化所选指标，超时不排除未证明最优的组合。所有结果独立校验。时限内不保证全局最优。风雷合一额外加成未计入。'};
}

const api={equivalentArmors,armorPanel,sameArmorPanel,validateGenerated,armorFrontier,metric,potential,objectiveBound,candidateScorer,rankElite,stageDeadline,AUGMENT_MODES,modeAllowed,resistanceScore,isResistanceOrder,persistentSolver,excludeDefenseCancellation,HUNTER_DEFENSE,equipmentStats,balanceResistances,modelSeed,fallbackSummary,orderedAtoms,fallbackEffects,finishFreeArmor,excludeFreePattern,completeCountDefense,canFailOrdinaryDraw,isDedicatedFallback,isOrdinaryAtom,validateArmorSelection,PARTS,PART_NAMES,METHOD_NAMES,upgradeSlots,caps,ordinarySlotShapes,generateCharms,equivalentScore,buildModel,reconstruct,validateResult,validateCharm,charmSlots,sameCharmSlots,validateRequest,packDecorations,fallbackEffect,splitFallback,applySearchObjective,resultIdentity,validateRestrictions,evaluateArmor,atomSignature,charmSignature,compareResults,unusedSlotScore,search};
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.ForgeEngine=api;
})(globalThis);
