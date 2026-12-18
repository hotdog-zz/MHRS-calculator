'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const D=require('../dist/data.json'),W=require('../dist/weapon-options.js'),C=require('../dist/config.js'),E=require('../dist/engine.js'),M=require('../dist/mod.js'),I=require('../dist/inventory.js'),S=require('../dist/share.js'),T=require('./mod-template.json'),{fixture}=require('./inventory-fixture.cjs');
const custom=(entries=[],unlocks=7)=>({augment:{mode:'custom',unlocks,entries:entries.map(id=>({id,valueIndex:0}))},bowgun:-1,insectId:null});
function request(id='DualBlades:413',config=custom([1,28])){return C.normalize(D,{weaponId:id,skills:[{id:200,level:1}],weaponConfig:config,options:{sex:'MaleOnly',augment:false,noCharm:true,searchMode:'time',seconds:15,limit:1}});}
function native(q){return E.validateResult(D,q,{weaponId:q.weaponId,armors:E.PARTS.map(part=>({id:D.armors.find(a=>a.part===part&&a.name.startsWith('原初')).id,atoms:[]})),charm:{id:'none',empty:true,skills:[],slots:[]},decorations:[]});}
function ownedResult(stock,q){return I.validateResult(D,stock,q,{weaponId:q.weaponId,owned:{version:1,inventoryId:stock.id,weapon:I.reference(stock.byKey.get(q.ownedWeaponKey)),armors:Object.fromEntries(stock.entries.filter(e=>e.kind==='armor').map(e=>[e.base.part,I.reference(e)])),charm:I.reference(stock.byKey.get('equipment:7'))},decorations:[]});}
function typedTemplate(id){const t=structuredClone(T);t.inventoryList[0].IdVal=M.equipmentToGame(id);t.backupList[0].IdVal=t.inventoryList[0].IdVal;t.inventoryList[0].CustomEnable=false;t.inventoryList[0].CustomBuildup=Array.from({length:7},()=>({Id:0,SkillId:0,ValueIndex:0}));t.inventoryList[0].CustomOpenIdArray=[];t.inventoryList[0].HyakuryuDecoId=t.backupList[0].HyakuryuDecoId=0;return t;}
test('all selectable weapons have real crafting capacity; kinsects use game IDs and localized, implemented names',()=>{
 assert.equal(D.weaponAugments.tables&&Object.keys(D.weaponAugments.tables).length,58);assert(D.weapons.every(w=>Number.isInteger(w.augmentSlots)));assert.equal(D.kinsects.length,26);assert.deepEqual(D.kinsects.map(k=>k.id),[...Array(20).keys(),100,101,102,103,104,105].map(i=>0x08f00000+i));assert(D.kinsects.every(k=>k.name&&!k.name.includes('Rejected')&&k.power.length===15&&k.bonus));
 for(const [table,rows]of Object.entries(D.weaponAugments.tables))for(const row of rows)assert.deepEqual(row.values.map(v=>v.index),D.weaponAugmentSupport[table][row.id]);
});
test('Daora element 8 plus attack 1 consumes ten slots and includes each unlock reward once',()=>{
 const q=request(),s=W.selection(D,q);assert.equal(s.cost,10);assert.equal(s.capacity,10);assert.equal(s.weapon.attack,340);assert.equal(s.weapon.element.value,107);assert.equal(s.weapon.sharpnessBonus,20);assert.deepEqual(s.weapon.slots,[2]);assert.equal(s.entries.length,2);
 const before=JSON.stringify(q);assert.deepEqual(W.selection(D,q),s);assert.equal(JSON.stringify(q),before);assert.equal(D.weapons.find(w=>w.id===q.weaponId).attack,310);
});
test('same-category levels, over-budget builds, unsupported IDs and value indices are rejected before solving',()=>{
 for(const config of [custom([1,2]),custom([4,28]),custom([28],0),custom([999]),{...custom([1]),augment:{mode:'custom',unlocks:8,entries:[]}}, {...custom(),augment:{mode:'custom',unlocks:7,entries:[{id:1,valueIndex:19}]}}])assert.throws(()=>request('DualBlades:413',config));
 const early=D.weapons.find(w=>w.rarity<10);assert.throws(()=>request(early.id,custom()),/不能进行/);
});
test('ranged unlock bonuses are not the melee element/sharpness bonuses',()=>{
 for(const [type,bonus]of [['light_bowgun',10],['heavy_bowgun',20]]){const w=D.weapons.find(w=>w.type===type&&w.rarity===10);const s=W.selection(D,request(w.id,custom()));assert.equal(s.weapon.attack,w.attack+bonus);assert.equal(s.weapon.sharpnessBonus,0);assert.equal(s.capacity,10);}
});
test('mixed element/status weapons and gunlance shelling use their own table',()=>{
 const w=D.weapons.find(w=>W.catalog(D,w).some(r=>r.category===8)),row=W.catalog(D,w).find(r=>r.category===8&&r.level===8),q=request(w.id,custom([row.id])),s=W.selection(D,q);assert(s.weapon.element.value>w.element.value);assert(s.weapon.subElement.value>w.subElement.value);assert.equal(s.cost,row.cost);
 const g=D.weapons.find(w=>w.rarity===10&&w.shellingLevel<8&&W.catalog(D,w).some(r=>r.category===9)),r=W.catalog(D,g).filter(r=>r.category===9).at(-1);assert.equal(W.selection(D,request(g.id,custom([r.id]))).weapon.shellingLevel,Math.min(8,g.shellingLevel+r.values[0].value));
});
test('template crafting is resolved to a portable validated snapshot and fully disabled crafting clears all unlocks',()=>{
 const q=request('Bow:427',W.defaults()),resolved=W.resolveRequest(D,q,T);assert.equal(q.weaponConfig.augment.mode,'template');assert.deepEqual(resolved.weaponConfig.augment,{mode:'custom',unlocks:7,entries:[{id:1,valueIndex:0},{id:28,valueIndex:0}]});
 const item=structuredClone(T.inventoryList[0]);W.applyToItem(D,request('Bow:427',{...W.defaults(),augment:{mode:'none'}}),item);assert.equal(item.CustomEnable,false);assert.equal(item.CustomCount,0);assert.deepEqual(item.CustomOpenIdArray,[]);assert(item.CustomBuildup.every(a=>a.Id===0));assert.equal(item.BowgunCustomizeType,T.inventoryList[0].BowgunCustomizeType);assert.deepEqual(item.DecoIdList,T.inventoryList[0].DecoIdList);
});
test('heavy bowgun uses codes 3/4; cross-type parts and non-glaive kinsects cannot be imported',()=>{
 for(const [id,allowed,rejected]of [['LightBowgun:334',[0,1,2],[3,4]],['HeavyBowgun:344',[0,3,4],[1,2]]]){for(const value of allowed)assert.equal(request(id,{...W.defaults(),bowgun:value}).weaponConfig.bowgun,value);for(const value of rejected)assert.throws(()=>request(id,{...W.defaults(),bowgun:value}),/零件/);}
 assert.throws(()=>request('DualBlades:413',{...W.defaults(),insectId:D.kinsects[0].id}),/猎虫/);
});
test('normal Mod export writes explicit crafting and parts into both records without mutating the template',()=>{
 const q=request('LightBowgun:334',{...W.defaults(),augment:{mode:'none'},bowgun:2});q.rampageDecorationId=0;const t=typedTemplate(q.weaponId),before=JSON.stringify(t),out=M.exportLoadout(D,t,native(q),q,E).payload;
 assert.equal(out.inventoryList[0].CustomEnable,false);assert.deepEqual(out.inventoryList[0].CustomOpenIdArray,[]);assert.equal(out.inventoryList[0].BowgunCustomizeType,2);assert.equal(out.backupList[0].BowgunCustomizeType,2);assert.equal(out.weaponCustomization.explicitAugment,true);assert.equal(JSON.stringify(t),before);
 const a=request();a.rampageDecorationId=0;const augmented=M.exportLoadout(D,typedTemplate(a.weaponId),native(a),a,E).payload.inventoryList[0];assert.equal(augmented.CustomCount,2);assert.deepEqual(augmented.CustomBuildup.filter(a=>a.Id).map(a=>a.Id),[1,28]);assert.equal(W.fromItem(D,a.weaponId,augmented).unlocks,7);
});
test('chosen catalog kinsect exports consistent species ID, fresh paired data and backup association',()=>{
 const w=D.weapons.find(w=>w.type==='insect_glaive'&&w.rarity===10),k=D.kinsects.at(-1),q=request(w.id,{...W.defaults(),augment:{mode:'none'},insectId:k.id});q.rampageDecorationId=0;
 const out=M.exportLoadout(D,typedTemplate(w.id),native(q),q,E).payload;assert.equal(out.inventoryList[0].PairedInsectData.IdVal,k.id);assert.equal(out.inventoryList[0].PairedInsectData.InventoryIndex,-1);assert.equal(out.backupList[0].InsectIdVal,k.id);assert.equal(out.backupList[0].InsectInventoryIndex,-1);assert.equal(out.weaponCustomization.chooseInsect,true);assert.equal(out.inventoryList[0].PairedInsectData.CustomEnable,false);
});
test('condition JSON, QR and share-image data retain exact weapon customization; legacy QR still decodes',async()=>{
 const q=request(),r=native(q),round=C.normalize(D,C.payload(D,q));assert.deepEqual(round.weaponConfig,q.weaponConfig);assert.equal(r.weaponStats.element.value,107);
 const encoded=await S.encode(D,q,r),decoded=await S.decode(D,encoded.token);assert.deepEqual(decoded.request.weaponConfig,q.weaponConfig);assert.equal(decoded.result.weaponStats.attack,340);assert.equal(S.pack(D,q,r)[0],4);
 const old=structuredClone(q);delete old.weaponConfig;assert.equal(S.pack(D,old,r)[0],1);assert.equal(S.unpack(D,S.pack(D,old,r)).request.weaponConfig,undefined);
});
test('an enlarged rampage slot is validated against the chosen crafting, including fully clearing the enhancement',()=>{
 const w=D.weapons.find(w=>w.rarity===10&&w.rampageSlot===1&&W.catalog(D,w).some(r=>r.category===6&&r.values[0].value===2)),r=W.catalog(D,w).find(r=>r.category===6&&r.values[0].value===2),deco=D.rampageDecorations.find(d=>d.slot===3),q=request(w.id,custom([r.id]));q.rampageDecorationId=deco.gameId;assert.equal(W.effective(D,q).rampageSlot,3);E.validateRequest(D,q);q.weaponConfig.augment={mode:'none'};assert.throws(()=>E.validateRequest(D,q),/百龙孔/);
});
test('existing bowgun export changes only the selected MySet part and keeps actual weapon augments and fingerprints',async()=>{
 const f=fixture(),raw=structuredClone(f.raw),id='LightBowgun:334';raw.items[0].item.IdVal=M.equipmentToGame(id);raw.items[0].item.HyakuryuDecoId=0;W.applyToItem(D,request(id,{...W.defaults(),augment:{mode:'none'}}),raw.items[0].item);raw.items[0].fingerprint=I.fingerprint(raw.items[0].item);const stock=I.parse(D,raw),q={...f.q,weaponId:id,rampageDecorationId:0,weaponConfig:{...W.defaults(),bowgun:2}},before=JSON.stringify(raw),r=ownedResult(stock,q),out=I.exportPlan(D,stock,typedTemplate(id),r,q).payload;
 const restored=await S.parseText(D,JSON.stringify({...C.payload(D,q),result:r}));assert.equal(restored.request.weaponConfig.augment.mode,'none');assert.equal(restored.request.weaponConfig.bowgun,2);
 assert.deepEqual(out.weaponSettings,{bowgunCustomizeType:2});assert.equal(out.references[0].fingerprint,raw.items[0].fingerprint);assert.equal(JSON.stringify(raw),before);assert.throws(()=>I.validateQuery(D,stock,{...q,weaponConfig:custom()}),/不能重写/);
});
test('existing glaive can select another owned kinsect, never invent an instance or change its fingerprint',async()=>{
 const f=fixture(),raw=structuredClone(f.raw),w=D.weapons.find(w=>w.type==='insect_glaive'&&w.rarity===10);Object.assign(raw.items[0].item,{IdVal:M.equipmentToGame(w.id),CustomEnable:false,HyakuryuDecoId:0,PairInsectInventoryIndex:42});raw.items[0].fingerprint=I.fingerprint(raw.items[0].item);
 for(const [index,k]of [[42,D.kinsects[0]],[43,D.kinsects.at(-1)]]){const item=M.cleanItem({IdType:1,IdVal:k.id,InventoryIndex:index});raw.items.push({box:'equipment',index,item,fingerprint:I.fingerprint(item),referencedBy:[]});}
 const stock=I.parse(D,raw),q={...f.q,weaponId:w.id,rampageDecorationId:0,weaponConfig:{...W.defaults(),insectId:D.kinsects.at(-1).id,insectKey:'equipment:43'}},before=JSON.stringify(raw),out=I.exportPlan(D,stock,typedTemplate(w.id),ownedResult(stock,q),q).payload;
 const encoded=await S.encode(D,q,ownedResult(stock,q)),decoded=await S.decode(D,encoded.token);assert.equal(S.pack(D,q,ownedResult(stock,q))[0],5);assert.equal(decoded.request.weaponConfig.insectId,D.kinsects.at(-1).id);assert.equal(decoded.request.weaponConfig.insectKey,undefined);assert.equal(decoded.request.weaponConfig.augment.mode,'none');
 assert.equal(out.insect.index,43);assert.equal(out.weaponSettings.chooseInsect,true);assert.equal(JSON.stringify(raw),before);assert.equal(stock.byKey.get('equipment:43').name,D.kinsects.at(-1).name);assert.throws(()=>I.validateQuery(D,stock,{...q,weaponConfig:{...q.weaponConfig,insectKey:'equipment:42'}}),/具体猎虫/);
});
test('weapon panel handles budget changes, none/custom modes and heavy-bowgun part selection as user events',()=>{
 const root={innerHTML:'',addEventListener(type,handler){this[type]=handler;},querySelector(){return {value:''};}},q=request('HeavyBowgun:344',W.defaults());let changed=0;const ctx={ForgeWeaponOptions:W};vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../dist/weapon-options-ui.js'),'utf8'),ctx);
 const ui=ctx.ForgeWeaponOptionsUI.create({data:D,element:root,state:()=>q,template:()=>null,inventory:()=>null,onChange:()=>changed++});ui.render();assert(root.innerHTML.includes('value="3"'));assert(root.innerHTML.includes('盾牌'));assert(root.innerHTML.includes('value="4"'));
 const change=(kind,value,category)=>root.change({target:{value,dataset:category?{weaponCategory:String(category)}:{weaponOption:kind},matches:()=>true}});
 change('mode','custom');assert.equal(q.weaponConfig.augment.unlocks,7);change('bowgun','4');assert.equal(q.weaponConfig.bowgun,4);change(null,'4:0',1);change('unlocks','0');assert(W.selection(D,q).cost<=W.selection(D,q).capacity);change('mode','none');assert.equal(q.weaponConfig.augment.mode,'none');assert(changed>=5);
});

