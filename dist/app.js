'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let data,worker,busy=false,clock,started,activeRequest,found=[],state={weaponId:'LongSword:302',rampageDecorationId:0,skills:[{id:0,level:7},{id:5,level:7},{id:7,level:3},{id:6,level:3},{id:205,level:1}],options:{sex:'MaleOnly',rank:'all',augment:true,deleteSkills:true,defenseFallback:true,seconds:45,limit:3,fixedCharms:true,noCharm:false}};
let weaponOptionsUI=null,damageUI=null,damageReady=null;
let modTemplate=null,pendingModExport=null,resultPage=0,lastResultsRender=0,armorEditor=null;
const PAGE_SIZE=8;
let pendingShareImage=null,shareGeneration=0,planReadGeneration=0;
let pendingDefenseFallbackState=null;
const skill=id=>data.skills.find(s=>s.id===+id);
function slotsHTML(slots,empty=true){return '<span class="slots">'+(empty?[...slots,0,0,0].slice(0,3):slots).map(v=>'<span class="slot l'+v+(!v?' empty':'')+'" title="'+(v?v+'级孔':'无孔位')+'">'+(v||'–')+'</span>').join('')+'</span>';}
function save(){try{localStorage.setItem('sunbreak-forge-v1',JSON.stringify(state));}catch{}}
function toast(text){$('toast').textContent=text;$('toast').classList.remove('hidden');setTimeout(()=>$('toast').classList.add('hidden'),2800);}
function changed(){save();if(found.length&&!busy){$('statusMessage').classList.remove('hidden');$('statusMessage').textContent='搜索条件已更改。下方保留上次结果，点击“开始配装”更新。';}}
function syncDefenseFallback(){const enabled=state.options.defenseFallback;$('defenseFallback').checked=enabled;$('defenseFallbackMode').textContent=enabled?'默认开启 · 推荐使用':'已关闭 · 使用七条自由词条规则';}
function syncOptions(){for(const id of ['sex','rank','seconds','limit','searchMode','resultSort'])$(id).value=String(state.options[id]);for(const id of ['augment','deleteSkills','noCharm','fixedCharms','defenseFallback'])$(id).checked=state.options[id];syncDefenseFallback();syncSearchMode();renderFixed();syncOwnedMode();}
function renderWeapons(keep=true){
 if(state.options.ownedOnly&&(!inventoryStock||state.ownedInventoryId!==inventoryStock.id)){renderOwnedWeapons();$('weaponSummary').textContent='请导入条件对应的库存快照，或重新选择使用当前装备箱';$('solve').disabled=true;return;}
 const type=$('weaponType').value;const query=$('weaponSearch').value.trim().toLowerCase();const rarity=$('rarity').value;
 const weapons=data.weapons.filter(w=>w.type===type&&(!state.options.ownedOnly||inventoryStock?.entries.some(e=>e.kind==='weapon'&&e.usable&&e.base.id===w.id))&&(rarity==='all'||w.rarity===+rarity)&&(!query||w.name.toLowerCase().includes(query)||w.nameEn.toLowerCase().includes(query)));
 $('weaponSelect').innerHTML=weapons.map(w=>'<option value="'+esc(w.id)+'">'+esc(w.name)+'</option>').join('');
 if(keep&&weapons.some(w=>w.id===state.weaponId))$('weaponSelect').value=state.weaponId;
 if(!weapons.length){$('weaponSelect').innerHTML='<option>未找到符合条件的武器</option>';$('weaponSummary').innerHTML='<span class="muted">试试其他名称，或选择“全部阶段”。</span>';$('solve').disabled=true;$('rampageSelect').disabled=true;return;}
 $('solve').disabled=busy;renderWeapon();
}
function renderWeapon(){
 const w=data.weapons.find(w=>w.id===$('weaponSelect').value);if(!w)return;const switched=state.weaponId!==w.id;state.weaponId=w.id;
 if(switched){state.weaponConfig=ForgeWeaponOptions.defaults();$('rampageSearch').value='';const d=data.rampageDecorations.find(d=>d.gameId===state.rampageDecorationId);if(d&&d.slot>ForgeMod.rampageSlot(data,w,modTemplate,state)){state.rampageDecorationId=0;toast('当前武器的百龙孔放不下原百龙珠，已改为空置');}}
 $('weaponSummary').innerHTML='<div class="weapon-name">'+esc(w.name)+'<span class="rarity">RARE '+w.rarity+'</span></div><div class="weapon-stats"><span>原生攻击 <b>'+w.attack+'</b></span><span>原生会心 <b>'+w.affinity+'<small>%</small>'+(w.negativeAffinity<0?' / '+w.negativeAffinity+'<small>%</small>':'')+'</b></span>'+slotsHTML(w.slots)+'</div>';
 renderOwnedWeapons();renderRampage();weaponOptionsUI?.render();
}
function renderRampage(keep=true){
 const w=data.weapons.find(w=>w.id===state.weaponId);if(!w)return;
 if(state.options.ownedOnly){const e=inventoryWeapon(),slot=ForgeMod.rampageSlot(data,w,e?{inventoryList:[e.item]}:null),id=inventoryRampage(),d=data.rampageDecorations.find(d=>d.gameId===id);$('rampageSelect').innerHTML='<option value="'+id+'">'+esc(d?.name||'空置百龙孔')+'</option>';$('rampageSelect').value=String(id);$('rampageSelect').disabled=true;$('rampageSearch').disabled=true;$('rampageHint').textContent='百龙孔 '+slot+'级 · 已有模式保留该武器当前百龙珠。';return;}
 $('rampageSearch').disabled=busy;
 const slot=ForgeMod.rampageSlot(data,w,modTemplate,state),query=$('rampageSearch').value.trim(),selected=state.rampageDecorationId;
 const choices=data.rampageDecorations.filter(d=>d.slot<=slot&&(!query||d.name.includes(query))).sort((a,b)=>a.slot-b.slot||a.gameId-b.gameId);
 let html=query?'':'<option value="-1">未指定（沿用 Mod 模板）</option><option value="0">空置百龙孔</option>';
 html+=choices.map(d=>'<option value="'+d.gameId+'">'+esc(d.name)+'</option>').join('');
 const current=data.rampageDecorations.find(d=>d.gameId===selected);
 if(keep&&current&&!choices.some(d=>d.gameId===selected))html+='<option value="'+selected+'" disabled>'+esc(current.name)+(current.slot>slot?'（孔位不足）':'（当前选择）')+'</option>';
 if(!html)html='<option value="-2">未找到可用的百龙珠</option>';
 $('rampageSelect').innerHTML=html;$('rampageSelect').value=String(keep?(selected??-1):(choices[0]?.gameId??(query?-2:0)));
 $('rampageSelect').disabled=busy||!!(query&&!choices.length&&!keep);
 $('rampageHint').textContent='百龙孔 '+slot+' 级'+(slot>(w.rampageSlot||0)?'（原生 '+(w.rampageSlot||0)+' 级＋模板扩孔）':'')+' · 百龙珠不参与目标技能求解。'+(current&&current.slot>slot?'当前选择放不下，请更换百龙珠或导入含扩孔的模板。':'');
}
function selectRampage(){
 const id=+$('rampageSelect').value;if(id===-2)return;
 if(id===-1)delete state.rampageDecorationId;else state.rampageDecorationId=ForgeConfig.validateRampageId(data,id);
 if(!activeRequest?.options?.ownedOnly&&activeRequest?.weaponId===state.weaponId){if(id===-1)delete activeRequest.rampageDecorationId;else activeRequest.rampageDecorationId=state.rampageDecorationId;if(found.length)renderResults();}
 save();renderRampage();
}
function renderTargets(){
 $('targetSkills').innerHTML=state.skills.length?state.skills.map(r=>{const s=skill(r.id);return '<div class="target-row"><span class="target-label" title="'+esc(s.description)+'">'+esc(s.name)+'<small>MAX '+s.max+'</small></span><div class="level-control"><button data-level="'+s.id+'" data-delta="-1" aria-label="降低'+esc(s.name)+'等级" '+(r.level===1?'disabled':'')+'>−</button><strong>'+r.level+'</strong><button data-level="'+s.id+'" data-delta="1" aria-label="提高'+esc(s.name)+'等级" '+(r.level===s.max?'disabled':'')+'>＋</button></div><button class="remove-skill" data-remove="'+s.id+'" aria-label="移除'+esc(s.name)+'">×</button></div>';}).join(''):'<p class="empty-targets">添加你想要的技能，或载入通用物理预设。</p>';
 $('targetCount').textContent=state.skills.reduce((a,s)=>a+s.level,0);$('sortSkills').disabled=busy||state.skills.length<2;if(busy)$('targetSkills').querySelectorAll('button').forEach(b=>b.disabled=true);
}
function renderPicker(){
 const q=$('skillSearch').value.trim().toLowerCase();const selected=new Set(state.skills.map(s=>s.id));
 const skills=data.skills.filter(s=>!q||s.name.includes(q)||s.nameEn.toLowerCase().includes(q));
 $('skillPicker').innerHTML=skills.map(s=>'<button class="picker-item'+(selected.has(s.id)?' selected':'')+'" data-skill="'+s.id+'" title="'+esc(s.description)+'"><span class="picker-name">'+esc(s.name)+'</span><span class="picker-meta">最高 '+s.max+' 级 · '+(s.cost!=null?'炼成cost '+s.cost:'无新增炼成词条')+'</span>'+(selected.has(s.id)?'<span class="picker-selected">✓</span>':'')+'</button>').join('');
 $('pickerCount').textContent='已选 '+state.skills.length+' 项技能 · 共 '+skills.length+' 项匹配';
}
function setBusy(value){
 busy=value;document.querySelectorAll('.controls input,.controls select,.controls button').forEach(x=>x.disabled=value);$('importPlan').disabled=value;$('importMod').disabled=value;$('clearMod').disabled=value;$('solve').disabled=value;$('cancel').disabled=false;$('cancel').classList.toggle('hidden',!value);$('solve').querySelector('span').textContent=value?'正在寻找配装…':'开始配装';if(!value){renderTargets();$('deleteSkills').disabled=!$('augment').checked;$('defenseFallback').disabled=!$('augment').checked;syncSearchMode();renderRampage();syncOwnedMode();weaponOptionsUI?.render();}
}
function augmentedLabel(atom){
 const n=atom.value*atom.count;
 if(atom.skillId!=null)return esc(skill(atom.skillId).name)+' '+(n>0?'+':'−')+Math.abs(n)+(atom.count>1?' · '+atom.count+'条':'');
 const raw=data.atoms.find(x=>x.id===atom.atomId);
 if(raw?.category===19)return '孔位增长 +'+n;
 const names={defense:'防御',fire:'火耐性',water:'水耐性',thunder:'雷耐性',ice:'冰耐性',dragon:'龙耐性'};
 const attribute=atom.attribute||(raw?.category===13?'defense':['fire','water','thunder','ice','dragon'][Math.floor(((raw?.id||0)-89)/10)]);
 return (raw?.category===15?'技能特化 · ':raw?.id===61?'插槽特化 · ':'')+(names[attribute]||'属性')+' '+(n>0?'+':'−')+Math.abs(n)+(atom.count>1?' · '+atom.count+'条':'');
}
function armorPathHTML(p){
 const proof=p.reachability;
 if(!p.records||!proof)return '';
 if(proof.status==='unknown')return '<p class="path-note">路径待确认 · 尚未找到生成路径，也未证实不可达。</p>';
 if(proof.status!=='reachable')return '<p class="muted small">宽松模式未检查生成路径。</p>';
 let kept=[],remaining=p.budget,step=0;
 // Each draw gets a unique identity, even when two rolls have the same ID.
 // Render only after replay, since a later draw can erase an earlier one.
 const history=proof.path.map(e=>{
  const first=++step;step+=(e.repeat||1)-1;
  const before=remaining,previous=kept,entry={...e,step};
  let note=e.fallback?'强制防御收尾':'';
  if(e.reject){
   const sameId=proof.mode==='skills'&&first===3&&e.skillId===previous[0]?.skillId;
   note=({budget:'超出预算',skill:sameId?'与首步扣除的技能相同':'技能受限',slot:'超出单条孔位上限',empty:'没有候选词条'})[e.reject]+'，未计入';
  }else{
   kept=ForgeAugmentSim.cancelRecords(previous,entry);
   remaining=p.budget-kept.reduce((v,t)=>v+t.cost,0);
   const gone=previous.filter(t=>!kept.includes(t)).map(t=>t.step);
   if(gone.length)note+=(note?' · ':'')+'与第 '+gone.join('、')+' 步相消，重算预算';
  }
  const label=e.reject==='empty'?'技能抽选':augmentedLabel(e);
  return {entry,first,label,note,before,remaining,count:kept.length};
 });
 const lines=history.map(({entry,first,label,note,before,remaining,count})=>{
  const effect=kept.includes(entry)?'<strong>'+label+'</strong>':'<s title="最终未保留">'+label+'</s>';
  return '<tr><td>'+(first===entry.step?first:first+'–'+entry.step)+'</td><td>'+effect+(entry.repeat?' × '+entry.repeat:'')+(note?'<small>'+note+'</small>':'')+'</td><td>'+before+' → '+remaining+'</td><td>'+count+'</td></tr>';
 }).join('');
 const end={records:'保留满 7 条',budget:'预算耗尽',failures:'连续失败 50 次'}[proof.termination];
 return '<details class="armor-path"><summary>查看生成路径 · '+ForgeEngine.AUGMENT_MODES[proof.mode]+'</summary><p>'+(proof.tier?tierText(proof.tier)+'通过。':'')+'以下是一条可行路径，实际抽取顺序可能不同。划线表示最终未保留。初始预算 '+p.budget+'。</p><table><thead><tr><th>步骤</th><th>抽取效果</th><th>剩余预算</th><th>保留</th></tr></thead><tbody>'+lines+'</tbody></table><p>'+end+'，炼化结束。保留 '+kept.length+' 条，剩余预算 '+remaining+'。</p></details>';
}
function renderResult(r,index){
 const pending=r.pieces.some(p=>p.reachability?.status==='unknown');
 const req=new Map(activeRequest.skills.map(s=>[s.id,s.level]));const weapon=data.weapons.find(w=>w.id===r.weaponId);const names=Object.fromEntries(r.pieces.map(p=>[p.id,p.name]));names[weapon.id]=weapon.name;names.charm=r.charm.name;
 let html='<article class="result-card"><div class="result-card-head"><span class="result-number">'+String(index+1).padStart(2,'0')+'</span><div><h3>'+(pending?'待确认配装':'可行配装方案')+'</h3><span class="verified">'+(pending?'部分炼化路径待确认':r.owned?'✓ 已有装备索引、实际炼化与珠子库存校验通过':r.presetEquipment?'✓ 预设装备、技能与逐孔插珠校验通过':activeRequest.options?.defenseFallback?'✓ 炼化路径、技能与插珠校验通过':'宽松校验 · 未要求防御收尾')+'</span></div><div class="result-export-actions"><button class="export-result" data-damage-result="'+index+'">计算伤害</button><button class="export-result" data-damage-compare="'+index+'">加入伤害比较</button><button class="export-result" data-share-image="'+index+'">截图分享</button><button class="export-result" data-lock-result="'+index+'">固定这套装备</button><button class="export-result" data-export="'+index+'">导出 JSON ↓</button><button class="export-result export-mod" data-export-mod="'+index+'" '+(pending?'disabled title="请等待炼化路径复核完成"':'')+'>'+(pending?'待复核后导出':'Mod 导出 ↓')+'</button></div></div>';
 html+='<div class="result-metrics"><span><b>'+r.defense+'</b>基础防御</span><span title="五件防具强化至最终上限，保留炼化变化"><b>'+(r.maxDefense??'—')+'</b>满强化防御</span><span><b>'+r.records+'</b>炼化词条</span><span><b>'+(r.skillAdds||0)+'</b>新增技能等级</span><span title="只合计新增技能正cost，不含孔位和负面词条"><b>'+(r.skillAddCost||0)+'</b>新增技能cost</span><span><b>'+r.decoCount+'</b>珠子</span><span title="未插珠子的普通孔位等级之和；已占用的孔计为0，不含百龙孔"><b>'+ForgeEngine.unusedSlotScore(r)+'</b>空余孔位</span></div><div class="result-metrics result-resistances" title="五件防具含炼化及同系列加成后的总耐性，不含技能、猫饭等额外加成"><span>基础耐性</span><span>耐性总和 <b>'+ForgeEngine.resistanceScore(r)+'</b></span>'+[['fire','火'],['water','水'],['thunder','雷'],['ice','冰'],['dragon','龙']].map(([key,name])=>'<span>'+name+' <b>'+r.resistances[key]+'</b></span>').join('')+(r.seriesResistanceBonus?'<span>同系列全耐性 <b>+'+r.seriesResistanceBonus+'</b>（已计入）</span>':'')+'</div><div class="result-main">';
 html+='<div class="equip-row"><div class="equip-line"><span class="equip-part">武器</span><div class="equip-content"><div class="equip-name">'+esc(weapon.name)+'</div><div class="equip-sub">'+esc(weapon.typeName)+' · 使用原生孔位</div>'+((r.weaponStats||activeRequest.weaponConfig)?'<div class="equip-sub">'+esc(ForgeWeaponOptions.label(data,activeRequest))+'</div>':'')+ForgeWeaponOptions.switchLabels(data,activeRequest).map(text=>'<div class="equip-sub">'+esc(text)+'</div>').join('')+'<div class="equip-sub">炼化后攻击 '+(r.weaponStats?.attack??weapon.attack)+' · 会心 '+(r.weaponStats?.affinity??weapon.affinity)+'%'+(weapon.negativeAffinity<0?' / '+weapon.negativeAffinity+'%':'')+'</div><div class="equip-sub">百龙珠：'+esc(ForgeConfig.rampageLabel(data,activeRequest))+'</div></div>'+slotsHTML(weapon.slots)+'</div></div>';
 for(const p of r.pieces){
  const score=r.scores?.[p.id];const native=p.skills.map(s=>esc(skill(s.skill_id).name)+' '+s.level).join(' / ');
  html+='<div class="equip-row"><div class="equip-line"><span class="equip-part">'+ForgeEngine.PART_NAMES[p.part]+'</span><div class="equip-content"><div class="equip-name">'+esc(p.name)+(p.ownedRef?'<span class="fixed-badge">箱位 '+(p.ownedRef.index+1)+'</span>':'')+(activeRequest.options?.fixedArmors?.[p.part]?'<span class="fixed-badge">已固定</span>':'')+'</div><div class="equip-sub">'+native+'</div></div>'+slotsHTML(p.slots)+'</div>';
  if((p.owned||p.preset)&&p.records)html+='<div class="augment-list">'+ForgeEngine.orderedAtoms(data,p,p.atoms).map(a=>'<span class="augment'+(a.value<0?' negative':'')+'">'+augmentedLabel(a)+'</span>').join('')+'</div>';
  else if(p.records)html+='<details open><summary><span class="budget"><span>炼化 '+p.records+' / 7条</span><span>cost '+p.cost+' / '+p.budget+'</span><span>新增 '+p.additions+' / '+(activeRequest.options?.augmentLimits?.[p.part]??7)+'条</span>'+(score?'<span>原生等效 '+(score.native+score.slot).toFixed(1)+'</span>':'')+'</span></summary><div class="augment-list">'+ForgeEngine.orderedAtoms(data,p,p.atoms).map(a=>'<span class="augment'+(a.value<0?' negative':'')+'">'+(a.fallback?'防御兜底 · ':'')+augmentedLabel(a)+'</span>').join('')+'</div></details>';
  else html+='<div class="aug-empty">无需炼化'+(score?' · 原生等效 '+(score.native+score.slot).toFixed(1):'')+'</div>';
  html+=armorPathHTML(p);
  if(p.fallback)html+='<div class="aug-empty">'+ForgeEngine.fallbackSummary(p.fallback)+'</div>';
  html+='</div>';
 }
 html+='<div class="equip-row"><div class="equip-line"><span class="equip-part">护石</span><div class="equip-content"><div class="equip-name">'+esc(r.charm.name)+'</div><div class="equip-sub">'+r.charm.skills.map(s=>esc(skill(s.skill_id).name)+' '+s.level).join(' / ')+'</div>'+(r.charm.fixed?'<div class="equip-sub">特典条件：'+esc(r.charm.acquisition?.name||'根据存档确认')+'</div>':'')+'</div>'+slotsHTML(r.charm.slots)+'</div></div>';
 const all=Object.entries(r.totals).filter(([id,v])=>v>0).map(([id,v])=>({id:+id,level:Math.min(v,skill(id).max)})).sort(ForgeConfig.compareSkills);
 html+='<div class="result-skills"><h4 class="mini-heading"><span>最终技能</span><span>目标 '+activeRequest.skills.length+' / '+activeRequest.skills.length+' 项达成</span></h4><div class="skill-badges">'+all.map(({id,level})=>{const s=skill(id),target=req.get(id),surplus=target==null||level>target;return '<span class="skill-badge'+(req.has(id)?'':' extra')+'" title="'+esc(s.description)+'">'+esc(s.name)+'<b'+(surplus?' class="skill-level-surplus" title="'+(target==null?'目标未要求此技能':'高于目标等级 '+target)+'"':'')+'>'+level+'</b></span>';}).join('')+'</div></div>';
 html+='<div class="deco-section"><h4 class="mini-heading"><span>装饰品</span><span>'+r.decoCount+' 颗</span></h4><div class="deco-list">'+(r.decorations.length?r.decorations.map(x=>{const d=data.decorations.find(d=>d.id===x.id);return '<span class="deco-chip">'+esc(d.name)+' × '+x.count+'</span>';}).join(''):'<span class="muted small">无需额外珠子</span>')+'</div><details class="placement"><summary>查看逐孔插法与空余孔位</summary>';
 const owners=[weapon.id,...r.pieces.map(p=>p.id),'charm'];
 for(const owner of owners){const ps=r.placement.filter(p=>p.owner===owner);if(!ps.length)continue;html+='<div class="placement-row"><strong>'+esc(names[owner])+'</strong><span>'+ps.map(p=>{const d=data.decorations.find(d=>d.id===p.decorationId);return p.level+'级孔 → '+(d?esc(d.name):'空');}).join('　/　')+'</span></div>';}
 html+='</details></div><p class="result-foot">基础防御含角色自带1点、武器加成和炼化变化；满强化防御假设五件防具均强化至最终上限。防御、基础耐性均不含技能、猫饭等额外加成。'+(pending?'部分生成路径尚待确认。':'搜索结果不保证全局最优。')+''+(r.stormsoulConservative?'风雷合一额外技能加成未计入。':'')+'</p></div></article>';
 $('results').insertAdjacentHTML('beforeend',html);$('resultCount').textContent=found.length;
}
let listReview=null,editorReview=null;
const tierText=tier=>tier===3?'第 3 级 · 独立枚举':'第 2 级 · 加深路径搜索';
function stopListReview(){listReview?.stop();listReview=null}
function reviewFound(){
 stopListReview();
 const list=found,request=activeRequest,items=list.filter(r=>r.pieces.some(p=>p.reachability?.status==='unknown'));
 if(!items.length)return;
 const client=listReview=ForgeArmorReview.create(data);
 const current=()=>client===listReview&&found===list;
 let completed=0,removed=0;
 const status=$('statusMessage');
 status.classList.remove('hidden');
 status.textContent='后台复核 '+items.length+' 套待确认配装…';
 Promise.all(items.map(async r=>{
  const checked=await ForgeArmorReview.reviewResult(client,request,r,(tier,mode,p)=>{
   if(current())status.textContent=tierText(tier)+' · '+p.name+' · 已复核 '+completed+' / '+items.length+' 套';
  });
  if(!current())return;
  const i=list.indexOf(r);
  if(i<0)return;
  completed++;
  if(checked)list[i]=checked;
  else{list.splice(i,1);removed++}
  renderResults();
 })).then(()=>{
  if(!current())return;
  stopListReview();
  const waiting=list.filter(ForgeArmorReview.pending).length;
  status.textContent='后台复核结束 · 已确认 '+(list.length-waiting)+' 套'+(removed?' · 已排除 '+removed+' 套生成路径不可达的配装':'')+(waiting?' · '+waiting+' 套仍待确认':'');
  if(!list.length)$('empty').classList.remove('hidden');
 });
}
function finish(){renderResults();clearInterval(clock);setBusy(false);$('progress').classList.add('hidden');if(worker){worker.terminate();worker=null;}}
function start(){
 let resolved;
 if(globalThis.ForgeSimUI?.isRunning()){toast('请先停止炼化模拟，再开始配装搜索');return;}
 try{state=ForgeConfig.normalize(data,state);resolved=ForgeWeaponOptions.resolveRequest(data,state,modTemplate);if(state.options.ownedOnly)ForgeInventory.validateQuery(data,inventoryStock,state);else ForgeEngine.validateRequest(data,resolved);delete state.options.presetEquipment;const w=data.weapons.find(w=>w.id===state.weaponId),d=data.rampageDecorations.find(d=>d.gameId===state.rampageDecorationId);if(!state.options.ownedOnly&&d&&d.slot>ForgeMod.rampageSlot(data,w,modTemplate,state))throw new Error('当前百龙孔放不下'+d.name+'，请更换百龙珠或导入含扩孔的模板');}catch(e){toast((state.options.presetEquipment?'预设固定炼化不符合普通搜索条件，可解除固定后重试：':'')+e.message);return;}
 stopListReview();activeRequest=JSON.parse(JSON.stringify(resolved));found=[];resultPage=0;lastResultsRender=0;$('resultPagination').classList.add('hidden');$('results').replaceChildren();$('resultCount').textContent='0';$('empty').classList.add('hidden');$('statusMessage').classList.add('hidden');$('progress').classList.remove('hidden');$('progressTitle').textContent='准备求解…';$('progressDetail').textContent='整理目标技能与合法候选';started=Date.now();$('timer').textContent='0s';setBusy(true);clock=setInterval(()=>$('timer').textContent=Math.floor((Date.now()-started)/1000)+'s',250);
 const embeddedWorker=$('embeddedWorker'),embeddedWasm=$('embeddedWasm');
 let sourceURL;
 if(embeddedWorker){const bytes=Uint8Array.from(atob(embeddedWorker.textContent.trim()),c=>c.charCodeAt(0));sourceURL=URL.createObjectURL(new Blob([new TextDecoder().decode(bytes)],{type:'text/javascript'}));}
 const wasmBinary=embeddedWasm?Uint8Array.from(atob(embeddedWasm.textContent.trim()),c=>c.charCodeAt(0)):null;
 let job;
 job=ForgePool.create({data,request:activeRequest,inventory:inventoryStock?.raw,workerCount:2,createWorker:()=>{
  const current=new Worker(sourceURL||'./worker.js');
  if(!wasmBinary)return current;
  const send=current.postMessage.bind(current);current.postMessage=message=>send(message.phase==='elite'?message:{...message,wasmBinary});return current;
 },onProgress:p=>{
  if(p.phase==='result'||p.phase==='withdraw'){
   const existing=found.findIndex(r=>ForgeEngine.resultIdentity(r)===p.key);
   if(p.phase==='withdraw'){if(existing>=0)found.splice(existing,1)}
   else if(existing<0)found.push(p.result);
   else found[existing]=p.result;
   if(p.phase==='withdraw'||Date.now()-lastResultsRender>250)renderResults();
  }
  if(p.message)$('progressTitle').textContent='计算 '+(p.workerIndex+1)+' / 2 · '+p.message;
  if(p.phase==='model')$('progressDetail').textContent='双Worker · 第'+p.stage+'轮 · '+p.armors+'件防具 · '+p.charms+'枚护石候选';
  if(p.phase==='solve')$('progressDetail').textContent=(p.neighborhood?'局部换装':'整数求解')+' · 当前模型 '+p.variables.toLocaleString()+' 个决策变量';
 }});
 worker={terminate:()=>job.cancel()};
 job.promise.then(r=>{
  if(sourceURL)URL.revokeObjectURL(sourceURL);
  if(worker?.jobId!==job)return;found=r.results;finish();$('statusMessage').classList.remove('hidden');
  const interval=r.interval,waiting=r.results.filter(ForgeArmorReview.pending).length;
  const labels={defense:'基础防御',skillsAsc:'新增技能等级',skillsDesc:'新增技能等级',skillCostAsc:'新增技能费用',skillCostDesc:'新增技能费用',unusedSlotsDesc:'空余孔位等级总和',resistanceSumAsc:'耐性总和',resistanceSumDesc:'耐性总和'};
  const quality=interval?' · '+labels[interval.order]+'最佳 '+interval.best+'，理论'+(interval.minimize?'下限 ':'上限 ')+interval.value+(interval.gap?'，最多还能改善 '+interval.gap:'，已达到该指标的理论界限'):'';
  $('statusMessage').textContent=(r.results.length?'已确认 '+(r.results.length-waiting)+' 套'+(waiting?' · 待确认 '+waiting+' 套':'')+' · 用时 '+(r.elapsedMs/1000).toFixed(1)+' 秒'+quality+(r.domainExhausted?' · 当前搜索范围已枚举完毕':''):'本次搜索尚未找到可行方案。可延长时限或检查技能目标，这不表示全局无解。')+(r.removed?' · 已排除 '+r.removed+' 个不可达候选':'')+(r.errors.length?' '+r.errors.join('，'):'');
  if(!found.length)$('empty').classList.remove('hidden');else reviewFound();
 });
 worker.jobId=job;
}
function downloadJSON(filename,payload){const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),500);}
function exportResult(index){downloadJSON('sunbreak-loadout-'+(index+1)+'.json',{...ForgeConfig.payload(data,activeRequest),dataVersion:data.meta.version,result:found[index]});}
function closeShareImage(){shareGeneration++;if(pendingShareImage?.url)URL.revokeObjectURL(pendingShareImage.url);pendingShareImage=null;$('shareImagePreview').src='';}
async function shareResult(index){
 const source=found[index];if(!source){toast('该方案已更新，请重新选择');return;}
 closeShareImage();const generation=shareGeneration,request=JSON.parse(JSON.stringify(activeRequest)),result=JSON.parse(JSON.stringify(source));
 $('shareImagePreview').classList.add('hidden');$('shareImageError').classList.add('hidden');$('sharePlanCode').value='';$('downloadShareImage').disabled=true;$('copyPlanCode').disabled=true;$('shareImageStatus').textContent='正在生成完整图片与方案二维码…';$('shareImageDialog').showModal();
 try{
  if(request.options?.ownedOnly)ForgeInventory.validateResult(data,inventoryStock,request,result);
  const shared=await ForgeShare.encode(data,request,result);if(document.fonts?.ready)await document.fonts.ready;
  if(generation!==shareGeneration)return;const image=ForgeShare.renderImage(data,shared),blob=await new Promise((resolve,reject)=>image.canvas.toBlob(b=>b?resolve(b):reject(new Error('浏览器无法生成图片')),'image/png'));
  if(generation!==shareGeneration)return;const url=URL.createObjectURL(blob);pendingShareImage={blob,url,shared};$('shareImagePreview').src=url;$('shareImagePreview').classList.remove('hidden');$('sharePlanCode').value=shared.token;$('downloadShareImage').disabled=false;$('copyPlanCode').disabled=false;
  $('shareImageStatus').textContent='完整分享图 '+image.width+' × '+image.height+' · 方案 '+shared.id.slice(0,16)+' · 外部扫码可访问GitHub项目，图片或完整扫码链接可导入方案'+(request.options?.ownedOnly?' · 已转为不依赖库存的预设装备方案':'');
 }catch(e){if(generation!==shareGeneration)return;$('shareImageError').textContent=e.message;$('shareImageError').classList.remove('hidden');$('shareImageStatus').textContent='生成失败，请重试或使用方案JSON分享。';}
}
function openPlanImport(){
 if(busy){toast('请先停止搜索再导入');return;}planReadGeneration++;$('planText').value='';$('planFile').value='';$('planFileStatus').textContent='';$('planError').classList.add('hidden');$('applyPlan').disabled=false;
 $('planSummary').textContent='恢复具体装备、炼化、护石与插珠，直接显示已校验方案；同时固定装备与炼化，便于继续修改。';$('planDialog').showModal();
}
async function readPlanFile(file){
 const generation=++planReadGeneration;$('applyPlan').disabled=true;$('planError').classList.add('hidden');$('planFileStatus').textContent='正在读取并校验方案…';
 try{
  const text=await ForgeShare.readFile(file),shared=await parsePlanText(text);if(generation!==planReadGeneration)return;
  $('planText').value=shared.token;$('planSummary').textContent=data.weapons.find(w=>w.id===shared.result.weaponId).name+'\n'+shared.result.pieces.map(p=>p.name).join(' / ')+'\n方案指纹：'+shared.id.slice(0,16);$('planFileStatus').textContent='已识别并校验，点击“导入并显示方案”完成导入。';
 }catch(e){if(generation!==planReadGeneration)return;$('planError').textContent=e.message;$('planError').classList.remove('hidden');$('planFileStatus').textContent='读取失败，可重新选择图片或粘贴方案码。';}
 finally{if(generation===planReadGeneration)$('applyPlan').disabled=false;}
}
async function applyPlan(){
 if(busy){toast('请先停止搜索再导入');return;}const generation=++planReadGeneration;$('applyPlan').disabled=true;$('planError').classList.add('hidden');
 try{
  const shared=await parsePlanText($('planText').value);if(generation!==planReadGeneration)return;
  state=shared.request;activeRequest=JSON.parse(JSON.stringify(state));found=[shared.result];resultPage=0;
  const w=data.weapons.find(w=>w.id===state.weaponId);$('weaponType').value=w.type;$('rarity').value=w.rarity===10?'10':'all';$('weaponSearch').value='';syncOptions();renderWeapons();renderTargets();renderResults();save();$('empty').classList.add('hidden');$('progress').classList.add('hidden');$('statusMessage').classList.remove('hidden');$('statusMessage').textContent=(shared.result.verified?'已导入并校验方案 ':'已导入，炼化路径待确认 ')+shared.id.slice(0,16)+'；装备、炼化和护石已固定，可直接查看或继续修改。';$('planDialog').close();toast('已恢复同一套方案，无需重新搜索');reviewFound();
 }catch(e){if(generation!==planReadGeneration)return;$('planError').textContent=e.message;$('planError').classList.remove('hidden');}
 finally{if(generation===planReadGeneration)$('applyPlan').disabled=false;}
}
function renderModTemplate(){
 renderFixed();renderRampage();weaponOptionsUI?.render();
 $('clearMod').classList.toggle('hidden',!modTemplate);
 const w=modTemplate&&data.weapons.find(w=>ForgeMod.equipmentToGame(w.id)===modTemplate.inventoryList[0].IdVal);
 $('modTemplateStatus').textContent=modTemplate?'当前模板：'+modTemplate.mySetInfo.Name+' · '+w.typeName+'。可导出同类型武器的配装。':'导入同武器类型的模板后，可将计算结果导出到游戏。';
}
function openModImport(){if(busy){toast('请先停止搜索再导入');return;}importFiles.mod.reset();$('modText').value='';$('modError').classList.add('hidden');$('modDialog').showModal();$('modText').focus();}
function applyMod(mode){
 try{
  if(busy)throw new Error('请先停止搜索再导入');
  const imported=ForgeMod.importInto(data,state,$('modText').value,mode,ForgeEngine);
  // Parse everything before applying either state, so failures never replace a template.
  modTemplate=imported.template;
  state=imported.state;const w=data.weapons.find(w=>w.id===state.weaponId);$('weaponType').value=w.type;$('rarity').value=w.rarity===10?'10':'all';$('weaponSearch').value='';syncOptions();renderWeapons();renderTargets();changed();
  let stored=true;try{localStorage.setItem('sunbreak-forge-mod-template-v1',JSON.stringify(modTemplate));}catch{stored=false;}
  renderModTemplate();$('modDialog').close();toast((mode==='full'?'已同步武器与'+state.skills.length+'项技能，并保存模板':'已保存模板并同步武器，目标技能和搜索选项保持当前值')+(stored?'':'；本次会话有效，浏览器存储空间不足'));
  const notes=[...(imported.loadout?.warnings||[])];if(imported.loadout?.stormsoul)notes.push('已将风雷合一的防具原生技能加成同步为目标等级；当前求解仍按基础技能等级搜索，可能偏保守。');
  if(notes.length){$('statusMessage').classList.remove('hidden');$('statusMessage').textContent=notes.join('；');}
 }catch(e){$('modError').textContent=e.message;$('modError').classList.remove('hidden');}
}
function exportMod(index){
 try{
  if(!modTemplate)throw new Error('请先粘贴导入一份同武器类型的Mod模板');
  if(!found[index])throw new Error('该配装结果已更新，请重新选择');
  if(ForgeArmorReview.pending(found[index]))throw new Error('炼化路径仍待确认，暂不能导出 Mod');
  const weapon=data.weapons.find(w=>w.id===found[index].weaponId),source=data.weapons.find(w=>ForgeMod.equipmentToGame(w.id)===modTemplate.inventoryList[0].IdVal);
  if(weapon.type!==source.type)throw new Error('请先导入'+weapon.typeName+'模板后再导出');
  pendingModExport={template:modTemplate,result:found[index],request:activeRequest,index:index+1};
  $('ownedExportSlotWrap').classList.remove('hidden');$('ownedExportSlot').value=String(index+1);
  $('modExportName').value=(modTemplate.mySetInfo.Name.trim()||'工房配装').slice(0,70);$('modExportError').classList.add('hidden');$('modExportDialog').showModal();$('modExportName').focus();
 }
 catch(e){toast(e.message);if(!modTemplate&&!busy)openModImport();}
}
function confirmModExport(){
 try{
  if(!pendingModExport)throw new Error('请重新选择要导出的配装');
  const p=pendingModExport;
  if(!found.includes(p.result)||activeRequest!==p.request||modTemplate!==p.template||ForgeArmorReview.pending(p.result))throw Error('配装或模板已更新，请重新选择要导出的配装');
  const out=p.request.options.ownedOnly?ForgeInventory.exportPlan(data,inventoryStock,p.template,p.result,p.request,{index:+$('ownedExportSlot').value,name:$('modExportName').value}):ForgeMod.exportLoadout(data,p.template,p.result,p.request,ForgeEngine,{index:+$('ownedExportSlot').value,name:$('modExportName').value});
  downloadJSON(out.filename,out.payload);$('modExportDialog').close();pendingModExport=null;toast('已下载 '+out.filename+'，请放入 '+out.directory);
 }catch(e){$('modExportError').textContent=e.message;$('modExportError').classList.remove('hidden');}
}

