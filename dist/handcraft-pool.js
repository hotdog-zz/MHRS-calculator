(function(root){'use strict';
// One search worker and one optional evaluator. No duplicate search or solver.
function create({createWorker,workers=1,createChannel=()=>new MessageChannel()}){
 const primary=createWorker(),pool={onmessage:null,onerror:null},auxiliaryPhase=new Set(['probability-request','probability-book-request']);let helper=null,channel=null,closed=false;
 const emit=m=>pool.onmessage?.({data:m});
 function fallback(){if(closed||!helper)return;helper.terminate();helper=null;channel?.port2.close();primary.postMessage({task:'evaluator-unavailable'});emit({phase:'guide-status',message:'第二个Worker不可用，已回退单Worker继续计算。'});}
 primary.onmessage=e=>{if(!closed)pool.onmessage?.(e);};primary.onerror=e=>{if(!closed)pool.onerror?.(e);};
 pool.postMessage=m=>{
  if(closed)return;
  if(m.task==='probability-response'){(m.workerRole==='evaluator'?helper:primary)?.postMessage(m,m.bytes?[m.bytes]:[]);return;}
  if(m.task==='start'&&workers===2){
   try{channel=createChannel();helper=createWorker();helper.onmessage=({data})=>{if(closed||!helper)return;if(auxiliaryPhase.has(data.phase))emit({...data,workerRole:'evaluator'});else if(data.phase==='guide-route')emit(data);else if(data.phase==='guide-error')fallback();};helper.onerror=fallback;
    helper.postMessage({...m,role:'evaluator',wasmBinary:null,evaluationPort:channel.port2},[channel.port2]);
    primary.postMessage({...m,evaluationPort:channel.port1},[channel.port1]);return;
   }catch(e){helper?.terminate();helper=null;channel?.port1.close();channel?.port2.close();emit({phase:'guide-status',message:'无法启动第二个Worker，使用单Worker继续计算。'});}
  }
  primary.postMessage(m);
 };
 pool.terminate=()=>{if(closed)return;closed=true;primary.terminate();helper?.terminate();helper=null;channel?.port1.close();channel?.port2.close();};
 return pool;
}
function remote(port,{receiveCache=()=>{}}={}){
 let serial=0,disabled=false,searchDeadline=Infinity,configured=null;const streamJobs=[];const pending=new Map(),state={available:true,stats:{},probabilityStats:{},groupCacheEntries:0,sentCacheEntries:0,receivedCacheEntries:0,streamRoutes:[]};
 function fail(){disabled=true;state.available=false;for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('辅助评估Worker不可用'));}pending.clear();port.close();}
 port.onmessage=({data:m})=>{const p=pending.get(m.id);if(!p)return;clearTimeout(p.timer);if(m.phase==='evaluation-started'){p.timer=setTimeout(fail,Math.max(1000,p.ms+2000));return;}pending.delete(m.id);if(m.error){p.reject(Error(m.error));return;}try{receiveCache(m.cacheUpdates||[]);state.receivedCacheEntries+=(m.cacheUpdates||[]).length;}catch(e){p.reject(e);return;}state.stats=m.stats;state.probabilityStats=m.probabilityStats;state.groupCacheEntries=m.groupCacheEntries;p.resolve(m.route);};
 port.onmessageerror=fail;
 function send(task,payload,ms,incumbent){
  if(disabled)return Promise.reject(Error('辅助评估Worker不可用'));const id=++serial;
  return new Promise((resolve,reject)=>{const timer=setTimeout(fail,Math.max(1000,Math.min(searchDeadline-Date.now()+2000,ms*12+5000)));pending.set(id,{resolve,reject,timer,ms});try{port.postMessage({task,id,...payload,ms,incumbent});}catch(e){fail();}});
 }
 return {state,fail,syncCache:entries=>{if(!disabled&&entries.length){port.postMessage({task:'cache-update',entries});state.sentCacheEntries+=entries.length;}},configure:context=>{const key=JSON.stringify(context);if(key===configured)return;configured=key;searchDeadline=context.deadlineMs;if(!disabled)port.postMessage({task:'configure',...context});},evaluate:(route,ms,incumbent)=>send('evaluate',{route},ms,incumbent),streamSkeleton:skeleton=>{
  if(disabled||streamJobs.length>=12)return;const job=send('skeleton',{skeleton},1200,Infinity).then(route=>{if(route)state.streamRoutes.push(route);return route;}).catch(()=>null);streamJobs.push(job);
 },finishStreaming:async()=>{await Promise.all(streamJobs);return state.streamRoutes.slice();}};

}
// The search worker generates/solves the next candidate while the helper owns
// all full-route evaluation and its caches. Backpressure bounds stale proposals
// and memory. Completed results are committed in submission order.
function queue({evaluate,remoteEvaluate,accept,capacity=8}){
 let pending=[],failure=null,localTail=Promise.resolve();const stats={remoteDispatched:0,localDispatched:0,remoteFallbacks:0,maxPending:0,producerWaitMs:0};
 const local=(...args)=>{const job=localTail.then(()=>{stats.localDispatched++;return evaluate(...args);});localTail=job.catch(()=>{});return job;};
 function drain(){while(pending[0]?.settled){const job=pending.shift();if(job.error){failure??=job.error;continue;}try{accept(job.value,job.metadata);}catch(e){failure??=e;}}}
 async function flush(){while(pending.length){await Promise.all(pending.map(p=>p.result));drain();}if(failure)throw failure;}
 async function push(input,ms,incumbent,metadata){
  if(failure)throw failure;const job={metadata,settled:false};pending.push(job);stats.maxPending=Math.max(stats.maxPending,pending.length);
  let result;if(remoteEvaluate){stats.remoteDispatched++;result=Promise.resolve().then(()=>remoteEvaluate(input,ms,incumbent)).catch(()=>{stats.remoteFallbacks++;return local(input,ms,incumbent);});}else result=local(input,ms,incumbent);
  job.result=result.then(value=>{job.value=value;},error=>{job.error=error;}).then(()=>{job.settled=true;drain();});
  if(!remoteEvaluate){await job.result;if(failure)throw failure;return;}
  if(pending.length>=capacity){const started=performance.now();await pending[0].result;stats.producerWaitMs+=performance.now()-started;if(failure)throw failure;}
 }
 return {push,flush,stats};
}
const api={create,remote,queue};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.ForgeHandcraftPool=api;
})(globalThis);
