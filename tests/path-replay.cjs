'use strict';
const S=require('../dist/augment-sim');
const identity=rows=>rows.map(e=>[e.atomId,e.value,e.skillId,e.valueIndex].join('/')).sort().join('|');
function replay(c,proof,atoms){
 let pos=0,repeat=0;
 const r=S.roll(c,null,{draw(ctx,state){
  const step=state.step,p=proof.path[pos];
  if(!p)throw Error('short proof');
  if(++repeat===(p.repeat||1)){pos++;repeat=0;}
  const forced=state.records.length===6;
  const third=c.mode==='skills'&&step===2;
  const row=c.byId.get(p.atomId);
  if(!row&&p.reject==='empty'&&step===1&&!c.ordinary.get(20).length)return {reason:'empty'};
  if(!row||!row.values.some(v=>v.value===p.value&&v.value_index===p.valueIndex&&v.weight>0)||p.cost!==row.cost||row.category!==p.category)throw Error('row');
  if(p.category===20&&(p.value<0?!c.native.has(p.skillId):!c.buckets.get(p.cost).some(s=>s.id===p.skillId)))throw Error('bucket');
  const ordinary=c.ordinary.get(p.category)?.includes(row);
  const supported=forced?c.closing.find(x=>x.cost<=c.armor.budget-state.cost)===row:
   step<2&&c.mode==='normal'?ordinary&&p.category===[13,20][step]:
   step===0&&c.mode==='stable'?ordinary&&p.category===13:
   step<3&&['skills','slots'].includes(c.mode)?step===0?p.atomId===149:
    step===1?(c.mode==='slots'?p.atomId===61:p.category===15):
    third?ordinary&&p.category===20&&[9,12,15].includes(p.cost):ordinary&&p.category===19&&p.value<=2:
   ordinary&&c.categories[[13,14,19,20].indexOf(p.category)]>0;
  if(!supported||forced!==!!p.fallback)throw Error('unsupported draw '+step);
  return {effect:p,closing:forced,third};
 }});
 if(pos!==proof.path.length||repeat||r.restarts||r.termination!==proof.termination||identity(atoms)!==identity(r.atoms))throw Error('different replay');
}
module.exports={replay};