function syncSearchMode(){
 $('limit').disabled=busy||state.options.searchMode==='time';
 $('searchModeHint').textContent=state.options.searchMode==='time'?'全局搜索与局部换装共享已确认方案，按下方指标优化。忽略数量上限，超时不保证全局最优。':'只计算已确认方案，达到指定数量或时限后结束。';
}
function renderResults(){
 lastResultsRender=Date.now();found.sort((a,b)=>Number(b.verified)-Number(a.verified)||ForgeEngine.compareResults(a,b,state.options.resultSort));
 const pages=Math.max(1,Math.ceil(found.length/PAGE_SIZE));resultPage=Math.max(0,Math.min(resultPage,pages-1));
 $('results').replaceChildren();found.slice(resultPage*PAGE_SIZE,(resultPage+1)*PAGE_SIZE).forEach((r,i)=>renderResult(r,resultPage*PAGE_SIZE+i));
 $('resultCount').textContent=found.length;$('resultPagination').classList.toggle('hidden',found.length<=PAGE_SIZE);
 $('resultPageInfo').textContent='第 '+(resultPage+1)+' / '+pages+' 页 · 共 '+found.length+' 套';$('previousResults').disabled=resultPage===0;$('nextResults').disabled=resultPage>=pages-1;
}
function renderFixed(){
 const fixed=state.options.fixedArmors||{},limits=state.options.augmentLimits||{};
 $('fixedEquipment').innerHTML=ForgeEngine.PARTS.map(part=>{
  const owned=state.options.ownedOnly&&inventoryStock?.byKey.get(state.ownedArmorKeys?.[part]),p=owned?{id:owned.base.id}:fixed[part],a=p&&data.armors.find(a=>a.id===p.id),count=Array.isArray(p?.atoms)?p.atoms.reduce((n,t)=>n+t.count,0):0;
  return '<div class="fixed-row"><div class="fixed-row-head"><strong>'+ForgeEngine.PART_NAMES[part]+'</strong><button class="text-button" data-edit-armor="'+part+'">'+(a?'编辑固定':'指定装备')+'</button>'+(a?(Array.isArray(p.atoms)?'<button class="text-button" data-unlock-augment="'+part+'">解除炼化固定</button>':'')+'<button class="text-button" data-unlock-armor="'+part+'">解除装备固定</button>':'')+'</div><div class="fixed-name">'+(owned?esc(owned.name)+' · 固定库存箱位 '+(owned.index+1):a?esc(a.name)+(Array.isArray(p.atoms)?(count?' · 固定'+count+'条炼化'+(p.augmentMode?' · '+esc(ForgeEngine.AUGMENT_MODES[p.augmentMode]):''):' · 固定为无炼化'):' · 炼化自动搜索'):'自动选择装备与炼化')+'</div><label class="fixed-limit">最多新增正面词条<select data-augment-limit="'+part+'" aria-label="'+ForgeEngine.PART_NAMES[part]+'最多新增正面词条">'+Array.from({length:8},(_,n)=>'<option value="'+n+'" '+((limits[part]??7)===n?'selected':'')+'>'+n+'条</option>').join('')+'</select></label></div>';
 }).join('');
 const ownedCharm=state.options.ownedOnly&&inventoryStock?.byKey.get(state.ownedCharmKey),c=ownedCharm?.charm||state.options.fixedCharm;$('fixedCharmSummary').textContent=c?'已固定：'+c.skills.map(s=>skill(s.skill_id).name+' '+s.level).join(' / ')+' · 孔位 '+(c.slots.join('-')||'无'):'护石由工房搜索';
 $('clearCharm').classList.toggle('hidden',!c);$('lockModEquipment').disabled=busy||!modTemplate;
}
function armorChoices(){
 return data.armors.filter(a=>a.part===armorEditor.part&&!(state.options.sex==='MaleOnly'&&a.sex==='FemaleOnly')&&!(state.options.sex==='FemaleOnly'&&a.sex==='MaleOnly')&&!(state.options.rank==='Master'&&a.rank!=='Master'));
}
function renderArmorChoices(){
 const q=$('armorSearch').value.trim().toLowerCase(),available=armorChoices().filter(a=>!q||a.name.toLowerCase().includes(q));
 const next=available.some(a=>a.id===armorEditor.id)?armorEditor.id:(available[0]?.id||'');
 if(next!==armorEditor.id){armorEditor.id=next;armorEditor.atoms=[];}
 $('armorSelect').innerHTML=available.length?available.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.name)+' · RARE '+a.rarity+'</option>').join(''):'<option value="">没有匹配防具</option>';
 $('armorSelect').value=armorEditor.id;$('armorSelect').disabled=!available.length;renderArmorEditor();
}
function modeSummary(p){
 return (p.compatibleModes||[]).map(k=>ForgeEngine.AUGMENT_MODES[k]+(p.reachability?.pending?.includes(k)?'（待确认）':'')).join(' / ');
}
function editorRequest(){
 const fixedArmors={...state.options.fixedArmors};delete fixedArmors[armorEditor.part];
 return {...state,options:{...state.options,fixedArmors}};
}
function atomChoices(a,mode='normal'){
 const result=[];
 for(const raw of data.atoms.filter(x=>x.pool===a.pool)){
  if(!ForgeEngine.modeAllowed(raw,mode,a.pool)||!state.options.defenseFallback&&ForgeEngine.isDedicatedFallback(raw))continue;
  if(raw.category===20){
   if(a.pool===13)continue;
   const skills=raw.cost<0?a.skills.map(s=>skill(s.skill_id)):data.skills.filter(s=>s.cost===raw.cost);
   for(const s of skills){const value=raw.cost<0?-1:1;result.push({atom:{atomId:raw.id,skillId:s.id,value,count:1},label:s.name+' '+(value>0?'+1':'−1')+' · cost '+raw.cost});}
  }else if([13,14,15,19].includes(raw.category))for(const v of raw.values){
   if(v.weight<=0)continue;
   const atom={atomId:raw.id,value:v.value,valueIndex:v.value_index,count:1};
   if(raw.category===13)atom.attribute='defense';
   if([14,15].includes(raw.category))atom.attribute=['fire','water','thunder','ice','dragon'][Math.floor((raw.id-89)/10)];
   const names={fire:'火耐性',water:'水耐性',thunder:'雷耐性',ice:'冰耐性',dragon:'龙耐性',defense:'防御'};
   result.push({atom,label:(ForgeEngine.isDedicatedFallback(raw)?'兜底专用 · ':raw.id===61?'插槽特化 · ':raw.category===15?'技能特化 · ':'')+(raw.category===19?'孔位增长':names[atom.attribute])+' '+(v.value>0?'+':'')+v.value+' · cost '+raw.cost});
  }
 }
 return result;
}
function stopEditorReview(){editorReview?.stop();editorReview=null}
let alternativeClient=null,alternativeVersion=0,alternativeTimer;
function stopAlternatives(){
 alternativeVersion++;
 if(alternativeTimer!=null){clearTimeout(alternativeTimer);alternativeTimer=null}
 alternativeClient?.stop();alternativeClient=null;
}
function resetAlternatives(){
 stopAlternatives();
 $('equivalentChoices').innerHTML='';$('equivalentStatus').textContent='';
 $('equivalentTools').classList.add('hidden');
 armorEditor.replacements=null;
}
function replaceArmorAtoms(atoms,mode){
 const prior={atoms:armorEditor.atoms,mode:armorEditor.mode};
 armorEditor.undo=armorEditor.undo||prior;
 armorEditor.atoms=atoms.map(t=>({...t}));armorEditor.mode=mode;
 renderArmorEditor(true);
}
function displayAlternatives(){
 const {items,target,limited,unresolved,other}=armorEditor.replacements;
 const res=target.finalResistances;
 const panel='防御 '+target.finalDefense+' · 火 '+res.fire+' / 水 '+res.water+' / 雷 '+res.thunder+' / 冰 '+res.ice+' / 龙 '+res.dragon+' · 孔位 '+(target.slots.join('–')||'无');
 const order=$('equivalentSort').value;
 const value=v=>order==='cost'?v.cost:order==='changes'?v.changes:order==='steps'?(v.reachability.path||[]).reduce((n,t)=>n+(t.repeat||1),0):v.records;
 items.sort((a,b)=>value(a)-value(b)||a.records-b.records||a.changes-b.changes||a.cost-b.cost);
 $('equivalentSortBox').classList.toggle('hidden',items.length<2);
 $('equivalentStatus').textContent=items.length?
  '找到 '+items.length+' 个同面板方案，所有技能等级不变。'+panel+'。'+(limited?'仅展示本轮已确认的部分方案。':''):
  (limited||unresolved?'本轮未找到已确认的替代方案，仍有组合未核实。':'本轮没有找到其他可用组合。');
 $('equivalentChoices').innerHTML=items.map((v,i)=>{
  const mode=v.reachability.mode;
  const title=!v.records?'无炼化':ForgeEngine.AUGMENT_MODES[mode];
  const rows=v.atoms.map(t=>'<span>'+augmentedLabel(t)+(t.fallback?'（收尾）':'')+'</span>').join('');
  return '<section class="equivalent-card"><div class="equivalent-top"><strong>方案 '+(i+1)+' · '+title+'</strong><button type="button" class="outline-button" data-apply-equivalent="'+i+'">'+(other?'切换方式并采用':'采用此方案')+'</button></div>'+
   '<div class="equivalent-atoms">'+(rows||'清空相消的词条')+'</div><p>词条 '+target.records+' → '+v.records+' 条　费用 '+target.cost+' → '+v.cost+'　改动 '+v.changes+' 条</p>'+armorPathHTML(v)+'</section>';
 }).join('');
}
function findAlternatives(other=false,delayed=false){
 stopAlternatives();
 const version=alternativeVersion,editor=armorEditor,request=editorRequest();
 const piece={id:editor.id,atoms:editor.atoms,augmentMode:other?'auto':editor.mode};
 editor.replacements=null;
 $('equivalentSortBox').classList.add('hidden');$('equivalentChoices').innerHTML='';
 $('equivalentStatus').textContent=other?'正在检查其他炼化方式…':'正在寻找同面板方案…';
 const run=async()=>{
  if(version!==alternativeVersion||editor!==armorEditor)return;
  alternativeTimer=null;
  try{
   const client=alternativeClient=ForgeArmorReview.create(data);
   const answer=await client.alternatives(request,piece,other?editor.mode:undefined);
   if(version!==alternativeVersion||editor!==armorEditor||answer.cancelled)return;
   if(answer.error||!answer.alternatives)throw Error(answer.error||'本轮查找未完成');
   const r=answer.alternatives;
   if(other)r.items=r.items.filter(v=>v.records&&v.reachability.mode!==editor.mode);
   $('equivalentSort').value=other?'changes':'records';
   editor.replacements={...r,other};
   displayAlternatives();
  }catch(e){if(version===alternativeVersion)$('equivalentStatus').textContent='未能完成查找 · '+e.message}
  finally{if(version===alternativeVersion){alternativeClient?.stop();alternativeClient=null}}
 };
 if(delayed)alternativeTimer=setTimeout(run,240);else run();
}
function setupAlternatives(){
 const allow=armorEditor.atoms.length>0&&state.options.augment!==false&&!state.options.ownedOnly;
 $('equivalentTools').classList.toggle('hidden',!allow&&!armorEditor.undo);
 $('findEquivalent').classList.toggle('hidden',!allow);
 $('otherEquivalent').classList.toggle('hidden',!allow||armorEditor.mode==='auto');
 $('undoEquivalent').classList.toggle('hidden',!armorEditor.undo);
 $('equivalentSortBox').classList.add('hidden');
 return allow;
}
$('findEquivalent').onclick=()=>findAlternatives();
$('otherEquivalent').onclick=()=>findAlternatives(true);
$('equivalentSort').onchange=()=>{if(armorEditor.replacements)displayAlternatives()};
$('equivalentChoices').onclick=event=>{
 const button=event.target.closest('[data-apply-equivalent]'),list=armorEditor?.replacements;
 if(!button||!list)return;
 const v=list.items[+button.dataset.applyEquivalent];if(!v)return;
 const mode=list.other?v.reachability.mode:armorEditor.mode;
 try{
  const source=ForgeEngine.armorPanel(data,armorEditor);
  const piece={id:armorEditor.id,atoms:v.atoms,augmentMode:mode};
  if(!ForgeEngine.sameArmorPanel(source,v)||!ForgeEngine.sameArmorPanel(source,ForgeEngine.armorPanel(data,piece)))throw Error('原始面板已变化，请重新查找');
  // Run the same full editor validation again, including asynchronous review.
  replaceArmorAtoms(v.atoms,mode);
 }catch(e){$('equivalentStatus').textContent=e.message}
};
$('undoEquivalent').onclick=()=>{
 const saved=armorEditor.undo;if(!saved)return;
 armorEditor.atoms=saved.atoms;armorEditor.mode=saved.mode;renderArmorEditor();
};

