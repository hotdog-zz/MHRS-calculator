'use strict';
// Deterministic, complete game files for the five predefined training tests.
const D=require('../dist/data.json'),E=require('../dist/engine.js'),W=require('../dist/weapon-options.js'),M=require('../dist/mod.js');
function buildPlans(){
 const cases=require('../tests/damage-training-cases.json').slice(0,5),version=require('../package.json').version;
 const fixed=D.fixedCharms.find(c=>c.charm_id===269484041),charm={id:fixed.id,name:fixed.name_zh,fixed:true,skills:structuredClone(fixed.skills),slots:[...fixed.slots]};
 const observedHits=[[61,52],[66,57],[67,56],[79,66],[86,73]],observedTotals=[113,123,123,145,159];
 const rows=cases.map((t,i)=>{
  const q=structuredClone(t.loadoutPlan.request);q.options.noCharm=false;q.options.fixedCharms=true;q.options.fixedCharm=structuredClone(charm);
  q.weaponConfig.switchSkills=W.initialSwitchSkills(D,q.weaponId);q.weaponConfig.switchSkills.red[3]=102;q.weaponConfig.switchSkills.blue[3]=102;
  let raw=structuredClone(t.loadoutPlan.result);
  // Both advanced examples use armor wearable by either hunter gender.
  if(i>=3){
   raw=structuredClone(cases[3].loadoutPlan.result);raw.armors.find(a=>a.id.startsWith('Arm:')).id=i===3?'Arm:302':'Arm:348';
   q.options.fixedArmors=Object.fromEntries(raw.armors.map(a=>[D.armors.find(v=>v.id===a.id).part,structuredClone(a)]));
   const jewels=[[6,1,2],[7,1,2],[9,1,1],...(i===4?[[10,2,1],[16,4,1],[16,1,1]]:[])];
   raw.decorations=jewels.map(([id,level,count])=>({id:D.decorations.find(d=>d.skills.length===1&&d.skills[0].skill_id===id&&d.skills[0].level===level).id,count}));
  }
  const result=E.validateResult(D,q,{...raw,charm:structuredClone(charm)});
  const ids=[M.equipmentToGame(q.weaponId),...E.PARTS.map(part=>M.equipmentToGame(result.pieces.find(p=>p.part===part).id)),403701771,269484041];
  const inventoryList=ids.map((IdVal,index)=>M.cleanItem({IdVal,IdType:index===0?1:index===6?4:index===7?3:2,Type:index===6?131073:131072,InventoryIndex:-1}));
  const backupList=inventoryList.map(item=>({IdVal:item.IdVal,DecoIdList:[0,0,0],HyakuryuDecoId:0,BowgunCustomizeType:0,InsectIdVal:-1,InsectInventoryIndex:-1}));
  const template={inventoryList,backupList,mySetInfo:{Name:'训练场测试',IsUsing:true,ActionIdList:[0,0,0],ActionIdListMR_Red:[...q.weaponConfig.switchSkills.red],ActionIdListMR_Blue:[...q.weaponConfig.switchSkills.blue]}};
  const title=['基础无增伤','龙属性强化5','攻击7','满会心超心3','满会心属性组合'][i],out=M.exportLoadout(D,template,result,q,E,{index:220+i,now:0,name:'训练0'+(i+1)+' · '+title});
  out.filename=(220+i)+'_Training0'+(i+1)+'.json';out.payload.forgeVersion=version;
  return {id:t.id,title,filename:out.filename,directory:out.directory,payload:out.payload,expectedHits:observedHits[i],expectedTotal:observedTotals[i],conditions:{...t.conditions,spiritbird:20},request:q,result};
 });return rows;
}
module.exports={buildPlans};if(require.main===module)process.stdout.write(JSON.stringify(buildPlans()));
