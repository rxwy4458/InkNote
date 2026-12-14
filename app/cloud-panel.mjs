import {synchronize,versions,metadata,restoreVersion} from './cloud-sync.mjs';
import {escapeHTML as esc} from './core.mjs';
export function cloudPanel({dialog,store,install,flush,docs,locked,refresh}){
 let busy=false,info=null,message='未连接 · 仅保存在本机',timer,active=false;
 const bridge=window.desktop?.baidu;
 async function api(op,p){
  if(!bridge)throw Error('请在 Windows 安装版中登录百度网盘');
  const r=await bridge(op,p);
  if(r?.error)throw Error(r.error);
  return r;
 }
 function status(text){
  message=text;
  const el=document.getElementById('cloud-status');
  if(el)el.textContent=text;
  const badge=document.getElementById('cloud-label');
  if(badge)badge.textContent=busy?'正在同步…':info?'云同步 · '+(info.auto?'自动':'手动'):'云同步';
 }
 async function task(fn){
  if(busy)return;
  busy=true;status('正在连接…');
  document.querySelectorAll('#cloud button').forEach(b=>b.disabled=true);
  try{await fn();}catch(e){status(e.message);}
  finally{busy=false;status(message);document.querySelectorAll('#cloud button').forEach(b=>b.disabled=false);}
 }
 async function network(){
  if(!navigator.onLine)throw Error('已离线，联网后重试');
  if(info?.wifi&&!await api('wifi'))throw Error('等待 Wi-Fi');
 }
 async function sync(manual=false){
  if(!info||!manual&&!info.auto||busy)return;
  await task(async()=>{
   await network();await flush();
   const key='ink.cloud.v1:'+info.account+':'+info.root;
   const index=await store.setting(key)||{};
   status('正在检查云端版本…');
   const r=await synchronize({api,docs:docs(),binary:store.binary,index,save:x=>store.setSetting(key,x),install,locked});
   if(r.down)refresh();
   status(new Date().toLocaleTimeString('zh-CN')+' · 上传 '+r.up+' · 下载 '+r.down+
    (r.conflicts?' · 冲突副本 '+r.conflicts:'')+(r.pending?' · 待关闭文档后更新 '+r.pending:'')+
    (r.errors.length?' · '+r.errors.length+' 项未同步，'+r.errors[0]:''));
  });
 }
 function schedule(ms=9000){clearTimeout(timer);if(info?.auto)timer=setTimeout(()=>sync(),ms);}
 async function start(){
  if(!bridge||active)return;
  active=true;
  try{info=await api('status');if(info)status('已连接');}catch(e){status(e.message);}
  schedule(3500);
  window.addEventListener('online',()=>schedule(1000));
  window.addEventListener('focus',()=>schedule(2500));
  setInterval(()=>sync(),60000);
 }
 const button=(id,title,primary=false)=>'<button class="btn '+(primary?'primary':'tonal')+'" type="button" id="cloud-'+id+'">'+esc(title)+'</button>';
 const field=(id,name,value='')=>'<label>'+name+'<input class="field-input" autocomplete="off" id="cloud-'+id+'" type="'+(id==='secret'?'password':'text')+'" value="'+esc(value)+'"></label>';
 async function open(){
  const opt=(key,label)=>'<label class="cloud-option"><input type="checkbox" id="cloud-'+key+'" '+(info[key]?'checked':'')+'>'+label+'</label>';
  const body=info?
   '<strong>'+esc(info.name)+' · '+esc(info.account)+'</strong><div>'+esc(info.root)+'</div><small>首次同步会创建目录并同步本机笔记和画布。两端都有修改时保留副本。退出后本机笔记仍保留。</small>'+
   opt('auto','自动同步（应用运行时）')+opt('wifi','仅 Wi-Fi 同步')+
   '<div class="cloud-row">'+button('sync','立即同步',true)+button('history','历史版本')+button('logout','退出或换号')+'</div><div id="cloud-versions"></div>':
   '<small>个人应用直连 · 凭证仅保存在本机。应用名称须与百度后台完全一致。</small>'+
   field('app','应用名称','墨页InkNote')+field('folder','同步子目录','InkNote')+field('key','AppKey')+field('secret','SecretKey')+
   button('auth','扫码登录',true)+'<div id="cloud-code"></div>';
  dialog('云同步 · 百度网盘','<section id="cloud"><output id="cloud-status" role="status"></output>'+body+'</section>',{size:'mid'});
  const el=id=>document.getElementById('cloud-'+id);
  status(message);
  if(!info){
   const view=el('code');
   el('auth').onclick=()=>task(async()=>{
    const form=Object.fromEntries(['app','folder','key','secret'].map(k=>[k,el(k).value.trim()]));
    el('secret').value='';
    const r=await api('device',form);
    view.replaceChildren();
    if(r.qr){const img=new Image(176,176);img.alt='百度授权二维码';img.src=r.qr;view.append(img);}
    view.append(document.createTextNode('扫码确认，或访问 https://openapi.baidu.com/device 输入 '+r.code));
    status('等待百度授权…');
    while(true){
     await new Promise(resolve=>setTimeout(resolve,r.interval*1000));
     if(!view.isConnected||!view.closest('dialog')?.open){await api('cancel');status('登录已取消');return;}
     const result=await api('poll');
     if(result){info=result;status('已授权，请确认目录后立即同步');await open();return;}
    }
   });
   return;
  }
  for(const k of ['auto','wifi'])el(k).onchange=()=>task(async()=>{
   info=await api('settings',{auto:el('auto').checked,wifi:el('wifi').checked});
   status('已保存');schedule(1000);
  });
  el('sync').onclick=()=>sync(true);
  el('logout').onclick=()=>task(async()=>{await api('logout');info=null;status('已退出 · 本机笔记仍保留');await open();});
  el('history').onclick=()=>task(async()=>{
   await network();const list=versions(await api('list')),rows=el('versions');rows.replaceChildren();
   status('共 '+list.length+' 个版本，点选查看名称');
   for(const v of list){
    const b=document.createElement('button');b.type='button';b.className='btn tonal';
    b.textContent=new Date(v.time*1000).toLocaleString('zh-CN')+' · '+v.rev.slice(0,6);
    b.onclick=()=>task(async()=>{
     await network();const m=await metadata(api,v);
     b.textContent=m.title+' · 恢复为新副本';status('再次点击即可恢复副本');
     b.onclick=()=>task(async()=>{await network();await restoreVersion(api,v,install);refresh();status('已恢复副本 · '+m.title);});
    });
    rows.append(b);
   }
  });
 }
 return {open,start,schedule};
}
