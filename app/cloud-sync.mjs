import {readZip,readEntry,writeZip} from './bundle.mjs';
import {writePortable,readPortable} from './portable.mjs';
const revision=/^r_([a-f0-9]{32})_([a-f0-9]{32})_([a-f0-9]{32})\.json$/;
const random=()=>crypto.randomUUID().replaceAll('-','');
const encoder=new TextEncoder();
async function hash(bytes){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
}
function check(value){if(!value)throw Error('云端版本无效，已保留本机笔记');}
export function versions(files){
 return files.flatMap(({name,time})=>{
  const match=revision.exec(name);
  if(!match)return [];
  const [,id,parent,rev]=match;
  return [{name,time,id,parent,rev}];
 }).sort((a,b)=>b.time-a.time);
}
export async function metadata(api,version){
 const data=await api('get',{name:version.name});
 check((await hash(data)).slice(0,32)===version.rev);
 const obj=JSON.parse(new TextDecoder().decode(data));
 check(['.xnote','.xcanvas'].includes(obj.ext)&&typeof obj.title==='string'&&Array.isArray(obj.entries)&&obj.entries.length<=8192);
 return obj;
}
async function pull(api,version,cache){
 const info=await metadata(api,version),entries=[],names=new Set();
 let total=0;
 for(const {name,size,hash:sha} of info.entries){
  check(Number.isSafeInteger(size)&&size>=0&&(total+=size)<=1024**3&&/^[a-f0-9]{64}$/.test(sha)&&
    typeof name==='string'&&name&&!names.has(name)&&!name.includes('\\')&&!name.startsWith('/')&&!name.split('/').includes('..'));
  names.add(name);
  let data=cache.get(sha);
  if(!data){
   data=size?new Uint8Array(await api('get',{name:'b_'+sha+'.bin'})):new Uint8Array();
   check(data.length===size&&await hash(data)===sha);
   if(name==='assets/source.pdf'){cache.clear();cache.set(sha,data);}
  }
  entries.push({name,data});
 }
 const doc=await readPortable(new File([await writeZip(entries)],info.title+info.ext));
 doc.data.document.title=info.title;
 return doc;
}
export async function restoreVersion(api,version,install){
 const file=await pull(api,version,new Map());
 file.data.document.title+=' · 历史副本';
 return install(file,null);
}
async function push(api,doc,binary,old,files){
 const {blob,ext}=await writePortable(doc,binary),entries=[];
 const id=old?.id||random(),parent=old?.rev||'0'.repeat(32);
 for(const [name,item] of await readZip(blob,{native:true})){
  const bytes=await readEntry(item),sha=await hash(bytes),key='b_'+sha+'.bin';
  if(bytes.length&&!files.has(key)){
   await api('put',{name:key,bytes});
   files.add(key);
  }
  entries.push({name,size:bytes.length,hash:sha});
 }
 const bytes=encoder.encode(JSON.stringify({title:doc.title,ext,at:Date.now(),entries}));
 check(bytes.length<=4194304);
 const rev=(await hash(bytes)).slice(0,32);
 await api('put',{name:'r_'+id+'_'+parent+'_'+rev+'.json',bytes});
 return {id,rev};
}
export async function synchronize({api,docs,binary,index,save,install,locked}){
 const listing=await api('list'),files=new Set(listing.map(x=>x.name));
 const revisions=versions(listing),parents=new Map(revisions.map(v=>[v.rev,v.parent]));
 const ancestors=new Set(parents.values()),live=new Map(docs.map(d=>[d.id,d]));
 const cache=new Map(),errors=[];
 let up=0,down=0,conflicts=0,pending=0;
 for(const d of docs){
  if(d.kind==='ebook'||(d.sample&&d.sample===d.updatedAt))continue;
  const old=index[d.id];
  if(old?.stamp===d.updatedAt&&old.title===d.title)continue;
  if(locked(d.id,'upload')){pending++;continue;}
  try{
   const doc=structuredClone(d);
   const next=await push(api,doc,doc.kind==='pdf'?await binary(d.id):null,old,files);
   if(old)ancestors.add(old.rev);
   index[d.id]={...next,stamp:doc.updatedAt,title:doc.title};await save(index);up++;
  }catch(e){errors.push(d.title+'：'+e.message);}
 }
 for(const v of revisions.filter(v=>!ancestors.has(v.rev))){
  const chain=new Set();
  for(let r=v.rev;r&&!chain.has(r);r=parents.get(r))chain.add(r);
  const keys=Object.keys(index).filter(k=>index[k].id===v.id);
  if(keys.some(k=>index[k].rev===v.rev))continue;
  const target=keys.find(k=>live.has(k)&&chain.has(index[k].rev));
  const unchanged=()=>!target||(!locked(target,'download')&&live.get(target).updatedAt===index[target].stamp&&live.get(target).title===index[target].title);
  if(!unchanged()){pending++;continue;}
  try{
   const data=await pull(api,v,cache);
   if(!unchanged()){pending++;continue;}
   if(!target&&keys.length){data.data.document.title+=' · 冲突副本';conflicts++;}
   const installed=await install(data,target);
   index[installed.id]={id:v.id,rev:v.rev,stamp:installed.updatedAt,title:installed.title};
   await save(index);down++;
  }catch(e){errors.push('下载：'+e.message);}
 }
 return {up,down,pending,conflicts,errors};
}