function renderArmorEditor(keepUndo=false){
 resetAlternatives();if(keepUndo!==true)armorEditor.undo=null;
 stopEditorReview();armorEditor.checked=null;
 const a=data.armors.find(a=>a.id===armorEditor.id);$('saveArmor').disabled=!a;
 const fixedAugment=$('fixArmorAugment').checked;$('armorAugmentFields').classList.toggle('hidden',!fixedAugment);
 if(!a){armorEditor.choices=[];$('armorDetails').textContent='没有匹配防具，请修改搜索文字。';$('armorAtoms').innerHTML='';$('addArmorAtom').disabled=true;return;}
 const select=$('armorAugmentMode');
 for(const opt of Array.from(select.options||[]))opt.disabled=['skills','slots'].includes(opt.value)&&!(a.pool>=1&&a.pool<=6);
 if(!(a.pool>=1&&a.pool<=6)&&['skills','slots'].includes(armorEditor.mode))armorEditor.mode='auto';
 select.value=armorEditor.mode;
 $('armorModeHelp').textContent=({auto:'开启防御兜底时检查生成路径。指定方式可查看该方式的一条可行路径。',normal:'只使用常规词条和允许的防御收尾。',skills:'须有一条特化耐性 −7。被扣的原生技能可能已相消。',slots:'须有孔位 +1 或 +2。防御 −25 和被扣的技能可能已相消。',stable:'只允许正防御、正耐性和扩孔，至少保留一条非收尾的正防御。'})[armorEditor.mode];
 armorEditor.choices=atomChoices(a,armorEditor.mode);
 $('armorDetails').innerHTML='基础防御 '+a.defense+' · 原始孔位 '+(a.slots.join('-')||'无')+' · 炼化预算 '+a.budget+'<br>'+a.skills.map(s=>esc(skill(s.skill_id).name)+' '+s.level).join(' / ');
 $('armorAtoms').innerHTML=armorEditor.atoms.map((t,i)=>{
  const match=armorEditor.choices.findIndex(c=>c.atom.atomId===t.atomId&&c.atom.skillId===t.skillId&&c.atom.value===t.value&&(c.atom.valueIndex??0)===(t.valueIndex??0));
  return '<div class="atom-editor-row"><select data-atom="'+i+'" aria-label="第'+(i+1)+'条炼化">'+(match<0?'<option selected disabled value="">当前方式不支持 · '+augmentedLabel(t)+'</option>':'')+armorEditor.choices.map((c,j)=>'<option value="'+j+'" '+(j===match?'selected':'')+'>'+esc(c.label)+'</option>').join('')+'</select><input data-atom-count="'+i+'" type="number" min="1" max="7" value="'+t.count+'" aria-label="词条数量"><button data-remove-atom="'+i+'" aria-label="删除词条">×</button></div>';
 }).join('');$('addArmorAtom').disabled=!fixedAugment||!armorEditor.choices.length||armorEditor.atoms.reduce((n,t)=>n+t.count,0)>=7;
 updateArmorValidation();
}
function updateArmorValidation(){
 const el=$('armorValidation'),preview=$('armorPathPreview'),save=$('saveArmor');
 preview.innerHTML='';el.classList.remove('error');$('equipmentError').classList.add('hidden');
 if(!$('fixArmorAugment').checked){el.textContent='';return}
 const allow=setupAlternatives();
 const suggest=()=>{if(allow&&!alternativeClient&&alternativeTimer==null&&!armorEditor.replacements)findAlternatives(false,true)};
 const q=editorRequest(),piece={id:armorEditor.id,augmentMode:armorEditor.mode,atoms:armorEditor.atoms};
 function show(v){
  const proof=v.reachability;
  preview.innerHTML=armorPathHTML(v);
  el.textContent=(proof.status==='unknown'?'路径待确认':state.options.defenseFallback?(v.records?'生成路径校验通过':'未炼化 · 校验通过'):'宽松校验通过')+' · '+v.records+' / 7条 · cost '+v.cost+' / '+v.budget+(v.records?' · 相符方式 '+modeSummary(v):'');
 }
 function fail(message){preview.innerHTML='';el.textContent=message;el.classList.add('error');save.disabled=true;suggest()}
 try{
  const v=ForgeEngine.evaluateArmor(data,q,piece);
  show(v);
  if(v.reachability.status==='unknown')suggest();
  if(!v.reachability.pending?.length||v.reachability.reason==='table')return;
  const client=editorReview=ForgeArmorReview.create(data);
  save.disabled=true;
  el.textContent='正在后台复核生成路径…';
  client.check(q,piece,(tier,mode)=>{
   if(client===editorReview)el.textContent=tierText(tier)+' · '+ForgeEngine.AUGMENT_MODES[mode];
  }).then(r=>{
   if(client!==editorReview||r.cancelled)return;
   stopEditorReview();
   if(r.invalid){fail(r.error);return}
   save.disabled=false;
   armorEditor.checked=r.verified||v;show(armorEditor.checked);
   if(r.error)el.textContent+=' · '+r.error;
  });
 }catch(e){fail(e.message)}
}
function openArmor(part){
 if(busy)return;const fixed=state.options.fixedArmors?.[part];armorEditor={part,id:fixed?.id,mode:fixed?.augmentMode||'auto',atoms:JSON.parse(JSON.stringify(fixed?.atoms||[]))};
 if(!armorEditor.id)armorEditor.id=armorChoices()[0]?.id;if(!armorEditor.id){toast('没有符合当前性别和位阶的防具');return;}
 $('fixArmorAugment').checked=Array.isArray(fixed?.atoms);
 $('equipmentTitle').textContent='指定'+ForgeEngine.PART_NAMES[part]+'与炼化';$('armorSearch').value='';$('equipmentError').classList.add('hidden');renderArmorChoices();$('equipmentDialog').showModal();
}
function acceptArmor(){
 if($('saveArmor').disabled)return;
 try{
  let p={id:armorEditor.id};ForgeEngine.validateArmorSelection(data,state,p);
  if($('fixArmorAugment').checked){const v=armorEditor.checked||ForgeEngine.evaluateArmor(data,editorRequest(),{...p,augmentMode:armorEditor.mode,atoms:armorEditor.atoms});p.atoms=v.reachability.status==='unknown'?armorEditor.atoms:v.atoms;if(v.records&&armorEditor.mode!=='auto')p.augmentMode=armorEditor.mode;}
  delete state.ownedArmorKeys?.[armorEditor.part];state.options.fixedArmors[armorEditor.part]=JSON.parse(JSON.stringify(p));renderFixed();changed();$('equipmentDialog').close();toast(Array.isArray(p.atoms)?'已固定防具与炼化':'已固定防具，炼化自动搜索');
 }catch(e){$('equipmentError').textContent=e.message;$('equipmentError').classList.remove('hidden');}
}
function legalUserCharm(skills,slots){
 if(!skills.length)throw new Error('请至少选择一个护石技能');
 const c={id:'user',name:'指定护石',skills,slots:[...slots].filter(Boolean).sort((a,b)=>b-a)};
 for(const [method,m] of Object.entries(data.melding.methods)){
  const candidate={...c,method,pattern:m.pattern};try{ForgeEngine.validateCharm(data,candidate);return candidate;}catch{}
 }
 // Fixed gifts can have a combination unsupported by random melding.
 for(const f of data.fixedCharms)if(JSON.stringify(f.skills)===JSON.stringify(c.skills)&&JSON.stringify(f.slots)===JSON.stringify(c.slots))return {id:f.id,name:f.name_zh,skills:f.skills,slots:f.slots,fixed:true};
 throw new Error('这组护石技能、等级和孔位不在合法数据支持中');
}
function renderCharmSkillOptions(index){
 const select=$('charmSkill'+index),selected=select.value;
 const query=$('charmSkillSearch'+index).value.trim().toLowerCase();
 const available=[...data.skills].sort((a,b)=>a.id-b.id).filter(s=>!query||s.name.toLowerCase().includes(query)||(s.nameEn||'').toLowerCase().includes(query));
 const next=available.some(s=>String(s.id)===selected)?selected:(query&&available.length?String(available[0].id):'');
 select.innerHTML=available.length?'<option value="">'+(index?'无第二技能':'请选择技能')+'</option>'+available.map(s=>'<option value="'+s.id+'">'+esc(s.name)+'</option>').join(''):'<option value="">没有匹配技能</option>';
 select.value=next;select.disabled=!available.length;
 $('saveCharm').disabled=[0,1].some(i=>$('charmSkill'+i).disabled);
}
function openCharm(){
 if(busy)return;const c=state.options.fixedCharm;
 $('charmFields').innerHTML=[0,1].map(i=>'<div class="charm-editor-row"><div><label for="charmSkill'+i+'">第'+(i+1)+'技能</label><label class="search-box charm-skill-search"><span>⌕</span><input id="charmSkillSearch'+i+'" data-charm-skill-search="'+i+'" type="search" placeholder="搜索技能中文或英文…" aria-label="搜索护石第'+(i+1)+'技能" autocomplete="off"></label><select id="charmSkill'+i+'"></select></div><label>等级<input id="charmLevel'+i+'" class="charm-level" type="number" min="1" max="7" value="'+(c?.skills[i]?.level||1)+'"></label></div>').join('')+'<div class="charm-slots">'+[0,1,2].map(i=>'<label>第'+(i+1)+'孔<select id="charmSlot'+i+'">'+[0,1,2,3,4].map(n=>'<option value="'+n+'" '+((c?.slots[i]||0)===n?'selected':'')+'>'+(n?n+'级':'无孔')+'</option>').join('')+'</select></label>').join('')+'</div>';
 for(let i=0;i<2;i++){$('charmSkillSearch'+i).value='';$('charmSkill'+i).innerHTML='<option value="">请选择技能</option>'+(c?.skills[i]?'<option value="'+c.skills[i].skill_id+'">'+esc(skill(c.skills[i].skill_id).name)+'</option>':'');$('charmSkill'+i).value=c?.skills[i]?String(c.skills[i].skill_id):'';renderCharmSkillOptions(i);}
 $('charmError').classList.add('hidden');$('charmDialog').showModal();
}
function acceptCharm(){
 try{
  if([0,1].some(i=>$('charmSkill'+i).disabled))throw new Error('没有匹配技能，请先修改搜索文字');
  const skills=[];for(let i=0;i<2;i++){const id=$('charmSkill'+i).value;if(id!=='')skills.push({skill_id:+id,level:+$('charmLevel'+i).value});}
  delete state.ownedCharmKey;state.options.fixedCharm=legalUserCharm(skills,[0,1,2].map(i=>+$('charmSlot'+i).value));state.options.noCharm=false;$('noCharm').checked=false;renderFixed();changed();$('charmDialog').close();
 }catch(e){$('charmError').textContent=e.message;$('charmError').classList.remove('hidden');}
}
function lockResult(index){
 if(busy){toast('请先停止搜索，再固定结果');return;}const r=found[index];if(!r)return;if(r.owned){state.ownedArmorKeys=Object.fromEntries(ForgeEngine.PARTS.map(p=>[p,ForgeInventory.entryKey(r.owned.armors[p].box,r.owned.armors[p].index)]));if(!r.owned.charm.empty)state.ownedCharmKey=ForgeInventory.entryKey(r.owned.charm.box,r.owned.charm.index);renderFixed();changed();toast('已固定这套具体库存实例；03解除对应部位可重新搜索');return;}
 const next=JSON.parse(JSON.stringify(state));next.options.fixedArmors=Object.fromEntries(r.pieces.map(p=>[p.part,{id:p.id,...(p.augmentMode&&p.augmentMode!=='auto'?{augmentMode:p.augmentMode}:{}),atoms:p.atoms}]));
 if(!r.charm.empty){next.options.fixedCharm=r.charm;next.options.noCharm=false;}else {delete next.options.fixedCharm;next.options.noCharm=true;}
 try{if(r.presetEquipment){next.options.presetEquipment=true;ForgeInventory.validatePreset(data,next,r);}else ForgeEngine.validateRestrictions(data,next);state=ForgeConfig.normalize(data,next);syncOptions();changed();toast('已固定这套防具、炼化和护石');}catch(e){toast(e.message);}
}
function openTemplateLocks(){
 if(!modTemplate){toast('请先导入 Mod 模板');return;}
 $('templateLockChoices').innerHTML=ForgeEngine.PARTS.map((part,i)=>{const a=data.armors.find(a=>a.id===ForgeMod.equipmentFromGame(modTemplate.inventoryList[i+1].IdVal));return '<label class="template-lock-choice"><input type="checkbox" data-template-part="'+part+'" checked>'+ForgeEngine.PART_NAMES[part]+' · '+esc(a.name)+'</label><label class="template-lock-choice"><input type="checkbox" data-template-augment="'+part+'" checked>同时固定该件炼化</label>';}).join('')+'<label class="template-lock-choice"><input type="checkbox" data-template-part="charm" checked>护石</label>';
 $('templateLocksError').classList.add('hidden');$('templateLocksDialog').showModal();
}
function acceptTemplateLocks(){
 try{
  const checked=[...$('templateLockChoices').querySelectorAll('input:checked')],selected=checked.map(x=>x.dataset.templatePart),augmented=new Set(checked.map(x=>x.dataset.templateAugment)),next=JSON.parse(JSON.stringify(state));
  for(let i=0;i<5;i++){
   const part=ForgeEngine.PARTS[i];if(!selected.includes(part))continue;const item=modTemplate.inventoryList[i+1],id=ForgeMod.equipmentFromGame(item.IdVal),a=data.armors.find(a=>a.id===id),atoms=[];
   if(augmented.has(part)&&item.CustomEnable)for(const t of item.CustomBuildup){if(!t.Id)continue;const raw=data.atoms.find(v=>v.pool===a.pool&&v.id===t.Id),v=raw?.values.find(v=>v.value_index===t.ValueIndex);if(!v)throw new Error('模板含未知炼化数值');const atom={atomId:t.Id,value:v.value,count:1};if(raw.category===20)atom.skillId=ForgeMod.skillFromGame(t.SkillId);else if(t.SkillId)throw Error('非技能词条不能携带技能ID');atom.valueIndex=t.ValueIndex;atoms.push(atom);}
   next.options.fixedArmors[part]=augmented.has(part)?{id,atoms}:{id};
  }
  if(selected.includes('charm')){
   const c=modTemplate.inventoryList[7];if(c.IdVal){const skills=c.TalismanSkillIdList.flatMap((id,i)=>id?[{skill_id:ForgeMod.skillFromGame(id),level:c.TalismanSkillLvList[i]}]:[]),slots=c.TalismanDecoSlotNumList.flatMap((n,i)=>i?Array(n).fill(i):[]);next.options.fixedCharm=legalUserCharm(skills,slots);next.options.noCharm=false;}
   else {delete next.options.fixedCharm;next.options.noCharm=true;}
  }
  ForgeEngine.validateRestrictions(data,next);state=ForgeConfig.normalize(data,next);syncOptions();changed();$('templateLocksDialog').close();toast('已固定所选模板装备');
 }catch(e){$('templateLocksError').textContent=e.message;$('templateLocksError').classList.remove('hidden');}
}
let inventoryStock=null,inventoryStore=null,inventoryPageIndex=0;
function inventoryWeapon(){return inventoryStock&&state.ownedInventoryId===inventoryStock.id?inventoryStock.byKey.get(state.ownedWeaponKey):undefined;}
function inventoryRampage(){const id=inventoryWeapon()?.item.HyakuryuDecoId||0;return id===1048576?0:id;}
function showPage(page){for(const name of ['planner','inventory','sim','guide','damage']){$(name+'Page')?.classList.toggle('hidden',name!==page);$(name+'Tab')?.setAttribute?.('aria-pressed',String(name===page));}if(page==='inventory')renderInventory();if(page==='guide')globalThis.ForgeHandcraftUI?.refresh();if(page==='damage')ensureDamageUI().catch(e=>{$('damageRoot').textContent='无法载入伤害计算：'+e.message;});}
async function ensureDamageUI(){
 if(damageUI)return damageUI;
 if(!damageReady)damageReady=(async()=>{
  const embedded=$('embeddedDamageData'),catalog=embedded?JSON.parse(embedded.textContent):await fetch('./damage-data.json').then(r=>{if(!r.ok)throw Error('伤害数据HTTP '+r.status);return r.json();});
  damageUI=ForgeDamageUI.create({data,catalog,element:$('damageRoot'),bridge:{goPlanner:()=>showPage('planner'),toast,currentWeapon:()=>{
   const q=ForgeConfig.normalize(data,state),stock=inventoryWeapon();let item=q.options.ownedOnly?stock?.item:modTemplate?.inventoryList?.[0];
   let config=ForgeWeaponOptions.resolveRequest(data,{...q,options:{...q.options,ownedOnly:false},weaponConfig:q.weaponConfig||ForgeWeaponOptions.defaults()},modTemplate).weaponConfig;
   const w=data.weapons.find(w=>w.id===q.weaponId);if(item&&!q.options.ownedOnly&&data.weapons.find(v=>ForgeMod.equipmentToGame(v.id)===item.IdVal)?.type!==w.type)item=null;if(q.options.ownedOnly&&item)config.augment=ForgeWeaponOptions.fromItem(data,w.id,item);
   if(config.bowgun===-1&&ForgeWeaponOptions.BOWGUN[w.type])config.bowgun=item?.BowgunCustomizeType||0;
   delete config.insectKey;return {weaponId:q.weaponId,weaponConfig:config,rampageDecorationId:q.rampageDecorationId||0};
  }}});return damageUI;
 })().catch(error=>{damageReady=null;throw error;});return damageReady;
}
async function damageResult(index,append=false){
 try{const result=found[index];if(!result)throw Error('该配装结果已更新');const request=JSON.parse(JSON.stringify(activeRequest)),snapshot=JSON.parse(JSON.stringify(result)),template=modTemplate?JSON.parse(JSON.stringify(modTemplate)):null,inventory=inventoryStock;showPage('damage');const ui=await ensureDamageUI();ui[append?'addResult':'importResult'](request,snapshot,{template,inventory});$('damagePage').scrollIntoView({behavior:'smooth',block:'start'});}catch(e){toast(e.message);}
}
function showInventoryPage(open){showPage(open?'inventory':'planner');}
function syncOwnedMode(){
 $('ownedOnly').checked=!!state.options.ownedOnly;
 $('ownedWeaponWrap').classList.toggle('hidden',!state.options.ownedOnly);
 for(const id of ['augment','deleteSkills','defenseFallback','fixedCharms'])$(id).disabled=busy||!!state.options.ownedOnly||(['deleteSkills','defenseFallback'].includes(id)&&!state.options.augment);
 if(state.options.ownedOnly&&(!inventoryStock||state.ownedInventoryId!==inventoryStock.id))$('solve').disabled=true;
 $('ownedModeHint').textContent=state.options.ownedOnly?'只搜索库存中的具体装备，不增加或重算炼化。炼化开关、兜底和新增上限在此模式下不参与计算。百龙珠保留该武器当前插法。':'先到“我的装备箱”导入游戏快照。已有模式不生成任何炼化；03可继续按装备名称筛选。';
}
function renderOwnedWeapons(){
 if(!state.options.ownedOnly)return;
 if(!inventoryStock||state.ownedInventoryId!==inventoryStock.id){$('ownedWeaponSelect').innerHTML='<option value="">库存快照不匹配，请导入对应快照</option>';$('ownedWeaponSelect').disabled=true;$('solve').disabled=true;return;}
 $('ownedWeaponSelect').disabled=busy;
 const rows=inventoryStock?.entries.filter(e=>e.kind==='weapon'&&e.usable&&e.base.id===state.weaponId)||[];
 $('ownedWeaponSelect').innerHTML=rows.map(e=>'<option value="'+e.key+'">箱位 '+(e.index+1)+' · '+ForgeInventory.augmentSummary(e)+' · '+e.name+'</option>').join('');
 if(!rows.some(e=>e.key===state.ownedWeaponKey))state.ownedWeaponKey=rows[0]?.key||'';
 $('ownedWeaponSelect').value=state.ownedWeaponKey;
 state.rampageDecorationId=inventoryRampage();
}
function setOwnedMode(on){
 if(busy)return;state.options.ownedOnly=!!on;state.weaponConfig=ForgeWeaponOptions.defaults();
 if(on&&!inventoryStock){state.options.ownedOnly=false;toast('请先导入装备箱快照');showInventoryPage(true);syncOwnedMode();return;}
 if(on){if(state.ownedInventoryId!==inventoryStock.id){delete state.ownedArmorKeys;delete state.ownedCharmKey;}const rows=inventoryStock.entries.filter(e=>e.kind==='weapon'&&e.usable);if(!rows.length){state.options.ownedOnly=false;syncOwnedMode();toast('库存没有可计算的武器');return;}const e=(state.ownedInventoryId===inventoryStock.id&&rows.find(e=>e.key===state.ownedWeaponKey&&e.base.id===state.weaponId))||rows.find(e=>e.base.id===state.weaponId)||rows[0];state.weaponId=e.base.id;state.ownedWeaponKey=e.key;state.ownedInventoryId=inventoryStock.id;$('weaponType').value=e.base.type;$('rarity').value='all';$('weaponSearch').value='';}
 syncOwnedMode();renderWeapons();changed();
}
function inventorySkillsHTML(entry){
 return '<div class="inventory-skill-list">'+(entry.skills||[]).slice().sort((a,b)=>ForgeConfig.compareSkills({id:a.skill_id,level:a.level},{id:b.skill_id,level:b.level})).map(s=>'<span class="inventory-skill">'+esc(skill(s.skill_id)?.name||'未知技能')+'<b>'+s.level+'</b></span>').join('')+'</div>';
}
function inventoryCard(entry){
 const e=entry,isDeco=e.kind==='decoration',part=e.kind==='armor'?ForgeEngine.PART_NAMES[e.base?.part]||'防具':({weapon:'武器',charm:'护石',petalace:'花链',insect:'猎虫',decoration:'装饰品'}[e.kind]||'其他'),mark=({weapon:'刃',armor:'甲',charm:'石',decoration:'珠',petalace:'链',insect:'虫'}[e.kind]||'·');
 let html='<article class="inventory-card"><div class="inventory-card-head"><span class="inventory-kind-mark '+e.kind+'" aria-hidden="true">'+mark+'</span><div class="inventory-card-title"><h3>'+esc(e.name)+'</h3><span class="inventory-position">'+(isDeco?'珠子库存':part+' · '+(e.box==='petalaces'?'花链箱位 ':'装备箱位 ')+(e.index+1))+'</span></div>';
 if(isDeco)html+='<span class="inventory-quantity">× '+e.count+'</span>';
 else html+='<span class="inventory-reference'+(e.referencedBy.length?'':' unused')+'">'+(e.referencedBy.length?'引用 '+e.referencedBy.length+' 套':'暂无组合引用')+'</span>';
 html+='</div>';
 if(e.armor)html+='<div class="inventory-card-stats"><span>基础防御 <b>'+e.armor.finalDefense+'</b></span><span>RARE '+e.base.rarity+'</span>'+slotsHTML(e.armor.slots)+'</div>';
 else if(e.kind==='weapon')html+='<div class="inventory-card-stats"><span>'+esc(e.base.typeName)+'</span><span>RARE '+e.base.rarity+'</span>'+slotsHTML(e.base.slots)+'</div>';
 else if(e.kind==='charm'&&e.charm)html+='<div class="inventory-card-stats"><span>实际孔位</span>'+slotsHTML(e.charm.slots)+'</div>';
 html+=inventorySkillsHTML(e);
 if(e.armor)html+='<details open><summary>既有炼化 · '+e.armor.records+' 条</summary><div class="augment-list">'+(e.armor.atoms.length?ForgeEngine.orderedAtoms(data,e.armor,e.armor.atoms).map(a=>'<span class="augment'+(a.value<0?' negative':'')+'">'+augmentedLabel(a)+'</span>').join(''):'<span class="muted small">无炼化词条</span>')+'</div></details>';
 if(e.armor)html+=armorPathHTML(e.armor);
 if(e.kind==='weapon')html+='<p class="inventory-card-foot">按原生普通孔位配装；实际强化、解锁状态和百龙珠原样保留。</p>';
 if(e.error&&e.kind==='armor'&&e.item?.CustomEnable)html+='<details><summary>查看原始炼化记录</summary><p class="muted small">'+e.item.CustomBuildup.filter(t=>t.Id).map(t=>'ID '+t.Id+' · 技能 '+t.SkillId+' · 数值索引 '+t.ValueIndex).join('<br>')+'</p></details>';
 if(e.error)html+='<p class="error">暂不参与求解：'+esc(e.error)+'</p>';
 else if(!e.usable&&!isDeco)html+='<p class="inventory-card-foot">保留库存记录，在需要时作为已有附件引用。</p>';
 return html+'</article>';
}
function renderInventoryOverview(stock){
 const count=kind=>stock?.entries.filter(e=>e.kind===kind).length||0;
 const ordinary=stock?[...stock.counts].filter(([id])=>data.decorations.some(d=>ForgeMod.decoToGame(d.id)===id)):[];
 for(const [id,value] of [['inventoryWeaponCount',count('weapon')],['inventoryArmorCount',count('armor')],['inventoryCharmCount',count('charm')],['inventoryDecoCount',ordinary.reduce((n,[,v])=>n+v,0)]])$(id).textContent=stock?value.toLocaleString('zh-CN'):'—';
 $('inventoryDecoNote').textContent=stock?ordinary.filter(([,n])=>n>0).length+' 种普通珠 · 按实际数量分配':'按库存数量分配';
 $('inventoryConnection').textContent=stock?'已载入本机库存':'未导入库存';$('inventoryConnection').classList.toggle('connected',!!stock);
 $('inventoryUpdated').textContent=stock?'库存导出于 '+new Date(stock.exportedAt*1000).toLocaleString():'导入后显示库存时间';
 const kind=$('inventoryKind').value||'all',others=stock?.entries.filter(e=>!['weapon','armor','charm'].includes(e.kind)).length||0;
 const categories=[['all','全部装备',stock?.entries.length||0],['weapon','武器',count('weapon')],['armor','防具',count('armor')],['charm','护石',count('charm')],['decoration','珠子',stock?[...stock.counts.values()].filter(n=>n>0).length:0],['other','其他',others]];
 $('inventoryCategories').innerHTML=categories.map(([id,name,n])=>'<button class="inventory-category" data-inventory-kind="'+id+'" aria-pressed="'+(id===kind)+'">'+name+'<span>'+n+'</span></button>').join('');
}
function syncInventorySort(){
 const kind=$('inventoryKind').value||'all',options=ForgeInventory.sortOptions(kind),previous=$('inventorySort').value;
 $('inventorySort').innerHTML=options.map(([id,name])=>'<option value="'+id+'">'+name+'</option>').join('');
 $('inventorySort').value=options.some(([id])=>id===previous)?previous:options[0][0];
 if(!['asc','desc'].includes($('inventorySortDirection').value))$('inventorySortDirection').value='asc';
}
function renderInventory(){
 const stock=inventoryStock;$('useInventory').disabled=!stock||busy;$('clearInventory').disabled=!stock||busy;renderInventoryOverview(stock);syncInventorySort();
 if(!stock){$('inventorySummary').textContent='尚无库存记录';$('inventoryList').innerHTML='<div class="inventory-empty"><strong>先把你的装备带进来。</strong><p>下载 Lua，在游戏中导出库存，再把 JSON 拖入上方。</p></div>';$('inventoryPageInfo').textContent='0 / 0';$('inventoryPrev').disabled=$('inventoryNext').disabled=true;return;}
 const kind=$('inventoryKind').value||'all',q=$('inventorySearch').value.trim().toLowerCase(),sort=$('inventorySort').value;
 const skillText=e=>(e.skills||[]).map(s=>(skill(s.skill_id)?.name||s.skill_id)+' '+s.level).join(' / ');
 let rows=stock.entries.map(e=>({...e,search:e.name+' '+skillText(e)}));
 if(kind==='decoration')rows=[...stock.counts].filter(([,n])=>n>0).map(([id,count])=>{const d=data.decorations.find(d=>ForgeMod.decoToGame(d.id)===id)||data.rampageDecorations.find(d=>d.gameId===id);return {kind:'decoration',key:'deco:'+id,name:d?.name||'未知珠子 #'+id,count,slot:d?.slot,skills:d?.skills||[],referencedBy:[],search:(d?.name||id)+' '+(d?.skills||[]).map(s=>skill(s.skill_id)?.name||'').join(' ')};});
 else if(kind==='other')rows=rows.filter(e=>!['weapon','armor','charm'].includes(e.kind));else if(kind!=='all')rows=rows.filter(e=>e.kind===kind);
 rows=rows.filter(e=>!q||e.search.toLowerCase().includes(q));
 rows=ForgeInventory.sortEntries(rows,kind,sort,$('inventorySortDirection').value);
 const pages=Math.max(1,Math.ceil(rows.length/50));inventoryPageIndex=Math.min(pages-1,Math.max(0,inventoryPageIndex));
 const counts=k=>stock.entries.filter(e=>e.kind===k).length;
 $('inventorySummary').textContent='武器 '+counts('weapon')+' · 防具 '+counts('armor')+' · 护石 '+counts('charm')+' · 珠子 '+[...stock.counts.values()].reduce((n,v)=>n+v,0)+' 颗 · 当前筛选 '+rows.length+' 项'+(stock.errors.length?' · '+stock.errors.length+' 件暂不支持计算（仍保留记录）':'');
 $('inventoryList').innerHTML=rows.length?rows.slice(inventoryPageIndex*50,(inventoryPageIndex+1)*50).map(inventoryCard).join(''):'<div class="inventory-empty"><strong>没有找到符合条件的条目。</strong><p>试试其他名称或技能，或切换上方类别。</p></div>';
 $('inventoryPageInfo').textContent=(inventoryPageIndex+1)+' / '+pages;$('inventoryPrev').disabled=inventoryPageIndex===0;$('inventoryNext').disabled=inventoryPageIndex+1>=pages;
}
async function importInventoryFile(file){
 if(busy){toast('请先停止搜索再导入库存');return;}
 $('inventoryError').classList.add('hidden');
 try{if(!file||file.size>ForgeInventory.MAX_BYTES)throw new Error('请选择32MB以内的库存JSON');const next=ForgeInventory.parse(data,await file.text());inventoryStock=next;inventoryPageIndex=0;const persisted=await inventoryStore.save(next.raw);$('inventoryStatus').textContent='已导入 '+next.entries.length+' 件装备 · '+new Date(next.exportedAt*1000).toLocaleString()+' · '+next.id+(persisted?' · 已保存到本机':' · 浏览器无法持久保存，本次页面有效');if(state.options.ownedOnly)setOwnedMode(true);renderInventory();}
 catch(e){$('inventoryError').textContent=e.message;$('inventoryError').classList.remove('hidden');}
}
async function initializeInventory(){
 inventoryStore=ForgeInventory.createStore({indexedDB:globalThis.indexedDB,localStorage:globalThis.localStorage});
 try{const raw=await inventoryStore.load();if(raw){inventoryStock=ForgeInventory.parse(data,raw);$('inventoryStatus').textContent='已恢复本机库存 · '+inventoryStock.id;}}catch(e){$('inventoryStatus').textContent='保存的库存无法读取，请重新导入：'+e.message;}
 syncOwnedMode();renderInventory();
}
async function downloadInventoryLua(){try{const embedded=$('embeddedInventoryLua'),blob=embedded?new Blob([Uint8Array.from(atob(embedded.textContent.trim()),c=>c.charCodeAt(0))],{type:'text/plain'}):await fetch('./EquipmentLoadoutsManager.lua').then(r=>{if(!r.ok)throw new Error('Lua下载失败');return r.blob();});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='EquipmentLoadoutsManager.lua';a.click();setTimeout(()=>URL.revokeObjectURL(url),500);}catch(e){toast(e.message);}}
async function parsePlanText(text){
 let raw;try{raw=JSON.parse(text);}catch{}
 if(raw?.request?.options?.ownedOnly||raw?.result?.owned){if(!raw.request?.options?.ownedOnly)throw new Error('库存方案缺少已有模式条件');const request=ForgeConfig.normalize(data,raw),result=ForgeInventory.validateResult(data,inventoryStock,request,raw.result);request.ownedArmorKeys=Object.fromEntries(ForgeEngine.PARTS.map(p=>[p,ForgeInventory.entryKey(result.owned.armors[p].box,result.owned.armors[p].index)]));if(!result.owned.charm.empty)request.ownedCharmKey=ForgeInventory.entryKey(result.owned.charm.box,result.owned.charm.index);return {request,result,id:inventoryStock.id,token:JSON.stringify({...ForgeConfig.payload(data,request),result})};}
 return ForgeShare.parseText(data,text);
}

