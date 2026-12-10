(function(root){'use strict';
const E=root.ForgeEngine||(typeof require==='function'?require('./engine.js'):null),H=root.ForgeHandcraft||(typeof require==='function'?require('./handcraft.js'):null);
const profiles=['individual','donor','shape'];
// Sufficient-capability master: one column per already priced armor, charm or
// decoration. Armor-local augmentation constraints have already been checked;
// their fixed slot selector is identical to the armor selection variable.
function create(data,ctx,highs){
 const request=ctx.request,skillRows=new Map(request.skills.map((s,i)=>[s.id,10+i])),baseRows=10+request.skills.length,infinity=highs.infinity,columns=[],byId=new Map(),models=new Map(),compiled=new WeakMap(),bases=new Map(data.armors.map(a=>[a.id,a]));
 const q={...ctx.query,options:{...ctx.query.options,augment:false,deleteSkills:false,defenseFallback:false,augmentLimits:{},fixedArmors:{}}};
 const lower=Float64Array.from([...E.PARTS.map(()=>1),1,0,0,0,0,...request.skills.map(s=>s.level)]),upper=Float64Array.from([...E.PARTS.map(()=>1),1,...Array(4+request.skills.length).fill(infinity)]),weapon=data.weapons.find(w=>w.id===q.weaponId);
 E.caps(weapon.slots).forEach((n,i)=>lower[6+i]=-n);
 const stats={builds:0,solves:0,reuses:0,appendedColumns:0,compiledCandidates:0,seeded:0,disposed:0};let pool=[],poolData=null,closed=false;
 function coefficients(skills,slots){const terms=[];for(const s of skills){const row=skillRows.get(s.skill_id);if(row!=null&&s.level)terms.push([row,s.level]);}E.caps(slots).forEach((v,i)=>{if(v)terms.push([6+i,v]);});return terms;}
 for(const c of ctx.charms)columns.push({kind:'charm',item:c,ub:1,terms:[[5,1],...coefficients(c.skills,c.slots)],cost:{individual:0,donor:0,shape:0}});
 for(const d of ctx.decorations){if(!d.skills.some(s=>skillRows.has(s.skill_id)))continue;const ub=d.ownedCount===undefined?21:Math.min(21,d.ownedCount);if(ub<=0)continue;columns.push({kind:'deco',item:d,ub,terms:[...coefficients(d.skills,[]) ,...Array.from({length:d.slot},(_,i)=>[6+i,-1])],cost:{individual:0,donor:0,shape:0}});}
 const staticCount=columns.length;
 function compile(p,prices){if(compiled.has(p))return compiled.get(p);const levels=Object.fromEntries(p.skills.map(s=>[s.skill_id,s.level])),g=p.guide;let shape=0;if(g.expectedRolls>0){const v=H.capabilityPressure(data,bases.get(g.baseId),levels,p.slots,request);shape=2*v.positiveLevels+v.slotRecords+.1*v.pressure+.1*v.repeated;}
  const c={kind:'armor',item:p,ub:1,terms:[[E.PARTS.indexOf(p.part),1],...coefficients(p.skills,p.slots)],cost:{individual:H.capabilityCost(g),donor:g.expectedRolls>0?(prices.get(p.id)??30):0,shape}};compiled.set(p,c);stats.compiledCandidates++;return c;
 }
 function matrix(from,count,numRows){const starts=[0],indices=[],values=[];for(const c of columns.slice(from,from+count)){for(const [i,v]of c.terms){indices.push(i);values.push(v);}starts.push(values.length);}return {format:'csc',numRows,numCols:count,starts:new Int32Array(starts),indices:new Int32Array(indices),values:new Float64Array(values)};}
 function sync(patterns,prices){if(closed)throw Error('候选模型已关闭');const append=pool.length<=patterns.length&&pool.every((p,i)=>p===patterns[i]);if(!append){for(const entry of models.values()){entry.native.dispose();stats.disposed++;}models.clear();columns.length=staticCount;byId.clear();pool=[];}
  const from=columns.length;for(const p of patterns.slice(pool.length)){byId.set(p.id,columns.length);columns.push(compile(p,prices));}pool=patterns.slice();poolData={...data,armors:pool,decorations:ctx.decorations};
  if(columns.length>from)for(const [profile,entry]of models){const count=columns.length-from;entry.native.addCols({cost:Float64Array.from(columns.slice(from),c=>c.cost[profile]),lower:new Float64Array(count),upper:Float64Array.from(columns.slice(from),c=>c.ub),matrix:matrix(from,count,baseRows+entry.exclusions.length)});entry.native.changeColsIntegrality({kind:'range',from,to:columns.length-1},new Int32Array(count).fill(1));stats.appendedColumns+=count;}
 }
 function model(profile){if(models.has(profile)){stats.reuses++;return models.get(profile);}const native=highs.createModel({numCols:columns.length,numRows:baseRows,sense:1,colCost:Float64Array.from(columns,c=>c.cost[profile]),colLower:new Float64Array(columns.length),colUpper:Float64Array.from(columns,c=>c.ub),rowLower:lower,rowUpper:upper,integrality:new Int32Array(columns.length).fill(1),matrix:matrix(0,columns.length,baseRows)}),entry={native,exclusions:[]};models.set(profile,entry);stats.builds++;return entry;}
 function feasible(vector,pins,excluded){
  if(vector.length!==columns.length||pins.some(i=>Math.round(vector[i])!==1)||excluded.some(ids=>ids.reduce((n,id)=>n+Math.round(vector[byId.get(id)]||0),0)>4))return false;
  const sums=new Float64Array(baseRows);for(let i=0;i<vector.length;i++){const raw=vector[i],v=Math.round(raw);if(!Number.isFinite(raw)||Math.abs(raw-v)>1e-4||v<0||v>columns[i].ub)return false;if(v)for(const [r,c]of columns[i].terms)sums[r]+=v*c;}return !sums.some((v,i)=>v<lower[i]-1e-6||v>upper[i]+1e-6);
 }
 function seedVector(seed,pins,excluded){if(!seed?.pieces)return null;const vector=new Float64Array(columns.length);for(const p of seed.pieces){const i=byId.get(p.id);if(i==null)return null;vector[i]=1;}const charm=columns.findIndex(c=>c.kind==='charm'&&E.charmSignature(c.item)===E.charmSignature(seed.charm));if(charm<0)return null;vector[charm]=1;
  for(const d of seed.decorations){const i=columns.findIndex(c=>c.kind==='deco'&&c.item.id===d.id);if(i<0)return null;vector[i]=d.count;}
  return feasible(vector,pins,excluded)?vector:null;
 }
 function solve({pins=[],profile='donor',excluded=[],seed=null,seconds=.5}){if(!profiles.includes(profile))throw Error('候选目标无效');if(!poolData||E.PARTS.some(part=>!pool.some(p=>p.part===part)))return null;
  const pinColumns=pins.map(p=>byId.get(p.id));if(pinColumns.some(i=>i==null)||new Set(pins.map(p=>p.part)).size!==pins.length)return null;const entry=model(profile),native=entry.native;stats.solves++;
  try{
   for(const i of pinColumns)native.changeColBounds(i,1,1);
   for(let i=0;i<excluded.length;i++){const terms=excluded[i].map(id=>byId.get(id)).filter(v=>v!=null);let row=entry.exclusions[i];if(!row){row={index:baseRows+entry.exclusions.length,terms:[]};entry.exclusions.push(row);native.addRows({lower:Float64Array.of(-infinity),upper:Float64Array.of(infinity),matrix:{format:'csr',numRows:1,numCols:columns.length,starts:Int32Array.of(0,0),indices:new Int32Array(),values:new Float64Array()}});}for(const j of row.terms)native.changeCoefficient(row.index,j,0);for(const j of terms)native.changeCoefficient(row.index,j,1);row.terms=terms;native.changeRowBounds(row.index,-infinity,4);}
   const vector=seedVector(seed,pinColumns,excluded);if(vector){native.setSolution({colValue:vector});stats.seeded++;}native.zeroAllClocks();native.options.set({output_flag:false,time_limit:Math.max(.05,seconds),mip_rel_gap:.02,mip_abs_gap:0,mip_max_improving_sols:profile==='individual'?2147483647:1});native.run();const status=native.getModelStatus();if(status===highs.constants.modelStatus.infeasible)return null;const values=native.getSolution().colValue;
   if(!feasible(values,pinColumns,excluded))return null;const selected=columns.map((c,i)=>({c,n:Math.round(values[i]||0)})).filter(v=>v.n>0),armor=selected.filter(v=>v.c.kind==='armor'),charm=selected.find(v=>v.c.kind==='charm');if(armor.length!==5||!charm)return null;
   const result=E.validateResult(poolData,q,{weaponId:q.weaponId,armors:armor.map(v=>({id:v.c.item.id,atoms:[]})),charm:charm.c.item,decorations:selected.filter(v=>v.c.kind==='deco').map(v=>({id:v.c.item.id,count:v.n}))});return {result,data:poolData,request:q,status:status===highs.constants.modelStatus.optimal?'Optimal':'Stopped',individualCost:armor.reduce((n,v)=>n+v.c.cost.individual,0)};
  }finally{for(const i of pinColumns)native.changeColBounds(i,0,1);for(const row of entry.exclusions)native.changeRowBounds(row.index,-infinity,infinity);}
 }
 function dispose(){if(closed)return;closed=true;for(const e of models.values()){e.native.dispose();stats.disposed++;}models.clear();}
 return {sync,solve,dispose,stats};
}
const api={create};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.ForgeHandcraftMaster=api;
})(globalThis);
