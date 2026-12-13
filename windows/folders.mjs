// Folder names are paths relative to the library. The empty string is root.
export const parentOf=p=>p.slice(0,Math.max(0,p.lastIndexOf('/')));
export const leaf=p=>p.split('/').at(-1);
export const within=(p,root)=>p===root||p.startsWith(root+'/');
export const join=(root,name)=>root?root+'/'+name:name;
export function ancestors(path){
 const result=[];
 for(const part of path.split('/'))if(part)result.push(join(result.at(-1),part));
 return result;
}
export const expanded=(paths,docs)=>[...new Set([...paths,...docs.map(d=>d.folder)].filter(Boolean).flatMap(ancestors))];
export function destination(paths,parent,name,source){
 name=name.trim();
 if(!name||name.length>100||/^[.]|[<>:"/\\|?*\x00-\x1f]|[.]$/.test(name)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9]|\$recycle\.bin|system volume information|recycler)(\..*)?$/i.test(name))throw Error('请填写有效文件夹名，最多 100 字，不能包含路径符号。');
 if(parent&&!paths.includes(parent))throw Error('上级文件夹不存在');
 if(source&&within(parent,source))throw Error('不能移动到自身或下级目录');
 const path=join(parent,name);
 if(paths.some(p=>p!==source&&p.toLowerCase()===path.toLowerCase()))throw Error('这里已有同名文件夹');
 if(path.length>300)throw Error('目录路径过长，请缩短文件夹名称');
 return path;
}
// Removing a folder promotes its children, preserving both branches on name collision.
export function relocate(paths,source,target){
 if(!paths.includes(source))throw Error('文件夹不存在');
 const retained=paths.filter(p=>!within(p,source)),roots=new Map();
 const parent=parentOf(source);
 if(target===null){
  for(const p of paths.filter(p=>parentOf(p)===source)){
   const base=leaf(p);
   let n=1,to=join(parent,base);
   while(retained.some(x=>x.toLowerCase()===to.toLowerCase()))to=join(parent,base+' ('+(++n)+')');
   roots.set(p,to);retained.push(to);
  }
 }else roots.set(source,target);
 function map(p){
  if(!p||!within(p,source))return p;
  if(target===null&&p===source)return parent;
  const root=target===null?source+'/'+p.slice(source.length+1).split('/')[0]:source;
  return roots.get(root)+p.slice(root.length);
 }
 const folders=paths.filter(p=>target!==null||p!==source).map(map);
 if(folders.some(p=>p.length>300&&within(p,target||source)))throw Error('移动后的路径过长');
 return {folders,map};
}
export function saveFolders(paths,docs,sync){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('inknote-local',1);
  req.onerror=()=>reject(req.error);
  req.onsuccess=()=>{
   const db=req.result,tx=db.transaction(['settings','documents'],'readwrite');
   tx.oncomplete=()=>{db.close();resolve();};
   tx.onabort=()=>{db.close();reject(tx.error||Error('无法保存文件夹'));};
   try{
    tx.objectStore('settings').put(paths,'folders');
    tx.objectStore('settings').put(sync,'exchangeState');
    for(const d of docs)tx.objectStore('documents').put(d);
   }catch(error){tx.abort();reject(error);}
  };
 });
}
