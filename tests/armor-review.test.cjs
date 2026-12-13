'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {Worker}=require('node:worker_threads');
const D=require('../dist/data.json'),E=require('../dist/engine'),G=require('../dist/armor-graph'),S=require('../dist/augment-sim'),R=require('../dist/armor-review');
const {replay}=require('./path-replay.cjs');
const q={options:{defenseFallback:true,augment:true,deleteSkills:true}};
const row=(atomId,value,valueIndex=0,skillId)=>({atomId,value,valueIndex,count:1,...(skillId!=null?{skillId}:{})});
const yes={id:'Leg:500',augmentMode:'skills',atoms:[row(89,-2,1),row(99,-2,1),row(124,1),row(147,1,0,207),row(101,-7)]};
const no={id:'Waist:374',augmentMode:'skills',atoms:[row(90,-3),row(104,1),row(104,1),row(99,-1),row(148,1,0,220),row(111,-7)]};
function exact(piece,opts){
 const {id,atoms,augmentMode:mode}=piece;
 const p=G.enumerate(D,D.armors.find(a=>a.id===id),atoms,mode,opts);
 if(p.path)replay(S.createContext(D,id,mode),p,atoms);
 return p;
}
test('一级快判不启动复核，二级恢复五条长路径，三级只处理仍然待定的输入',()=>{
 const data={...D},steps=[],review={enumerate:G.enumerate,progress:t=>steps.push(t)};
 E.evaluateArmor(data,q,{id:'Leg:502',atoms:[row(76,10,1)]},false,review);
 assert.deepEqual(steps,[]);
 assert.equal(E.evaluateArmor(data,q,yes).reachability.status,'unknown');
 const p=E.evaluateArmor(data,q,yes,false,review).reachability;
 assert.deepEqual(steps,[2]);assert.equal(p.tier,2);
 replay(S.createContext(D,yes.id,'skills'),p,yes.atoms);
 assert.equal(E.evaluateArmor(data,q,no).reachability.status,'unknown');
 assert.throws(()=>E.evaluateArmor(data,q,no,false,review),{code:'AUGMENT_UNREACHABLE'});
 assert.deepEqual(steps,[2,2,3]);
});
test('第三级可重放四种开局、空技能抽选、相消后兜底和连续拒绝',()=>{
 const examples=[yes,{id:'Leg:502',augmentMode:'normal',atoms:[row(76,10,1)]},
 {id:'Head:334',augmentMode:'normal',atoms:[row(69,1)]},
 {id:'Leg:502',augmentMode:'stable',atoms:[row(69,1)]},
 {id:'Head:502',augmentMode:'skills',atoms:[row(149,-1,0,200),row(91,-7)]},
 {id:'Leg:502',augmentMode:'slots',atoms:[row(139,1)]}];
 for(const item of examples)assert.equal(exact(item).status,'reachable');
 const p=exact(yes);
 assert(p.path.some((e,i)=>e.fallback&&i<p.path.length-1));
 assert.equal(exact(no).status,'unreachable');
 assert.equal(exact(yes,{maxStates:1}).status,'unknown');
 assert.equal(exact(yes,{maxMs:0}).status,'unknown');
 const query={...D,augmentationLottery:null};
 assert.equal(E.evaluateArmor(query,q,yes,false,{enumerate:()=>assert.fail()}).reachability.status,'unknown');
});
test('独立枚举遵守指定兜底，资源耗尽可重试，不缓存未完成的否定结论',()=>{
 const seven={...yes,atoms:[row(69,1),{...row(71,2),fallback:true},row(89,-2,1),row(109,-1),row(129,-1),row(147,1,0,207),row(101,-7)]};
 assert.equal(exact(seven).status,'reachable');
 const bad={...seven,atoms:seven.atoms.map(e=>({...e,fallback:e.atomId===69}))};
 assert.equal(exact(bad).status,'unreachable');
 const data={...D};
 const limited=E.evaluateArmor(data,q,no,false,{enumerate:(...args)=>G.enumerate(...args,{maxStates:1})});
 assert.equal(limited.reachability.status,'unknown');
 assert.throws(()=>E.evaluateArmor(data,q,no,false,{enumerate:G.enumerate}),{code:'AUGMENT_UNREACHABLE'});
});
function workerFactory(embedded){
 let code;
 if(embedded){
  const local=path.resolve(__dirname,'../SunbreakForge.html'),html=fs.readFileSync(fs.existsSync(local)?local:path.resolve(__dirname,'../../deliverables/SunbreakForge.html'),'utf8');
  code=Buffer.from(html.match(/<script id="embeddedReviewWorker"[^>]*>([^<]+)<\/script>/)[1],'base64').toString();
 }else code=fs.readFileSync(path.resolve(__dirname,'../dist/review-worker.js'),'utf8');
 const init="const {parentPort}=require('node:worker_threads');globalThis.self=globalThis;globalThis.postMessage=m=>parentPort.postMessage(m);globalThis.importScripts=(...files)=>files.forEach(f=>require(require('path').resolve("+JSON.stringify(path.resolve(__dirname,'../dist'))+",f)));parentPort.on('message',data=>self.onmessage({data}));\n";
 const w=new Worker(init+code,{eval:true});
 w.on('message',data=>w.onmessage({data}));w.on('error',e=>w.onerror(e));
 return w;
}
for(const embedded of [false,true])test((embedded?'单文件':'托管版')+'复核队列去重、保留有效组合、移除不可达结果',async()=>{
 let runs=0;
 const client=R.create(D,()=>{runs++;return workerFactory(embedded)});
 const candidate=p=>({armors:[p],pieces:[E.evaluateArmor({...D},q,p)],verified:false});
 try{
  const valid=candidate(yes),invalid=candidate(no);
  const [a,b,c]=await Promise.all([valid,valid,invalid].map(r=>R.reviewResult(client,q,r)));
  assert.equal(runs,1);assert(a.verified&&b.verified);assert.equal(c,null);
  replay(S.createContext(D,yes.id,'skills'),a.pieces[0].reachability,yes.atoms);
  assert(!valid.verified);assert.deepEqual(a.armors,valid.armors);
 }finally{client.stop()}
});
test('取消过时的后台请求，复核失败保留未判定结果',async()=>{
 let w,terminated=0;
 const client=R.create(D,()=>w={postMessage(){},terminate(){terminated++}});
 const promise=client.check(q,yes);await Promise.resolve();client.stop();
 w.onmessage({data:{id:1,invalid:true}});assert((await promise).cancelled);assert.equal(terminated,1);
 const broken=R.create(D,()=>{throw Error('offline')});
 const candidate={armors:[yes],pieces:[E.evaluateArmor({...D},q,yes)]};
 const out=await R.reviewResult(broken,q,candidate);assert.equal(out.verified,false);broken.stop();
});
for(const embedded of [false,true])test((embedded?'单文件':'托管版')+'等效方案在独立线程计算，切换方式需要主动选择',async()=>{
 const client=R.create(D,()=>workerFactory(embedded));
 const source={id:'Arm:405',augmentMode:'slots',atoms:[row(139,1)]};
 try{
  const a=await client.alternatives(q,source);
  assert.deepEqual(a.alternatives.items,[]);
  const b=await client.alternatives(q,{...source,augmentMode:'auto'},'slots');
  const v=b.alternatives.items[0];
  assert.equal(v.changes,0);assert.equal(v.reachability.mode,'normal');
  replay(S.createContext(D,v.id,'normal'),v.reachability,source.atoms);
 }finally{client.stop()}
});
