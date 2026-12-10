(function(root){
'use strict';
const W=root.ForgeWeaponOptions;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function create({data,element,state,template,inventory,onChange,isBusy=()=>false}){
 let weaponPanelOpen=false,switchPanelOpen=false,activeBook='red',panelWeaponId=null;
 function render(){
  const q=state(),w=data.weapons.find(w=>w.id===q.weaponId);if(!w)return;
  q.weaponConfig=q.weaponConfig||W.defaults();
  const c=q.weaponConfig,owned=q.options?.ownedOnly,stock=inventory(),actual=owned?stock?.byKey.get(q.ownedWeaponKey):null,disabled=isBusy()?' disabled':'';
  let preview,error;
  try{const p=owned&&actual?{...q,options:{...q.options,ownedOnly:false},weaponConfig:{...c,augment:W.fromItem(data,w.id,actual.item)}}:q;preview=W.selection(data,p,template());}catch(e){error=e.message;}
  if(panelWeaponId!==w.id){
   panelWeaponId=w.id;weaponPanelOpen=false;switchPanelOpen=false;
  }else{
   const weaponPanel=element.querySelector('details.weapon-options'),switchPanel=element.querySelector('details.switch-options');
   if(typeof weaponPanel?.open==='boolean')weaponPanelOpen=weaponPanel.open;
   if(typeof switchPanel?.open==='boolean')switchPanelOpen=switchPanel.open;
  }
  const canAugment=w.rarity===10&&W.catalog(data,w).length>0;
  let html='<details class="weapon-options"'+(weaponPanelOpen?' open':'')+'><summary>武器炼化与配件</summary>';
  html+='<label>武器怪异炼化<select data-weapon-option="mode"'+(owned?' disabled':disabled)+'><option value="template">'+(owned?'保留库存实际炼化':'沿用Mod模板')+'</option><option value="none">完全无炼化（含解锁奖励）</option><option value="custom"'+(!canAugment?' disabled':'')+'>自定义合法炼化</option></select></label>';
  if(c.augment.mode==='custom'&&!owned){
   const available=W.unlocks(data,w),a=c.augment,entries=a.entries||[],list=W.catalog(data,w),capacity=w.augmentSlots+available.slice(0,a.unlocks).reduce((n,u)=>n+u.values[0].value,0);
   html+='<label>怪异槽解锁<select data-weapon-option="unlocks"'+disabled+'>'+Array.from({length:available.length+1},(_,n)=>'<option value="'+n+'"'+(n===a.unlocks?' selected':'')+'>'+n+'阶段 · '+(w.augmentSlots+available.slice(0,n).reduce((v,u)=>v+u.values[0].value,0))+'槽</option>').join('')+'</select></label>';
   for(const category of W.categories(data,w)){
    const selected=entries.find(e=>list.find(r=>r.id===e.id)?.category===category),otherCost=entries.filter(e=>e!==selected).reduce((v,e)=>v+list.find(r=>r.id===e.id).cost,0);
    html+='<label>'+W.CATEGORY[category]+'<select data-weapon-category="'+category+'"'+disabled+'><option value="">不强化</option>';
    for(const row of list.filter(r=>r.category===category).sort((a,b)=>a.level-b.level))for(const value of row.values){const key=row.id+':'+value.index;html+='<option value="'+key+'"'+(selected?.id===row.id&&selected.valueIndex===value.index?' selected':'')+(otherCost+row.cost>capacity?' disabled':'')+'>Lv'+row.level+' · +'+value.value+' · 占'+row.cost+'槽</option>';}
    html+='</select></label>';
   }
  }
  if(W.BOWGUN[w.type])html+='<label>弩炮零件<select data-weapon-option="bowgun"'+disabled+'><option value="-1">'+(owned?'沿用库存零件':'沿用Mod模板')+'</option>'+W.BOWGUN[w.type].map(([n,label])=>'<option value="'+n+'"'+(c.bowgun===n?' selected':'')+'>'+label+'</option>').join('')+'</select></label>';
  if(w.type==='insect_glaive'){
   html+='<label>猎虫<select data-weapon-option="insect"'+disabled+'><option value="">'+(owned?'保留当前配对猎虫':'沿用Mod模板猎虫')+'</option>';
   if(owned){for(const e of stock?.entries.filter(e=>e.kind==='insect')||[]){const k=data.kinsects.find(k=>k.id===e.item.IdVal);if(k)html+='<option value="'+e.key+'"'+(c.insectKey===e.key?' selected':'')+'>'+esc(k.name)+' · '+W.INSECT_TYPE[k.type]+' · 箱位'+(e.index+1)+'</option>';}}
   else for(const k of data.kinsects||[])html+='<option value="'+k.id+'"'+(c.insectId===k.id?' selected':'')+'>'+esc(k.name)+' · '+W.INSECT_TYPE[k.type]+' · '+(k.attackType==='Smash'?'切断':'打击')+'</option>';
   html+='</select></label>';
   const k=data.kinsects.find(k=>k.id===c.insectId),level=Math.max(1,Math.min(15,w.insectLevel||1));
   if(k)html+='<p class="muted small">'+esc(k.bonus)+' · 猎虫等级'+level+' · 力量'+k.power[level-1]+'／速度'+k.speed[level-1]+'／回复'+k.heal[level-1]+'</p>';
  }
  if(error)html+='<p class="weapon-option-error" role="alert">'+esc(error)+'</p>';
  else if(preview){const p=preview.weapon;html+='<p class="weapon-option-stats">炼化后：攻击 <b>'+p.attack+'</b> · 会心 <b>'+p.affinity+'%'+(p.negativeAffinity<0?' / '+p.negativeAffinity+'%':'')+'</b>'+(p.element&&p.element.type!=='None'?' · '+esc(W.ELEMENT[p.element.type]||p.element.type)+' <b>'+p.element.value+'</b>':'')+(p.subElement?'／'+esc(W.ELEMENT[p.subElement.type]||p.subElement.type)+' '+p.subElement.value:'')+(p.shellingLevel?' · 炮击Lv'+p.shellingLevel:'')+(p.sharpnessBonus?' · 斩味长度 +'+p.sharpnessBonus:'')+' · 百龙孔'+p.rampageSlot+'级</p>';
   if(c.augment.mode==='custom')html+='<p class="muted small">怪异槽 '+preview.cost+' / '+preview.capacity+'（已含解锁奖励）</p>';
  }
  if(owned)html+='<p class="muted small">武器炼化保留实际装备；零件与库存猎虫选择写入配装栏，装备箱记录保持原样。</p>';
  html+='</details>';
  const groups=W.switchGroups(data,w.id),switchSkills=c.switchSkills;
  if(groups.length===5){
   html+='<details class="switch-options"'+(switchPanelOpen?' open':'')+'><summary>替换技 · 朱／苍之书</summary><label>设置方式<select data-weapon-option="switchMode"'+disabled+'><option value="template"'+(switchSkills?.mode!=='custom'?' selected':'')+'>沿用Mod模板</option><option value="custom"'+(switchSkills?.mode==='custom'?' selected':'')+'>自定义朱／苍之书</option></select></label>';
   if(switchSkills?.mode==='custom'){
    html+='<div class="switch-book-tabs" role="group" aria-label="编辑替换技书"><button type="button" data-switch-book="red" aria-pressed="'+(activeBook==='red')+'"'+disabled+'>朱之书</button><button type="button" data-switch-book="blue" aria-pressed="'+(activeBook==='blue')+'"'+disabled+'>苍之书</button></div>';
    const bookName=activeBook==='red'?'朱之书':'苍之书';
    html+='<div class="switch-book" role="group" aria-label="'+bookName+'">';
    groups.forEach((group,index)=>{html+='<label>'+bookName+' · 第'+(index+1)+'项<select data-switch-slot="'+index+'" data-switch-scroll="'+activeBook+'"'+disabled+'>'+group.map(skill=>'<option value="'+skill.id+'"'+(switchSkills[activeBook][index]===skill.id?' selected':'')+'>'+esc(skill.name)+'</option>').join('')+'</select></label>';});
    html+='</div><button type="button" class="switch-copy-button" data-switch-copy="'+activeBook+'"'+disabled+'>将'+bookName+'复制到'+(activeBook==='red'?'苍之书':'朱之书')+'</button>';
   }else{
    const saved=W.switchFromTemplate(data,w.id,template());html+='<p class="switch-hint">'+(saved?'导出时保留当前模板的朱／苍之书。':'导出时沿用同武器类型Mod模板中的朱／苍之书，也可切换为自定义。')+'</p>';
   }
   html+='</details>';
  }
  element.innerHTML=html;
  element.querySelector('[data-weapon-option="mode"]').value=owned?'template':c.augment.mode;
 }
 element.addEventListener('change',event=>{
  const el=event.target;if(!el.matches('select'))return;const q=state(),w=data.weapons.find(w=>w.id===q.weaponId),c=q.weaponConfig||W.defaults(),list=W.catalog(data,w);
  if(el.dataset.switchSlot!==undefined){c.switchSkills[el.dataset.switchScroll][+el.dataset.switchSlot]=+el.value;}
  else if(el.dataset.weaponCategory){const category=+el.dataset.weaponCategory;c.augment.entries=c.augment.entries.filter(e=>list.find(r=>r.id===e.id).category!==category);if(el.value){const [id,valueIndex]=el.value.split(':').map(Number);c.augment.entries.push({id,valueIndex});}}
  else switch(el.dataset.weaponOption){
   case 'switchMode':switchPanelOpen=true;c.switchSkills=el.value==='custom'?W.initialSwitchSkills(data,w.id,template()):{mode:'template'};break;
   case 'mode': c.augment=el.value==='custom'?{mode:'custom',unlocks:W.unlocks(data,w).length,entries:[]}:{mode:el.value};break;
   case 'unlocks':{
    c.augment.unlocks=+el.value;const capacity=w.augmentSlots+W.unlocks(data,w).slice(0,+el.value).reduce((n,u)=>n+u.values[0].value,0);
    while(c.augment.entries.reduce((n,e)=>n+list.find(r=>r.id===e.id).cost,0)>capacity)c.augment.entries.pop();break;
   }
   case 'bowgun':c.bowgun=+el.value;break;
   case 'insect':delete c.insectKey;if(!el.value)c.insectId=null;else if(q.options?.ownedOnly){const e=inventory()?.byKey.get(el.value);c.insectId=e.item.IdVal;c.insectKey=e.key;}else c.insectId=+el.value;break;
  }
  q.weaponConfig=W.normalize(data,w.id,c);render();onChange();
 });
 element.addEventListener('click',event=>{
  const el=event.target.closest('[data-switch-book],[data-switch-copy]');if(!el||isBusy())return;
  switchPanelOpen=true;
  if(el.dataset.switchBook){activeBook=el.dataset.switchBook;render();return;}
  const q=state(),c=q.weaponConfig,from=el.dataset.switchCopy,to=from==='red'?'blue':'red';
  if(c?.switchSkills?.mode!=='custom')return;
  c.switchSkills[to]=[...c.switchSkills[from]];q.weaponConfig=W.normalize(data,q.weaponId,c);render();onChange();
 });
 return {render};
}
root.ForgeWeaponOptionsUI={create};
})(globalThis);