test('offline real Worker solves a customized weapon without network access and returns its exact crafting stats',async()=>{
 const {Worker}=require('node:worker_threads'),html=fs.readFileSync(fs.existsSync(path.resolve(__dirname,'../SunbreakForge.html'))?path.resolve(__dirname,'../SunbreakForge.html'):path.resolve(__dirname,'../../deliverables/SunbreakForge.html'),'utf8'),field=id=>html.match(new RegExp('<script id="'+id+'"[^>]*>([\\s\\S]*?)<\\/script>'))[1].trim(),source=Buffer.from(field('embeddedWorker'),'base64').toString(),wasmBinary=Uint8Array.from(Buffer.from(field('embeddedWasm'),'base64'));
 const bootstrap=`const {parentPort}=require('node:worker_threads');globalThis.self=globalThis;globalThis.WorkerGlobalScope=class{};globalThis.location={href:'blob:local'};globalThis.fetch=()=>{throw Error('Network disabled')};globalThis.XMLHttpRequest=class{constructor(){throw Error('Network disabled')}};globalThis.postMessage=m=>parentPort.postMessage(m);parentPort.on('message',data=>self.onmessage({data}));globalThis.process=undefined;\n`;
 const q=request();q.weaponConfig.switchSkills=W.initialSwitchSkills(D,q.weaponId);q.options.fixedArmors=Object.fromEntries(E.PARTS.map(part=>[part,{id:D.armors.find(a=>a.part===part&&a.name.startsWith('原初')).id}]));
 const worker=new Worker(bootstrap+source,{eval:true}),results=[];
 try{await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('offline worker timed out')),10000);worker.on('error',e=>{clearTimeout(timeout);reject(e)});worker.on('message',m=>{if(m.phase==='result')results.push(m.result);if(m.phase==='error'){clearTimeout(timeout);reject(Error(m.message))}if(m.phase==='done'){clearTimeout(timeout);resolve()}});worker.postMessage({data:D,request:q,wasmBinary});});assert(results.length);assert.equal(results[0].weaponStats.attack,340);assert.equal(results[0].weaponStats.element.value,107);E.validateResult(D,q,results[0]);}finally{await worker.terminate();}
});