async function init(){
 try{
  if($('embeddedData'))data=JSON.parse($('embeddedData').textContent);
  else {const response=await fetch('./data.json');if(!response.ok)throw new Error('数据文件HTTP '+response.status);data=await response.json();}
  let saved;try{const hash=new URLSearchParams(location.hash.slice(1)).get('q');saved=hash?JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(hash),c=>c.charCodeAt(0)))):JSON.parse(localStorage.getItem('sunbreak-forge-v1'));}catch{}
  try{state=ForgeConfig.normalize(data,saved||state);}catch{state=ForgeConfig.normalize(data,state);}
  await initializeInventory();
  globalThis.ForgeSimUI?.initialize(data,()=>!busy);
  globalThis.ForgeHandcraftUI?.initialize(data,{context:()=>({request:ForgeWeaponOptions.resolveRequest(data,ForgeConfig.normalize(data,state),modTemplate),inventory:inventoryStock?.raw}),canStart:()=>!busy&&!globalThis.ForgeSimUI?.isRunning(),busy:value=>{setBusy(value);if(value)$('cancel').classList.add('hidden');},toast,showPage});
  globalThis.ForgeExtensionUI?.initialize(data,{
   context:()=>({request:ForgeWeaponOptions.resolveRequest(data,ForgeConfig.normalize(data,state),modTemplate),inventory:inventoryStock?.raw,initialResults:found}),
   canStart:()=>!busy&&!globalThis.ForgeSimUI?.isRunning(),
   toast,
   busy:value=>{setBusy(value);if(value)$('cancel').classList.add('hidden');},
   present:(result,request,label)=>{activeRequest=JSON.parse(JSON.stringify(request));found=[result];resultPage=0;renderResults();$('empty').classList.add('hidden');$('statusMessage').classList.remove('hidden');$('statusMessage').textContent='技能扩展对应方案：'+label+'。技能增量相对分析开始时的目标。';$('results').scrollIntoView({behavior:'smooth',block:'start'});reviewFound();}
  });
  const types=new Map(data.weapons.map(w=>[w.type,w.typeName]));$('weaponType').innerHTML=[...types].map(([id,name])=>'<option value="'+id+'">'+esc(name)+'</option>').join('');
  weaponOptionsUI=ForgeWeaponOptionsUI.create({data,element:$('weaponOptions'),state:()=>state,template:()=>modTemplate,inventory:()=>inventoryStock,isBusy:()=>busy,onChange:()=>{const w=data.weapons.find(w=>w.id===state.weaponId),d=data.rampageDecorations.find(d=>d.gameId===state.rampageDecorationId);if(!state.options.ownedOnly&&d&&d.slot>ForgeMod.rampageSlot(data,w,modTemplate,state)){state.rampageDecorationId=0;toast('当前武器的百龙孔放不下原百龙珠，已改为空置');}renderRampage();changed();}});
 const initial=data.weapons.find(w=>w.id===state.weaponId);$('weaponType').value=initial.type;if(initial.rarity!==10)$('rarity').value='all';syncOptions();renderWeapons();setBusy(false);$('share').disabled=false;$('importConfig').disabled=false;$('importPlan').disabled=false;
  try{const template=localStorage.getItem('sunbreak-forge-mod-template-v1');if(template)modTemplate=ForgeMod.parse(data,template);}catch{modTemplate=null;}renderModTemplate();if(location.hash==='#damage')showPage('damage');
 }catch(e){$('loadError').classList.remove('hidden');$('loadError').textContent='无法载入装备数据：'+e.message+'。请刷新重试。';}
}
$('rampageSelect').onchange=selectRampage;
$('rampageSearch').oninput=()=>{if(!$('rampageSearch').value.trim()){renderRampage();return;}renderRampage(false);if(+$('rampageSelect').value>=0)selectRampage();};
$('weaponType').onchange=()=>{renderWeapons(false);changed();};$('rarity').onchange=()=>{renderWeapons();changed();};$('weaponSearch').oninput=()=>{renderWeapons();changed();};$('weaponSelect').onchange=()=>{renderWeapon();changed();};
for(const id of ['sex','rank','seconds','limit','searchMode','resultSort'])$(id).onchange=()=>{state.options[id]=['seconds','limit'].includes(id)?+$(id).value:$(id).value;syncSearchMode();renderFixed();changed();};
for(const id of ['augment','deleteSkills','noCharm','fixedCharms'])$(id).onchange=()=>{state.options[id]=$(id).checked;if(id==='augment'){$('deleteSkills').disabled=!$(id).checked;$('defenseFallback').disabled=!$(id).checked;}if(id==='noCharm'&&$(id).checked){delete state.ownedCharmKey;delete state.options.fixedCharm;renderFixed();}changed();};
$('defenseFallback').onchange=()=>{
 if(state.options.defenseFallback&&!$('defenseFallback').checked){syncDefenseFallback();pendingDefenseFallbackState=state;$('defenseFallbackDialog').showModal();$('keepDefenseFallback').focus();return;}
 state.options.defenseFallback=$('defenseFallback').checked;syncDefenseFallback();changed();
};
$('keepDefenseFallback').onclick=()=>$('defenseFallbackDialog').close();
$('confirmDisableDefenseFallback').onclick=()=>{
 if(state===pendingDefenseFallbackState&&!busy&&!state.options.ownedOnly&&state.options.augment){state.options.defenseFallback=false;syncDefenseFallback();changed();}
 $('defenseFallbackDialog').close();
};
$('defenseFallbackDialog').onclose=()=>{pendingDefenseFallbackState=null;};
$('targetSkills').onclick=event=>{const remove=event.target.closest('[data-remove]');const level=event.target.closest('[data-level]');if(remove)state.skills=state.skills.filter(s=>s.id!==+remove.dataset.remove);else if(level){const r=state.skills.find(s=>s.id===+level.dataset.level);r.level=Math.max(1,Math.min(skill(r.id).max,r.level+ +level.dataset.delta));}else return;renderTargets();changed();};
$('sortSkills').onclick=()=>{state.skills.sort(ForgeConfig.compareSkills);renderTargets();save();toast('已按等级降序、同级ID升序排列');};
$('clearSkills').onclick=()=>{state.skills=[];renderTargets();changed();};$('preset').onclick=()=>{state.skills=[{id:0,level:7},{id:5,level:7},{id:7,level:3},{id:6,level:3},{id:205,level:1}];renderTargets();changed();toast('已载入通用物理目标');};
$('stressPreset').onclick=()=>{state.skills=[{id:0,level:7},{id:5,level:7},{id:6,level:3},{id:7,level:3},{id:205,level:1},{id:203,level:3},{id:228,level:3},{id:226,level:1},{id:227,level:1},{id:233,level:3},{id:225,level:2},{id:232,level:3},{id:229,level:3},{id:224,level:3}];renderTargets();changed();toast('已载入14项目标；这是求解示例，不是伤害配装推荐');};
$('addSkill').onclick=()=>{if(!data)return;$('skillSearch').value='';renderPicker();$('skillDialog').showModal();$('skillSearch').focus();};$('skillSearch').oninput=renderPicker;
$('skillPicker').onclick=event=>{const button=event.target.closest('[data-skill]');if(!button)return;const id=+button.dataset.skill;if(state.skills.some(s=>s.id===id))state.skills=state.skills.filter(s=>s.id!==id);else state.skills.push({id,level:1});renderTargets();renderPicker();changed();};
document.querySelectorAll('[data-close]').forEach(button=>button.onclick=()=>$(button.dataset.close).close());
for(const id of ['skillDialog','rulesDialog','configDialog','modDialog','modExportDialog','equipmentDialog','charmDialog','templateLocksDialog','shareImageDialog','planDialog'])$(id).onclick=event=>{if(event.target===$(id)){const rect=$(id).getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)$(id).close();}};
$('rulesButton').onclick=$('aboutButton').onclick=()=>$('rulesDialog').showModal();$('solve').onclick=start;
$('cancel').onclick=()=>{finish();$('statusMessage').classList.remove('hidden');$('statusMessage').textContent='搜索已停止'+(found.length?'，保留当前的'+found.length+'套方案。':'。未找到结果不表示无解。');if(!found.length)$('empty').classList.remove('hidden');reviewFound();};
$('results').onclick=event=>{const compareButton=event.target.closest('[data-damage-compare]');if(compareButton){damageResult(+compareButton.dataset.damageCompare,true);return;}const damageButton=event.target.closest('[data-damage-result]');if(damageButton){damageResult(+damageButton.dataset.damageResult);return;}const image=event.target.closest('[data-share-image]');if(image){shareResult(+image.dataset.shareImage);return;}const lock=event.target.closest('[data-lock-result]');if(lock){lockResult(+lock.dataset.lockResult);return;}const modButton=event.target.closest('[data-export-mod]');if(modButton){exportMod(+modButton.dataset.exportMod);return;}const button=event.target.closest('[data-export]');if(button)exportResult(+button.dataset.export);};
$('importMod').onclick=openModImport;$('applyModTemplate').onclick=()=>applyMod('template');$('applyModFull').onclick=()=>applyMod('full');
$('importPlan').onclick=openPlanImport;$('applyPlan').onclick=applyPlan;
$('planDropZone').onclick=()=>$('planFile').click();
$('planFile').onchange=()=>{const files=$('planFile').files;if(files?.length===1)readPlanFile(files[0]);$('planFile').value='';};
for(const event of ['ondragenter','ondragover'])$('planDialog')[event]=e=>{if(Array.from(e.dataTransfer?.types||[]).includes('Files')){e.preventDefault();e.stopPropagation();}};
$('planDialog').ondrop=e=>{if(!Array.from(e.dataTransfer?.types||[]).includes('Files'))return;e.preventDefault();e.stopPropagation();const files=e.dataTransfer.files;if(files.length!==1){$('planError').textContent='每次请选择一张分享图片或一份方案JSON';$('planError').classList.remove('hidden');return;}readPlanFile(files[0]);};
$('planDialog').onpaste=e=>{const images=Array.from(e.clipboardData?.items||[]).filter(x=>x.type.startsWith('image/'));if(images.length){e.preventDefault();const file=images[0].getAsFile();if(file)readPlanFile(file);}};
$('planText').oninput=()=>{planReadGeneration++;$('applyPlan').disabled=false;$('planFileStatus').textContent='';$('planError').classList.add('hidden');};
$('planDialog').onclose=()=>{planReadGeneration++;$('applyPlan').disabled=false;};
$('shareImageDialog').onclose=closeShareImage;
$('downloadShareImage').onclick=()=>{if(!pendingShareImage)return;const url=URL.createObjectURL(pendingShareImage.blob),a=document.createElement('a');a.href=url;a.download='sunbreak-plan-'+pendingShareImage.shared.id.slice(0,16)+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),500);};
$('copyPlanCode').onclick=async()=>{if(!pendingShareImage)return;try{await navigator.clipboard.writeText(pendingShareImage.shared.token);toast('已复制方案码，可在其他设备粘贴导入');}catch{$('sharePlanCode').focus();$('sharePlanCode').select?.();toast('请手动复制下方方案码');}};
$('confirmModExport').onclick=confirmModExport;$('modExportDialog').onclose=()=>{pendingModExport=null;};$('modExportName').onkeydown=event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();confirmModExport();}};
$('clearMod').onclick=()=>{modTemplate=null;try{localStorage.removeItem('sunbreak-forge-mod-template-v1');}catch{}renderModTemplate();toast('已清除Mod模板，配装条件保持当前选择');};
$('share').onclick=async()=>{const payload=ForgeConfig.payload(data,state);try{await navigator.clipboard.writeText(JSON.stringify(payload,null,2));toast('已复制纯配装条件，不含网址或账号信息');}catch{downloadJSON('sunbreak-search.json',payload);toast('浏览器限制复制，已下载配装条件JSON');}};
$('importConfig').onclick=()=>{if(busy){toast('请先停止搜索再导入');return;}importFiles.config.reset();$('configText').value='';$('configError').classList.add('hidden');$('configDialog').showModal();$('configText').focus();};
$('applyConfig').onclick=()=>{try{const next=ForgeConfig.normalize(data,JSON.parse($('configText').value));if(next.options.ownedOnly)ForgeInventory.validateSelection(data,inventoryStock,next);else if(next.options.presetEquipment){ForgeInventory.validatePreset(data,{...next,skills:[]},{weaponId:next.weaponId,armors:ForgeEngine.PARTS.map(part=>next.options.fixedArmors[part]),charm:next.options.noCharm?{empty:true,skills:[],slots:[]}:next.options.fixedCharm,decorations:[]});}else ForgeEngine.validateRestrictions(data,next);state=next;const w=data.weapons.find(w=>w.id===state.weaponId);$('weaponType').value=w.type;$('rarity').value=w.rarity===10?'10':'all';$('weaponSearch').value='';syncOptions();renderWeapons();renderTargets();$('deleteSkills').disabled=!state.options.augment;changed();$('configDialog').close();toast('已导入配装条件');}catch(e){$('configError').textContent=e.message;$('configError').classList.remove('hidden');}};
const importFiles={};
for(const [kind,dialogId,buttonIds] of [['config','configDialog',['applyConfig']],['mod','modDialog',['applyModTemplate','applyModFull']]]){
 importFiles[kind]=ForgeFiles.bind({dialog:$(dialogId),zone:$(kind+'DropZone'),input:$(kind+'File'),text:$(kind+'Text'),error:$(kind+'Error'),status:$(kind+'FileStatus'),buttons:buttonIds.map($)});
 $(dialogId).onclose=()=>importFiles[kind].reset();
}

