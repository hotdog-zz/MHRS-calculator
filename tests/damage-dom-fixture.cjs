'use strict';
// Small DOM surface used by the damage controller: fragments, inputs and selects.
// Preserve field identity exactly when its containing fragment is not replaced.
function fragments(html){
 const result=new Map(),stack=[],voids=new Set(['input','img','br','hr','meta','link','area','base','col','embed','param','source','track','wbr']);
 for(const m of html.matchAll(/<\/?([a-z][\w:-]*)\b[^>]*>/gi)){
  const tag=m[1].toLowerCase();if(m[0].startsWith('</')){const entry=stack.pop();if(!entry||entry.tag!==tag)throw Error('Unbalanced HTML: '+m[0]);if(entry.key)result.set(entry.key,{start:entry.start,end:m.index,innerHTML:html.slice(entry.start,m.index)});}
  else if(!voids.has(tag)&&!m[0].endsWith('/>'))stack.push({tag,key:m[0].match(/data-damage-fragment="([^"]+)"/)?.[1],start:m.index+m[0].length});
 }if(stack.length)throw Error('Unclosed HTML: '+stack.at(-1).tag);return result;
}
const decode=s=>s.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
function createRoot(){
 const panels=new Map(),controls=new Map();
 function scanFields(html){
  for(const m of html.matchAll(/<select data-damage-field="([^"]+)"([^>]*)>([\s\S]*?)<\/select>/g)){
   const opts=[...m[3].matchAll(/<option value="([^"]*)"([^>]*)>/g)];controls.set(m[1],{dataset:{damageField:m[1]},innerHTML:m[3],disabled:/\bdisabled\b/.test(m[2]),value:decode((opts.find(o=>/\bselected\b/.test(o[2]))||opts[0])?.[1]||'')});
  }
  for(const m of html.matchAll(/<input\b[^>]*>/g)){const field=m[0].match(/data-damage-field="([^"]+)"/)?.[1];if(field)controls.set(field,{dataset:{damageField:field},value:decode(m[0].match(/value="([^"]*)"/)?.[1]||''),type:m[0].match(/type="([^"]+)"/)?.[1],selectionStart:0,selectionEnd:0});}
 }
 function scanPanels(){panels.clear();for(const m of root._html.matchAll(/<details id="([^"]+)"([^>]*)>/g))panels.set(m[1],{id:m[1],open:/\bopen\b/.test(m[2])});}
 const root={_html:'',renders:0,patches:0,addEventListener(name,fn){this[name]=fn;},get innerHTML(){return this._html;},set innerHTML(text){fragments(text);this._html=text;this.renders++;controls.clear();scanFields(text);scanPanels();},querySelectorAll(){return [...panels.values()].filter(x=>x.open);},querySelector(selector){
  const key=selector.match(/data-damage-fragment="([^"]+)"/)?.[1];if(key){if(!fragments(this._html).has(key))return null;return {set innerHTML(text){const f=fragments(root._html).get(key),outside=new Map([...panels].filter(([id])=>!f.innerHTML.includes('id="'+id+'"')).map(([id,p])=>[id,p.open]));root._html=root._html.slice(0,f.start)+text+root._html.slice(f.end);root.patches++;scanFields(text);scanPanels();for(const [id,open]of outside)if(panels.has(id))panels.get(id).open=open;}};}
  return controls.get(selector.match(/data-damage-field="([^"]+)"/)?.[1])||null;
 },ownerDocument:{createElement(tag){if(tag!=='template')throw Error('Unexpected element');let html='';return {set innerHTML(s){html=s;},content:{querySelectorAll(){return [...fragments(html)].map(([key,f])=>({getAttribute:()=>key,innerHTML:f.innerHTML}));}}};}}};
 return {root,panels,controls};
}
module.exports={createRoot,fragments};
