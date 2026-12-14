import {escapeHTML as esc} from './core.mjs';
import {modules,preset,encode,decode,limit} from './template-kit.mjs';
import {store} from './storage.mjs';

const KEY='gnxt.shelf.v1';
const button=(id,label,active=false)=>'<button type="button" data-gnxt="'+id+'" aria-pressed="'+active+'">'+esc(label)+'</button>';
const option=(v,label,current)=>'<option value="'+v+'" '+(v===current?'selected':'')+'>'+label+'</option>';
function paperFields(s){
 const patterns=[['none','空白'],['lines','横线'],['grid','方格'],['dots','点阵']];
 return '<div class="gt-paper">'+patterns.map(([k,n])=>button('pattern-'+k,n,s.pattern===k)).join('')+'</div>'+
 '<div class="gt-row"><label>间距 (mm) <input type="number" min="3" max="32" name="spacingMm" required value="'+s.spacingMm+'"></label>'+
 '<label>纸色 <input type="color" name="paper" value="#'+s.paper.slice(3)+'"></label>'+
 '<label>线色 <input type="color" name="ink" value="#'+s.ink.slice(3)+'"></label></div>'+
 [['margin','红色页边线'],['stamp','显示日期和时间']].filter(([key])=>key in s).map(([key,n])=>
 '<label><input type="checkbox" name="'+key+'" '+(s[key]?'checked':'')+'> '+n+'</label>').join(' ');
}
function postFields(s){
 return '<label>评论顺序 <select name="order">'+option('top','热门',s.order)+option('newest','最新',s.order)+'</select></label>'+
 '<label>主帖提纲<textarea name="starter" class="field-input" rows="5" maxlength="8000" placeholder="支持 Markdown 和公式">'+esc(s.starter)+'</textarea></label>';
}
const editors={paper:paperFields,post:postFields};
export async function templateCenter({dialog,initial,submit,seed,manage}) {
 let saved=(await store.setting(KEY))||[];
 let current=structuredClone(seed||preset(initial)),selected=-1,busy=false;
 dialog(seed?'纸张样式':'选择模板','<section id="gnxt"></section>',{size:'mid',submit:()=>task(()=>submit(decode(encode(current))))});
 const el=document.getElementById('gnxt');
 const status=msg=>{el.querySelector('output').textContent=msg;};
 async function task(fn){
   if(busy)return;
   busy=true;
   el.inert=true;
   try{await fn();}catch(e){status(e.message);}finally{busy=false;el.inert=false;}
 }
 function paint(){
   const id=current.module,s=current.settings,m=modules.get(id);
   const list=saved.map((raw,i)=>{
     try{const p=decode(raw);return p.module===id?button('use-'+i,p.name,selected===i):'';}catch{return '';}
   }).join('');
   el.innerHTML='<div class="gt-row">'+(seed?'<b>'+m.title+'</b>':[...modules].map(([k,t])=>button('tab-'+k,t.title,k===id)).join(''))+
     '</div>'+
     '<div class="gt-list">'+button('reset',seed?'当前样式':'内置默认',selected===-1)+list+'</div>'+
     '<label>名称<input class="field-input" name="presetName" value="'+esc(current.name)+'" maxlength="64" required></label>'+
     (editors[m.editor]?.(s) || '<pre>'+esc(JSON.stringify(s,null,2))+'</pre>')+
     '<div class="gt-row">'+button('save','另存模板')+button('manage','导入与导出')+(selected>=0?button('remove','移出模板库'):'')+'</div>'+
     '<div class="gt-row"><output aria-live="polite">模板只保存样式或提纲</output><button type="submit">'+(seed?'应用到本页':'用模板新建')+'</button></div>';
   preview();
 }
 function preview(){
   const s=current.settings;
   for(const b of el.querySelectorAll('.gt-paper button')){
     b.style.setProperty('--sheet','#'+s.paper.slice(3));
     b.style.setProperty('--rule','#'+s.ink.slice(3)+s.ink.slice(1,3));
     b.style.setProperty('--step',Math.max(4,s.spacingMm*1.25)+'px');
   }
 }
 async function add(p){
   const list=saved.concat(encode(p));
   await store.setSetting(KEY,list);
   saved=list;selected=list.length-1;current=p;paint();status('已保存到模板库');
 }
 el.oninput=({target:t})=>{
   const s=current.settings,k=t.name;
   if(k==='presetName')current.name=t.value;
   else if(Object.hasOwn(s,k)){
     if(t.type==='checkbox')s[k]=t.checked;
     else if(t.type==='color')s[k]=s[k].slice(0,3)+t.value.slice(1).toUpperCase();
     else if(t.type==='number')s[k]=t.valueAsNumber;
     else s[k]=t.value;
     preview();
   }
 };
 el.onclick=e=>{
   const action=e.target.closest('[data-gnxt]')?.dataset.gnxt;
   if(!action)return;
   
   task(async()=>{
     if(action==='manage')return manage();
     if(action==='save')return add(decode(encode(current)));
     if(action==='remove'){
       const list=saved.filter((_,i)=>i!==selected);
       await store.setSetting(KEY,list);saved=list;selected=-1;
     }
     if(action.startsWith('pattern-'))current.settings.pattern=action.slice(8);
     if(action.startsWith('use-')){selected=Number(action.slice(4));current=decode(saved[selected]);}
     if(action.startsWith('tab-')){selected=-1;current=preset(action.slice(4));}
     if(action==='reset'){selected=-1;current=structuredClone(seed||preset(current.module));}
     paint();
   });
 };
 paint();
}
