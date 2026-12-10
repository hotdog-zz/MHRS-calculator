'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const D=require('../dist/data.json'),W=require('../dist/weapon-options.js'),C=require('../dist/config.js'),E=require('../dist/engine.js'),M=require('../dist/mod.js'),I=require('../dist/inventory.js'),S=require('../dist/share.js'),T=require('./mod-template.json'),{fixture}=require('./inventory-fixture.cjs');
function setup(id='Bow:427',switchSkills=W.initialSwitchSkills(D,id)){
 return C.normalize(D,{weaponId:id,rampageDecorationId:0,skills:[{id:200,level:1}],weaponConfig:{...W.defaults(),augment:{mode:'none'},switchSkills},options:{sex:'MaleOnly',augment:false,noCharm:true,limit:1,seconds:15}});
}
function native(q){return E.validateResult(D,q,{weaponId:q.weaponId,armors:E.PARTS.map(part=>({id:D.armors.find(a=>a.part===part&&a.name.startsWith('原初')).id,atoms:[]})),charm:{id:'none',empty:true,skills:[],slots:[]},decorations:[]});}
function typedTemplate(id){const t=structuredClone(T);t.inventoryList[0].IdVal=t.backupList[0].IdVal=M.equipmentToGame(id);return t;}
function ownedResult(stock,q){return I.validateResult(D,stock,q,{weaponId:q.weaponId,owned:{version:1,inventoryId:stock.id,weapon:I.reference(stock.byKey.get(q.ownedWeaponKey)),armors:Object.fromEntries(stock.entries.filter(e=>e.kind==='armor').map(e=>[e.base.part,I.reference(e)])),charm:I.reference(stock.byKey.get('equipment:7'))},decorations:[]});}
test('14 weapon types each expose five legal groups and all 154 localized switch skills exactly once',()=>{
 assert.equal(Object.keys(D.switchSkills).length,14);const ids=[];
 for(const w of [...new Map(D.weapons.map(w=>[w.type,w])).values()]){const groups=W.switchGroups(D,w.id);assert.equal(groups.length,5);assert.deepEqual(groups.map(g=>g.length).sort(),[2,2,2,2,3]);for(const g of groups)for(const s of g){assert(s.name&&!s.name.includes('<')&&!s.name.includes('Rejected'));ids.push(s.id);}const q=setup(w.id);assert.deepEqual(W.normalize(D,w.id,q.weaponConfig),q.weaponConfig);}
 assert.deepEqual([...new Set(ids)].sort((a,b)=>a-b),Array.from({length:154},(_,i)=>i+1));assert.equal(ids.length,154);
});
test('save IDs are one-based and correctly decode the user light-bowgun and bow samples',()=>{
 const lbg=setup('LightBowgun:334',{mode:'custom',red:[70,67,141,72,144],blue:[70,67,141,72,144]});
 assert.deepEqual(W.switchLabels(D,lbg)[0].split('：')[1].split(' · '),['垫步回避','装填','有效射击法','扇旋移动','机关铁虫弹']);
 const bow=setup('Bow:427',{mode:'custom',red:[82,80,151,84,154],blue:[82,80,151,84,154]});assert(W.switchLabels(D,bow)[0].includes('闪身箭斩'));assert(W.switchLabels(D,bow)[0].endsWith('箭强化'));
});
test('foreign weapon, wrong slot, zero IDs, malformed lengths and invalid modes are rejected',()=>{
 const ss=W.initialSwitchSkills(D,'Bow:427');
 for(const bad of [{mode:'unknown'},{...ss,red:ss.red.slice(1)},{...ss,blue:[...ss.blue,ss.blue[0]]},{...ss,red:[0,...ss.red.slice(1)]},{...ss,red:[ss.red[1],...ss.red.slice(1)]}])assert.throws(()=>setup('Bow:427',bad),/替换技|朱／苍/);
 assert.throws(()=>setup('LightBowgun:334',ss),/替换技/);
});
test('template import and solve-time snapshots preserve two distinct scrolls without mutating template or request',()=>{
 const t=structuredClone(T),other=W.switchGroups(D,'Bow:427')[0].find(s=>s.id!==t.mySetInfo.ActionIdListMR_Blue[0]);t.mySetInfo.ActionIdListMR_Blue[0]=other.id;
 const q=setup('Bow:427',{mode:'template'}),before=JSON.stringify(q),templateBefore=JSON.stringify(t),resolved=W.resolveRequest(D,q,t);assert.notDeepEqual(resolved.weaponConfig.switchSkills.red,resolved.weaponConfig.switchSkills.blue);assert.equal(JSON.stringify(q),before);
 const imported=M.importInto(D,q,t,'template',E);assert.deepEqual(imported.state.weaponConfig.switchSkills,resolved.weaponConfig.switchSkills);assert.equal(JSON.stringify(t),templateBefore);
 assert.equal(W.switchFromTemplate(D,'LightBowgun:334',t),undefined);const invalid=structuredClone(t);invalid.mySetInfo.ActionIdListMR_Red[0]=999;assert.equal(W.switchFromTemplate(D,'Bow:427',invalid),undefined);
});
test('normal Mod export writes both MR scrolls, preserves legacy three slots, and leaves source template intact',()=>{
 const q=setup('LightBowgun:334'),groups=W.switchGroups(D,q.weaponId);q.weaponConfig.switchSkills.blue=groups.map(g=>g.at(-1).id);const t=typedTemplate(q.weaponId),before=JSON.stringify(t),out=M.exportLoadout(D,t,native(q),q,E).payload;
 assert.equal(out.switchSkillsVersion,1);assert.deepEqual(out.mySetInfo.ActionIdListMR_Red,q.weaponConfig.switchSkills.red);assert.deepEqual(out.mySetInfo.ActionIdListMR_Blue,q.weaponConfig.switchSkills.blue);assert.deepEqual(out.mySetInfo.ActionIdList,t.mySetInfo.ActionIdList);assert.equal(JSON.stringify(t),before);
 q.weaponConfig.switchSkills={mode:'template'};const inherited=M.exportLoadout(D,t,native(q),q,E).payload;assert.deepEqual(inherited.mySetInfo,t.mySetInfo);assert.equal(inherited.switchSkillsVersion,undefined);
});
test('condition JSON, normal/owned JSON and QR retain both scrolls and distinguish different selections',async()=>{
 const q=setup(),groups=W.switchGroups(D,q.weaponId);q.weaponConfig.switchSkills.blue[0]=groups[0].at(-1).id;const r=native(q),encoded=await S.encode(D,q,r),decoded=await S.decode(D,encoded.token),json=await S.parseText(D,JSON.stringify({...C.payload(D,q),result:r}));assert.deepEqual(decoded.request.weaponConfig.switchSkills,q.weaponConfig.switchSkills);assert.deepEqual(json.request.weaponConfig.switchSkills,q.weaponConfig.switchSkills);
 const other=structuredClone(q);other.weaponConfig.switchSkills.red[0]=groups[0].at(-1).id;assert.notEqual((await S.encode(D,other,r)).id,encoded.id);
 const f=fixture(),oq={...f.q,weaponConfig:{...W.defaults(),switchSkills:q.weaponConfig.switchSkills}},owned=ownedResult(f.stock,oq),saved=await S.parseText(D,JSON.stringify({...C.payload(D,oq),result:owned}));assert.deepEqual(saved.request.weaponConfig.switchSkills,q.weaponConfig.switchSkills);assert.equal(saved.request.options.ownedOnly,false);
});
test('owned export writes only scroll settings and keeps equipment references, augments and fingerprints intact',()=>{
 const f=fixture(),q=M.importInto(D,f.q,T,'template',E).state,before=JSON.stringify(f.stock.raw),out=I.exportPlan(D,f.stock,T,ownedResult(f.stock,q),q).payload;
 assert.equal(out.switchSkillsVersion,1);assert.deepEqual(out.mySetInfo.ActionIdListMR_Red,q.weaponConfig.switchSkills.red);assert.equal(out.references[0].fingerprint,f.stock.byKey.get(q.ownedWeaponKey).fingerprint);assert.equal(JSON.stringify(f.stock.raw),before);
});
test('UI edits two independent scrolls, copies the active book and restores template mode',()=>{
 const root={innerHTML:'',addEventListener(kind,fn){this[kind]=fn;},querySelector(){return {value:''}}},q=setup('LightBowgun:334',{mode:'template'});let changes=0;const ctx={ForgeWeaponOptions:W};vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../dist/weapon-options-ui.js'),'utf8'),ctx);const ui=ctx.ForgeWeaponOptionsUI.create({data:D,element:root,state:()=>q,template:()=>null,inventory:()=>null,onChange:()=>changes++});ui.render();assert(root.innerHTML.includes('自定义朱／苍之书'));
 const select=(dataset,value)=>root.change({target:{dataset,value,matches:()=>true}}),click=dataset=>root.click({target:{closest:()=>({dataset})}});
 select({weaponOption:'switchMode'},'custom');const red=[...q.weaponConfig.switchSkills.red];click({switchBook:'blue'});assert(root.innerHTML.includes('aria-label="苍之书"'));const alternate=W.switchGroups(D,q.weaponId)[0].at(-1).id;select({switchSlot:'0',switchScroll:'blue'},String(alternate));assert.deepEqual(q.weaponConfig.switchSkills.red,red);click({switchCopy:'blue'});assert.deepEqual(q.weaponConfig.switchSkills.red,q.weaponConfig.switchSkills.blue);assert.notEqual(q.weaponConfig.switchSkills.red,q.weaponConfig.switchSkills.blue);select({weaponOption:'switchMode'},'template');assert.deepEqual(q.weaponConfig.switchSkills,{mode:'template'});assert(changes>=4);
});

