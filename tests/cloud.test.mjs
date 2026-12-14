import {test} from 'node:test';
import assert from 'node:assert/strict';
import {synchronize,restoreVersion,versions} from '../app/cloud-sync.mjs';
import {Drive} from '../desktop/baidu.cjs';
const notebook=(id='local')=>({id,title:'示例',kind:'notebook',createdAt:1,updatedAt:1,pages:[{width:595,height:842,sourceIndex:null,annotations:[],template:'grid'}]});
function setup(){
 const data=new Map();
 const api=async(op,p)=>{
  if(op==='list')return [...data.keys()].map(name=>({name,time:1}));
  if(op==='get')return data.get(p.name);
  if(op==='put'){assert.ok(!data.has(p.name));data.set(p.name,p.bytes);}
 };
 function device(...docs){
  const index={};
  const install=async(file,id)=>{
   const d={...file.data.document,id:id||crypto.randomUUID(),updatedAt:1};
   if(id)docs.splice(docs.findIndex(o=>o.id===id),1,d);else docs.push(d);
   return d;
  };
  return {index,docs,install,sync:(args={})=>synchronize({api,docs:docs.slice(),index,install,save:async()=>{},binary:async()=>new Uint8Array([1,2,3]),locked:()=>false,...args})};
 }
 return {api,data,device};
}
test('two devices exchange edits and preserve both offline branches',async()=>{
 const {device,data,api}=setup(),a=device(notebook()),b=device();
 assert.equal((await a.sync()).up,1);assert.equal((await b.sync()).down,1);
 const count=data.size;await a.sync();await b.sync();assert.equal(data.size,count);
 b.docs[0].title='手机';b.docs[0].updatedAt++;
 await b.sync();assert.equal((await a.sync()).down,1);assert.equal(a.docs[0].title,'手机');
 a.docs[0].title='电脑';b.docs[0].title='手机2';
 await a.sync();assert.equal((await b.sync()).conflicts,1);
 assert.equal((await a.sync()).conflicts,1);assert.equal(a.docs.length,2);
 await a.sync();await b.sync();assert.equal(b.docs.length,2);
 const first=versions(await api('list')).find(x=>/^0+$/.test(x.parent));
 await restoreVersion(api,first,a.install);assert.equal(a.docs.at(-1).title,'示例 · 历史副本');
});
test('PDF changes reuse original and corrupt cloud objects never replace local data',async()=>{
 const {device,data}=setup(),d=notebook();
 d.kind='pdf';d.pages[0].sourceIndex=0;
 const a=device(d),b=device();await a.sync();await b.sync();
 const count=data.size;d.pages[0].bookmark=true;d.updatedAt++;
 await a.sync();assert.equal(data.size,count+2);
 for(const name of data.keys())if(name.endsWith('.bin'))data.set(name,new Uint8Array([4]));
 assert.equal((await b.sync()).errors.length,1);assert.ok(!b.docs[0].pages[0].bookmark);
});
test('device OAuth, renewal, folder and multipart requests use the same application path',async t=>{
 const calls=[];
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  const method=url.searchParams.get('method')||url.searchParams.get('grant_type');
  const form=options.body;calls.push(method);
  if(['precreate','create'].includes(method))assert.ok(form.get('path').startsWith('/apps/墨页'));
  if(method==='upload')assert.ok(url.searchParams.get('path').startsWith('/apps/墨页/InkNote/'));
  const responses={device_token:{access_token:'a',refresh_token:'r',expires_in:5},uinfo:{uk:1},refresh_token:{access_token:'b',expires_in:3000},list:calls.filter(x=>x==='list').length===1?{errno:-9}:{list:[]},create:{errno:0},precreate:{uploadid:'u',block_list:[0,1]}};
  if(method==='upload')return Response.json({md5:(await import('node:crypto')).createHash('md5').update(new Uint8Array(await form.get('file').arrayBuffer())).digest('hex')});
  return Response.json(responses[method]);
 });
 const drive=new Drive({key:'test',secret:'test',app:'墨页',folder:'InkNote'},async()=>{});
 await drive.authorize('fake');await drive.index();
 const bytes=Buffer.alloc(4194305);
 await drive.put('b_'+(await import('node:crypto')).createHash('sha256').update(bytes).digest('hex')+'.bin',bytes);
 assert.deepEqual(calls,['device_token','uinfo','refresh_token','list','create','create','list','precreate','upload','upload','create']);
});
