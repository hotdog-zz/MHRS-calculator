/* One lazy background queue per editor or search. Never deserialize user proofs. */
(function(root){
'use strict';
function browserWorker(){
 const embedded=document.getElementById('embeddedReviewWorker');
 if(!embedded)return new Worker('./review-worker.js');
 const bytes=Uint8Array.from(atob(embedded.textContent.trim()),c=>c.charCodeAt(0));
 const url=URL.createObjectURL(new Blob([bytes],{type:'text/javascript'}));
 try{return new Worker(url)}finally{URL.revokeObjectURL(url)}
}
function create(data,makeWorker=browserWorker){
 let worker,serial=0,stopped=false,active;
 const cache=new Map(),jobs=[];
 function close(){worker?.terminate();worker=null}
 function finish(answer){
  const job=active;active=null;
  if(!answer.invalid&&answer.verified?.reachability.status!=='reachable')cache.delete(job.key);
  job.resolve(answer);
  if(!jobs.length)close();
  else queueMicrotask(next);
 }
 function next(){
  if(stopped||active||!jobs.length)return;
  const job=active=jobs.shift();
  try{
   const first=!worker;
   if(first)worker=makeWorker();
   const w=worker;
   w.onmessage=({data:r})=>{
    if(worker!==w||active!==job||r.id!==job.id)return;
    if(r.tier)job.progress(r.tier,r.mode);else finish(r);
   };
   w.onerror=w.onmessageerror=()=>{
    if(worker===w&&job===active){close();finish({error:'后台复核中断'})}
   };
   const {armors,skills,atoms,augmentationLottery}=data;
   w.postMessage({id:job.id,alternatives:job.alternatives,excludeMode:job.excludeMode,request:job.request,piece:job.piece,...(first?{game:{armors,skills,atoms,augmentationLottery}}:{})});
  }catch{close();finish({error:'当前环境无法启动后台复核'})}
 }
 function check(request,piece,progress=()=>{},alternatives=false,excludeMode){
  if(stopped)return Promise.resolve({cancelled:true});
  const input={id:piece.id,augmentMode:piece.augmentMode,atoms:piece.atoms};
  const key=JSON.stringify([request.options,input,alternatives,excludeMode]);
  if(cache.has(key))return cache.get(key);
  let resolve;
  const promise=new Promise(r=>{resolve=r});
  cache.set(key,promise);
  jobs.push({piece:input,alternatives,excludeMode,request:{options:request.options},key,id:++serial,progress,resolve});
  queueMicrotask(next);
  return promise;
 }
 function stop(){
  stopped=true;close();active?.resolve({cancelled:true});active=null;
  for(const job of jobs)job.resolve({cancelled:true});
  jobs.length=0;cache.clear();
 }
 return {check,stop,alternatives:(request,piece,excludeMode)=>check(request,piece,undefined,true,excludeMode)};
}
const pending=r=>r.pieces.some(p=>p.reachability?.status==='unknown');
async function reviewResult(client,request,result,progress){
 const pieces=await Promise.all(result.pieces.map(async p=>{
  if(p.reachability?.status!=='unknown'||p.reachability.reason==='table')return p;
  const existing=p.owned||p.preset;
  // The original input distinguishes inferred closing effects from explicit ones.
  const input=result.armors.find(a=>a.id===p.id);
  if(!input)return p;
  const q=existing?{options:{augment:true,deleteSkills:true,defenseFallback:true}}:request;
  const r=await client.check(q,input,(tier,mode)=>progress?.(tier,mode,p));
  if(r.invalid)return null;
  if(!r.verified)return p;
  const v=r.verified;
  return {...p,reachability:v.reachability,compatibleModes:v.compatibleModes,...(existing?{}:{atoms:v.atoms,fallback:v.fallback})};
 }));
 if(pieces.includes(null))return null;
 return {...result,pieces,verified:!pending({pieces})};
}
const api={create,reviewResult,pending};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.ForgeArmorReview=api;
})(globalThis);
