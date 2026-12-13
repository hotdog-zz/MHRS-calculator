importScripts('./weapon-options.js','./engine.js','./armor-graph.js');
let game;
self.onmessage=({data})=>{
 const {id,request,piece}=data;
 if(data.game)game=data.game;
 try{
  if(data.alternatives){
   const alternatives=ForgeEngine.equivalentArmors(game,request,piece,{deep:true,excludeMode:data.excludeMode});
   postMessage({id,alternatives});return;
  }
  const verified=ForgeEngine.evaluateArmor(game,request,piece,false,{
   enumerate:ForgeArmorGraph.enumerate,
   progress:(tier,mode)=>postMessage({id,tier,mode})
  });
  postMessage({id,verified});
 }catch(e){
  postMessage({id,error:e.message,invalid:e.code==='AUGMENT_UNREACHABLE'});
 }
};
