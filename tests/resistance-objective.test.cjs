'use strict';
const {test,before}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),E=require('../dist/engine.js'),C=require('../dist/config.js'),D=require('../dist/data.json');let highs;
const keys=['fire','water','thunder','ice','dragon'],none={id:'none',empty:true,skills:[],slots:[]};
before(async()=>{highs=await require('../dist/vendor/highs.js')({locateFile:f=>path.resolve(__dirname,'../dist/vendor',f)});});
function fixture(){return {skills:[{id:0,name:'目标',max:7,cost:3}],weapons:[{id:'weapon',slots:[],defense:0}],armors:E.PARTS.map((part,i)=>({id:part,name:part,part,rank:'Master',sex:'Both',defense:100,maxDefense:200,resistances:Object.fromEntries(keys.map(k=>[k,0])),skills:i===1?[{skill_id:0,level:1}]:[],slots:[],pool:0,budget:0})),atoms:[],decorations:[],fixedCharms:[]};}
function query(order='resistanceSumDesc'){return {weaponId:'weapon',skills:[{id:0,level:1}],options:{searchMode:'time',resultSort:order,noCharm:true,augment:false,defenseFallback:false,seconds:3,limit:1}};}
function solve(data,q=query(),edit=()=>{}){const model=E.buildModel(data,q,data.armors,[none]);edit(model);const raw=highs.solve(model.lp.text(),{output_flag:false,time_limit:3,mip_rel_gap:0,mip_abs_gap:0});assert.equal(raw.Status,'Optimal');const result=E.validateResult(data,q,E.reconstruct(model,raw,data,q));assert(E.modelSeed(data,model,result),'reconstructed resistance values and series flags must seed back');return {model,result,raw};}
function head(r){return r.pieces.find(p=>p.part==='head');}
function augmented(){const d=fixture();d.armors[0].pool=6;d.armors[0].budget=14;d.atoms=D.atoms.filter(a=>a.pool===6&&a.category===14);return d;}
test('sum uses signed final resistances once and shares ordering/display semantics',()=>{
 const a={resistances:{fire:-10,water:15,thunder:13,ice:-2,dragon:-22},seriesResistanceBonus:3,defense:500,records:2,armors:[]};assert.equal(E.resistanceScore(a),-6);assert.equal(E.resistanceScore({...a,resistanceTotal:9999}),-6);const b={...a,defense:100000,resistances:{fire:-7}};assert(E.compareResults(a,b,'resistanceSumDesc')<0);assert(E.compareResults(b,a,'resistanceSumAsc')<0);assert(E.compareResults(a,{...a,defense:501},'resistanceSumDesc')>0);assert(E.compareResults(a,{...a,records:3},'resistanceSumAsc')<0);
});
test('both order options round-trip through normalized configuration and appear in the planner',()=>{
 const html=fs.readFileSync(path.resolve(__dirname,'../dist/index.html'),'utf8');for(const order of ['resistanceSumDesc','resistanceSumAsc']){const d=fixture(),q=query(order);assert.equal(C.normalize(d,C.payload(d,q)).options.resultSort,order);assert(html.includes('value="'+order+'"'));}assert(html.includes('耐性总和从高到低'));assert(html.includes('耐性总和从低到高'));
});
test('set bonuses are exact in both directions for zero through five pieces, including series zero',()=>{
 for(const order of ['resistanceSumDesc','resistanceSumAsc'])for(let n=0;n<=5;n++){const d=fixture();d.armors.forEach((a,i)=>a.seriesId=i<n?0:10+i);const {result,model,raw}=solve(d,query(order)),bonus=Math.max(0,n-2);assert.equal(result.seriesResistanceBonus,bonus);assert.equal(result.resistanceTotal,5*bonus);for(const s of model.seriesResistanceSelectors){const expected=d.armors.filter(a=>a.seriesId===s.seriesId).length>=s.threshold?1:0;assert.equal(Math.round(raw.Columns[s.n].Primal),expected);}}
 const d=fixture();d.armors.forEach(a=>a.seriesId=undefined);assert.equal(solve(d).result.resistanceTotal,0);
});
test('one point of total resistance outranks any defense difference and set completion changes the preferred helmet',()=>{
 const d=fixture();d.armors.forEach((a,i)=>a.seriesId=i<3?0:20+i);d.armors.push({...d.armors[0],id:'native-higher',seriesId:99,defense:1000000,resistances:{fire:4}});
 assert.equal(head(solve(d).result).id,'head');assert.equal(solve(d).result.resistanceTotal,5);assert.equal(head(solve(d,query('resistanceSumAsc')).result).id,'native-higher');assert.equal(solve(d,query('resistanceSumAsc')).result.resistanceTotal,4);
});
test('negative totals sort and optimize numerically without absolute values',()=>{
 const d=fixture();d.armors[0].resistances.fire=-5;d.armors.push({...d.armors[0],id:'lower',defense:900,resistances:{fire:-10}});assert.equal(head(solve(d).result).id,'head');assert.equal(head(solve(d,query('resistanceSumAsc')).result).id,'lower');
});
test('the high objective can add positive resistance while the low objective selects the strongest legal losses',()=>{
 const d=augmented();for(const [order,expected]of [['resistanceSumDesc',14],['resistanceSumAsc',-21]]){const q=query(order);q.options.augment=true;const {result,model}=solve(d,q);assert.equal(result.resistanceTotal,expected);assert(model.pieces[0].numeric.some(n=>keys.includes(n.attribute)&&n.value>0));assert.equal(head(result).records,7);}
});
test('equal-cost minus-one and minus-two outcomes remain distinct and map back after attribute balancing',()=>{
 const d=augmented();d.atoms=d.atoms.filter(a=>a.cost===-2);for(const [order,expected]of [['resistanceSumDesc',-1],['resistanceSumAsc',-2]]){const q=query(order);q.options.augment=true;const {result}=solve(d,q,m=>m.lp.constraint(m.pieces[0].numeric.map(n=>[1,n.n]),'=',1));assert.equal(result.resistanceTotal,expected);assert.equal(head(result).atoms.reduce((n,a)=>n+a.value*a.count,0),expected);}
});
test('exact record count breaks a resistance and defense tie without introducing pointless cancelling records',()=>{
 const d=augmented(),q=query();q.options.augment=true;const {result}=solve(d,q,m=>m.lp.constraint(m.pieces[0].numeric.map(n=>[n.value,n.n]),'=',0));assert.equal(result.resistanceTotal,0);assert.equal(result.records,0);
});
test('fixed augmentation is unchanged while final set resistance is included',()=>{
 const d=augmented(),q=query();q.options.augment=true;const gain=d.atoms.find(a=>a.id===94),loss=d.atoms.find(a=>a.id===99);q.options.fixedArmors={head:{id:'head',atoms:[{atomId:gain.id,value:2,valueIndex:1,count:1},{atomId:loss.id,value:-1,valueIndex:0,count:1}]}};d.armors.forEach(a=>a.seriesId=0);const fixed=JSON.stringify(q.options.fixedArmors),r=solve(d,q).result;assert.equal(r.resistanceTotal,16);assert.equal(JSON.stringify(q.options.fixedArmors),fixed);assert.equal(head(r).atoms.length,2);
});
test('defense fallback remains a legal seventh record under both resistance targets',()=>{
 const d=augmented();d.armors[0].budget=20;d.atoms=D.atoms.filter(a=>a.pool===6&&[13,14].includes(a.category));for(const [order,expected]of [['resistanceSumDesc',12],['resistanceSumAsc',-18]]){const q=query(order);q.options.augment=true;q.options.defenseFallback=true;const r=solve(d,q).result;assert.equal(r.resistanceTotal,expected);assert.equal(head(r).records,7);assert(head(r).atoms.some(a=>a.fallback));}
});
test('persistent and LP search paths retain the same high/low set-aware optimum',async()=>{
 for(const order of ['resistanceSumDesc','resistanceSumAsc']){const d=fixture(),q=query(order);d.armors.forEach((a,i)=>a.seriesId=i<3?0:20+i);d.armors.push({...d.armors[0],id:'alternative',seriesId:99,resistances:{fire:4}});for(const solver of [highs,{solve:highs.solve.bind(highs)}]){const r=await E.search(d,q,solver);assert.equal(r.status,'feasible');assert.equal(r.results[0].resistanceTotal,order==='resistanceSumDesc'?5:4);}}
});
test('inventory search keeps exact equipment, augmentation and source references under both orders',async()=>{
 const I=require('../dist/inventory.js'),{fixture:stockFixture}=require('./inventory-fixture.cjs');for(const order of ['resistanceSumDesc','resistanceSumAsc']){const {raw,stock,q}=stockFixture(),before=JSON.stringify(raw);q.options.searchMode='time';q.options.resultSort=order;q.options.seconds=3;const response=await I.search(D,q,highs,()=>{},{},stock),r=response.results[0];assert(r);assert.equal(r.resistanceTotal,E.resistanceScore(r));assert.deepEqual(r.pieces.map(p=>p.atoms),stock.entries.filter(e=>e.kind==='armor').map(e=>e.armor.atoms));assert.equal(r.owned.inventoryId,stock.id);assert.equal(JSON.stringify(raw),before);}
});
test('an impossible grouped cancellation is excluded and search continues to a legal value class',async()=>{
 const d=augmented(),q=query();q.options.augment=true;q.options.searchMode='count';d.armors[0].budget=0;d.atoms=[{pool:6,id:89,category:14,cost:-2,values:[{value:-1,value_index:0,weight:100}]},{pool:6,id:94,category:14,cost:2,values:[{value:1,value_index:0,weight:50},{value:2,value_index:1,weight:50}]}];
 const out=await E.search(d,q,highs,()=>{},{transformModel:m=>{const p=m.pieces.find(p=>p.a.part==='head');m.lp.constraint(p.numeric.filter(n=>n.value>0).map(n=>[1,n.n]),'=',1);m.lp.constraint(p.numeric.filter(n=>n.value<0).map(n=>[1,n.n]),'=',1);m.lp.objective=p.numeric.filter(n=>n.value===2).map(n=>[1,n.n]);}});assert.equal(out.results.length,1);assert.equal(out.results[0].resistanceTotal,1);assert(out.attempts.some(a=>a.validation?.includes('耐性记录合计为0')));
});
test('both MILP directions match complete enumeration of random mixed-series armor choices',()=>{
 let state=172903;const random=n=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state%n;};
 for(let trial=0;trial<25;trial++){const d=fixture();d.armors=d.armors.flatMap(a=>Array.from({length:2},(_,i)=>({...a,id:a.part+':'+i,seriesId:random(4),defense:1+random(5000),resistances:Object.fromEntries(keys.map(k=>[k,random(15)-7]))})));const choices=E.PARTS.map(part=>d.armors.filter(a=>a.part===part)),scores=[];
  function enumerate(i,selected){if(i===5){const counts=new Map();for(const a of selected)counts.set(a.seriesId,(counts.get(a.seriesId)||0)+1);const bonus=Math.max(0,...counts.values())-2;scores.push({sum:selected.reduce((n,a)=>n+keys.reduce((m,k)=>m+a.resistances[k],0),0)+5*Math.max(0,bonus),defense:1+selected.reduce((n,a)=>n+a.defense,0)});return;}for(const a of choices[i])enumerate(i+1,[...selected,a]);}enumerate(0,[]);
  for(const order of ['resistanceSumDesc','resistanceSumAsc']){const expected=scores.slice().sort((a,b)=>(order==='resistanceSumDesc'?b.sum-a.sum:a.sum-b.sum)||b.defense-a.defense)[0],r=solve(d,query(order)).result;assert.equal(r.resistanceTotal,expected.sum,'sum trial '+trial);assert.equal(r.defense,expected.defense,'defense tie trial '+trial);}
 }
});
test('two-worker merging ranks duplicate armor combinations by resistance before defense',async()=>{
 const P=require('../dist/search-pool.js'),d=augmented(),q=query();q.options.augment=true;const make=(value,defense)=>E.validateResult(d,q,{weaponId:q.weaponId,armors:d.armors.map((a,i)=>({id:a.id,atoms:i?[]:[{atomId:value>0?94:89,value,valueIndex:0,count:1},...(defense?[{atomId:69,value:1,valueIndex:0,count:defense}]:[])]})),charm:none,decorations:[]});d.atoms.push({pool:6,id:69,category:13,cost:1,values:[{value:1,value_index:0,weight:100}]});
 const lower=make(-1,3),higher=make(1,0),created=[],out=await P.search({data:d,request:q,createWorker:index=>{const worker={terminate(){this.terminated=true;},postMessage(){queueMicrotask(()=>worker.onmessage({data:{phase:'done',response:{results:[index?higher:lower]}}}));}};created.push(worker);return worker;}});assert.equal(out.results.length,1);assert.equal(out.results[0].resistanceTotal,1);assert.equal(out.results[0].defense,501);assert(created.every(w=>w.terminated));
});