$('fixedEquipment').onclick=event=>{const edit=event.target.closest('[data-edit-armor]'),unlock=event.target.closest('[data-unlock-armor]'),augment=event.target.closest('[data-unlock-augment]');if(edit)openArmor(edit.dataset.editArmor);if(augment&&!busy){const p=state.options.fixedArmors[augment.dataset.unlockAugment];if(p)delete p.atoms;renderFixed();changed();}if(unlock&&!busy){delete state.ownedArmorKeys?.[unlock.dataset.unlockArmor];delete state.options.fixedArmors[unlock.dataset.unlockArmor];renderFixed();changed();}};
$('fixedEquipment').onchange=event=>{const part=event.target.dataset.augmentLimit;if(part&&!busy){state.options.augmentLimits[part]=+event.target.value;changed();}};
$('armorAugmentMode').onchange=()=>{armorEditor.mode=$('armorAugmentMode').value;renderArmorEditor();};
$('armorSearch').oninput=renderArmorChoices;$('armorSelect').onchange=()=>{armorEditor.id=$('armorSelect').value;armorEditor.atoms=[];renderArmorEditor();};
$('armorAtoms').onchange=event=>{const d=event.target.dataset;if(d.atom!=null){const i=+d.atom,count=armorEditor.atoms[i].count;armorEditor.atoms[i]={...armorEditor.choices[+event.target.value].atom,count};}if(d.atomCount!=null)armorEditor.atoms[+d.atomCount].count=+event.target.value;renderArmorEditor();};
$('armorAtoms').onclick=event=>{const b=event.target.closest('[data-remove-atom]');if(b){armorEditor.atoms.splice(+b.dataset.removeAtom,1);renderArmorEditor();}};
$('addArmorAtom').onclick=()=>{if(armorEditor.choices.length){armorEditor.atoms.push({...armorEditor.choices[0].atom});renderArmorEditor();}};
$('fixArmorAugment').onchange=()=>renderArmorEditor();
$('equipmentDialog').onclose=()=>{stopEditorReview();stopAlternatives()};
$('saveArmor').onclick=acceptArmor;$('unlockArmor').onclick=()=>{delete state.ownedArmorKeys?.[armorEditor.part];delete state.options.fixedArmors[armorEditor.part];renderFixed();changed();$('equipmentDialog').close();};
$('charmFields').oninput=event=>{const index=event.target.dataset.charmSkillSearch;if(index!=null)renderCharmSkillOptions(+index);};
$('editCharm').onclick=openCharm;$('saveCharm').onclick=acceptCharm;$('clearCharm').onclick=()=>{delete state.ownedCharmKey;delete state.options.fixedCharm;renderFixed();changed();};
$('lockModEquipment').onclick=openTemplateLocks;$('applyTemplateLocks').onclick=acceptTemplateLocks;
$('previousResults').onclick=()=>{resultPage--;renderResults();};$('nextResults').onclick=()=>{resultPage++;renderResults();};
$('resultSort').onchange=()=>{state.options.resultSort=$('resultSort').value;resultPage=0;renderResults();save();};
document.querySelectorAll('.controls input,.controls select,.controls button').forEach(x=>x.disabled=true);
init();

