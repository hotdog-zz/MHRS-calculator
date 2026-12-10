importScripts('./weapon-options.js','./vendor/highs.js','./engine.js','./config.js','./mod.js','./inventory.js','./probability.js','./handcraft.js','./stargazing.js','./handcraft-pool.js','./handcraft-master.js','./equivalent-objective.js');
let running=false,nextId=0,remoteEvaluator=null;const pending=new Map();
self.onmessage=async event=>{
 const m=event.data;
 if(m.task==='evaluator-unavailable'){remoteEvaluator?.fail();return;}
 if(m.task==='probability-response'){const p=pending.get(m.id);if(!p)return;pending.delete(m.id);m.error?p.reject(Error(m.error)):p.resolve(m.bytes);return;}
 if(running||m.task!=='start')return;running=true;
 try{
  async function asset(file,phase,group){if(m.embedded){const id=++nextId;return new Promise((resolve,reject)=>{pending.set(id,{resolve,reject});postMessage({phase,id,group});});}const url=new URL(file,m.probabilityBase);url.searchParams.set('dataset',m.index.datasetId||m.index.codebook.id);const response=await fetch(url,{signal:globalThis.AbortSignal?.timeout?.(15000)});if(!response.ok)throw Error('概率数据读取失败：HTTP '+response.status);return response.arrayBuffer();}
  let bookPromise;function book(){if(!bookPromise)bookPromise=(async()=>{const raw=await ForgeProbability.decode(await asset(m.index.codebook.file,'probability-book-request'));if(raw.id!==m.index.codebook.id)throw Error('概率字典与索引不匹配，请刷新页面');return ForgeProbability.prepareCodebook(raw);})();return bookPromise;}
  const loader=async group=>{
   const [dictionary,bytes]=await Promise.all([book(),asset(group+m.index.extension,'probability-request',group)]);
   return ForgeProbability.decode(bytes,dictionary,group);
  },bank=ForgeProbability.createBank(m.data,m.index,loader,64,32768);
  const objectiveBank=m.index.observation?ForgeProbability.createBank(m.data,{...m.index.observation,rolls:m.index.observation.rolls},loader,3,32768):null;
  if(m.role==='evaluator'){
   const warm=(m.config?.modes||['normal','skills','slots']).map(mode=>m.index.observation.armors[m.index.observation.sourceArmorId][mode]).filter(Boolean);void objectiveBank.preload(warm).catch(()=>{});
   const port=m.evaluationPort,jobs=[];let evaluator=null,deadline=Infinity,busy=false,bestCost=Infinity,streamContext=null,streamConfig=null;
   async function drain(){
    if(busy)return;busy=true;
    try{while(jobs.length){const q=jobs.shift();port.postMessage({id:q.id,phase:'evaluation-started'});
     try{if(!evaluator)throw Error('辅助评估尚未准备完成');const input=q.task==='skeleton'?await ForgeHandcraft.skeletonRoute(m.data,streamContext,streamConfig,q.skeleton,bank,'stream:'+q.id):q.route,ms=Math.max(0,Math.min(q.ms,deadline-Date.now())),route=input?await evaluator.evaluate(input,ms,Math.min(q.incumbent,bestCost)):null;if(q.task==='skeleton'&&Number.isFinite(route?.equivalentStargazing?.expectedRolls))postMessage({phase:'guide-route',route,streamed:true});bestCost=Math.min(bestCost,route?.equivalentStargazing?.expectedRolls??Infinity);port.postMessage({id:q.id,route,stats:evaluator.stats,groupCacheEntries:evaluator.groupCache.size,probabilityStats:objectiveBank.stats(),cacheUpdates:objectiveBank.takeCacheUpdates()});}catch(e){port.postMessage({id:q.id,error:e.message||String(e)});}
    }}finally{busy=false;}
   }
   port.onmessage=({data:q})=>{
    if(q.task==='cache-update'){try{objectiveBank.mergeCache(q.entries);}catch(e){postMessage({phase:'guide-error',message:e.message});}return;}
    if(q.task==='configure'){deadline=q.deadlineMs;streamConfig=q.config;streamContext=ForgeHandcraft.prepare(m.data,q.request,m.inventory,q.config);evaluator=ForgeEquivalentSearch.createEvaluator(m.data,q.request,ForgeInventory.parse(m.data,m.inventory),objectiveBank,q.config,{deadlineMs:deadline,maxModeAssignments:14});return;}
    if(q.task==='evaluate'||q.task==='skeleton'){jobs.push(q);void drain();}
   };
   return;
  }
  if(m.evaluationPort)remoteEvaluator=ForgeHandcraftPool.remote(m.evaluationPort,{receiveCache:entries=>objectiveBank.mergeCache(entries)});
  const wasm=m.wasmBinary?await WebAssembly.compile(m.wasmBinary):null;
  const highs=await Module(wasm?{instantiateWasm:(imports,receive)=>{const instance=new WebAssembly.Instance(wasm,imports);receive(instance);return instance.exports;}}:{locateFile:file=>new URL('./vendor/'+file,self.location.href).href});
  const execution=objectiveBank&&typeof ForgeEquivalentSearch!=='undefined'?{...(remoteEvaluator?{beginStreaming:({ctx,cfg,deadline})=>remoteEvaluator.configure({request:ctx.request,config:cfg,deadlineMs:deadline}),onSkeleton:s=>remoteEvaluator.streamSkeleton(s)}:{}),equivalentOptimizer:c=>ForgeEquivalentSearch.optimize(c,objectiveBank,{remoteEvaluator})}:{};
  const response=await ForgeHandcraft.analyze(m.data,m.request,m.inventory,highs,bank,m.config,p=>postMessage(p.phase==='guide-route'&&p.route.searchObjective!=='equivalent-stargazing'?{...p,route:{...p.route,observationPending:true,stargazingRolls:null,stargazingGroups:[]}}:p),execution);
  const observationStarted=Date.now();
  if(response.objective==='equivalent-stargazing'){response.observationStats=objectiveBank.stats();if(remoteEvaluator)response.auxiliaryObservationStats=remoteEvaluator.state.probabilityStats;}
  if(response.objective!=='equivalent-stargazing'&&response.results.length&&m.index.observation){
   const donorBank=ForgeProbability.createBank(m.data,{...m.index.observation,rolls:m.index.observation.rolls},loader),stock=ForgeInventory.parse(m.data,m.inventory),evaluated=[];
   for(const [i,r]of response.results.entries()){postMessage({phase:'guide-status',message:'计算观星炼化组 '+(i+1)+' / '+response.results.length+'…'});const v=await ForgeStargazing.evaluate(m.data,r,m.request,donorBank,m.config,stock);evaluated.push(v);postMessage({phase:'guide-route',route:v});await new Promise(resolve=>setTimeout(resolve,0));}
   response.results=evaluated.sort(ForgeHandcraft.compare);response.observationStats=donorBank.stats();
  }
  response.observationElapsedMs=Date.now()-observationStarted;response.totalElapsedMs=response.elapsedMs+response.observationElapsedMs;
  postMessage({phase:'guide-done',response,probabilityStats:bank.stats()});
 }catch(e){postMessage({phase:'guide-error',message:e.message||String(e)});}finally{if(m.role!=='evaluator'){remoteEvaluator?.fail();remoteEvaluator=null;}running=false;}
};
