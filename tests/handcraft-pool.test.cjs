'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),P=require('../dist/handcraft-pool.js');
test('pipeline keeps producing while remote evaluations run and commits in submission order',async()=>{
 let release;const accepted=[],q=P.queue({remoteEvaluate:async r=>{if(r.id==='first')await new Promise(resolve=>release=resolve);return r;},evaluate:async()=>{throw Error('primary must continue producing');},accept:r=>accepted.push(r.id)});
 await q.push({id:'first'},1000,Infinity,{});await q.push({id:'second'},1000,Infinity,{});assert.deepEqual(accepted,[]);release();await q.flush();assert.deepEqual(accepted,['first','second']);assert.equal(q.stats.maxPending,2);assert.equal(q.stats.remoteDispatched,2);assert.equal(q.stats.localDispatched,0);
});
test('an odd final route is awaited and a failed helper falls back to local evaluation',async()=>{
 const accepted=[],q=P.queue({remoteEvaluate:async()=>{throw Error('unavailable');},evaluate:async r=>r,accept:r=>accepted.push(r.id)});await q.push({id:'last'},100,Infinity,{});await q.flush();assert.deepEqual(accepted,['last']);assert.equal(q.stats.remoteFallbacks,1);
});
test('single worker immediately accepts each result without waiting for a second candidate',async()=>{
 const accepted=[],q=P.queue({evaluate:async r=>r,accept:r=>accepted.push(r.id)});await q.push({id:'only'},100,Infinity,{});assert.deepEqual(accepted,['only']);assert.equal(q.stats.remoteDispatched,0);
});
test('bounded queue applies backpressure only when full and drains all outstanding routes',async()=>{
 const releases=[],accepted=[],q=P.queue({capacity:2,remoteEvaluate:r=>new Promise(resolve=>releases.push(()=>resolve(r))),evaluate:async r=>r,accept:r=>accepted.push(r.id)});
 await q.push({id:'a'},1000,Infinity,{});let returned=false;const second=q.push({id:'b'},1000,Infinity,{}).then(()=>returned=true);await new Promise(resolve=>setImmediate(resolve));assert.equal(returned,false);assert.equal(releases.length,2);releases[0]();await second;assert.deepEqual(accepted,['a']);releases[1]();await q.flush();assert.deepEqual(accepted,['a','b']);assert.equal(q.stats.maxPending,2);
});
function pair(options={}){
 const workers=[],ports=[{close(){this.closed=true;}},{close(){this.closed=true;}}],pool=P.create({workers:2,createChannel:()=>({port1:ports[0],port2:ports[1]}),createWorker:()=>{if(workers.length&&options.failCreate)throw Error('blocked');const w={sent:[],postMessage(m){this.sent.push(m);},terminate(){this.terminated=true;}};workers.push(w);return w;}});return {pool,workers,ports};
}
test('pair routes overlapping probability IDs to the correct worker and disposes both',()=>{
 const {pool,workers,ports}=pair(),events=[];pool.onmessage=e=>events.push(e.data);pool.postMessage({task:'start'});assert.equal(workers.length,2);workers[1].onmessage({data:{phase:'probability-request',id:1,group:'a'}});workers[0].onmessage({data:{phase:'probability-request',id:1,group:'b'}});assert.equal(events[0].workerRole,'evaluator');assert.equal(events[1].workerRole,undefined);pool.postMessage({task:'probability-response',workerRole:'evaluator',id:1,bytes:new ArrayBuffer(3)});assert.equal(workers[1].sent.length,2);assert.equal(workers[0].sent.length,1);pool.terminate();pool.terminate();assert(workers.every(w=>w.terminated));assert(ports.every(p=>p.closed));const count=events.length;workers[0].onmessage({data:{phase:'guide-route'}});assert.equal(events.length,count);
});
test('helper construction and runtime errors preserve the primary search',()=>{
 const first=pair({failCreate:true}),events=[];first.pool.onmessage=e=>events.push(e.data);first.pool.postMessage({task:'start'});assert.equal(first.workers[0].sent[0].evaluationPort,undefined);assert.equal(first.workers[0].terminated,undefined);assert.match(events[0].message,/单Worker/);first.pool.terminate();
 const second=pair();second.pool.postMessage({task:'start'});second.workers[1].onerror(Error('crash'));assert.equal(second.workers[1].terminated,true);assert.equal(second.workers[0].terminated,undefined);assert.equal(second.workers[0].sent[1].task,'evaluator-unavailable');second.pool.terminate();
});
test('remote client isolates job IDs and rejects in-flight work when helper fails',async()=>{
 const {MessageChannel}=require('node:worker_threads'),{port1,port2}=new MessageChannel(),remote=P.remote(port1);try{const p=remote.evaluate({id:'route'},1000,Infinity);port2.onmessage=({data:m})=>port2.postMessage({id:m.id,route:m.route,stats:{routes:1},probabilityStats:{queries:2},groupCacheEntries:3});assert.equal((await p).id,'route');assert.equal(remote.state.stats.routes,1);port2.onmessage=null;const pending=remote.evaluate({id:'pending'},1000,Infinity);remote.fail();await assert.rejects(pending,/不可用/);await assert.rejects(remote.evaluate({},1000,Infinity),/不可用/);}finally{remote.fail();port2.close();}
});
