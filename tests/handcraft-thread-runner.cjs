'use strict';
const fs=require('node:fs'),path=require('node:path'),{Worker,MessageChannel}=require('node:worker_threads'),P=require('../dist/handcraft-pool.js');
let packed;
function bundle(){
 if(packed)return packed;const local=path.resolve(__dirname,'../SunbreakForge.html'),html=fs.readFileSync(fs.existsSync(local)?local:path.resolve(__dirname,'../../deliverables/SunbreakForge.html'),'utf8'),field=id=>{const start=html.indexOf('<script id="'+id+'"');if(start<0)throw Error('Missing embedded asset '+id);const body=html.indexOf('>',start)+1;return html.slice(body,html.indexOf('</script>',body)).trim();};
 const live=process.env.FORGE_WORKSPACE_WORKER==='1'?['vendor/highs.js','engine.js','config.js','mod.js','inventory.js','probability.js','handcraft.js','stargazing.js','handcraft-pool.js','handcraft-master.js','equivalent-objective.js'].map(n=>fs.readFileSync(path.resolve(__dirname,'../dist',n),'utf8')).join('\n')+'\n'+fs.readFileSync(path.resolve(__dirname,'../dist/handcraft-worker.js'),'utf8').split('\n').slice(1).join('\n'):null;
 return packed={field,source:live||Buffer.from(field('embeddedHandcraftWorker'),'base64').toString(),index:JSON.parse(field('embeddedProbabilityIndex')),data:JSON.parse(field('embeddedData')),wasm:Uint8Array.from(Buffer.from(field('embeddedWasm'),'base64'))};
}
function spawn(){const b=bundle();
 const bootstrap=`const {parentPort}=require('node:worker_threads');globalThis.self=globalThis;globalThis.WorkerGlobalScope=class {};globalThis.location={href:'blob:local'};globalThis.fetch=()=>{throw Error('Network disabled')};globalThis.XMLHttpRequest=class{constructor(){throw Error('Network disabled')}};globalThis.postMessage=m=>parentPort.postMessage(m);parentPort.on('message',data=>self.onmessage({data}));globalThis.process=undefined;\n`;
 const w=new Worker(bootstrap+b.source,{eval:true});w.on('message',data=>w.onmessage?.({data}));w.on('error',e=>w.onerror?.(e));return w;}

async function run(input,{workers=1,onEvent=()=>{},failHelper=false}={}){
 const b=bundle(),created=[],events=[],started=performance.now();let firstResultMs=null;const cpuStarted=process.cpuUsage();let peakRss=process.memoryUsage().rss;const memoryClock=setInterval(()=>peakRss=Math.max(peakRss,process.memoryUsage().rss),100);

 const pool=P.create({workers,createChannel:()=>new MessageChannel(),createWorker:()=>{const w=spawn();created.push(w);return w;}});
 try{
  const response=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Guidance worker timed out')),input.config.seconds*1000+20000);pool.onerror=e=>{clearTimeout(timeout);reject(e);};pool.onmessage=({data:m})=>{
   if(m.phase==='probability-request'||m.phase==='probability-book-request'){try{const bytes=Uint8Array.from(Buffer.from(b.field(m.phase==='probability-book-request'?'embeddedProbabilityBook':'probability-'+m.group),'base64'));pool.postMessage({task:'probability-response',id:m.id,workerRole:m.workerRole,bytes:bytes.buffer});}catch(e){pool.postMessage({task:'probability-response',id:m.id,workerRole:m.workerRole,error:e.message});}return;}
   const event={ms:performance.now()-started,phase:m.phase,...(m.phase==='guide-route'?{equivalent:m.route.equivalentStargazing?.expectedRolls,streamed:m.streamed===true}:{}),...(m.message?{message:m.message}:{})};events.push(event);onEvent(event);if(m.phase==='guide-route')firstResultMs??=event.ms;
   if(m.phase==='guide-error'){clearTimeout(timeout);reject(Error(m.message));}if(m.phase==='guide-done'){clearTimeout(timeout);resolve(m.response);}
  };pool.postMessage({task:'start',data:b.data,request:input.request,inventory:input.inventory,index:b.index,config:{...input.config,workers},embedded:true,wasmBinary:b.wasm});
  if(failHelper&&created[1]){created[1].terminate();created[1].onerror(Error('simulated helper crash'));}
  });
  return {workers,created:created.length,elapsedMs:performance.now()-started,firstResultMs,cpuMicros:process.cpuUsage(cpuStarted),peakRss,response,events};
 }finally{clearInterval(memoryClock);pool.terminate();await Promise.all(created.map(w=>w.terminate()));}
}
module.exports={run,bundle,spawn};