$('inventoryCategories').onclick=e=>{const button=e.target.closest('[data-inventory-kind]');if(!button)return;$('inventoryKind').value=button.dataset.inventoryKind;inventoryPageIndex=0;renderInventory();};
$('damageTab').onclick=()=>showPage('damage');$('simTab').onclick=()=>showPage('sim');$('guideTab').onclick=()=>showPage('guide');$('plannerTab').onclick=()=>showInventoryPage(false);$('inventoryTab').onclick=()=>showInventoryPage(true);$('downloadInventoryLua').onclick=downloadInventoryLua;
$('ownedOnly').onchange=()=>setOwnedMode($('ownedOnly').checked);$('ownedWeaponSelect').onchange=()=>{state.ownedWeaponKey=$('ownedWeaponSelect').value;state.rampageDecorationId=inventoryRampage();state.weaponConfig=ForgeWeaponOptions.defaults();renderRampage();weaponOptionsUI?.render();changed();};
$('inventoryDrop').onclick=()=>$('inventoryFile').click();$('inventoryFile').onchange=()=>{if($('inventoryFile').files?.length===1)importInventoryFile($('inventoryFile').files[0]);$('inventoryFile').value='';};
for(const name of ['ondragover','ondragenter'])$('inventoryDrop')[name]=e=>{e.preventDefault();$('inventoryDrop').classList.add('drag-over');};$('inventoryDrop').ondragleave=()=>$('inventoryDrop').classList.remove('drag-over');$('inventoryDrop').ondrop=e=>{e.preventDefault();$('inventoryDrop').classList.remove('drag-over');if(e.dataTransfer?.files?.length===1)importInventoryFile(e.dataTransfer.files[0]);else toast('每次请选择一份库存JSON');};
for(const id of ['inventoryKind','inventorySort','inventorySortDirection'])$(id).onchange=()=>{inventoryPageIndex=0;renderInventory();};$('inventorySearch').oninput=()=>{inventoryPageIndex=0;renderInventory();};$('inventoryPrev').onclick=()=>{inventoryPageIndex--;renderInventory();};$('inventoryNext').onclick=()=>{inventoryPageIndex++;renderInventory();};
$('useInventory').onclick=()=>{setOwnedMode(true);if(state.options.ownedOnly)showInventoryPage(false);};$('clearInventory').onclick=async()=>{if(busy)return;await inventoryStore.clear();inventoryStock=null;state.options.ownedOnly=false;syncOwnedMode();renderWeapons();renderInventory();$('inventoryStatus').textContent='已清除本机库存记录，游戏中的数据不受影响';changed();};
