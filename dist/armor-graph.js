/* Independent forward enumeration of retained records. Run in a worker only. */
(function(root){
'use strict';
function enumerate(data,a,atoms,mode,{maxStates=3000000,maxMs=30000}={}){
 const deadline=Date.now()+maxMs,stable=mode==='stable',pool=stable&&a.pool<=6?a.pool+6:a.pool;
 const raw=data.atoms.filter(r=>r.pool===pool),budget=a.budget,space=12-a.slots.reduce((a,b)=>a+b,0);
 const native=new Map(a.skills.map(s=>[s.skill_id,s.level])),skills=new Map(data.skills.map(s=>[s.id,s]));
 const draws=[null],normal=[],closing=[],special=[],deletion=[],loss=[],high=[],defense=[],slots=[],skillDraws=[];
 let count=0;
 const unknown=reason=>({tier:3,status:'unknown',reason,mode,visited:count});
 const weights=data.augmentationLottery?.find(t=>t.table_no===pool)?.lot_num;
 if(!weights||weights.slice(0,3).some(x=>!(x>0))||pool!==13&&!(weights[3]>0)||!raw.length||raw.some(r=>r.standardWeight==null))return unknown('table');
 for(const r of raw){
  const ids=r.category!==20?[null]:r.cost<0?[...native.keys()]:data.skills.filter(s=>s.cost===r.cost).map(s=>s.id);
  for(const v of r.values)if(v.weight>0)for(const sid of ids){
   const cat=r.category,x=draws.length;
   const e={atomId:r.id,value:v.value,valueIndex:v.value_index,count:1,cost:r.cost,category:cat};
   if(cat===20)e.skillId=sid;
   if(cat===13)e.attribute='defense';
   if(cat===14||cat===15)e.attribute=['fire','water','thunder','ice','dragon'][Math.floor((r.id-89)/10)];
   draws.push(e);
   if(cat===15){special.push(x);continue}
   if(r.id===61){loss.push(x);continue}
   if(cat===13&&r.cost>0)closing.push(x);
   if(!r.standardWeight||stable&&(cat===20||r.cost<=0))continue;
   normal.push(x);
   if(cat===13)defense.push(x);
   if(cat===19&&v.value<=2)slots.push(x);
   if(cat===20){skillDraws.push(x);if(r.cost<0)deletion.push(x);else if(r.cost>=9)high.push(x)}
  }
 }
 if(draws.length>=255||!defense.length||!closing.length||defense.some(x=>draws[x].cost>budget)||
   (mode==='slots'||mode==='skills')&&(!deletion.length||space<2||budget<10||!high.length||!loss.length||!special.length))return unknown('table');
 const target=[],wanted=new Uint8Array(256);
 let marked=0;
 for(const t of atoms){
  const x=draws.findIndex(e=>e&&e.atomId===t.atomId&&e.value===t.value&&e.skillId===t.skillId&&(t.valueIndex==null||e.valueIndex===t.valueIndex));
  if(x<=0)return unknown('table');
  for(let i=0;i<t.count;i++){target.push(x);wanted[x]++}
  if(t.fallback)marked=x;
 }
 target.sort((a,b)=>a-b);
 // Non-native additions, slots and the special resistance never disappear.
 // Omitted draws still participate in the failure check.
 const permanent=draws.map(e=>e&&(e.category===19||e.category===15||e.category===20&&!native.has(e.skillId)));
 const ordinary=normal.filter(x=>!permanent[x]||wanted[x]);
 const closers=[];
 closing.sort((x,y)=>draws[y].cost-draws[x].cost);
 for(let left=1;left<=budget+60;left++){
  const first=closing.find(x=>draws[x].cost<=left);
  if(!first)return unknown('table');
  closers[left]=closing.filter(x=>draws[x].atomId===draws[first].atomId);
 }
 // Store five byte-sized sorted tokens plus the stage in an exact integer.
 // Six records either finish immediately or trigger a mandatory transition.
 const base=2**40,block=32768,blocks=[],bag=new Uint8Array(7),next=new Uint8Array(7);
 let table=new Uint32Array(65536),result,head=0;
 function bucket(key){
  let h=(Math.imul(key|0,0x9e3779b1)^Math.imul(Math.floor(key/4294967296),0x85ebca6b))>>>0;
  h=Math.imul(h^(h>>>16),0x7feb352d);h^=h>>>15;
  let k=h&(table.length-1);
  while(table[k]){
   const j=table[k]-1;
   if(blocks[j>>>15].keys[j&32767]===key)break;
   k=(k+1)&(table.length-1);
  }
  return k;
 }
 function queue(n,stage,parent,x,close=0){
  let key=0;
  for(let j=0;j<n;j++)key=key*256+next[j];
  key+=base*stage;
  if(count*10>=table.length*7){
   table=new Uint32Array(table.length*2);
   for(let j=0;j<count;j++)table[bucket(blocks[j>>>15].keys[j&32767])]=j+1;
  }
  const slot=bucket(key);
  if(table[slot])return;
  if(count>=maxStates){result=unknown('states');return}
  const i=count&32767;
  if(!i)blocks.push({keys:new Float64Array(block),prev:new Int32Array(block),draw:new Int16Array(block),close:new Uint8Array(block)});
  const b=blocks[count>>>15];
  b.keys[i]=key;b.prev[i]=parent;b.draw[i]=x;b.close[i]=close;table[slot]=++count;
 }
 function matches(list,n){
  if(n!==target.length)return false;
  for(let j=0;j<n;j++)if(list[j]!==target[j])return false;
  return true;
 }
 function win(x,close,termination,fail){
  const path=[];
  if(fail)path.push(fail);
  function append(t,f){
   if(f)path.push({...draws[f],fallback:true});
   if(t)path.push(t===-255?{reject:'empty'}:t<0?{...draws[-t],reject:draws[-t].cost+draws[blocks[here>>>15].draw[here&32767]].cost>budget?'budget':'skill'}:draws[t]);
  }
  let here=head;
  append(x,close);
  while(here>0){
   const b=blocks[here>>>15],i=here&32767;here=b.prev[i];append(b.draw[i],b.close[i]);
  }
  result={tier:3,status:'reachable',mode,visited:count,termination,path:path.reverse()};
 }
 let n,cost,stage;
 function reject(x,third=false){
  const e=draws[x];
  if(cost+e.cost>budget)return 'budget';
  if(e.category===19&&e.value>space)return 'slot';
  if(e.category!==20)return '';
  let lv=native.get(e.skillId)||0,used=native.size;
  for(let j=0;j<n;j++){
   const t=draws[bag[j]];
   if(t.category!==20)continue;
   if(t.skillId===e.skillId){if(third&&t.value<0)return 'skill';lv+=t.value}
   if(!native.has(t.skillId)&&t.value>0)used++;
  }
  if(e.value<0?lv<=0:lv>=skills.get(e.skillId).max||(!lv&&!native.has(e.skillId)&&used>=5))return 'skill';
  return '';
 }
 function edge(x,to){
  const e=draws[x],cat=e.category;
  let total=e.value,opposite=-1,copies=0;
  for(let j=0;j<n;j++){
   const t=draws[bag[j]];
   if(bag[j]===x)copies++;
   if(cat!==t.category)continue;
   if(cat===20&&t.skillId===e.skillId&&t.value===-e.value)opposite=j;
   if(cat===13||cat===14&&e.attribute===t.attribute)total+=t.value;
  }
  if(permanent[x]&&copies>=wanted[x])return;
  let size=0,price=cost;
  if(opposite>=0||!total&&(cat===13||cat===14)){
   for(let j=0;j<n;j++){
    const t=draws[bag[j]];
    if(j===opposite||cat!==20&&t.category===cat&&t.attribute===e.attribute)price-=t.cost;
    else next[size++]=bag[j];
   }
  }else{
   size=n+1;price+=e.cost;let k=0;
   while(k<n&&bag[k]<x){next[k]=bag[k];k++}
   next[k]=x;
   for(;k<n;k++)next[k+1]=bag[k];
  }
  if(price>budget)return; // A restart only returns to the initial state.
  if(price===budget){
   if(!marked&&matches(next,size))win(x,0,'budget');
   return;
  }
  if(size<6){queue(size,to,head,x);return}
  let net=0;
  for(let j=0;j<6;j++)if(draws[next[j]].category===13)net+=draws[next[j]].value;
  for(const f of closers[budget-price]){
   const close=draws[f];
   if(net+close.value===0){
    // Every other value in this row either finishes at seven or clears
    // precisely the same defense group. Restore the six tokens afterwards.
    const save=next.slice(0,6);let kept=0,left=price;
    for(let j=0;j<6;j++){
     const t=draws[save[j]];
     if(t.category===13)left-=t.cost;else next[kept++]=save[j];
    }
    if(left===budget&&!marked&&matches(next,kept))win(x,f,'budget');
    if(left<budget)queue(kept,3,head,x,f);
    next.set(save);
   }else if(target.length===7&&(!marked||marked===f)&&wanted[f]){
    let k=0,skip=false;
    for(const t of target){if(!skip&&f===t){skip=true;continue}if(t!==next[k])break;k++}
    if(k===6&&skip)win(x,f,'records');
   }
   if(result)return;
  }
 }
 queue(0,0,-1,0);
 for(;head<count&&!result;head++){
  if(!(head&4095)&&Date.now()>=deadline)return unknown('time');
  const b=blocks[head>>>15],i=head&32767;
  let code=b.keys[i];stage=Math.floor(code/base);code-=stage*base;
  cost=0;n=0;
  for(let q=code;q;q=Math.floor(q/256))n++;
  for(let j=n-1;j>=0;j--){bag[j]=code%256;cost+=draws[bag[j]].cost;code=Math.floor(code/256)}
  if(stage===0){
   for(const x of (stable||mode==='normal'?defense:deletion)){edge(x,stable?3:1);if(result)break}
  }else if(stage===1&&mode==='normal'){
   next.set(bag);
   if(!skillDraws.length)queue(n,4,head,-255);
   for(const x of skillDraws){
    if(reject(x)){next.set(bag);queue(n,4,head,-x)}else edge(x,3);
    if(result)break;
   }
  }else if(stage===1){
   for(const x of mode==='skills'?special:loss){edge(x,2);if(result)break}
  }else if(stage===2&&mode==='slots'){
   for(const x of slots){edge(x,3);if(result)break}
  }else{
   const third=stage===2;
   if(!marked&&matches(bag,n)){
    for(const x of third?high:normal){
     const reason=reject(x,third);
     if(reason){win(0,0,'failures',{...draws[x],reject:reason,repeat:stage===4?49:50});break}
    }
    if(result)break;
   }
   for(const x of third?high:ordinary){
    if(!reject(x,third))edge(x,3);
    if(result)break;
   }
  }
 }
 return result||{tier:3,status:'unreachable',visited:count,mode};
}
const api={enumerate};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.ForgeArmorGraph=api;
})(globalThis);
