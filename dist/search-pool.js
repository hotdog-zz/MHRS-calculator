/* One global solver, one adaptive searcher and a lazy, independent path reviewer. */
(function(root){
'use strict';
const E=root.ForgeEngine||(typeof require==='function'?require('./engine.js'):null),I=root.ForgeInventory||(typeof require==='function'?require('./inventory.js'):null);
function create({data,request,createWorker,onProgress=()=>{},workerCount=2,inventory,reviewer=root.ForgeArmorReview}){
 const stock=request.options?.ownedOnly?(inventory?.byKey?inventory:I.parse(data,inventory)):null;
 if(stock)I.validateQuery(data,stock,request);else E.validateRequest(data,request);
 const started=Date.now(),workers=[],results=new Map(),responses=[],errors=[],finished=new Set(),timed=request.options?.searchMode==='time';
 const order=request.options?.resultSort||'defense',limit=request.options?.limit||3,deadline=started+Math.max(1,Math.min(180,request.options?.seconds||45))*1000;
 const capable=new Set(),pending=new Map(),seen=new Set(),shown=new Map();
 let settled=false,initializing=true,remaining=0,timer,resolvePromise,client,checking=0,bound,elite=[],removed=0;
 const promise=new Promise(resolve=>{resolvePromise=resolve;});
 const compare=(a,b)=>E.compareResults(a,b,order);
 function display(key,index){
  let row=results.get(key);
  if(!row)for(const item of pending.get(key)?.values()||[])if(!row||compare(item,row)<0)row=item;
  if(shown.get(key)===row)return;
  if(row){shown.set(key,row);onProgress({phase:'result',key,result:row,workerIndex:index})}
  else{shown.delete(key);onProgress({phase:'withdraw',key,workerIndex:index})}
 }
 function sendElite(index){
  if(!timed||finished.has(index)||!capable.has(index)||!elite.length)return;
  try{workers[index].postMessage({phase:'elite',rows:elite.map(({weaponId,armors,charm,decorations,_freeArmors,owned})=>({weaponId,armors,charm,decorations,_freeArmors,owned}))})}
  catch{/* A stopped peer cannot affect the live search. */}
 }
 function confirm(row,key,index){
  const previous=results.get(key);
  if(previous&&compare(row,previous)>=0)return;
  results.set(key,row);display(key,index);
  if(timed){
   const next=E.rankElite([...elite.filter(r=>E.resultIdentity(r)!==key),row],order);
   if(next.some((v,i)=>elite[i]!==v)){
    elite=next;
    for(const i of capable)if(i!==index||!previous&&row.pieces.some(p=>p.reachability?.tier>1))sendElite(i);
   }
  }else if(results.size>=limit)finish('limit');
 }
 async function finish(reason){
  if(settled)return;settled=true;clearTimeout(timer);client?.stop();
  await Promise.allSettled(workers.filter(Boolean).map(w=>{try{return w.terminate();}catch{return undefined;}}));
  const sorted=[...results.values()].sort(compare);
  const waiting=[...shown.values()].filter(r=>!r.verified).sort(compare);
  const best=sorted[0],value=best&&E.metric(best,order);
  const interval=best&&bound&&(bound.minimize?value>=bound.value:value<=bound.value)?
    {...bound,best:value,gap:Math.abs(value-bound.value)}:undefined;
  const list=sorted.concat(waiting);
  resolvePromise({status:sorted.length?'feasible':'unknown',results:timed?list:list.slice(0,limit),confirmed:results.size,removed,interval,
   elapsedMs:Date.now()-started,workerCount:workers.filter(Boolean).length,errors,reason,domainExhausted:!checking&&!waiting.length&&responses.length===workers.length&&responses.every(r=>r.domainExhausted),attempts:responses.flatMap(r=>r.attempts||[])});
 }
 function drained(){
  if(!settled&&!initializing&&!remaining&&!checking)finish(responses.length?'done':'error');
 }
 function accept(result,index){
  if(settled)return;
  const row=stock?I.validateResult(data,stock,request,result):E.validateResult(data,request,result);
  const key=E.resultIdentity(row);
  if(row.verified){confirm(row,key,index);return}
  // Keep different rolls of the same identity separate until review resolves.
  const signature=JSON.stringify([key,row.armors,row.decorations]);
  if(seen.has(signature))return;seen.add(signature);
  if(!pending.has(key))pending.set(key,new Map());
  const variants=pending.get(key);variants.set(signature,row);display(key,index);
  if(!reviewer)return;
  checking++;
  Promise.resolve().then(()=>{
   if(settled)return row;
   client??=reviewer.create(data);
   return reviewer.reviewResult(client,request,row,(tier,mode,p)=>{
    if(!settled)onProgress({phase:'review',tier,mode,workerIndex:index,message:'复核'+p.name+' · 第 '+tier+' 级 · 已确认 '+results.size+' 套'});
   });
  }).then(v=>{
   if(settled)return;
   if(!v){variants.delete(signature);removed++}
   else if(v.verified){variants.delete(signature);confirm(v,key,index)}
   else variants.set(signature,v);
   if(!variants.size)pending.delete(key);
   if(!settled)display(key,index);
  }).catch(()=>{if(!settled&&!errors.includes('部分路径仍待复核'))errors.push('部分路径仍待复核')})
    .finally(()=>{checking--;drained()});
 }
 function complete(index,response,error){
  if(settled||finished.has(index))return;finished.add(index);
  if(error)errors.push('计算 '+(index+1)+'：'+error);if(response)responses.push(response);
  remaining--;drained();
 }
 for(let index=0;index<Math.max(1,Math.min(2,workerCount));index++){
  if(settled)break;let worker;
  try{
   worker=createWorker(index);workers[index]=worker;remaining++;
   worker.onmessage=event=>{
    if(settled||finished.has(index))return;const p=event.data;
    try{
     if(p.phase==='result')accept(p.result,index);
     else if(p.phase==='done'){for(const r of p.response.results)accept(r,index);complete(index,p.response);}
     else if(p.phase==='error')complete(index,null,p.message);
     else{
      if(p.phase==='loading'&&p.exchange){capable.add(index);sendElite(index)}
      if(p.phase==='bound'&&p.bound?.order===order&&Number.isFinite(p.bound.value))bound=p.bound;
      onProgress({...p,workerIndex:index});
     }
    }catch(e){complete(index,null,'结果校验失败：'+e.message);try{worker.terminate();}catch{}}
   };
   worker.onerror=event=>complete(index,null,event.message||'求解引擎运行失败');
   worker.postMessage({data,request,...(stock?{inventory:stock.raw}:{}),execution:{profile:index===0?'balanced':'alternate',seed:index*1009,deadline,neighborhood:timed&&index===1&&!!workers[0]}});
  }catch(e){if(worker){complete(index,null,e.message);try{worker.terminate();}catch{}}else errors.push('计算 '+(index+1)+'无法启动：'+e.message);}
 }
 initializing=false;
 if(!settled)timer=setTimeout(()=>finish('deadline'),Math.max(0,deadline-Date.now())+1500);
 drained();
 return {promise,cancel:()=>finish('cancel')};
}
function search(options){return create(options).promise;}
const api={create,search};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.ForgePool=api;
})(globalThis);
