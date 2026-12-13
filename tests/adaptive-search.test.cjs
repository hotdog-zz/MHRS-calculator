'use strict';
const {test,before}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const E=require('../dist/engine'),D=require('../dist/data.json'),S=require('../dist/augment-sim'),P=require('../dist/search-pool');
let highs;
before(async()=>{highs=await require('../dist/vendor/highs.js')({locateFile:f=>path.resolve(__dirname,'../dist/vendor',f)})});
const empty={id:'none',empty:true,skills:[],slots:[]};
function fixture(count=1){
 const armor=(part,i)=>({id:part+i,part,name:part+i,rank:'Master',sex:'Both',defense:100+i,skills:[{skill_id:0,level:1}],slots:[],pool:0,budget:0,resistances:{}});
 const data={skills:[{id:0,max:7,name:'目标',cost:3}],weapons:[{id:'w',defense:0,slots:[]}],decorations:[],armors:E.PARTS.flatMap(p=>Array.from({length:count},(_,i)=>armor(p,i))),fixedCharms:[],atoms:[]};
 const q={weaponId:'w',skills:[{id:0,level:1}],options:{noCharm:true,searchMode:'count',limit:1,seconds:3,resultSort:'defense'}};
 const row=(i=0)=>({weaponId:'w',charm:empty,decorations:[],armors:E.PARTS.map(p=>({id:p+i,atoms:[]}))});
 return {data,q,row};
}
test('三孔联合估值不会把同一技能缺口奖励三次，原生填满后不再给孔估分',()=>{
 const {data,q}=fixture();
 data.decorations=[{slot:2,skills:[{skill_id:0,level:1}]}];
 const f=E.candidateScorer(data,q,data.armors),a={...data.armors[0],skills:[],slots:[4]};
 assert(f(a).slot>0);assert.equal(f(a).slot,f({...a,slots:[4,3,2]}).slot);
 assert.equal(f({...data.armors[0],slots:[4,4,4]}).slot,0);
});
test('预算前沿按费用严格递增，单件放宽上界覆盖四种模式实际抽取',()=>{
 const q={options:{deleteSkills:true,augment:true,defenseFallback:true}};
 for(const a of D.armors.filter(a=>a.pool).filter((_,i)=>i%17===0)){
  for(const order of ['defense','skillsDesc','skillCostDesc','unusedSlotsDesc','resistanceSumAsc','resistanceSumDesc']){
   const f=E.armorFrontier(D,a.pool,order);
   for(const front of f.levels)for(let i=1;i<front.length;i++)assert(front[i][0]>front[i-1][0]&&front[i][1]>front[i-1][1]);
   const limit=E.potential(D,q,a,order);
   for(const mode of a.pool===13?['normal','stable']:Object.keys(S.MODES)){
    const ctx=S.createContext(D,a.id,mode),rng=S.createRng(753,a.budget,mode);
    for(let i=0;i<5;i++){
     const r=S.roll(ctx,rng);
     const value=order==='defense'?r.defense:order==='skillsDesc'?r.skillAdds:order==='skillCostDesc'?r.skillCost:order==='unusedSlotsDesc'?r.slots.reduce((a,b)=>a+b,0):E.resistanceScore(r);
     assert(order.endsWith('Asc')?value>=limit:value<=limit,[a.id,order,value,limit].join('/'));
    }
   }
  }
 }
});
test('数量模式同一套防具能保留不同护石，去重与排除粒度一致',async()=>{
 const {data,q}=fixture();
 data.fixedCharms=[1,2].map(n=>({id:'c'+n,skills:[{skill_id:0,level:n}],slots:[],fixed:true}));
 q.options.noCharm=false;q.options.limit=3;
 const out=await E.search(data,q,highs,()=>{},{charms:data.fixedCharms});
 assert.equal(out.confirmed,2);assert.equal(new Set(out.results.map(E.resultIdentity)).size,2);assert(out.domainExhausted);
});
test('限时局部搜索遵守固定防具和固定炼化，按实际剩余时间切换邻域',async()=>{
 const {data,q}=fixture(4),log=[];
 q.options.searchMode='time';q.options.seconds=2;q.options.fixedArmors={head:{id:'head0',atoms:[]},chest:{id:'chest1'}};
 const out=await E.search(data,q,highs,p=>{if(p.neighborhood)log.push(p.neighborhood)},{profile:'alternate',neighborhood:true,exchange:async()=>[]});
 assert(out.results.length);assert(out.results.every(r=>r.pieces.some(p=>p.id==='head0'&&!p.records)&&r.pieces.some(p=>p.id==='chest1')));
 assert(log.length&&log.every(parts=>!parts.includes('head')&&!parts.includes('chest')));
 for(const n of [1,2,3])assert(log.some(p=>p.length===n));
 assert(out.bound.value>=out.results[0].defense);
 const end=Date.now()+5000;
 assert(E.stageDeadline(end,0,false,true,true)>E.stageDeadline(end,0,false,true,false));
 assert.equal(E.stageDeadline(end,2,true,true),end);
});
test('精英池排除待确认解并优先保留不同防具，工作线程接收经过复核的组合',async()=>{
 const {data,q,row}=fixture(3);q.options.searchMode='time';
 const list=[0,1,2].map(i=>E.validateResult(data,q,row(i)));
 const selected=E.rankElite([...list,{...list[0],verified:false,defense:999},{...list[2],charm:{id:'x',fixed:true}}],'defense',3);
 assert.deepEqual(selected.map(x=>x.defense),[511,506,501]);
 const sent=[];
 const out=await P.search({data,request:q,createWorker:i=>{
  const w={terminate(){},postMessage(m){
   if(m.phase==='elite'){sent.push(m.rows);return}
   queueMicrotask(()=>w.onmessage({data:{phase:'loading',exchange:true}}));
   setImmediate(()=>{
    w.onmessage({data:{phase:'bound',bound:{value:511,minimize:false,order:'defense'}}});
    w.onmessage({data:{phase:'result',result:row(i)}});
    w.onmessage({data:{phase:'done',response:{results:[]}}});
   });
  }};return w;
 }});
 assert(sent.length);assert.equal(out.interval.gap,5);assert.equal(out.interval.best,506);
});
function pendingCase(){
 const {data,q,row}=fixture(3);q.options.defenseFallback=true;
 const armor=data.armors[0];Object.assign(armor,{pool:1,budget:1});
 data.atoms=[{pool:1,id:69,category:13,cost:1,standardWeight:1,values:[{value:1,value_index:0,weight:100}]}];
 const uncertain=row();uncertain.armors[0].atoms=[{atomId:69,value:1,count:1}];
 assert.equal(E.validateResult(data,q,uncertain).verified,false);
 return {data,q,row,uncertain};
}
test('待确认不占名额，拒绝时撤下，继续收集到合法方案再停止',async()=>{
 const {data,q,row,uncertain}=pendingCase(),events=[];
 const out=await P.search({data,request:q,workerCount:1,onProgress:p=>events.push(p.phase),reviewer:{create:()=>({stop(){}}),reviewResult:async()=>null},createWorker:()=>{
  const w={terminate(){},postMessage(){queueMicrotask(()=>w.onmessage({data:{phase:'result',result:uncertain}}));setImmediate(()=>w.onmessage({data:{phase:'result',result:row(1)}}))}};return w;
 }});
 assert.deepEqual(events,['result','withdraw','result']);assert.equal(out.reason,'limit');assert.equal(out.removed,1);assert.equal(out.confirmed,1);assert(out.results[0].verified);
});
test('求解结束等待正在复核的记录，复核通过后占名额，中断时保留待确认',async()=>{
 for(const success of [true,false]){
  const {data,q,uncertain}=pendingCase();
  const out=await P.search({data,request:q,workerCount:1,reviewer:{create:()=>({stop(){}}),reviewResult:async(c,q,r)=>{if(!success)throw Error('interrupted');return {...r,verified:true}}},createWorker:()=>{
   const w={terminate(){},postMessage(){queueMicrotask(()=>w.onmessage({data:{phase:'done',response:{results:[uncertain]}}}))}};return w;
  }});
  assert.equal(out.confirmed,+success);assert.equal(out.results[0].verified,success);assert.equal(out.reason,success?'limit':'done');
 }
});
test('同一套已确认结果不会被更高分但路径待确认的结果覆盖',async()=>{
 const {data,q,row,uncertain}=pendingCase();q.options.limit=2;
 const out=await P.search({data,request:q,workerCount:1,reviewer:null,createWorker:()=>{
  const w={terminate(){},postMessage(){queueMicrotask(()=>w.onmessage({data:{phase:'done',response:{results:[row(),uncertain]}}}))}};return w;
 }});
 assert.equal(out.results.length,1);assert(out.results[0].verified);assert.equal(out.results[0].defense,501);
});