test('share image wraps both scrolls and retains a decodable QR with weapon configuration',async()=>{
 const {createCanvas}=require('@napi-rs/canvas'),q=setup('LightBowgun:334'),shared=await S.encode(D,q,native(q)),image=S.renderImage(D,shared,createCanvas);
 assert(image.weaponCard.skills.some(s=>s.startsWith('朱之书：')));assert(image.weaponCard.skills.some(s=>s.startsWith('苍之书：')));assert(image.weaponCard.height>100);assert(image.weaponCard.y+image.weaponCard.height<image.equipmentBounds.y+image.equipmentBounds.height);
 const b=image.qrBounds,ctx=image.canvas.getContext('2d'),pixels=ctx.getImageData(b.x,b.y,b.width,b.height);assert.equal((await S.decode(D,S.decodePixels(pixels.data,b.width,b.height))).id,shared.id);
});

test('imported custom settings start collapsed, and manual panel expansion survives unrelated changes',()=>{
 const panels=new Map(),root={_html:'',addEventListener(kind,fn){this[kind]=fn;},get innerHTML(){return this._html;},set innerHTML(html){this._html=html;panels.clear();for(const match of html.matchAll(/<details class="([^" ]+)"([^>]*)>/g))panels.set(match[1],{open:/\bopen\b/.test(match[2])});},querySelector(selector){return selector.startsWith('details.')?panels.get(selector.slice(8)):{value:''};}},q=setup('LightBowgun:334');
 const ctx={ForgeWeaponOptions:W};vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../dist/weapon-options-ui.js'),'utf8'),ctx);const ui=ctx.ForgeWeaponOptionsUI.create({data:D,element:root,state:()=>q,template:()=>null,inventory:()=>null,onChange:()=>{}});
 const change=(dataset,value)=>root.change({target:{dataset,value,matches:()=>true}}),click=dataset=>root.click({target:{closest:()=>({dataset})}}),isOpen=name=>panels.get(name).open;
 ui.render();assert.equal(isOpen('weapon-options'),false);assert.equal(isOpen('switch-options'),false);panels.get('weapon-options').open=true;
 panels.get('switch-options').open=false;change({weaponOption:'mode'},'custom');assert(isOpen('weapon-options'));assert.equal(isOpen('switch-options'),false);
 change({weaponCategory:'1'},'1:0');assert.equal(isOpen('switch-options'),false);
 change({weaponOption:'bowgun'},'2');assert.equal(isOpen('switch-options'),false);ui.render();assert.equal(isOpen('switch-options'),false);
 panels.get('weapon-options').open=false;panels.get('switch-options').open=true;click({switchBook:'blue'});assert.equal(isOpen('weapon-options'),false);assert(isOpen('switch-options'));
 click({switchCopy:'blue'});assert.equal(isOpen('weapon-options'),false);assert(isOpen('switch-options'));
 panels.get('switch-options').open=false;ui.render();assert.equal(isOpen('weapon-options'),false);assert.equal(isOpen('switch-options'),false);
 Object.assign(q,M.importInto(D,q,T,'template',E).state);assert.equal(q.weaponConfig.augment.mode,'custom');assert.equal(q.weaponConfig.switchSkills.mode,'custom');ui.render();assert.equal(isOpen('weapon-options'),false);assert.equal(isOpen('switch-options'),false);
});
