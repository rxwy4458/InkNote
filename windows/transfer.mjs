import {escapeHTML as E} from './core.mjs';
import {store} from './storage.mjs';
import {modules,preset,decode,encode} from './template-kit.mjs';
const KEY='gnxt.shelf.v1', LIMIT=4194304;
const check=n=>{if(!Number.isInteger(n)||n<1||n>100)throw Error('请勾选 1 到 100 项');};
function unpack(text){
 const p=JSON.parse(text.replace(/^\uFEFF/,''));
 if(p?.format!=='inknote.templates')return [decode(text)];
 if(p.version!==1||!Array.isArray(p.templates)||Object.keys(p).length!==3)throw Error('模板包格式不正确');
 check(p.templates.length);
 return p.templates.map(t=>decode(JSON.stringify(t)));
}
export async function transfer(dialog,download){
 const stored=await store.setting(KEY)||[];
 const builtins=[...modules.keys()].map(k=>preset(k));
 const local=builtins.concat(stored.flatMap(t=>{try{return [decode(t)];}catch{return [];}}));
 dialog('导入与导出','<section id="gx-transfer"></section>',{size:'mid'});
 const root=document.getElementById('gx-transfer');
 let incoming=[], importing=true, selected=new Set(), busy=false;
 const rows=()=>importing?incoming:local;
 function count(){
   root.querySelector('output').textContent='已选 '+selected.size+' 项';
   root.querySelector('#gx-confirm').disabled=!selected.size;
   root.querySelector('#gx-all').textContent=selected.size&&selected.size===rows().length?'取消全选':'全选';
 }
 function paint(){
  root.innerHTML=`<div class="gx-switch"><button type="button" data-mode="in" aria-pressed="${importing}">导入</button><button type="button" data-mode="out" aria-pressed="${!importing}">导出</button></div>
  <div class="gx-transfer-head">${importing?'<input id="gx-files" type="file" hidden multiple accept=".gnxt,.gnxtpack,.json"><button type="button" id="gx-pick">选取文件</button>':'<b>内置和我的模板</b>'}<button type="button" id="gx-all">全选</button></div>
  <div class="gx-checks">${rows().map((p,i)=>`<label><input type="checkbox" value="${i}" ${selected.has(i)?'checked':''}><span>${E(p.name)}</span><small>${E(modules.get(p.module).title)}${!importing&&i<builtins.length?' · 内置':''}</small></label>`).join('')||'<p>可多选 .gnxt 文件或 .gnxtpack 模板包</p>'}</div>
  <p role="status">模板只包含样式或提纲。</p><div class="gx-transfer-head"><output></output><button type="button" id="gx-confirm" class="btn primary">${importing?'导入所选':'导出所选'}</button></div>`;
  count();
 }
 async function task(fn){
   if(busy)return;
   busy=true;root.inert=true;
   try{await fn();}catch(e){root.querySelector('[role=status]').textContent=e.message;}
   finally{busy=false;root.inert=false;}
 }
 root.onchange=({target:t})=>{
   if(t.type==='checkbox'){t.checked?selected.add(+t.value):selected.delete(+t.value);count();return;}
   const files=[...t.files];t.value='';
   if(!files.length)return;
   task(async()=>{
     incoming=[];selected.clear();paint();check(files.length);
     const all=[];
     for(const f of files){
       if(f.size>LIMIT)throw Error('单个文件不得超过 4 MB');
       all.push(...unpack(await f.text()));check(all.length);
     }
     incoming=all;paint();
   });
 };
 root.onclick=e=>{
  const b=e.target.closest('button');if(!b||busy)return;
  if(b.dataset.mode){importing=b.dataset.mode==='in';selected.clear();paint();}
  if(b.id==='gx-pick')root.querySelector('#gx-files').click();
  if(b.id==='gx-all'){selected=selected.size===rows().length?new Set():new Set(rows().keys());paint();}
  if(b.id==='gx-confirm')task(async()=>{
    check(selected.size);
    const items=rows().filter((_,i)=>selected.has(i)).map(p=>decode(encode(p)));
    if(importing){
      const next=stored.concat(items.map(encode));await store.setSetting(KEY,next);
      local.push(...items);stored.push(...items.map(encode));incoming=[];selected.clear();paint();
    }else{
      const one=items.length===1,raw=one?encode(items[0]):JSON.stringify({format:'inknote.templates',version:1,templates:items});
      if(new TextEncoder().encode(raw).length>LIMIT)throw Error('模板包超过 4 MB，请分批导出');
      const file=one?items[0].name.replace(/[^一-龥a-zA-Z0-9 _-]/g,'_')+'.gnxt':'GoodNotesX.gnxtpack';
      if(!await download(raw,file,'application/octet-stream'))return;
    }
    root.querySelector('[role=status]').textContent=(importing?'已导入 ':'已导出 ')+items.length+' 个模板';
  });
 };
 paint();
}
