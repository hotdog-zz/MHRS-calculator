'use strict';
// Supply additional positives for every specialization/armor combination.
const fs=require('node:fs'),path=require('node:path');
const D=require('../../dist/data.json'),S=require('../../dist/augment-sim'),assert=require('node:assert/strict');
const {replay}=require('../../tests/path-replay.cjs');
const read=name=>fs.readFileSync(path.join(__dirname,name+'.ndjson'),'utf8').trim().split('\n').map(s=>JSON.parse(s));
if(process.argv[2]==='create'){
 const groups=new Map();
 for(const x of read('cases'))if(x.status==='unreachable')groups.set(x.id+'/'+x.augmentMode,x);
 let index=0;
 for(const {id,augmentMode} of groups.values()){
  const c=S.createContext(D,id,augmentMode);
  for(let seed=82001;seed<=82010;seed++){
   const r=S.roll(c,S.createRng(seed,c.armor.budget,augmentMode));
   console.log(JSON.stringify({kind:'control',index:++index,seed,id,augmentMode,status:'reachable',atoms:r.atoms.map(e=>[e.atomId,e.value,e.skillId??null,!!e.fallback])}));
  }
 }
}else{
 function verify(input,output){
  assert.equal(input.length,output.length);let positive=0;
  input.forEach(({id,augmentMode,kind,index,atoms,status},i)=>{
   const proof=output[i],c=S.createContext(D,id,augmentMode);
   assert.equal(proof.kind,kind);assert.equal(proof.index,index);assert.equal(proof.oracle,status);
   if(!proof.path){assert.equal(status,'unreachable');return;}
   const toDraw=([atomId,value,skillId,fallback,reject,repeat])=>{
    const row=c.byId.get(atomId),v=row.values.find(t=>t.value===value&&t.weight>0);
    const e={atomId,category:row.category,cost:row.cost,value,valueIndex:v.value_index,count:1,fallback,repeat};
    if(skillId!=null)e.skillId=skillId;
    if(e.category===13)e.attribute='defense';
    if([14,15].includes(e.category))e.attribute=S.ELEMENTS[Math.floor((atomId-89)/10)];
    if(reject)e.reject=true;return e;
   };
   const rows=atoms.map(toDraw),steps=proof.path.map(toDraw);
   const term=rows.length===7?'records':rows.reduce((n,e)=>n+e.cost,0)===c.armor.budget?'budget':'failures';
   replay(c,{path:steps,termination:term},rows);
   positive++;
  });
  return {checked:input.length,replayed:positive};
 }
 console.log(verify(read('cases'),read('results')));
 console.log(verify([...read('cases').filter(x=>x.status==='unreachable'),...read('positive')],read('relaxed-results')));
}
