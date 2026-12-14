'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const digest=(data,alg='sha256')=>crypto.createHash(alg).update(data).digest('hex');
const params=o=>new URLSearchParams(o).toString();
const oauth='https://openapi.baidu.com/oauth/2.0/';
const base='https://pan.baidu.com/rest/2.0/xpan/';
const filename=/^(?:b_[a-f0-9]{64}\.bin|r_[a-f0-9]{32}_[a-f0-9]{32}_[a-f0-9]{32}\.json)$/;
function check(ok,msg='百度网盘响应异常'){if(!ok)throw Error(msg);}
async function transfer(address,options={},limit=8388608,hops=0){
 const url=new URL(address);
 check(hops<6&&url.protocol==='https:'&&/\.(baidu\.com|baidupcs\.com|bcebos\.com)$/.test(url.hostname));
 const res=await fetch(url,{...options,headers:{'User-Agent':'pan.baidu.com'},redirect:'manual',signal:AbortSignal.timeout(90000)});
 if(res.status>=300&&res.status<400&&!options.body){
  await res.body?.cancel();return transfer(new URL(res.headers.get('location'),url),{},limit,hops+1);
 }
 const parts=[];let n=0;
 for await(const p of res.body){n+=p.length;check(n<=limit,'网盘文件过大');parts.push(p);}
 return Buffer.concat(parts);
}
async function json(url,body){
 const bytes=await transfer(url,body?{method:'POST',body:body instanceof FormData?body:new URLSearchParams(body)}:{});
 // fs_id can exceed Number.MAX_SAFE_INTEGER.
 return JSON.parse(bytes.toString().replace(/("(?:fs_id|uk)"\s*:\s*)(\d+)/g,'$1"$2"'));
}
function checked(r,allow=0){
 const e=Number(r.errno||r.error_code||0);
 check(!r.error&&(!e||e===allow),'百度网盘错误 '+(e||'授权失败')+'，请检查凭证、权限及应用目录');
 return r;
}
class Drive{
 constructor(cfg,save){this.cfg=cfg;this.save=save;this.files=new Map();}
 get root(){return '/apps/'+this.cfg.app+'/'+this.cfg.folder;}
 get token(){return this.cfg.access_token;}
 async request(method,query={},body,kind='file',allow){
  const url=base+kind+'?'+params({method,access_token:this.token,...query});
  return checked(await json(url,body),allow);
 }
 async authorize(code){
  const cfg=this.cfg;
  const data=await json(oauth+'token?'+params({client_id:cfg.key,client_secret:cfg.secret,...(code?{grant_type:'device_token',code}:{grant_type:'refresh_token',refresh_token:cfg.refresh_token})}));
  if(code&&['authorization_pending','slow_down'].includes(data.error))return false;
  check(data.access_token,'授权失败，请重新扫码或检查 AppKey 和 SecretKey');
  cfg.access_token=data.access_token;cfg.refresh_token=data.refresh_token||cfg.refresh_token;cfg.expires=Date.now()+Number(data.expires_in)*1000;
  if(code){
   const user=await this.request('uinfo',{},null,'nas');
   check(user.uk);cfg.account=String(user.uk);cfg.name=user.netdisk_name||user.baidu_name||'百度网盘';
  }
  await this.save(cfg);return true;
 }
 async index(){
  if(Date.now()+600000>=this.cfg.expires)await this.authorize();
  this.files.clear();
  const list=start=>this.request('list',{dir:this.root,order:'name',start,limit:1000},null,'file',-9);
  let page=await list(0);
  if(Number(page.errno)===-9){
   for(const dir of ['/apps/'+this.cfg.app,this.root])await this.request('create',{}, {path:dir,isdir:1,size:0,rtype:0,block_list:'[]'},'file',-8);
   page=await list(0);
  }
  const out=[];
  for(let start=0;;start+=1000){
   check(Array.isArray(page.list),'无法读取同步目录，请确认百度后台的应用名称');
   for(const item of page.list)if(filename.test(item.server_filename)){
    this.files.set(item.server_filename,item.fs_id);
    out.push({name:item.server_filename,time:item.server_mtime});
   }
   if(page.list.length<1000)break;
   check(start<1000000);page=await list(start+1000);
  }
  return out;
 }
 async get(name){
  const id=this.files.get(name);check(id&&/^\d+$/.test(id));
  const r=await this.request('filemetas',{fsids:'['+id+']',dlink:1},null,'multimedia');
  const url=new URL(r.list[0].dlink);url.protocol='https:';url.searchParams.set('access_token',this.token);
  const bytes=await transfer(url,{},name.startsWith('r_')?4194304:1024**3);
  check(name.startsWith('r_')?name.endsWith('_'+digest(bytes).slice(0,32)+'.json'):name==='b_'+digest(bytes)+'.bin','云端文件校验失败');
  return bytes;
 }
 async put(name,bytes){
  check(filename.test(name)&&(name.startsWith('r_')?name.endsWith('_'+digest(bytes).slice(0,32)+'.json'):name==='b_'+digest(bytes)+'.bin'));
  if(this.files.has(name))return;
  const path=this.root+'/'+name,block=4*1024*1024,parts=[];
  for(let i=0;i<bytes.length;i+=block)parts.push(bytes.subarray(i,i+block));
  const hashes=parts.map(part=>digest(part,'md5'));
  const f={path,size:bytes.length,isdir:0,rtype:0,block_list:JSON.stringify(hashes)};
  const pre=await this.request('precreate',{},{...f,autoinit:1});
  if(Number(pre.return_type)!==2){
   const uploadid=pre.uploadid;
   check(uploadid&&Array.isArray(pre.block_list));
   for(const i of pre.block_list){
    const form=new FormData();form.append('file',new Blob([parts[i]]),'part');
    const r=checked(await json('https://d.pcs.baidu.com/rest/2.0/pcs/superfile2?'+params({method:'upload',access_token:this.token,type:'tmpfile',path,uploadid,partseq:i}),form));
    check(r.md5?.toLowerCase()===hashes[i],'网盘分片校验失败');
   }
   await this.request('create',{},{...f,uploadid});
  }
  this.files.set(name,null);
 }
}
module.exports={Drive,install({app,ipcMain,safeStorage,trusted}){
 const file=path.join(app.getPath('userData'),'inknote-baidu.enc');
 async function save(cfg){
  check(safeStorage.isEncryptionAvailable(),'系统凭证保护不可用');
  await fs.writeFile(file+'.tmp',safeStorage.encryptString(JSON.stringify(cfg)),{mode:0o600});
  await fs.rename(file+'.tmp',file);
 }
 let drive=null,pending=null,loaded=false;
 const status=()=>drive?{account:drive.cfg.account,name:drive.cfg.name,root:drive.root,auto:!!drive.cfg.auto,wifi:!!drive.cfg.wifi}:null;
 ipcMain.handle('inknote:baidu',async(event,op,p={})=>{
  try{
   check(trusted(event)&&event.senderFrame===event.sender.mainFrame,'仅允许主窗口使用');
   if(!loaded){
    try{drive=new Drive(JSON.parse(safeStorage.decryptString(await fs.readFile(file))),save);}
    catch(e){if(e.code!=='ENOENT'&&op!=='logout')throw Error('无法读取本机凭证，请退出后重试');}
    loaded=true;
   }
   if(op==='status')return status();
   if(op==='logout'){pending=null;drive=null;await fs.rm(file,{force:true});return null;}
   if(op==='device'){
    check([p.app,p.folder].every(s=>/^[\p{L}\p{N} _-]{1,50}$/u.test(s)&&s.trim()),'请填写正确的应用名称和同步子目录');
    check(p.key&&p.secret,'请填写应用凭证');
    const r=checked(await json(oauth+'device/code?'+params({response_type:'device_code',scope:'basic,netdisk',client_id:p.key})));
    check(r.device_code&&r.user_code,'获取授权码失败');
    pending={drive:new Drive({app:p.app,folder:p.folder,key:p.key,secret:p.secret},save),code:r.device_code,end:Date.now()+Number(r.expires_in||300)*1000};
    const qr=await transfer(String(r.qrcode_url).replace(/^http:/,'https:'),{},1048576).catch(()=>null);
    return {qr:qr?'data:image/png;base64,'+qr.toString('base64'):'',code:r.user_code,interval:Math.max(5,Number(r.interval)||5)};
   }
   if(op==='cancel'){pending=null;return null;}
   if(op==='poll'){
    const item=pending;
    check(item&&Date.now()<item.end,'授权码已过期，请重试');
    if(!await item.drive.authorize(item.code))return null;
    drive=item.drive;pending=null;return status();
   }
   check(drive,'请先登录');
   if(op==='settings'){drive.cfg.auto=!!p.auto;drive.cfg.wifi=!!p.wifi;await save(drive.cfg);return status();}
   if(op==='wifi'){
    return await new Promise(resolve=>require('node:child_process').execFile('powershell.exe',
     ['-NoProfile','-NonInteractive','-Command',"[Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Where-Object { $_.NetworkInterfaceType -eq 'Wireless80211' -and $_.OperationalStatus -eq 'Up' -and $_.GetIPProperties().GatewayAddresses.Count -gt 0 } | Measure-Object | Select-Object -ExpandProperty Count"],
     {windowsHide:true,timeout:8000},(e,out)=>resolve(!e&&Number(out)>0)));
   }
   if(op==='list')return await drive.index();
   if(op==='get')return await drive.get(p.name);
   if(op==='put'){await drive.put(p.name,Buffer.from(p.bytes));return true;}
   throw Error('操作无效');
  }catch(e){return {error:/^[\u4e00-\u9fff]/.test(e.message)?e.message:'连接失败，请检查网络或重新授权'};}
 });
}};
