import {config,readConfig,restoreExtra,strokeOptions,shapePoints,polygonContains,toolbox} from './writing.mjs';
import {installRuler} from './ruler.mjs';
import {decodePictures} from './core.mjs';
import {expanded,parentOf,leaf,within,destination,relocate,saveFolders} from './folders.mjs';
import {library,createMenu,glyph} from './shelf.mjs';
import {transfer} from './transfer.mjs';
import {icon} from './icons.mjs';
import {writeZip,readZip,readEntry,isZip} from './bundle.mjs';
import {renderInto,renderMath,storageFrom,sanitizeHtml,markdownToHtml,textToHtml,plainToHtml,richPlainText,extractMath,measureRich,prepareRich,cachedRaster,htmlToMarkdown,postHtml,postPlain} from './richtext.mjs';
import {uid,escapeHTML as E,clamp,COLORS,MARKERS,newPage,bounds,inside,intersects,hitAnnotation,translate,drawAnnotation,distanceToSegment,PAPER,setRichPainter} from './core.mjs';
setRichPainter(cachedRaster);
import {store} from './storage.mjs';
import {newInfinitePage,nonnegative,growExtent,visibleAnnotations,drawInfinitePaper,dateLabel,contentExtent,setPaperAccent,pageHeader,SPACINGS} from './infinite.mjs';
import {parseBook,paginateBook,validateReading,DIRECT_BOOK_FORMATS,CONVERT_BOOK_FORMATS} from './ebooks.mjs';
import {formatTimestamp,roots,threadNodes,commentPosition,addThread,replyTo,editComment,removeComment,commentTree,validateComments} from './comments.mjs';
import {readCommentImage} from './comment-images.mjs';
import {renderCommentTree} from './comment-tree-view.mjs';
import {createDiscussion,discussionStats,matchingThreads,discussionDraft,ensureDiscussionFloors,publishDiscussionDraft,discussionLayout} from './discussion.mjs';
import {readPdf,documentPdf,cachePdf,releasePdfs,renderBackground,exportPdf,pdfTextMatches,background} from './pdf.mjs';
import {PRESETS,VARIANTS,MODES,DEFAULT_THEME,applyTheme,currentTheme,swatch} from './theme.mjs';
import * as P from './plugin-host.mjs';
import {setPageDecorator} from './paper.mjs';
import * as Native from './native.mjs';
import {templateCenter} from './template-center.mjs';
import {preset,instantiate,fromPage,applyStyle,restoreStyle,sortThreads} from './template-kit.mjs';
import {extendPlane} from './infinite.mjs';
export const APP_VERSION='1.1.3';

const $=s=>document.querySelector(s);
const app=$('#app'),view=$('#view'),modal=$('#modal'),modalForm=$('#modal-form');
// Split view: the right pane is a second, independent instance of this page (index.html?pane=split&doc=ID).
// Each side edits and saves its own note; the same note is never open on both sides.
const params=new URLSearchParams(location.search),EMBED=params.get('pane')==='split'&&window.parent!==window,EMBED_DOC=EMBED?params.get('doc'):null;
const host=()=>EMBED?window.parent.__inknoteHost:null;
// Android app (Capacitor): touch gestures, the back button, saving exports to the phone. Never true on the desktop.
const NATIVE=Native.NATIVE&&!EMBED;
const S={writing:config(),accent:{primary:'#65558f',tertiary:'#7e5260'},theme:null,toolbarDock:'top',scrollMode:'continuous',eraserMode:'stroke',eraserSize:18,clipboard:null,editingText:null,split:null,splitRatio:.5,docs:[],folders:[],folded:new Set(),view:'all',query:'',sort:'updated',list:false,active:null,tabs:[],page:0,tool:'pen',color:COLORS[0],marker:MARKERS[0],width:2.3,markerWidth:16,textSize:17,penOnly:false,zoom:1,sidebar:false,selection:new Set(),pdf:null,renderEpoch:0,find:[],findIndex:0,findQuery:'',findOpen:false,commentsOpen:false,commentDraft:null,activeThread:null,collapsedThreads:new Set()};
const history=new Map(),pending=new Map();let saveTimer,saveChain=Promise.resolve(),saving=0,saveError=false,gesture=null,textarea=null,importing=false,closing=false,thumbObserver,navigation=0,viewportObserver,viewportFrame;
const doc=()=>S.docs.find(d=>d.id===S.active);
const page=()=>doc()?.pages[S.page];
function pageSnapshot(){return doc().pages.map(p=>({...p,annotations:structuredClone(p.annotations),comments:structuredClone(p.comments||[]),...(p.ext?{ext:structuredClone(p.ext)}:{})}));}
function toast(message,error=false){const el=document.createElement('div');el.className='toast'+(error?' error':'');el.innerHTML=icon(error?'info':'check')+`<span>${E(message)}</span>`;$('#toasts').append(el);setTimeout(()=>el.remove(),error?7000:3200);}
function failure(e){console.error(e);toast(e?.message||'操作未完成，请重试。',true);}
function run(fn){return Promise.resolve().then(fn).catch(failure);}
function status(){const el=$('#save-status');if(el){el.innerHTML=saveError?icon('info')+'<span>保存失败，按 Ctrl+S 重试</span>':saving||pending.size?'<i class="loading-inline"></i><span>正在保存…</span>':icon('check')+'<span>已保存</span>';el.classList.toggle('error',saveError);el.title=saveError?'保存失败':'笔记保存在本机';}}
function save(touch=true){const d=doc();if(!d)return;if(touch)d.updatedAt=Date.now();pending.set(d.id,d);clearTimeout(saveTimer);status();saveTimer=setTimeout(()=>run(flush),120);}
async function flush(){
 clearTimeout(saveTimer);const entries=[...pending];pending.clear();if(!entries.length)return saveChain;
 saving++;status();const job=async()=>{let failed=false;for(const [id,d] of entries){try{await store.save(d);}catch(e){pending.set(id,d);failed=true;}}saveError=failed;if(failed)throw new Error('本机保存失败。请检查磁盘空间，并导出备份。');};
 saveChain=saveChain.catch(()=>{}).then(job);
 try{await saveChain;if(EMBED)for(const [id] of entries){try{host()?.docSaved?.(id);}catch{}}}finally{saving--;status();}
}
function remember(before){const d=doc();if(!d)return;const h=history.get(d.id)||{undo:[],redo:[]};h.undo.push(before);if(h.undo.length>40)h.undo.shift();h.redo=[];history.set(d.id,h);if(page().infinite){const e=contentExtent(page());growExtent(page(),e.width,e.height);}save();refreshHistory();updateThumb(S.page);updatePageCount();renderComments();if(doc().kind==='discussion')refreshDiscussionStats();extCall('changed');}
async function undo(redo=false){finishText();const h=history.get(S.active);if(!h)return;const from=redo?h.redo:h.undo,to=redo?h.undo:h.redo;if(!from.length)return;to.push(pageSnapshot());doc().pages=from.pop();S.page=clamp(S.page,0,doc().pages.length-1);S.selection.clear();save();if(doc().kind==='discussion'){S.commentDraft=discussionDraft(page());renderComments();refreshHistory();refreshDiscussionStats();return;}renderThumbList();await showPage();refreshHistory();}
function refreshHistory(){const h=history.get(S.active);const u=$('[data-action="undo"]'),r=$('[data-action="redo"]');if(u)u.disabled=!h?.undo.length;if(r)r.disabled=!h?.redo.length;}
function relative(t){const diff=Math.max(0,Date.now()-t);if(diff<60000)return '刚刚编辑';if(diff<3600000)return `${Math.floor(diff/60000)} 分钟前`;if(diff<86400000)return `${Math.floor(diff/3600000)} 小时前`;return new Date(t).toLocaleDateString('zh-CN',{month:'short',day:'numeric'});}
function modalShell(title,content,subtitle=''){return `<div class="modal-head"><h2>${E(title)}</h2><button type="button" class="icon-btn" data-modal-close aria-label="关闭" title="关闭 (Esc)">${icon('close')}</button></div>${subtitle?`<p class="modal-subtitle">${E(subtitle)}</p>`:''}${content}`;}
function closeModal(){modal.close();modalForm.onsubmit=null;}
function dialog(title,content,{subtitle='',submit,size}={}){if(modal.open)closeModal();modal.classList.remove('image-lightbox','wide-modal','mid-modal');if(size==='wide'||size==='mid')modal.classList.add(size+'-modal');$('#modal-content').innerHTML=modalShell(title,content,subtitle);modal.showModal();modalForm.onsubmit=e=>{e.preventDefault();if(submit)run(()=>submit(new FormData(modalForm)));};modal.querySelector('[data-modal-close]')?.addEventListener('click',closeModal);modal.querySelectorAll('[data-cancel]').forEach(x=>x.addEventListener('click',closeModal));setTimeout(()=>modal.querySelector('input:not([type=hidden]),textarea,select')?.focus(),50);}
function actions(ok='保存',danger=false){return `<div class="modal-actions"><button class="btn ghost" type="button" data-cancel>取消</button><button class="btn ${danger?'danger':'primary'}" type="submit">${E(ok)}</button></div>`;}
function ask(title,label,value='',{type='text',ok='保存'}={}){return new Promise(resolve=>{dialog(title,`<label class="field-label" for="answer">${E(label)}</label><input class="field-input" id="answer" name="answer" type="${type}" value="${E(value)}" required maxlength="160" autocomplete="off">${actions(ok)}`,{submit:f=>{const v=f.get('answer').trim();if(v){closeModal();resolve(v);}}});modal.addEventListener('close',function closed(){if(modal.open)return;modal.removeEventListener('close',closed);resolve(null);});});}
async function passwordPrompt(retry){return ask(retry?'密码不正确':'这份 PDF 需要密码',retry?'请重新输入打开密码':'输入密码后在本机打开','',{type:'password',ok:'打开 PDF'});}

const NAV_MAIN=[['all','home','我的文档'],['recent','clock','最近打开'],['favorites','star','已收藏']];
const TONES=['olive','sand','blue','pink'];
function inView(d,view){
 if(view==='all')return !!S.query||!d.folder;if(view==='recent')return !!d.lastOpened;if(view==='favorites')return !!d.favorite;
 return view.startsWith('folder:')&&d.folder===view.slice(7);
}
function viewTitle(view){return Object.fromEntries(NAV_MAIN.map(([v,,l])=>[v,l]))[view]||(view.startsWith('folder:')?view.slice(7):'全部笔记');}
// Plugin icons: a Material Symbols name from the app's set, or an .svg file inside the plugin folder.
function pIcon(name,pluginId,cls=''){if(typeof name==='string'&&/\.svg$/i.test(name)){const pl=P.plugin(pluginId);if(pl)return `<span class="icon icon-svg ${cls}" aria-hidden="true" style="--icon-url:url('${E(new URL(name,pl.base).href)}')"></span>`;}return icon(name||'plugin',cls);}
function typeInfo(d){
 const t=P.docTypeOf(d);if(t)return {label:d.canvasType==='time'?'自由笔记':d.canvasType==='plain'?(d.pages[0]?.portable==='infinite'?'无限画布':d.pages[0]?.infinite?'自由笔记':'笔记本'):(d.kind==='ebook'&&d.format)||t.label,icon:t.icon,key:t.iconClass,pluginId:t.pluginId};
 const o=P.ownerOf(d);return {label:o?o.manifest.name:'需要插件',icon:'plugin',key:'plugin',missing:true,owner:o};
}
function typeIcon(d,extra=''){const t=typeInfo(d);return `<span class="type-icon t-${t.key} ${extra}" aria-hidden="true">${pIcon(t.icon,t.pluginId)}</span>`;}
function renderLibrary(){
 extUnmount();queueMicrotask(placeToolbar);
 if(!['all','recent','favorites'].includes(S.view)&&!S.view.startsWith('folder:'))S.view='all';S.active=null;S.renderEpoch++;gesture=null;thumbObserver?.disconnect();viewportObserver?.disconnect();
 const q=S.query.toLocaleLowerCase();
 const matches=new Map(),filtered=S.docs.filter(d=>{if(!inView(d,S.view))return false;const m=matchDoc(d,q);if(m.snippet)matches.set(d.id,m.snippet);return m.ok;});
 filtered.sort((a,b)=>S.sort==='title'?a.title.localeCompare(b.title,'zh-CN'):S.sort==='created'?b.createdAt-a.createdAt:S.view==='recent'?b.lastOpened-a.lastOpened:b.updatedAt-a.updatedAt);
 view.innerHTML=library({state:S,items:filtered,matches,nav:NAV_MAIN,inView,title:viewTitle(S.view),typeInfo,relative});
 view.querySelectorAll('.gx-record').forEach(el=>el.onkeydown=e=>{
   if(e.target===el&&['Enter',' '].includes(e.key)){e.preventDefault();el.click();}
 });
 $('#library-search').addEventListener('input',e=>{const p=e.target.selectionStart;S.query=e.target.value;renderLibrary();const input=$('#library-search');input.focus();try{input.setSelectionRange(p,p);}catch{}});
 $('#sort-select').onchange=e=>{S.sort=e.target.value;renderLibrary();};refreshExchangeBadge();
}
const TEMPLATES=[['blank','空白'],['ruled','横线'],['grid','方格'],['dot','点阵']];
function templateChoices(template){return `<div class="template-grid" role="radiogroup" aria-label="内页样式">${TEMPLATES.map(([v,l])=>`<button type="button" class="template-choice ${v===template?'active':''}" data-template="${v}" role="radio" aria-checked="${v===template}"><div class="template-preview ${v}"></div><span>${l}</span></button>`).join('')}</div>`;}
function bindChoices(attr,set){modal.querySelectorAll(`[data-${attr}]`).forEach(b=>b.onclick=()=>{set(b.getAttribute('data-'+attr));modal.querySelectorAll(`[data-${attr}]`).forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-checked',x===b);});});}
function pageModeChoice(mode='infinite',modes=['infinite','paged']){if(!modes.includes(mode))mode=modes[0];return `<div class="segmented" role="radiogroup" aria-label="纸张范围">${modes.map(m=>`<label><input type="radio" name="mode" value="${m}" ${mode===m?'checked':''}><span>${icon('check')}${m==='infinite'?'无限画布':'A4 分页'}</span></label>`).join('')}</div>`;}
async function newNotebook(kind){
 const types=P.canvasTypes().filter(c=>!kind||c.id===kind);if(!types.length){toast('没有启用任何画布插件。请在「设置 → 插件」中启用。',true);return;}
 let ct=types.find(c=>c.id===kind)||types.find(c=>c.id===S.view)||types[0],template=ct.defaultTemplate,color='olive';
 const modeHTML=(keep)=>pageModeChoice(keep&&ct.paperModes.includes(keep)?keep:ct.paperModes.includes('infinite')?'infinite':'paged',ct.paperModes);
 const hint=()=>ct.paperModes.length===1&&ct.paperModes[0]==='paged'?`${E(ct.title)}使用 A4 分页。`:'无限画布从左上角开始，随内容向右、向下延伸；A4 分页适合打印。';
 dialog('新建画布',`<label class="field-label" for="note-name">名称</label><input class="field-input" id="note-name" name="title" placeholder="给这本笔记起个名字" value="未命名笔记" maxlength="100" required autocomplete="off">
 <div class="field-label">画布类型</div><div class="choice-cards" role="radiogroup" aria-label="画布类型">${types.map(c=>`<button type="button" class="choice-card ${c.id===ct.id?'active':''}" data-canvas-kind="${E(c.id)}" role="radio" aria-checked="${c.id===ct.id}"><span class="choice-icon">${pIcon(c.icon,c.pluginId)}</span><span><strong>${E(c.title)}</strong><small>${E(c.subtitle)}</small></span></button>`).join('')}</div>
 <div class="field-row"><div><div class="field-label">纸张范围</div><div id="paper-mode">${modeHTML()}</div></div><div><label class="field-label" for="note-folder">文件夹</label><select class="field-input" name="folder" id="note-folder"><option value="">我的文档</option>${S.folders.map(f=>`<option value="${E(f)}" ${S.view==='folder:'+f?'selected':''}>${E(f)}</option>`).join('')}</select></div></div>
 <p class="field-hint" id="paper-hint">${hint()}</p>
 <div class="field-label">内页样式</div>${templateChoices(template)}
 <div class="field-label">线距</div>${spacingChoice('standard')}
 <div class="field-label">封面颜色</div><div class="cover-choices" role="radiogroup" aria-label="封面颜色">${TONES.map(v=>`<button type="button" class="cover-choice cover-${v} ${v===color?'active':''}" data-cover="${v}" role="radio" aria-checked="${v===color}" aria-label="${{olive:'绿色',sand:'黄色',blue:'蓝色',pink:'粉色'}[v]}" title="${{olive:'绿色',sand:'黄色',blue:'蓝色',pink:'粉色'}[v]}">${icon('check')}</button>`).join('')}</div>
 ${actions('创建')}`,{submit:async f=>{const title=f.get('title').trim();if(!title)return;const d={id:uid(),title,kind:'notebook',canvasType:ct.id,color,folder:f.get('folder'),createdAt:Date.now(),updatedAt:Date.now(),pages:[makeCanvasPage(template,f.get('mode')==='infinite'&&ct.paperModes.includes('infinite'),ct.id,{spacing:f.get('spacing'),title:DEFAULT_TITLES.includes(title)?'':title})],lastPage:0};await store.save(d);S.docs.push(d);closeModal();await openDoc(d.id);toast(ct.createdToast||'画布已创建');}});
 bindChoices('template',v=>template=v);bindChoices('cover',v=>color=v);
 bindChoices('canvas-kind',v=>{const keep=modal.querySelector('input[name=mode]:checked')?.value;ct=types.find(c=>c.id===v)||ct;$('#paper-mode').innerHTML=modeHTML(keep);$('#paper-hint').textContent=hint();});
 $('#note-name').select();
}
async function openTemplates(target=null,initial='a4') {
 const seed=target?fromPage(target,doc().title):undefined;
 await templateCenter({dialog,initial,seed,submit:async p=>{
   if(target){
     if(target!==page()||p.module!==seed.module)throw Error('请在对应的页面使用此模板');
     finishText();
     const before=pageSnapshot();
     applyStyle(target,p);
     closeModal();remember(before);
     await showPage({resetScroll:false});renderThumbList();await renderThumbnails();
     return;
   }
   const d=instantiate(p,S.view.startsWith('folder:')?S.view.slice(7):'');
   if(d.draft){
     if(!P.categories().some(c=>c.id==='discussion'))throw Error('请先在插件管理中启用帖子');
     closeModal();await newDiscussion(d);return;
   }
   if(!P.canvasType(d.canvasType))throw Error('请先在插件管理中启用相应画布');
   await flush();await store.save(d);S.docs.push(d);closeModal();await openDoc(d.id);
 }});
}
function newChooser(anchor){
 const extra=P.menuItems().filter(m=>!['plain','time','discussion'].includes(m.id) && m.pluginId!=='reader');
 createMenu(anchor,extra.map((m,i)=>['plugin-'+i,m.icon,m.title]),id=>run(async()=>{
   if(id.startsWith('plugin-'))return extra[Number(id.slice(7))].run();
   if(id==='new-folder'||id==='import')return handlers[id]();
   if(id==='quick'){
     const name='快速笔记 '+new Date().toLocaleTimeString('zh-CN',{hour12:false}).replaceAll(':','.');
     if(!P.canvasType('plain'))throw Error('请先启用普通画布插件');
     const d=instantiate(preset('a4',name),S.view.startsWith('folder:')?S.view.slice(7):'');
     await store.save(d);S.docs.push(d);await openDoc(d.id);return;
   }
   await openTemplates(null,id);
 }));
}
async function showDocMenu(id){const d=S.docs.find(x=>x.id===id);if(!d)return;
 dialog(d.title,`<div class="menu-choices"><button type="button" data-menu="open">${icon('chevron')}打开</button><button type="button" data-menu="rename">${icon('edit')}重命名</button><button type="button" data-menu="favorite">${icon('star')}${d.favorite?'取消收藏':'收藏'}</button><button type="button" data-menu="move">${icon('folder')}移动到文件夹</button><button type="button" data-menu="backup">${icon('download')}<span>导出可编辑备份<small>.inknote 文件，保留原文、笔迹、图片和回复关系</small></span></button><div class="menu-sep"></div><button type="button" data-menu="delete" class="danger">${icon('trash')}删除笔记</button></div>`,{subtitle:`${typeInfo(d).label} · 创建于 ${formatTimestamp(d.createdAt)}${d.folder?' · '+d.folder:''}`});
 modal.querySelectorAll('[data-menu]').forEach(b=>b.onclick=()=>run(async()=>{const action=b.dataset.menu;closeModal();if(action==='open')await openDoc(id);if(action==='rename')await renameDoc(id);if(action==='favorite'){d.favorite=!d.favorite;await store.save(d);if(!S.active)renderLibrary();else refreshTitle();toast(d.favorite?'已收藏':'已取消收藏');}if(action==='move')moveDoc(id);if(action==='backup')await exportBackup(d);if(action==='delete')deleteDoc(id);}));
}
// Theme: Pixel-style colour presets, a custom seed colour, colour style and light/dark mode.
function useTheme(next,persist=true){
 const r=applyTheme(next,themeChanged);S.theme=r.theme;themeChanged(r);try{S.split?.frame.contentWindow?.__inknoteEmbed?.theme(r.theme);}catch{}
 if(persist)run(()=>store.setSetting('theme',r.theme));
 return r;
}
function themeChanged(r=currentTheme()){
 if(!r)return;setPaperAccent(r.paper);S.accent=r.paper;if(NATIVE)Native.setBarsDark(r.dark);
 if(S.active&&doc()?.kind!=='discussion'&&$('#workspace'))run(async()=>{await showPage({resetScroll:false});await renderThumbnails();});
}
function themeDialog(){
 const body=()=>{const t=S.theme,custom=t.preset==='custom',cs=swatch(t.seed,t.variant);
  return `<div class="field-label">外观</div><div class="button-group wide" role="radiogroup" aria-label="外观模式">${MODES.map(([m,l,ic])=>`<button type="button" class="${t.mode===m?'selected':''}" data-theme-mode="${m}" role="radio" aria-checked="${t.mode===m}">${icon(ic)}${l}</button>`).join('')}</div>
  <div class="field-label">配色</div><div class="swatch-grid">${PRESETS.map(p=>{const s=swatch(p.seed,p.variant||'tonal'),sel=!custom&&t.preset===p.id;return `<button type="button" class="swatch ${sel?'selected':''}" data-theme-preset="${p.id}" aria-pressed="${sel}" title="${p.name}"><span class="swatch-ball" style="--a:${s.a};--b:${s.b};--c:${s.c}"><span class="swatch-check">${icon('check')}</span></span><span class="swatch-name">${p.name}</span></button>`;}).join('')}
   <label class="swatch custom ${custom?'selected':''}" title="选择任意颜色作为主色"><span class="swatch-ball" id="custom-ball" style="--a:${cs.a};--b:${cs.b};--c:${cs.c}"><span class="swatch-check">${icon(custom?'check':'colorize')}</span><input type="color" id="theme-custom" value="${t.seed}" aria-label="自定义主色"></span><span class="swatch-name">自定义</span></label></div>
  <div class="field-label">配色风格</div><div class="chip-set" role="radiogroup" aria-label="配色风格">${VARIANTS.map(([v,l])=>`<button type="button" class="filter-chip ${t.variant===v?'selected':''}" data-theme-variant="${v}" role="radio" aria-checked="${t.variant===v}">${t.variant===v?icon('check'):''}${l}</button>`).join('')}</div>
  <p class="field-hint">选一个主色，整套界面的配色会自动生成。页面纸张始终是白色，导出的 PDF 不受深色模式影响。</p>`;};
 dialog('配色与外观',`<div id="theme-body">${body()}</div><div class="modal-actions"><button class="btn primary" type="button" data-cancel>完成</button></div>`,{subtitle:'像 Pixel 的「壁纸与样式」一样，选好主色，其余颜色自动搭配。'});
 const bind=()=>{
  const root=$('#theme-body');
  root.querySelectorAll('[data-theme-mode]').forEach(b=>b.onclick=()=>{useTheme({...S.theme,mode:b.dataset.themeMode});root.innerHTML=body();bind();});
  root.querySelectorAll('[data-theme-preset]').forEach(b=>b.onclick=()=>{const p=PRESETS.find(x=>x.id===b.dataset.themePreset);useTheme({...S.theme,preset:p.id,seed:p.seed,variant:p.variant||'tonal'});root.innerHTML=body();bind();});
  root.querySelectorAll('[data-theme-variant]').forEach(b=>b.onclick=()=>{useTheme({...S.theme,variant:b.dataset.themeVariant});root.innerHTML=body();bind();});
  const input=$('#theme-custom');let frame;
  input.oninput=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{useTheme({...S.theme,preset:'custom',seed:input.value},false);const s=swatch(input.value,S.theme.variant),ball=$('#custom-ball');ball.style.cssText=`--a:${s.a};--b:${s.b};--c:${s.c}`;root.querySelectorAll('.swatch').forEach(x=>x.classList.toggle('selected',x.classList.contains('custom')));});};
  input.onchange=()=>{useTheme({...S.theme,preset:'custom',seed:input.value});root.innerHTML=body();bind();};
 };
 bind();
}
async function renameDoc(id=S.active){const d=S.docs.find(x=>x.id===id);if(!d)return;const value=await ask('重命名','名称',d.title);if(value){const old=d.title,p0=d.pages[0];if(d.kind==='notebook'&&p0&&p0.template!=='guide'&&p0.sourceIndex===null&&p0.title!==undefined&&(p0.title===old||!p0.title)){p0.title=value;if(S.active===id){updateThumbTitle(0,value);if(S.page===0)run(()=>showPage({resetScroll:false}));updateThumb(0);}}d.title=value;d.updatedAt=Date.now();await store.save(d);if(S.active){refreshTitle();if(d.kind==='discussion')$('.discussion-intro h1').textContent=d.title;}else renderLibrary();}}
function moveDoc(id){const d=S.docs.find(x=>x.id===id);dialog('移动到文件夹',`<label class="field-label" for="target-folder">文件夹</label><select class="field-input" id="target-folder" name="folder"><option value="">我的文档</option>${S.folders.map(f=>`<option ${d.folder===f?'selected':''} value="${E(f)}">${E(f)}</option>`).join('')}</select>${actions('移动')}`,{submit:async f=>{d.folder=f.get('folder');await store.save(d);closeModal();if(!S.active)renderLibrary();toast('笔记已移动');}});}
function deleteDoc(id){const d=S.docs.find(x=>x.id===id);dialog('删除这本笔记？',`<p class="help-note">“${E(d.title)}”将从本机移除，无法撤销。${EXCHANGE.status?.folder?'笔记库文件夹里对应的文件会移到回收站。':'需要的话，先在「⋯」菜单里导出一份 .inknote 备份。'}</p>${actions('删除',true)}`,{submit:async()=>{await flush();await store.remove(id);S.docs=S.docs.filter(x=>x.id!==id);S.tabs=S.tabs.filter(x=>x!==id);history.delete(id);closeModal();if(S.active===id||!S.active)renderLibrary();toast('笔记已删除');markExchangeDeleted(id);}});}

async function openDoc(id){
 if(S.split?.id===id){S.split.frame.focus();toast('这本笔记正在右侧分屏中，可以直接在右侧编辑');return;}
 const d0=S.docs.find(x=>x.id===id);if(d0&&!P.docTypeOf(d0)){pluginMissing(d0);return;}
 const ticket=++navigation;finishText();await flush();const d=S.docs.find(x=>x.id===id);if(!d||ticket!==navigation)return;
 const switching=S.active!==id;
 S.active=id;S.page=clamp(d.lastPage||0,0,d.pages.length-1);S.selection.clear();S.findOpen=false;S.find=[];S.findQuery='';S.commentDraft=null;S.activeThread=null;
 if(!S.tabs.includes(id))S.tabs.push(id);S.pdf=null;
 if(d.kind==='discussion'){ensureDiscussionFloors(page());S.discussionQuery='';S.commentDraft=discussionDraft(page());renderDiscussion();d.lastOpened=Date.now();save(false);await releasePdfs(id);return;}
 S.commentsOpen=S.panelPref||false;renderEditor();
 try{const pdf=await documentPdf(d,passwordPrompt);if(S.active!==id||ticket!==navigation)return;S.pdf=pdf;await releasePdfs(id);if(ticket!==navigation)return;if(NATIVE)nativeFitZoom();await showPage();await renderThumbnails();}
 catch(e){if(S.active===id&&ticket===navigation){failure(e);await goHome();}return;}
 if(switching){d.lastOpened=Date.now();save(false);}
}
let ruler,saveToolTimer;
const extraTools={freeSelect:'自由套索',shot:'区域截图',room:'插入空间',tape:'遮挡胶带',markup:'PDF 标记'};
const erasable=a=>S.writing.erase==='all'||(S.writing.erase==='marker'?a.type==='marker':!a.bitmap&&a.type!=='rich'&&a.type!=='text');
function toolsPopover(button){
 finishText();
 toolbox(button,S,tool=>{S.tool=tool;S.selection.clear();refreshTools();drawInk();},refreshTools,insertPicture,page()?.sourceIndex!=null);
}
function insertPicture(){
 const input=document.createElement('input');input.type='file';input.accept='image/png,image/jpeg,image/webp';
 const q=page();
 input.onchange=()=>run(async()=>{
  const file=input.files[0];if(!file||q!==page())return;
  if(file.size>24*1024*1024)throw Error('请选择小于 24 MB 的图片');
  const img=await createImageBitmap(file),scale=Math.min(1,2048/Math.max(img.width,img.height));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,img.width*scale);canvas.height=Math.max(1,img.height*scale);
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);img.close();
  const bitmap=canvas.toDataURL('image/webp',.9);
  if(bitmap.length>12000000)throw Error('图片过大');
  const fit=Math.min(1,q.width*.62/canvas.width,q.height*.55/canvas.height);
  const ws=$('#workspace').getBoundingClientRect(),p=point({clientX:ws.left+ws.width/2,clientY:ws.top+ws.height/2});
  const w=canvas.width*fit,h=canvas.height*fit;
  const a={type:'rect',id:uid(),color:'#000000',width:1,bitmap,w,h,x:clamp(p.x-w/2,0,q.width-w),y:clamp(p.y-h/2,0,q.height-h)};
  await decodePictures([a]);if(q!==page())return;
  const before=pageSnapshot();q.annotations.push(a);S.selection=new Set([a.id]);S.tool='lasso';
  remember(before);refreshTools();redrawPage();
 });
 input.click();
}
function resizePicture(){
 const a=selectedItems().find(a=>a.bitmap);if(!a)return;
 dialog('图片大小','<label>宽度<input class="field-input" name="width" type="number" min="12" max="5000" value="'+Math.round(a.w)+'"></label>'+actions(),{submit:f=>{
  const before=pageSnapshot(),width=clamp(+f.get('width'),12,5000);a.h*=width/a.w;a.w=width;
  remember(before);closeModal();redrawPage();
 }});
}
async function cropPage(b){
 const q=page(),list=displayAnns(q);
 await prepareRich(list,2);await decodePictures(list);if(q!==page())return;
 const k=Math.min(2,4096/Math.max(b.w,b.h)),canvas=document.createElement('canvas');
 canvas.width=Math.ceil(b.w*k);canvas.height=Math.ceil(b.h*k);
 const ctx=canvas.getContext('2d');ctx.scale(k,k);ctx.translate(-b.x,-b.y);
 if(q.infinite)drawInfinitePaper(ctx,q,{...b,width:b.w,height:b.h});
 else ctx.drawImage($('#pdf-canvas'),0,0,q.width,q.height);
 for(const a of list)drawAnnotation(ctx,a);
 const blob=await new Promise(res=>canvas.toBlob(res));
 try{await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);toast('截图已复制');}
 catch{await download(blob,filename(doc().title)+'-截图.png','image/png');}
}
function insertRoom(y,dy){
 const q=page(),moves=q.annotations.filter(a=>bounds(a).y>=y);
 if(Math.abs(dy)<4)return false;
 const old=q.height;
 dy=Math.max(dy,Math.max(80,y)-old);
 if(dy<0){
  const floor=q.annotations.filter(a=>bounds(a).y<y).reduce((max,a)=>Math.max(max,bounds(a).y+bounds(a).h),0);
  dy=Math.max(dy,Math.min(0,floor-y));
 }
 if(!dy)return false;
 moves.forEach(a=>translate(a,0,dy));
 for(const n of q.comments||[])if(n.y>=y)n.y+=dy;
 q.height+=dy;return true;
}
async function markPdf(q,box){
 if(q.sourceIndex==null||!S.pdf)return toast('请在 PDF 文字页使用');
 const pdf=await S.pdf.getPage(q.sourceIndex+1),viewport=pdf.getViewport({scale:1}),text=await pdf.getTextContent();
 if(page()!==q)return;
 const lines=[];
 for(const item of text.items){
  if(!item.str?.trim())continue;
  const [x,base]=viewport.convertToViewportPoint(item.transform[4],item.transform[5]);
  const h=Math.hypot(item.transform[2],item.transform[3]),w=item.width;
  if(!intersects(box,{x,y:base-h,w,h}))continue;
  const start=Math.max(x,box.x),end=Math.min(x+w,box.x+box.w);
  const y=base-(S.writing.mark==='underline'?-1:.35*h);
  if(end>start)lines.push({id:uid(),type:S.writing.mark==='highlight'?'marker':'pen',width:S.writing.mark==='highlight'?clamp(h,2,98):1.25,
   color:S.writing.mark==='highlight'?S.marker:S.color,opacity:S.writing.mark==='highlight'?S.writing.high:1,square:true,
   points:[{x:start,y,p:1},{x:end,y,p:1}]});
 }
 if(!lines.length)return toast('选区内没有可标记的 PDF 文字');
 const before=pageSnapshot();q.annotations.push(...lines);remember(before);redrawPage();
}
function extraGuide(ctx,g,p){
 if(!g)return;
 ctx.save();ctx.lineWidth=1.5/S.zoom;ctx.strokeStyle='#1275d3';ctx.setLineDash([6/S.zoom,4/S.zoom]);ctx.fillStyle='#1275d31a';
 if(g.mode==='freeSelect'){
  ctx.beginPath();g.path.forEach((v,i)=>i?ctx.lineTo(v.x,v.y):ctx.moveTo(v.x,v.y));ctx.stroke();ctx.closePath();ctx.fill();
 }else if(g.mode==='room'){
  ctx.fillRect(0,g.start.y,p.width,g.last.y-g.start.y);ctx.beginPath();ctx.moveTo(0,g.last.y);ctx.lineTo(p.width,g.last.y);ctx.stroke();
 }else if(g.mode==='shot'||g.mode==='markup'){
  const r=selectionRect(g.start,g.last);ctx.strokeRect(r.x,r.y,r.w,r.h);ctx.fillRect(r.x,r.y,r.w,r.h);
 }
 ctx.restore();
}
function extraUp(g){
 const box=selectionRect(g.start,g.last);
 if(g.mode==='freeSelect'){
  for(const a of page().annotations){
   const b=bounds(a),samples=a.points||[{x:b.x+b.w/2,y:b.y+b.h/2}];
   if(samples.some(p=>polygonContains(g.path,p)))S.selection.add(a.id);
  }
  S.tool='lasso';refreshTools();
 }
 if(g.mode==='room')g.changed=insertRoom(g.start.y,g.last.y-g.start.y);
 if(g.mode==='markup')run(()=>markPdf(page(),box));
 if(g.mode==='shot'&&box.w>3&&box.h>3)run(()=>cropPage(box));
 if(g.tool==='tape'&&g.annotation){Object.assign(g.annotation,box);if(box.h<6)g.annotation.h=18;}
}


const TOOLS=[['pen','edit','画笔','P'],['marker','marker','荧光笔','H'],['eraser','eraser','橡皮擦','E'],['text','text','文字','T'],['rect','rect','形状','R'],['lasso','lasso','套索框选','L'],['hand','hand','拖动浏览','V'],['comment','comment','插入批注','C']];
function titlebar(back,actionsHTML,lead=''){
 const backBtn=EMBED?`<button class="icon-btn back-btn" data-action="home" title="关闭分屏" aria-label="关闭分屏">${icon('close')}</button><button class="icon-btn" data-action="split-swap" title="左右交换" aria-label="左右交换">${icon('swap')}</button>`:`<button class="icon-btn back-btn" data-action="${back[0]}" title="${back[1]}" aria-label="${back[1]}">${glyph('home')}</button>`;
 const split=EMBED?'':`<button class="icon-btn split-toggle ${S.split?'on':''}" data-action="split" title="${S.split?'关闭分屏':'分屏：在右侧打开另一本笔记 (Ctrl \\)'}" aria-label="分屏" aria-pressed="${!!S.split}">${icon('split')}</button>`;
 return `<header class="titlebar drag">${backBtn}${lead}<div class="tab-strip" id="tab-strip" role="tablist" aria-label="已打开的笔记"></div><span class="save-status" id="save-status"></span><div class="bar-actions">${split}${actionsHTML}</div></header>`;}
function bindTabRename(){const strip=$('#tab-strip');if(strip)strip.ondblclick=e=>{if(e.target.closest('.doc-tab.active')&&!e.target.closest('.tab-close'))run(()=>renameDoc());};}
function fillRange(el){const min=+el.min,max=+el.max,v=+el.value;el.style.setProperty('--fill',((v-min)/(max-min)*100||0)+'%');}
// The selectable layer is transient and never enters page history or exports.
let selecting=false;
function selectionLayer(){
 const host=$('#page-wrapper'),q=page(),zoom=S.zoom;
 if(!host||!q)return;
 const old=host.querySelector('.ink-select');
 if(!selecting){old?.remove();return;}
 if(old?.q===q&&old.zoom===zoom)return;
 old?.remove();
 const layer=document.createElement('div');layer.className='ink-select';enableReadingSelection(layer);layer.q=q;layer.zoom=zoom;host.append(layer);
 const ctx=document.createElement('canvas').getContext('2d');
 function line(text,x,y,size,width,angle=0){
  if(!text||!size)return;
  const span=document.createElement('span');span.textContent=text;
  ctx.font=size+'px "Segoe UI","Microsoft YaHei",sans-serif';
  const ratio=width?width/Math.max(.01,ctx.measureText(text).width):1;
  Object.assign(span.style,{left:x*zoom+'px',top:y*zoom+'px',font:ctx.font,fontSize:size*zoom+'px',transform:'rotate('+angle+'rad) scaleX('+ratio+')'});
  layer.append(span);
 }
 for(const b of q.reading?.blocks||[])if(b.type==='line')line(b.text,b.x,b.y,b.size);
 for(const a of q.annotations){
  if(a.type==='text')line(a.text,a.x,a.y,a.size);
  if(a.type==='rich'){
   const el=document.createElement('div');el.className='rich';
   renderInto(el,a.html);Object.assign(el.style,{position:'absolute',left:a.x*zoom+'px',top:a.y*zoom+'px',width:a.w+'px',fontSize:a.size+'px',transform:'scale('+zoom+')'});
   layer.append(el);
  }
 }
 if(q.sourceIndex!=null&&S.pdf)run(async()=>{
  const pdf=await S.pdf.getPage(q.sourceIndex+1),vp=pdf.getViewport({scale:1}),content=await pdf.getTextContent();
  if(!layer.isConnected)return;
  for(const item of content.items){
   if(!item.str)continue;
   const [a,b,c,d,x,y]=item.transform,[vx,vy]=vp.convertToViewportPoint(x,y);
   const [ex,ey]=vp.convertToViewportPoint(x+a,y+b),angle=Math.atan2(ey-vy,ex-vx);
   const h=Math.hypot(c,d),up=h*(content.styles[item.fontName]?.ascent||.85);
   line(item.str,vx+up*Math.sin(angle),vy-up*Math.cos(angle),h,item.width,angle);
   if(item.hasEOL)layer.append(document.createElement('br'));
  }
  if(!layer.textContent.trim())toast('此页没有文字层，扫描件需要先识别文字');
 });
}
function toggleSelectText(){
 finishText();S.selection.clear();selecting=!selecting;
 $('#pick-text').setAttribute('aria-pressed',String(selecting));drawInk();
 if(selecting)toast('拖动选择文字，Ctrl+C 复制，Ctrl+V 粘贴到笔记');
}
document.addEventListener('copy',e=>{
 const s=getSelection();
 if(!s?.isCollapsed&&s?.anchorNode?.parentElement?.closest('.ink-select,.book-flow')){
  e.preventDefault();e.stopImmediatePropagation();e.clipboardData.setData('text/plain',s.toString());
  const html=document.createElement('div');html.append(s.getRangeAt(0).cloneContents());
  html.querySelectorAll('*').forEach(n=>{n.removeAttribute('style');n.removeAttribute('class')});
  e.clipboardData.setData('text/html',html.innerHTML);
 }
},true);
// Anchor a drag in actual text, even in a CSS column or an absolutely placed PDF span.
function enableReadingSelection(root){
 let drag=null;
 function caret(e){
  const r=document.caretRangeFromPoint(e.clientX,e.clientY);
  return r&&root.contains(r.startContainer)?r:null;
 }
 root.addEventListener('pointerdown',e=>{
  if(e.button!==0||e.pointerType==='touch'||e.shiftKey)return;
  const r=caret(e);if(!r)return;
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,r};
  e.stopPropagation();
 });
 root.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId||!(e.buttons&1)||Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<3)return;
  const r=caret(e);if(!r)return;
  if(!root.hasPointerCapture(e.pointerId))root.setPointerCapture(e.pointerId);
  getSelection().setBaseAndExtent(drag.r.startContainer,drag.r.startOffset,r.startContainer,r.startOffset);
 });
 root.onpointerup=root.onpointercancel=()=>{drag=null;};
 root.ondragstart=e=>e.preventDefault();
 root.oncontextmenu=e=>{
  if(!getSelection().isCollapsed){e.preventDefault();showClipMenu(e,root,false);}
 };
}
function copyReading(){
 if(!getSelection()?.toString())return toast('请先拖选文字');
 if(!document.execCommand('copy'))toast('请按 Ctrl+C 复制');
}
function openBook(){
 finishText();
 const d=doc(),win=document.createElement('dialog');
 win.className='book-window';
 win.innerHTML='<header><button id="back">‹ 笔记</button><strong></strong><button id="book-copy">复制</button><button id="smaller">A−</button><output></output><button id="larger">A＋</button><select aria-label="翻页方式"><option value="page">左右翻页</option><option value="scroll">连续滚动</option></select></header><article class="book-flow" tabindex="0"></article><footer><button id="prior">‹ 上一页</button><output></output><button id="after">下一页 ›</button></footer>';
 document.body.append(win);win.showModal();
 const find=s=>win.querySelector(s),flow=find('article'),mode=find('select');
 find('strong').textContent=d.title;
 enableReadingSelection(flow);
 let size=clamp(+localStorage.readerSize||20,12,42),slot=0,total=1,scrolling=false;
 mode.value=localStorage.readerMode==='scroll'?'scroll':'page';
 const anchors=[];
 let paragraph,last;
 for(const [i,q] of d.pages.entries()){
  const anchor=document.createElement('span');anchor.dataset.page=i;anchors.push(anchor);flow.append(anchor);
  paragraph=last=null;
  for(const b of q.reading?.blocks||[]){
   if(b.type==='image'){
    if(/^data:image\//.test(b.src)){const img=new Image();img.src=b.src;img.style.aspectRatio=b.w+'/'+b.h;flow.append(img);}
    paragraph=last=null;continue;
   }
   if(!paragraph||b.heading!==last.heading||b.y-last.y>1.95*last.size){
    paragraph=document.createElement(b.heading?'h2':'p');flow.append(paragraph);
   }
   paragraph.append(document.createTextNode(b.text));last=b;
  }
 }
 function update(){
  slot=Math.round(scrolling?flow.scrollTop/flow.clientHeight:flow.scrollLeft/flow.clientWidth);
  if(scrolling&&flow.scrollTop+flow.clientHeight>=flow.scrollHeight-2)slot=total-1;
  find('footer output').textContent=(slot+1)+' / '+total;
  find('#prior').disabled=slot<=0;find('#after').disabled=slot>=total-1;
 }
 function go(i){
  slot=clamp(i,0,total-1);
  flow.scrollTo(scrolling?0:slot*flow.clientWidth,scrolling?slot*flow.clientHeight:0);update();
 }
 function layout(first=false){
  const fraction=slot/Math.max(1,total-1);
  scrolling=mode.value==='scroll';flow.classList.toggle('scrolling',scrolling);
  flow.style.fontSize=size+'px';find('header output').textContent=size;
  localStorage.readerSize=size;localStorage.readerMode=mode.value;
  flow.scrollTo(0,0);
  total=Math.max(1,Math.ceil(scrolling?flow.scrollHeight/flow.clientHeight:flow.scrollWidth/flow.clientWidth));
  const anchor=anchors[S.page];
  go(first&&anchor?Math.floor(scrolling?anchor.offsetTop/flow.clientHeight:anchor.offsetLeft/flow.clientWidth):Math.round(fraction*(total-1)));
 }
 const resize=()=>layout();
 window.addEventListener('resize',resize);
 win.onclose=()=>{window.removeEventListener('resize',resize);win.remove();};
 find('#book-copy').onmousedown=e=>e.preventDefault();
 find('#book-copy').onclick=copyReading;
 find('#back').onclick=()=>win.close();
 find('#smaller').onclick=()=>{size=Math.max(12,size-2);layout();};
 find('#larger').onclick=()=>{size=Math.min(42,size+2);layout();};
 find('#prior').onclick=()=>go(slot-1);find('#after').onclick=()=>go(slot+1);
 mode.onchange=resize;flow.onscroll=update;
 win.onkeydown=e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='c'){e.preventDefault();e.stopPropagation();copyReading();return;}
  e.stopPropagation();if(e.target===mode)return;
  if(['ArrowLeft','PageUp','ArrowRight','PageDown'].includes(e.key)){e.preventDefault();go(slot+(['PageUp','ArrowLeft'].includes(e.key)?-1:1));}
 };
 let lastWheel=0;
 flow.onwheel=e=>{if(scrolling||e.ctrlKey)return;e.preventDefault();if(performance.now()-lastWheel>240){go(slot+Math.sign(e.deltaY||e.deltaX));lastWheel=performance.now();}};
 let start;
 flow.ontouchstart=e=>start=e.touches[0].clientX;
 flow.ontouchend=e=>{const diff=start-e.changedTouches[0].clientX;if(!scrolling&&Math.abs(diff)>60&&getSelection().isCollapsed)go(slot+Math.sign(diff));};
 layout(true);flow.focus();
}

function renderEditor(){
 selecting=false;
 extUnmount();const d=doc();
 view.innerHTML=`<main class="editor">${titlebar(['home','返回笔记库'],`<button class="icon-btn" data-action="undo" title="撤销 (Ctrl Z)" aria-label="撤销">${icon('undo')}</button><button class="icon-btn" data-action="redo" title="重做 (Ctrl Shift Z)" aria-label="重做">${icon('redo')}</button><span class="bar-sep"></span><label class="icon-toggle" title="仅用笔书写：开启后只有触控笔能书写，手指用于滚动"><input type="checkbox" id="pen-only" ${S.penOnly?'checked':''} aria-label="仅用笔书写">${icon('pen')}</label><button class="icon-btn" data-action="date" title="在当前页插入日期" aria-label="插入日期">${icon('date-add')}</button><button class="icon-btn comment-pane-toggle" data-action="comments" title="页面批注" aria-label="页面批注">${icon('comment')}<span class="count-badge" id="comment-count">${roots(page()).length}</span></button><button class="icon-btn" data-action="find" title="查找原文与批注 (Ctrl F)" aria-label="查找">${icon('search')}</button><button class="btn tonal" data-action="export" title="导出 PDF 或备份 (Ctrl Shift E)">${icon('download')}<span class="btn-label">导出</span></button><button class="icon-btn" data-action="editor-menu" title="页面与笔记操作" aria-label="更多操作">${icon('more-v')}</button>`,`<button class="icon-btn ${S.sidebar?'on':''}" data-action="toggle-sidebar" title="页面缩略图" aria-label="页面缩略图" aria-pressed="${S.sidebar}">${icon('pages')}</button>`)}
 <div class="editor-body">
  <aside class="page-sidebar ${S.sidebar?'':'collapsed'}" aria-label="页面"><div class="page-side-title"><select id="thumb-filter" aria-label="页面筛选"><option value="all">全部页面</option><option value="bookmark">书签页</option></select><span class="spacer"></span><span class="count-badge" id="side-page-count">${d.pages.length}</span></div><div class="page-thumbs" id="page-thumbs"></div><div class="page-side-bottom"><button class="btn tonal block" data-action="add-page">${icon('plus')}添加页面</button></div></aside>
  <div class="stage" data-dock="${S.toolbarDock}">
   <section class="canvas-workspace" id="workspace" aria-label="文档书写区域"><div class="page-wrapper" id="page-wrapper"><canvas class="pdf-canvas" id="pdf-canvas"></canvas><canvas class="ink-canvas" id="ink-canvas" data-tool="${S.tool}" aria-label="批注画布"></canvas><div class="rich-layer" id="rich-layer"></div><div class="page-loading" id="page-loading"><i class="loading-inline"></i><span>正在准备这一页…</span></div></div></section>
   <div class="page-controls ${S.sidebar?'':'no-sidebar'}" role="group" aria-label="页面与缩放"><button id="pick-text" data-action="pick-text" aria-pressed="false">选字</button><button id="pick-copy" data-action="pick-copy">复制</button>${d.pages.some(q=>q.reading)?'<button id="book-aa" data-action="book-aa">阅读 Aa</button>':''}<button class="icon-btn gx-append" data-action="add-page" title="在当前页后添加同样纸张的新页" aria-label="添加页面">${icon('plus')}</button><button class="icon-btn" data-action="prev" title="上一页 (PageUp)" aria-label="上一页">${icon('left')}</button><button class="page-counter" data-action="jump" id="page-counter" title="跳到指定页">1 / ${d.pages.length}</button><button class="icon-btn" data-action="next" title="下一页 (PageDown)" aria-label="下一页">${icon('chevron')}</button><span class="pc-sep"></span><button class="icon-btn" data-action="zoom-out" title="缩小 (Ctrl 滚轮)" aria-label="缩小">${icon('minus')}</button><button class="zoom-value" data-action="fit" id="zoom-value" title="适合宽度">100%</button><button class="icon-btn" data-action="zoom-in" title="放大 (Ctrl 滚轮)" aria-label="放大">${icon('plus')}</button><button class="icon-btn" data-action="fit" title="适合宽度" aria-label="适合宽度">${icon('fit')}</button><span class="pc-sep"></span><button class="icon-btn scroll-mode-btn" data-action="scroll-mode" title="${scrollModeTitle()}" aria-label="翻页方式">${icon(S.scrollMode==='single'?'single-page':'continuous')}</button></div>
   <div class="selection-bar" id="selection-bar" role="toolbar" aria-label="所选内容" hidden><span class="sel-count"></span><button class="icon-btn" data-action="sel-copy" data-needs-selection title="复制 (Ctrl C)" aria-label="复制">${icon('copy')}</button><button class="icon-btn" data-action="sel-cut" data-needs-selection title="剪切 (Ctrl X)" aria-label="剪切">${icon('cut')}</button><button class="icon-btn" data-action="sel-dup" data-needs-selection title="复制一份 (Ctrl D)" aria-label="复制一份">${icon('duplicate')}</button><button class="icon-btn" data-action="sel-paste" title="粘贴 (Ctrl V)" aria-label="粘贴">${icon('paste')}</button><button class="icon-btn" data-action="sel-delete" data-needs-selection title="删除 (Delete)" aria-label="删除">${icon('trash')}</button></div>
   <div class="toolbar" role="toolbar" aria-label="书写工具">
    <button class="tb-handle" type="button" title="拖动可以把工具栏放到底部、顶部、左侧或右侧，双击回到底部" aria-label="移动工具栏：按方向键选择位置">${icon('drag')}</button>
    <div class="tool-group">
    <button class="tool-btn" data-action="toolbox" title="画笔设置与更多工具" aria-label="画笔设置与更多工具">${glyph('settings')}</button>
    <button class="tool-btn" data-action="ruler" aria-pressed="false" title="直尺 · 拖动旋转手柄或用双指旋转" aria-label="直尺"><svg class="gx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M2 16 16 2l6 6L8 22zM6 12l3 3m0-6 2 2m1-5 3 3"/></svg></button>
    ${TOOLS.map(([v,i,l,k])=>`<button class="tool-btn ${S.tool===v?'active':''}" data-action="tool" data-value="${v}" title="${l} (${k})" aria-label="${l}" aria-pressed="${S.tool===v}">${icon(i)}</button>`).join('')}</div>
    <span class="tb-sep"></span>
    <div id="gx-mode" hidden></div><div class="color-dots" id="color-dots"></div>
    <span class="tb-sep"></span>
    <label class="width-setting" title="笔迹粗细 / 文字字号"><input type="range" id="pen-width" min="0.5" max="8" step="0.1" value="${S.width}" aria-label="笔迹粗细"><span id="width-label">${S.width}</span></label>
   </div>
  </div>
  <aside class="comments-panel" id="comments-panel" hidden></aside>
 </div>
 <span id="tool-hint" class="visually-hidden" aria-live="polite"></span></main>`;
 $('#pick-copy').onmousedown=e=>e.preventDefault();
 ruler=installRuler($('.stage'),()=>S.zoom);
 const sizeBtn=document.createElement('button');sizeBtn.textContent='图片大小';sizeBtn.dataset.action='picture-size';sizeBtn.className='mode-chip';sizeBtn.hidden=true;$('#selection-bar').append(sizeBtn);
 refreshTitle();bindTabRename();renderThumbList();refreshTools();refreshHistory();status();renderComments();
 bindToolbarDock();placeToolbar();$('#pen-width').oninput=e=>{const value=+e.target.value;queueMicrotask(syncTools);if(S.tool==='eraser'){S.eraserSize=value;$('#ink-canvas').style.cursor=eraserCursor();}else if(S.tool==='marker')S.markerWidth=value;else if(S.tool==='text')S.textSize=value;else S.width=value;$('#width-label').textContent=value;fillRange(e.target);};
 $('#pen-only').onchange=e=>{S.penOnly=e.target.checked;run(()=>store.setSetting('penOnly',S.penOnly));updateTouch();toast(S.penOnly?'已开启仅用笔书写，手指用于滚动':'已关闭仅用笔书写');};
 $('#thumb-filter').onchange=()=>run(async()=>{renderThumbList();await renderThumbnails();});
 const ink=$('#ink-canvas');ink.addEventListener('pointerdown',pointerDown);ink.addEventListener('pointermove',pointerMove);ink.addEventListener('pointerup',pointerUp);ink.addEventListener('pointercancel',pointerUp);ink.addEventListener('lostpointercapture',e=>{if(gesture&&gesture.pointer===e.pointerId)pointerUp(e);});ink.addEventListener('dblclick',editTextAt);
 $('#page-thumbs').ondblclick=e=>{const t=e.target.closest('.page-thumb');if(t)run(()=>renamePage(+t.dataset.index));};
 $('#workspace').addEventListener('scroll',()=>{if(page()?.infinite){if(!viewportFrame)viewportFrame=requestAnimationFrame(()=>{viewportFrame=null;paintInfinite(true);});}else if(!stackFrame)stackFrame=requestAnimationFrame(()=>{stackFrame=null;checkActivePage();});},{passive:true});
 bindPagePull($('#workspace'));
 $('#workspace').addEventListener('pointerdown',ghostPointerDown);
 viewportObserver?.disconnect();viewportObserver=new ResizeObserver(()=>{ruler?.layout();if(page()?.infinite&&!gesture)paintInfinite(false);});viewportObserver.observe($('#workspace'));
 $('#workspace').addEventListener('wheel',e=>{if(e.ctrlKey){e.preventDefault();run(()=>changeZoom(e.deltaY>0?-.1:.1));return;}flipOnWheel(e);},{passive:false});
 const ext=P.pageExtension(d);if(ext?.mount){try{ext.mount();mountedExt=ext;}catch(e){console.error('plugin mount',e);}}
 if(NATIVE)touchSetup();
}
function refreshTitle(){
 if(!S.active)return;const title=$('.editor-title');if(title)title.textContent=doc().title;
 const tabStrip=$('#tab-strip');if(!tabStrip)return;tabStrip.innerHTML=S.tabs.filter(id=>S.docs.some(d=>d.id===id)).map(id=>{const d=S.docs.find(x=>x.id===id),active=id===S.active;return `<button class="doc-tab ${active?'active':''} ${id===S.split?.id?'in-split':''}" data-action="tab" data-id="${id}" role="tab" aria-selected="${active}" title="${E(d.title)}${active?'（双击重命名）':''}">${typeIcon(d)}<span class="tab-title">${E(d.title)}</span>${id===S.split?.id?`<span class="tab-split" title="在右侧分屏中">${icon('split')}</span>`:''}${d.favorite?`<span class="tab-fav" aria-label="已收藏">${icon('star')}</span>`:''}<span class="tab-close" data-action="close-tab" data-id="${id}" role="button" aria-label="关闭 ${E(d.title)}" title="关闭">${icon('close')}</span></button>`;}).join('');
 tabStrip.querySelector('.doc-tab.active')?.scrollIntoView({block:'nearest',inline:'nearest'});
}
function eraserCursor(){const d=Math.max(8,Math.min(64,Math.round(S.eraserSize))),r=d/2,c=r+1,s=d+2,dash=S.eraserMode==='partial'?' stroke-dasharray="3 2"':'';const svg=`<svg xmlns='http://www.w3.org/2000/svg' width='${s}' height='${s}'><circle cx='${c}' cy='${c}' r='${r-.5}' fill='rgba(255,255,255,.35)' stroke='white' stroke-width='2'/><circle cx='${c}' cy='${c}' r='${r-.5}' fill='none' stroke='${S.accent.primary}' stroke-width='1.2'${dash}/></svg>`;return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${c} ${c}, cell`;}
window.addEventListener('ink-image-ready',()=>{if($('#ink-canvas'))drawInk();});
function refreshTools(){
 if(selecting){selecting=false;$('#pick-text')?.setAttribute('aria-pressed','false');selectionLayer();}
 if(!S.active)return;
 document.querySelectorAll('[data-action="tool"]').forEach(b=>{b.classList.toggle('active',b.dataset.value===S.tool);b.setAttribute('aria-pressed',b.dataset.value===S.tool);});
 const eraser=S.tool==='eraser',colors=S.tool==='marker'?MARKERS:COLORS,current=S.tool==='marker'?S.marker:S.color;
 if(eraser){$('#color-dots').innerHTML=[['stroke','gesture','整笔','碰到就删除整条笔迹'],['partial','eraser','局部','只擦掉经过的部分，其余笔迹保留']].map(([v,i,l,t])=>`<button class="mode-chip ${S.eraserMode===v?'active':''}" data-action="eraser-mode" data-value="${v}" title="${t}（再按 E 切换）" aria-pressed="${S.eraserMode===v}">${icon(i)}${l}</button>`).join('');}
 else{$('#color-dots').innerHTML=colors.map(c=>`<button class="color-dot ${c===current?'active':''}" style="--swatch:${c}" data-action="color" data-value="${c}" title="${c}" aria-label="颜色 ${c}" aria-pressed="${c===current}"></button>`).join('')+`<label class="color-custom ${colors.includes(current)?'':'active'}" title="自定义颜色" style="--swatch:${current}"><input class="color-input" type="color" id="custom-color" value="${current}" aria-label="自定义颜色"></label>`;
  $('#custom-color').oninput=e=>{if(S.tool==='marker')S.marker=e.target.value;else S.color=e.target.value;document.querySelectorAll('.color-dot').forEach(x=>{x.classList.remove('active');x.setAttribute('aria-pressed','false');});e.target.parentElement.classList.add('active');e.target.parentElement.style.setProperty('--swatch',e.target.value);syncTools();};}
 const width=$('#pen-width'),isMarker=S.tool==='marker',isText=S.tool==='text';
 width.min=eraser?6:isText?10:isMarker?6:.5;width.max=eraser?60:isText?48:isMarker?35:8;width.step=eraser||isText||isMarker?1:.1;width.value=eraser?S.eraserSize:isText?S.textSize:isMarker?S.markerWidth:S.width;$('#width-label').textContent=width.value;width.setAttribute('aria-label',eraser?'橡皮擦大小':isText?'文字字号':'笔迹粗细');width.parentElement.title=eraser?'橡皮擦大小':isText?'文字字号':'笔迹粗细';fillRange(width);
 const hints={pen:'画笔 · 自由书写，触控笔支持压感',marker:'荧光笔 · 半透明标记',eraser:S.eraserMode==='partial'?'局部擦除 · 只擦掉经过的部分，再按 E 切换为整笔擦除':'整笔擦除 · 碰到就删除整条笔迹，再按 E 切换为局部擦除',text:'文字 · 点击空白处新建文本框，点已有文字直接修改；可粘贴或拖入带格式的内容、Markdown 和公式，Esc 完成',rect:'矩形 · 拖动绘制方框',lasso:'套索 · 框选后拖动，Ctrl C 复制，Delete 删除，双击文字编辑',hand:'浏览 · 拖动平移页面',comment:'批注 · 点击页面固定位置，或先框选笔迹'};
 const badge=$('#gx-mode');
 const mode=extraTools[S.tool]||(S.tool==='text'&&S.writing.body&&canFlow()?'正文':null)||(S.tool==='pen'&&{dash:'虚线',calligraphy:'书法',speed:'速度',taper:'渐细'}[S.writing.nib]);
 if(badge){badge.hidden=!mode;badge.textContent=mode||'';}
 $('#tool-hint').textContent=mode||hints[S.tool];syncTools();const ink=$('#ink-canvas');ink.dataset.tool=S.tool;ink.dataset.eraser=S.eraserMode;ink.style.cursor=eraser?eraserCursor():'';updateTouch();refreshSelectionBar();
}
function updateTouch(){const c=$('#ink-canvas');if(c)c.style.touchAction=NATIVE?'none':S.penOnly||S.tool==='hand'?'pan-x pan-y':'none';}
function renderThumbList(){
 const d=doc();if(!d||!$('#page-thumbs'))return;
 const bookmarked=$('#thumb-filter')?.value==='bookmark';
 thumbObserver?.disconnect();
 $('#page-thumbs').innerHTML=d.pages.map((p,i)=>bookmarked&&!p.bookmark?'':`<button class="page-thumb ${i===S.page?'active':''}" data-action="page" data-index="${i}" title="第 ${i+1} 页${p.bookmark?' · 书签':''}" aria-label="第 ${i+1} 页" ${i===S.page?'aria-current="page"':''}><canvas data-thumb="${p.id}" width="112" height="${Math.min(180,Math.round(112*p.height/p.width))}"></canvas>${p.bookmark?`<span class="thumb-bookmark">${icon('bookmark')}</span>`:''}<span class="thumb-label"><span class="thumb-number">${i+1}</span><span class="thumb-title">${E(p.title||'')}</span></span></button>`).join('')||`<div class="thumbs-empty">${icon('bookmark')}<span>还没有书签页<br>在「⋮」菜单中添加</span></div>`;
}
async function renderThumbnails(){
 const id=S.active,d=doc(),pdf=S.pdf;thumbObserver?.disconnect();
 thumbObserver=new IntersectionObserver(entries=>{for(const e of entries){if(!e.isIntersecting)continue;thumbObserver.unobserve(e.target);if(id!==S.active)return;const p=d.pages.find(p=>p.id===e.target.dataset.thumb);if(p)run(()=>paintThumb(p,pdf));}},{root:$('#page-thumbs'),rootMargin:'200px'});
 document.querySelectorAll('[data-thumb]').forEach(c=>thumbObserver.observe(c));
}
async function paintThumb(p,pdf){
 const canvas=document.querySelector(`[data-thumb="${p.id}"]`);if(!canvas)return;
 const work=document.createElement('canvas');
 const list=displayAnns(p);await decodePictures(list);if(list.some(a=>a.type==='rich'))await prepareRich(list,1);
 if(p.infinite){canvas.width=112;canvas.height=150;const c=canvas.getContext('2d'),e=contentExtent(p),scale=Math.min(108/e.width,146/e.height);c.fillStyle='#ffffff';c.fillRect(0,0,112,150);c.save();c.translate(2,2);c.scale(scale,scale);drawInfinitePaper(c,p,{x:0,y:0,width:e.width,height:e.height});list.forEach(a=>drawAnnotation(c,a));c.restore();return;}
 try{await renderBackground(work,p,pdf,{cssWidth:112,pixelRatio:1.4});const c=work.getContext('2d');c.save();c.scale(work.width/p.width,work.height/p.height);list.forEach(a=>drawAnnotation(c,a));c.restore();if(!canvas.isConnected)return;canvas.width=work.width;canvas.height=work.height;canvas.getContext('2d').drawImage(work,0,0);}catch(e){console.warn('Thumbnail:',e.message);}
}
function updateThumb(i){const p=doc()?.pages[i];if(p)run(()=>paintThumb(p,S.pdf));}
function updatePageCount(){ruler?.layout();document.querySelectorAll('[data-action=add-page]').forEach(el=>el.hidden=!!page()?.infinite);if(!S.active||!$('#page-counter'))return;$('#page-counter').textContent=`${S.page+1} / ${doc().pages.length}`;$('#side-page-count').textContent=doc().pages.length;$('[data-action="prev"]').disabled=S.page===0;$('[data-action="next"]').disabled=S.page===doc().pages.length-1;document.querySelectorAll('.page-thumb').forEach(t=>t.classList.toggle('active',+t.dataset.index===S.page));}
async function showPage({resetScroll=true,keepStack=false,prefill=null,at='top'}={}){
 finishText();if(!S.active)return;const epoch=++S.renderEpoch,p=page(),id=S.active,pdf=S.pdf;S.selection.clear();gesture=null;clearRichLayer();
 doc().lastPage=S.page;pending.set(id,doc());clearTimeout(saveTimer);saveTimer=setTimeout(()=>run(flush),150);
 const ws=$('#workspace');ws.classList.toggle('infinite-workspace',!!p.infinite);S.viewport=null;
 for(const c of [$('#pdf-canvas'),$('#ink-canvas')])c.style.cssText='';
 if(p.infinite){layoutStack();
 if(p.portable==='infinite'&&resetScroll){
   if(!p.originX&&!p.originY)extendPlane(p,2048,2048);
   paintInfinite(false);ws.scrollLeft=p.originX*S.zoom;ws.scrollTop=p.originY*S.zoom;
 }else if(resetScroll){ws.scrollTop=0;ws.scrollLeft=0;}$('#page-loading').hidden=true;paintInfinite(false);updatePageCount();renderComments();placeTitleInput();$('#zoom-value').textContent=Math.round(S.zoom*100)+'%';return;}
 const wrapper=$('#page-wrapper');
 // Remember where we were inside the current page so a zoom keeps the same spot in view.
 const rel=!resetScroll&&!keepStack&&ws.classList.contains('continuous')&&wrapper.offsetHeight?(ws.scrollTop-wrapper.offsetTop)/wrapper.offsetHeight:null;
 const width=Math.round(p.width*S.zoom),height=Math.round(p.height*S.zoom);wrapper.style.width=width+'px';wrapper.style.height=height+'px';
 const ink=$('#ink-canvas'),ratio=Math.min(window.devicePixelRatio||1,2);ink.width=Math.round(p.width*S.zoom*ratio);ink.height=Math.round(p.height*S.zoom*ratio);
 if(!keepStack)layoutStack();
 const stacked=ws.classList.contains('continuous');
 if(resetScroll){ws.scrollLeft=0;ws.scrollTop=stacked?(at==='bottom'?wrapper.offsetTop+height-ws.clientHeight+24:wrapper.offsetTop-16):(at==='bottom'?ws.scrollHeight:0);}
 else if(rel!==null)ws.scrollTop=wrapper.offsetTop+rel*height;
 updatePageCount();renderComments();placeTitleInput();$('#zoom-value').textContent=Math.round(S.zoom*100)+'%';extCall('pageShown');
 const bg=$('#pdf-canvas');
 if(prefill&&prefill.width===Math.round(width*ratio)){bg.width=prefill.width;bg.height=prefill.height;bg.getContext('2d',{alpha:false}).drawImage(prefill,0,0);$('#page-loading').hidden=true;drawInk();return;}
 $('#page-loading').hidden=false;drawInk();
 const temp=document.createElement('canvas');
 try{await renderBackground(temp,p,pdf,{cssWidth:width,pixelRatio:ratio});if(epoch!==S.renderEpoch||id!==S.active)return;bg.width=temp.width;bg.height=temp.height;bg.getContext('2d',{alpha:false}).drawImage(temp,0,0);$('#page-loading').hidden=true;drawInk();}
 catch(e){if(epoch===S.renderEpoch){$('#page-loading').textContent='这一页加载失败，请切换页面重试。';throw e;}}
}
function point(e){const p=page(),r=(p.infinite?$('#page-wrapper'):$('#ink-canvas')).getBoundingClientRect();const q={t:e.timeStamp||performance.now(),x:p.infinite?(e.clientX-r.left)/S.zoom:(e.clientX-r.left)*p.width/r.width,y:p.infinite?(e.clientY-r.top)/S.zoom:(e.clientY-r.top)*p.height/r.height,p:e.pointerType==='pen'?clamp(e.pressure||.5,.05,1):.75};return p.infinite?nonnegative(q):q;}
function drawInk(){const canvas=$('#ink-canvas'),p=page();if(!canvas||!p)return;const c=canvas.getContext('2d');c.clearRect(0,0,canvas.width,canvas.height);c.save();if(p.infinite&&S.viewport){const v=S.viewport;c.scale(v.scale,v.scale);c.translate(-v.x,-v.y);visibleAnnotations(p.annotations,v).forEach(a=>{if(a.id!==S.editingText&&a.type!=='rich')drawAnnotation(c,a);});}else{c.scale(canvas.width/p.width,canvas.height/p.height);const ext=P.pageExtension(doc());if(ext?.underlay&&p.ext?.[ext.key]){try{ext.underlay(c,p,{width:canvas.width,height:canvas.height});}catch(e){console.error('plugin underlay',e);}}p.annotations.forEach(a=>{if(a.id!==S.editingText&&a.type!=='rich')drawAnnotation(c,a);});}if(gesture?.annotation)drawAnnotation(c,gesture.annotation);
 if(S.selection.size){const b=selectionBounds();if(b){c.strokeStyle=S.accent.primary;c.fillStyle=S.accent.primary+'10';c.lineWidth=1.2/S.zoom;c.setLineDash([5/S.zoom,4/S.zoom]);c.fillRect(b.x-5,b.y-5,b.w+10,b.h+10);c.strokeRect(b.x-5,b.y-5,b.w+10,b.h+10);c.setLineDash([]);}}
 if(gesture?.mode==='select'){const b=selectionRect(gesture.start,gesture.last);c.strokeStyle=S.accent.primary;c.fillStyle=S.accent.primary+'16';c.lineWidth=1/S.zoom;c.setLineDash([5/S.zoom,4/S.zoom]);c.fillRect(b.x,b.y,b.w,b.h);c.strokeRect(b.x,b.y,b.w,b.h);c.setLineDash([]);}
 if(gesture?.mode==='erase'&&gesture.ring){const r=S.eraserSize/2/S.zoom;c.strokeStyle=S.accent.primary;c.fillStyle=S.accent.primary+'18';c.lineWidth=1.4/S.zoom;c.beginPath();c.arc(gesture.last.x,gesture.last.y,r,0,Math.PI*2);c.fill();c.stroke();}
 extraGuide(c,gesture,p);drawCommentPins(c,p);c.restore();refreshSelectionBar();syncRich();selectionLayer();
}
function selectionRect(a,b){return{x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)};}
function selectionBounds(){const bs=page().annotations.filter(a=>S.selection.has(a.id)).map(bounds);if(!bs.length)return null;const x=Math.min(...bs.map(b=>b.x)),y=Math.min(...bs.map(b=>b.y));return{x,y,w:Math.max(...bs.map(b=>b.x+b.w))-x,h:Math.max(...bs.map(b=>b.y+b.h))-y};}
function pointerDown(e){
 if(!page()||e.button!==0||gesture||textarea)return;if(S.penOnly&&e.pointerType!=='pen'&&S.tool!=='hand')return;
 if(!$('#page-loading').hidden)return;e.preventDefault();let p=point(e);const tool=S.tool;
 const tape=page().annotations.findLast(a=>a.tape&&hitAnnotation(a,p,0));
 if(tape&&['hand','tape','pen'].includes(tool)){const before=pageSnapshot();tape.open=!tape.open;remember(before);redrawPage();return;}
 const snap=(tool==='pen'||tool==='marker')?ruler?.snap(e,p):null;
 if(snap)p=snap.point;
 const pin=roots(page()).findLast(root=>{const a=commentPosition(page(),root);return Math.hypot(a.x-p.x,a.y-p.y)<13/S.zoom;});if(pin){S.commentsOpen=true;S.activeThread=pin.id;renderComments();return;}
 if(tool==='comment'){startThreadAt(p);return;}
 if(tool==='text'){
  const target=textAt(p),body=S.writing.body&&canFlow();
  const hit=target||(body&&page().annotations.find(a=>a.flow));
  startText(hit?{x:hit.x,y:hit.y}:p,hit||null,target?{clientX:e.clientX,clientY:e.clientY}:null,body);
  return;
 }
 const c=$('#ink-canvas');c.setPointerCapture(e.pointerId);
 gesture={down:{clientX:e.clientX,clientY:e.clientY},edge:snap?.side,pointer:e.pointerId,start:p,last:p,before:pageSnapshot(),changed:false,tool,ring:e.pointerType!=='mouse'};
 if(tool==='hand'){gesture.mode='pan';gesture.scroll={x:$('#workspace').scrollLeft,y:$('#workspace').scrollTop,clientX:e.clientX,clientY:e.clientY};return;}
 if(tool==='eraser'){gesture.mode='erase';erase(p,p);}
 else if(tool==='lasso'){const b=selectionBounds();if(b&&inside(p,b,8)){gesture.mode='move';if(e.ctrlKey||e.altKey){const copies=structuredClone(selectedItems()).map(a=>({...a,id:uid()}));page().annotations.push(...copies);S.selection=new Set(copies.map(a=>a.id));gesture.changed=true;}}else{S.selection.clear();gesture.mode='select';}}
 else if(tool in extraTools&&tool!=='tape'){S.selection.clear();gesture.mode=tool;gesture.path=[p];}
 else{
  S.selection.clear();gesture.mode='draw';
  const shape=tool==='rect'?S.writing.shape:null;
  gesture.shape=shape;
  gesture.annotation=shape==='rect'||tool==='tape'?
   {id:uid(),type:'rect',x:p.x,y:p.y,w:0,h:0,color:S.color,width:S.width,tape:tool==='tape',fill:S.writing.fill}:
   {id:uid(),type:tool==='marker'?'marker':'pen',color:tool==='marker'?S.marker:S.color,width:S.width,points:[p],
    ...(shape?{fill:S.writing.fill&&!['line','arrow'].includes(shape)}:strokeOptions(S,e.pointerType==='pen',S.zoom))};
 }
 drawInk();
}
function erase(from,to){
 const r=S.eraserSize/2/S.zoom;if(S.eraserMode==='partial'){if(partialErase(from,to,r))gesture.changed=true;return;}
 const steps=Math.max(1,Math.ceil(Math.hypot(to.x-from.x,to.y-from.y)/5));const remove=new Set();for(let i=0;i<=steps;i++){const p={x:from.x+(to.x-from.x)*i/steps,y:from.y+(to.y-from.y)*i/steps};for(const a of page().annotations)if(erasable(a)&&hitAnnotation(a,p,r))remove.add(a.id);}if(remove.size){page().annotations=page().annotations.filter(a=>!remove.has(a.id));gesture.changed=true;}}
function pointerMove(e){
 if(!gesture||gesture.pointer!==e.pointerId)return;e.preventDefault();const p=point(e),g=gesture;
 if(g.mode==='pan'){const s=g.scroll;$('#workspace').scrollLeft=s.x+s.clientX-e.clientX;$('#workspace').scrollTop=s.y+s.clientY-e.clientY;return;}
 if(g.mode==='freeSelect')g.path.push(p);
 if(g.mode==='draw'){
  const a=g.annotation;
  if(g.edge==null&&!g.shape&&(g.tool==='pen'||g.tool==='marker')){
   const catchEdge=ruler?.snap(e,p);
   if(catchEdge){
    g.edge=catchEdge.side;
    g.start=ruler.snap(g.down,g.start,g.edge).point;
   }
  }
  if(a.type==='rect'){a.w=p.x-g.start.x;a.h=p.y-g.start.y;}
  else if(g.shape)a.points=shapePoints(g.shape,g.start,p);
  else if(g.edge!=null||g.tool==='marker'&&S.writing.straight){
   a.points=[g.start,ruler?.snap(e,p,g.edge)?.point||p];
  }else{
   const events=e.getCoalescedEvents?.();
   for(const v of events?.length?events:[e]){
    const q=point(v),last=a.points.at(-1),f=S.writing.stabilizer;
    if(Math.hypot(q.x-last.x,q.y-last.y)>.18)a.points.push({...q,x:q.x*(1-f)+last.x*f,y:q.y*(1-f)+last.y*f});
   }
  }
 }
 if(g.mode==='erase')erase(g.last,p);
 if(g.mode==='move'){let dx=p.x-g.last.x,dy=p.y-g.last.y;const selected=selectionBounds();if(page().infinite&&selected){dx=Math.max(dx,-selected.x);dy=Math.max(dy,-selected.y);}page().annotations.filter(a=>S.selection.has(a.id)).forEach(a=>translate(a,dx,dy));g.changed ||= Math.abs(dx)+Math.abs(dy)>.01;}
 g.last=p;drawInk();
}
function pointerUp(e){if(!gesture||gesture.pointer!==e.pointerId)return;const g=gesture;
 if(g.edge!=null&&e.type==='pointerup')pointerMove(e);
 extraUp(g);
 if(g.mode==='draw'){const a=g.annotation;if(a.type!=='rect'||Math.abs(a.w)>2&&Math.abs(a.h)>2){page().annotations.push(a);g.changed=true;}}
 if(g.mode==='select'){const b=selectionRect(g.start,g.last);if(b.w<4&&b.h<4){const found=page().annotations.findLast(a=>hitAnnotation(a,g.last,7/S.zoom));if(found)S.selection.add(found.id);}else page().annotations.filter(a=>intersects(bounds(a),b)).forEach(a=>S.selection.add(a.id));}
 gesture=null;if(g.changed&&g.mode==='room'){remember(g.before);run(()=>showPage({resetScroll:false}));return;}if(g.changed){if(page().infinite){const e=contentExtent(page());growExtent(page(),e.width,e.height);}remember(g.before);}if(page().infinite)paintInfinite(false);else drawInk();const c=$('#ink-canvas');if(c?.hasPointerCapture(e.pointerId))c.releasePointerCapture(e.pointerId);if(g.mode==='pan')requestAnimationFrame(checkActivePage);
}
// ---------- Android: fingers and pen on the page ----------
// One finger writes with the current tool, or scrolls (with inertia) when 「仅用笔书写」 is on, with the hand tool
// and outside the page. Two fingers scroll and pinch-zoom; a quick two-finger tap undoes. The pen always writes, and
// fingers that land while the pen is on or near the screen are the palm, so they are ignored.
// Text and comment tools act when the finger (or pen) lifts, so a tap can still turn into a scroll or a pinch, and the
// keyboard is allowed to open. Desktop and browser builds never run any of this (NATIVE is false there).
const T={pts:new Map(),mode:null,pan:null,pinch:null,fling:0,pen:0,tap:null,replay:null,penTap:null,penAuto:true};
const PASS='.rich-box.editing,.rich-toolbar,.rich-colors,textarea,input,select,button,a,[contenteditable=true]';
function touchSetup(){
 const ws=$('#workspace');if(!ws)return;stopFling();resetTouch();T.pts.clear();
 ws.addEventListener('pointerdown',touchDown,true);ws.addEventListener('pointermove',touchMove,true);
 ws.addEventListener('pointerup',touchUp,true);ws.addEventListener('pointercancel',touchUp,true);
 ws.addEventListener('contextmenu',e=>e.preventDefault());
}
function resetTouch(){T.mode=null;T.pan=null;T.pinch=null;T.tap=null;T.replay=null;}
function capture(id){try{$('#workspace').setPointerCapture(id);}catch{}}
const tapTool=()=>S.tool==='text'||S.tool==='comment';
function touchDown(e){
 const now=performance.now();
 if(e.pointerType==='pen'){
  T.pen=now;stopFling();if(T.pts.size)dropTouches();
  if(tapTool()&&e.button===0&&!gesture&&!textarea&&e.target.closest?.('#ink-canvas,.page-ghost:not(.ghost-infinite)')){T.penTap={pointerId:e.pointerId,clientX:e.clientX,clientY:e.clientY,ghost:e.target.closest('.page-ghost'),pointerType:'pen'};capture(e.pointerId);e.stopPropagation();e.preventDefault();}
  return;
 }
 if(e.pointerType!=='touch'||!page())return;
 stopFling();
 if(now-T.pen<600){e.stopPropagation();e.preventDefault();return;}
 if(!T.pts.size&&e.target.closest?.(PASS))return;
 if(T.pts.size>=2){e.stopPropagation();e.preventDefault();return;}
 T.pts.set(e.pointerId,{x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY});
 if(T.pts.size===1){
  T.tap={t:now,moved:false,fingers:1,x:e.clientX,y:e.clientY,ghost:e.target.closest?.('.page-ghost.ghost-infinite')};
  const onPage=e.target.closest?.('#ink-canvas,.page-ghost:not(.ghost-infinite)'),writes=onPage&&!S.penOnly&&S.tool!=='hand';
  if(writes&&tapTool()){T.mode='tap';T.replay={pointerId:e.pointerId,clientX:e.clientX,clientY:e.clientY,ghost:e.target.closest('.page-ghost'),pointerType:'touch'};capture(e.pointerId);e.stopPropagation();e.preventDefault();return;}
  if(writes){T.mode='ink';return;}
  T.mode='pan';startPan(e.pointerId,e.clientX,e.clientY);e.stopPropagation();e.preventDefault();return;
 }
 e.stopPropagation();e.preventDefault();
 if(T.pts.size===2){T.tap.fingers=2;T.replay=null;cancelInk();endPan(false);startPinch();}
}
function touchMove(e){
 if(e.pointerType==='pen'){T.pen=performance.now();if(T.penTap&&e.pointerId===T.penTap.pointerId){e.stopPropagation();if(Math.hypot(e.clientX-T.penTap.clientX,e.clientY-T.penTap.clientY)>12)T.penTap.moved=true;}return;}
 const pt=T.pts.get(e.pointerId);if(e.pointerType!=='touch'||!pt)return;
 pt.x=e.clientX;pt.y=e.clientY;
 if(T.tap&&!T.tap.moved&&Math.hypot(pt.x-pt.x0,pt.y-pt.y0)>10)T.tap.moved=true;
 if(T.mode==='ink')return;
 e.stopPropagation();e.preventDefault();
 if(T.mode==='tap'&&T.tap?.moved){T.mode='pan';T.replay=null;startPan(e.pointerId,pt.x0,pt.y0);}
 if(T.mode==='pan')movePan(pt);else if(T.mode==='pinch')movePinch();
}
function touchUp(e){
 if(e.pointerType==='pen'){
  T.pen=performance.now();const t=T.penTap;
  if(t&&e.pointerId===t.pointerId){T.penTap=null;e.stopPropagation();e.preventDefault();if(e.type==='pointerup'&&!t.moved)replayTap(t);}
  return;
 }
 if(e.pointerType!=='touch'||!T.pts.has(e.pointerId))return;
 const cancelled=e.type==='pointercancel',mode=T.mode,tap=T.tap;T.pts.delete(e.pointerId);
 if(mode==='ink'){if(!T.pts.size)resetTouch();return;}
 e.stopPropagation();e.preventDefault();
 if(mode==='tap'){if(!cancelled&&T.replay)replayTap(T.replay);resetTouch();return;}
 if(mode==='pinch'){
  endPinch().catch(failure);
  if(T.pts.size===1){const [[id,pt]]=[...T.pts];T.mode='pan';startPan(id,pt.x,pt.y);}
  return;
 }
 if(mode==='pan'){
  const quick=tap&&!tap.moved&&performance.now()-tap.t<320;
  endPan(!cancelled&&!(quick&&tap.fingers===2));
  if(!T.pts.size){
   if(!cancelled&&quick&&tap.fingers===2)twoFingerUndo();
   else if(!cancelled&&quick&&tap.fingers===1)tapOnPage(tap);
   resetTouch();
  }
 }
}
// A second finger turns a stroke that has just started into a scroll or zoom: put the page back as it was.
function cancelInk(){
 const g=gesture;if(!g)return;gesture=null;
 const c=$('#ink-canvas');try{if(c?.hasPointerCapture(g.pointer))c.releasePointerCapture(g.pointer);}catch{}
 if(g.changed&&g.before){const snap=g.before[S.page];if(snap&&snap.id===page()?.id){page().annotations=snap.annotations;page().comments=snap.comments;}}
 if(page()?.infinite)paintInfinite(false);else drawInk();
}
// The pen came down while fingers were scrolling: stop scrolling, the pen wins.
function dropTouches(){
 const ws=$('#workspace');if(T.pinch&&ws){ws.style.transform='';ws.classList.remove('pinching');}
 if(T.pan)pull(0);T.pts.clear();resetTouch();
}
function replayTap(r){
 const fake={button:0,pointerType:r.pointerType,pointerId:r.pointerId,clientX:r.clientX,clientY:r.clientY,pressure:.5,ctrlKey:false,altKey:false,preventDefault(){},target:r.ghost?.isConnected?r.ghost:$('#ink-canvas')};
 if(r.ghost?.isConnected)ghostPointerDown(fake);else pointerDown(fake);
}
// A single tap while scrolling: open an infinite canvas from the page list, or a comment pin under the finger.
function tapOnPage(tap){
 if(tap.ghost?.isConnected){const j=+tap.ghost.dataset.index;run(()=>goPage(j));return;}
 const c=$('#ink-canvas'),p=page();if(!c||!p)return;const r=c.getBoundingClientRect();if(tap.x<r.left||tap.x>r.right||tap.y<r.top||tap.y>r.bottom)return;
 const q=point({clientX:tap.x,clientY:tap.y,pointerType:'touch'}),pin=roots(p).findLast(root=>{const a=commentPosition(p,root);return Math.hypot(a.x-q.x,a.y-q.y)<18/S.zoom;});
 if(pin){S.commentsOpen=true;S.activeThread=pin.id;renderComments();drawInk();}
}
function twoFingerUndo(){const h=history.get(S.active);if(!h?.undo.length){toast('没有可以撤销的操作');return;}run(async()=>{await undo();toast('已撤销（两指轻点）');});}
// ----- one-finger scrolling, inertia, and pulling past the end of a page to turn it (single-page mode)
function startPan(id,x,y){capture(id);T.pan={x,y,over:0,samples:[[x,y,performance.now()]]};}
const flipsPages=()=>S.scrollMode==='single'&&!!page()&&!page().infinite&&doc().kind!=='discussion';
function movePan(pt){
 const p=T.pan,ws=$('#workspace');if(!p||!ws)return;const dx=pt.x-p.x,dy=pt.y-p.y;p.x=pt.x;p.y=pt.y;
 const now=performance.now();p.samples.push([pt.x,pt.y,now]);while(p.samples.length>2&&now-p.samples[0][2]>100)p.samples.shift();
 ws.scrollLeft-=dx;
 if(flipsPages()){const max=Math.max(0,ws.scrollHeight-ws.clientHeight),v=ws.scrollTop+p.over-dy;p.over=v<0?v:v>max?v-max:0;ws.scrollTop=clamp(v,0,max);pull(p.over);}
 else ws.scrollTop-=dy;
}
function pull(over){const w=$('#page-wrapper');if(!w)return;const d=Math.sign(over)*Math.min(72,Math.abs(over)*.4);w.style.transform=d?`translateY(${-d}px)`:'';w.classList.toggle('flip-pull',!!d);}
function endPan(fling){
 const p=T.pan;T.pan=null;if(!p)return;
 if(p.over){
  const w=$('#page-wrapper'),next=S.page+(p.over>0?1:-1),far=Math.abs(p.over)>110;
  if(far&&next>=0&&next<doc().pages.length){pull(0);run(async()=>{await goPage(next,{at:p.over>0?'top':'bottom'});$('#page-wrapper')?.animate([{transform:`translateY(${p.over>0?40:-40}px)`,opacity:.5},{transform:'none',opacity:1}],{duration:240,easing:'cubic-bezier(.2,0,0,1)'});});return;}
  const from=w?.style.transform;pull(0);if(from)w.animate([{transform:from},{transform:'none'}],{duration:220,easing:'cubic-bezier(.2,0,0,1)'});
  if(far&&p.over>0&&canAppend()){run(()=>addPage({append:true}));return;}
  if(far)toast(p.over>0?'已经是最后一页':'已经是第一页');return;
 }
 const now=performance.now(),a=p.samples[0],b=p.samples.at(-1);
 if(!fling||!a||a===b||now-b[2]>60)return;
 const dt=Math.max(16,b[2]-a[2]),vx=(b[0]-a[0])/dt,vy=(b[1]-a[1])/dt;if(Math.hypot(vx,vy)>.3)startFling(vx,vy);
}
function startFling(vx,vy){
 const ws=$('#workspace');if(!ws)return;stopFling();let last=performance.now();
 const step=now=>{const dt=Math.min(40,now-last);last=now;const k=Math.pow(.9965,dt);vx*=k;vy*=k;
  const l=ws.scrollLeft,t=ws.scrollTop;ws.scrollLeft-=vx*dt;ws.scrollTop-=vy*dt;
  if(!ws.isConnected||Math.hypot(vx,vy)<.03||(ws.scrollLeft===l&&ws.scrollTop===t)){T.fling=0;return;}
  T.fling=requestAnimationFrame(step);};
 T.fling=requestAnimationFrame(step);
}
function stopFling(){if(T.fling){cancelAnimationFrame(T.fling);T.fling=0;}}
// ----- two fingers: the page is scaled as a picture while they move, then laid out at the new zoom with the same
// spot under the fingers.
function startPinch(){
 const ws=$('#workspace'),wr=$('#page-wrapper');if(!ws||!wr)return;
 for(const id of T.pts.keys())capture(id);
 const [a,b]=[...T.pts.values()],mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2},dist=Math.max(24,Math.hypot(a.x-b.x,a.y-b.y));
 const r=wr.getBoundingClientRect(),o=ws.getBoundingClientRect();
 T.mode='pinch';T.pinch={mid0:mid,mid,dist0:dist,zoom0:S.zoom,scale:1,ax:(mid.x-r.left)/S.zoom,ay:(mid.y-r.top)/S.zoom};
 ws.style.transformOrigin=`${mid.x-o.left}px ${mid.y-o.top}px`;ws.classList.add('pinching');
}
function movePinch(){
 const p=T.pinch,ws=$('#workspace');if(!p||!ws||T.pts.size<2)return;
 const [a,b]=[...T.pts.values()],mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2},dist=Math.max(24,Math.hypot(a.x-b.x,a.y-b.y));
 p.scale=clamp(p.zoom0*dist/p.dist0,.3,3)/p.zoom0;p.mid=mid;
 ws.style.transform=`translate(${mid.x-p.mid0.x}px,${mid.y-p.mid0.y}px) scale(${p.scale})`;
}
async function endPinch(){
 const p=T.pinch,ws=$('#workspace');T.pinch=null;if(!p||!ws)return;
 const zoom=Math.round(p.zoom0*p.scale*100)/100,dx=p.mid.x-p.mid0.x,dy=p.mid.y-p.mid0.y;
 if(Math.abs(zoom-S.zoom)<.01||!S.active||!page()){ws.style.transform='';ws.classList.remove('pinching');ws.scrollLeft-=dx;ws.scrollTop-=dy;return;}
 const pictures=new Map();ws.querySelectorAll('.page-ghost').forEach(g=>{const c=g.querySelector('canvas');if(c)pictures.set(g.dataset.index,c);});
 const hadPage=$('#page-loading').hidden&&$('#pdf-canvas').width>1;
 S.zoom=zoom;const shown=showPage({resetScroll:false});
 ws.style.transform='';ws.classList.remove('pinching');
 ws.querySelectorAll('.page-ghost').forEach(g=>{const c=pictures.get(g.dataset.index);if(c&&!g.querySelector('canvas'))g.prepend(c);});
 const r=$('#page-wrapper').getBoundingClientRect();
 ws.scrollLeft+=r.left+p.ax*zoom-p.mid.x;ws.scrollTop+=r.top+p.ay*zoom-p.mid.y;
 if(page().infinite)paintInfinite(false);else if(hadPage)$('#page-loading').hidden=true;  // keep showing the old picture, stretched, until the sharp one is ready
 await shown;
}
// ----- the first time a pen is used, fingers switch to scrolling (palm rejection)
function penSeen(){
 if(T.penAuto)return;T.penAuto=true;
 run(async()=>{await store.setSetting('penAuto',true);if(S.penOnly)return;S.penOnly=true;await store.setSetting('penOnly',true);const t=$('#pen-only');if(t)t.checked=true;updateTouch();toast('检测到触控笔：已开启「仅用笔书写」，手指用来滚动和缩放。可以在设置里关闭');});
}
async function startNative(){
 T.penAuto=!!await store.setting('penAuto');
 window.addEventListener('pointerdown',e=>{if(e.pointerType==='pen'){T.pen=performance.now();if(S.active)penSeen();}},true);
 window.addEventListener('pointermove',e=>{if(e.pointerType==='pen')T.pen=performance.now();},{capture:true,passive:true});
 Native.init({onBack:nativeBack,onPause:()=>{try{finishText();}catch{}run(flush);},onResume:()=>{if(!S.active&&$('.gx-main'))run(refreshExchangeBadge);}});
}
// Android back button / back gesture: close what is open, step by step; on the library, leave the app.
async function nativeBack(){
 if(modal.open){closeModal();return true;}
 if(app.classList.contains('nav-open')){app.classList.remove('nav-open');return true;}
 if(textarea){finishText();return true;}
 if(S.active&&S.findOpen){toggleFind();return true;}
 if(S.active&&doc()?.kind!=='discussion'&&S.selection.size){S.selection.clear();drawInk();return true;}
 if(S.active&&doc()?.kind!=='discussion'&&S.commentsOpen&&view.clientWidth<600){toggleComments();return true;}
 if(S.active){await goHome();return true;}
 if(S.query||S.view!=='all'){if(!S.query)S.view=folderView(parentOf(currentFolder()));S.query='';renderLibrary();return true;}
 return false;
}
function nativeHelp(){
 const rows=[['touch','一指','书写；开启「仅用笔书写」或用浏览工具时，一指拖动页面'],['pinch','两指','拖动页面、捏合缩放；两指轻点一下撤销'],['pen','触控笔','始终书写。第一次使用触控笔时会自动开启「仅用笔书写」，手掌碰到屏幕不会乱画'],['single-page','单页翻页','在页面顶端或底端继续拉动，松手就翻页'],['arrow','返回键','关闭对话框和菜单，再按一次回到笔记库']];
 dialog('使用帮助',`<div class="gesture-list">${rows.map(([i,a,b])=>`<div class="gesture-row"><span class="gesture-icon">${icon(i)}</span><span><strong>${a}</strong><small>${b}</small></span></div>`).join('')}</div><div class="help-grid"><div><strong>${icon('lasso')}套索</strong><p>框出内容后可拖动、复制、粘贴或删除；在文字上双击可以直接修改。</p></div><div><strong>${icon('title')}页面标题</strong><p>在页面顶部写标题，日期和时间显示在标题下方。第 1 页的标题会同步成笔记名称。</p></div><div><strong>${icon('eraser')}橡皮擦</strong><p>「整笔」碰到就删除整条笔迹；「局部」只擦掉经过的部分。</p></div><div><strong>${icon('comment')}批注与帖子</strong><p>批注固定在页面或笔迹上；帖子一页一帖，可多楼层、逐层回复。</p></div><div><strong>${icon('shield')}保存</strong><p>笔记自动保存在这台设备上。卸载墨页会删除笔记：换手机或卸载之前，请在「设置 → 导入导出」里一键导出全部笔记。</p></div><div><strong>${icon('download')}导出</strong><p>导出的 PDF、备份和压缩包保存在手机的「文档 › 墨页」文件夹，也可以直接发送到其他应用。</p></div></div>`);
}
// ---------- Rich text boxes (OneNote-style containers) ----------
// Boxes live as DOM over the canvas on the open page (crisp at every zoom, edited in place);
// thumbnails, page pictures and PDF export draw a raster of the same HTML (richtext.mjs).
const richEls=new Map();
function richLayer(){return $('#rich-layer');}
function clearRichLayer(){richEls.clear();richLayer()?.replaceChildren();}
function placeRich(el,a){
 el.classList.toggle('gx-body',!!a.flow);
 const z=S.zoom;el.style.left=a.x*z+'px';el.style.top=a.y*z+'px';el.style.transform=`scale(${z})`;el.style.setProperty('--z',z);
 const inner=el.querySelector('.rich');inner.style.width=a.w+'px';inner.style.fontSize=a.size+'px';inner.style.color=a.color;
}
function richBox(a){
 const el=document.createElement('div');el.className='rich-box';el.dataset.id=a.id;
 el.innerHTML='<div class="rich-grip" title="拖动移动文本框" aria-hidden="true"></div><div class="rich"></div><div class="rich-resize" title="拖动调整宽度" aria-hidden="true"></div>';
 return el;
}
// Keep the DOM boxes in step with the page's rich annotations (cheap when nothing changed).
function syncRich(){
 const layer=richLayer(),p=page();if(!layer||!p)return;const seen=new Set();let measured=false;
 for(const a of p.annotations){
  if(a.type!=='rich')continue;seen.add(a.id);let el=richEls.get(a.id);
  if(!el){el=richBox(a);richEls.set(a.id,el);layer.append(el);}
  if(textarea?.id===a.id)continue;
  const inner=el.querySelector('.rich');if(el._html!==a.html){renderInto(inner,a.html);el._html=a.html;}
  placeRich(el,a);el.classList.toggle('selected',S.selection.has(a.id));
  const h=Math.ceil(inner.offsetHeight);if(h&&Math.abs((a.h||0)-h)>1){a.h=h;measured=true;}
 }
 for(const [id,el] of richEls)if(!seen.has(id)&&textarea?.id!==id){el.remove();richEls.delete(id);}
 if(measured)save(false);
}
function textAt(p){return page().annotations.findLast(a=>(a.type==='text'||a.type==='rich')&&a.id!==S.editingText&&inside(p,bounds(a),4/S.zoom));}
function editTextAt(e){if(!page()||textarea||!['lasso','hand','text'].includes(S.tool))return;const p=point(e),hit=textAt(p);if(hit){e.preventDefault();S.selection.clear();startText({x:hit.x,y:hit.y},hit,{clientX:e.clientX,clientY:e.clientY});}}
function defaultRichWidth(x){const p=page();const room=p.infinite?560:p.width-x-30;return Math.round(clamp(room,140,560));}
function caretAt(clientX,clientY){const r=document.caretRangeFromPoint?.(clientX,clientY);if(r){const s=getSelection();s.removeAllRanges();s.addRange(r);return true;}return false;}
function caretToEnd(el){const r=document.createRange();r.selectNodeContents(el);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);}
function canFlow(){const p=page();return !!p&&titleEditable(p)&&!p.infinite&&!p.ext;}
function startText(p,edit=null,at=null,body=false){
 finishText();if(!page())return;
 const src=edit?(edit.type==='rich'?edit:{id:edit.id,type:'rich',x:edit.x,y:edit.y,w:Math.max(140,Math.ceil(bounds(edit).w)+16),size:edit.size,color:edit.color,html:plainToHtml(edit.text)}):null;
 const a=src?{...src}:{id:uid(),type:'rich',x:p.x,y:p.y,w:defaultRichWidth(p.x),size:S.textSize,color:S.color,html:''};
 if(body&&!edit){
  const m=Math.min(page().width/4,page().height/4,S.writing.marginMm*72/25.4);
  Object.assign(a,{flow:true,x:m,y:m,w:page().width-2*m});
 }
 textarea={id:a.id,draft:a,isNew:!edit,before:pageSnapshot(),pageId:page().id,docId:S.active};S.editingText=a.id;
 let el=richEls.get(a.id);if(!el){el=richBox(a);richEls.set(a.id,el);richLayer().append(el);}
 const inner=el.querySelector('.rich');renderInto(inner,a.html||'<p><br></p>');el._html=null;placeRich(el,a);document.execCommand('defaultParagraphSeparator',false,'p');
 el.classList.add('editing');inner.contentEditable='true';inner.spellcheck=false;inner.dataset.placeholder='输入文字；可粘贴或拖入带格式的内容、Markdown 和公式';
 if(edit?.type==='text')drawInk();
 inner.focus({preventScroll:true});if(!(at&&caretAt(at.clientX,at.clientY)))caretToEnd(inner);
 showRichToolbar(el);bindRichEditor(el,inner);
 document.addEventListener('pointerdown',richOutside,true);
}
function richOutside(e){if(!textarea)return;const el=richEls.get(textarea.id);if(el?.contains(e.target)||e.target.closest?.('.rich-toolbar,#modal,.rich-colors,.clip-menu'))return;finishText();}
function finishText(){
 if(!textarea)return;const s=textarea;textarea=null;S.editingText=null;document.removeEventListener('pointerdown',richOutside,true);$('.rich-toolbar')?.remove();$('.rich-colors')?.remove();
 const el=richEls.get(s.id),inner=el?.querySelector('.rich');
 if(el){el.classList.remove('editing');inner.removeAttribute('contenteditable');}
 if(!inner||s.docId!==S.active||s.pageId!==page()?.id){if(el){el.remove();richEls.delete(s.id);}drawInk();return;}
 autoMath(inner);const html=storageFrom(inner),plain=richPlainText(html),list=page().annotations,i=list.findIndex(x=>x.id===s.id);
 if(!plain.trim()&&!/class="math/.test(html)){if(i>=0){list.splice(i,1);remember(s.before);}el.remove();richEls.delete(s.id);drawInk();return;}
 const a={id:s.id,type:'rich',flow:!!s.draft.flow,x:s.draft.x,y:s.draft.y,w:s.draft.w,size:s.draft.size,color:s.draft.color,html,plain:plain.slice(0,20000),h:Math.max(1,Math.ceil(inner.offsetHeight))};
 const old=i>=0?list[i]:null;el._html=null;
 if(old&&old.type==='rich'&&old.html===a.html&&old.x===a.x&&old.y===a.y&&old.w===a.w&&old.size===a.size){drawInk();return;}
 const overflow=a.flow&&canFlow()?paginateBody(a,inner):[];
 if(old)list[i]=a;else list.push(a);
 if(overflow.length){
  doc().pages.splice(S.page+1,0,...overflow);
  renderThumbList();layoutStack();
 }
 remember(s.before);drawInk();
 if(overflow.length)run(()=>renderThumbnails());
}
// Split copies of the rendered content on commit. Keep formulae, tables and
// inline formatting intact. The page insertion and edit share one undo entry.
function paginateBody(a,inner){
 const limit=page().height-a.y*2;
 if(limit<60||a.h<=limit)return [];
 const copy=inner.cloneNode(true),pages=[],parts=[];
 copy.style.cssText+=';position:absolute;visibility:hidden;top:0;left:0';
 inner.after(copy);
 const read=node=>{
  const html=storageFrom(node);
  return {html,plain:richPlainText(html).slice(0,20000),h:node.offsetHeight};
 };
 try{
  while(copy.offsetHeight>limit&&parts.length<250){
   const edge=copy.getBoundingClientRect().top+limit*S.zoom;
   const range=document.createRange();range.selectNodeContents(copy);
   const walk=document.createTreeWalker(copy,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{
    acceptNode:n=>n.nodeType===3?NodeFilter.FILTER_ACCEPT:
      n.matches('br,table,.math,img,hr')?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_SKIP
   });
   let point=null;
   while(walk.nextNode()){
    const n=walk.currentNode;
    if(n.parentElement.closest('table,.math'))continue;
    if(n.nodeType!==3){
     if(n.getBoundingClientRect().bottom>edge)break;
     point=[n.parentNode,Array.prototype.indexOf.call(n.parentNode.childNodes,n)+1];continue;
    }
    const probe=document.createRange();probe.selectNodeContents(n);
    if(probe.getBoundingClientRect().bottom<=edge){point=[n,n.length];continue;}
    let lo=0,hi=n.length;
    while(lo<hi){
     const mid=Math.ceil((lo+hi)/2);probe.setEnd(n,mid);
     if(probe.getBoundingClientRect().bottom<=edge)lo=mid;else hi=mid-1;
    }
    if(lo&&n.data.charCodeAt(lo-1)>=0xD800&&n.data.charCodeAt(lo-1)<=0xDBFF)lo--;
    if(lo)point=[n,lo];break;
   }
   if(!point)break;
   range.setEnd(...point);
   const chunk=copy.cloneNode(false);
   chunk.append(range.extractContents());copy.after(chunk);
   const part=read(chunk);chunk.remove();parts.push(part);
   // A range ending at a paragraph boundary can leave an empty ancestor.
   while(copy.firstElementChild&&!copy.firstElementChild.textContent&&!copy.firstElementChild.querySelector('img,.math,br,table')&&copy.firstChild===copy.firstElementChild)copy.firstElementChild.remove();
   if(!copy.textContent&&!copy.querySelector('img,.math,table')){copy.replaceChildren();break;}
  }
  if(!parts.length)return [];
  if(copy.childNodes.length)parts.push(read(copy));
  for(const part of parts.slice(1)){
   const next=samePaper(doc(),page());
   next.annotations.push({...a,...part,id:uid()});pages.push(next);
  }
  Object.assign(a,parts[0]);return pages;
 }finally{copy.remove();}
}
// "$…$", "\(…\)", "$$…$$" typed as text become formulas when the box is closed.
function autoMath(root){
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.parentElement.closest('code,pre,.math')?NodeFilter.FILTER_REJECT:/\$|\\\(|\\\[/.test(n.data)?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_SKIP});
 const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
 for(const n of nodes){const {text,math}=extractMath(n.data);if(!math.length)continue;const frag=document.createDocumentFragment();
  for(const part of text.split(/(\d+)/)){const m=part.match(/^(\d+)$/);if(!m){if(part)frag.append(part);continue;}const s=document.createElement('span');s.className='math'+(math[m[1]].display?' math-display':'');s.dataset.tex=math[m[1]].tex;frag.append(s);}
  n.replaceWith(frag);}
 renderMath(root);
}
function insertRichHtml(inner,html){
 inner.focus({preventScroll:true});document.execCommand('insertHTML',false,html);renderMath(inner);
}
function bindRichEditor(el,inner){
 inner.onkeydown=e=>{e.stopPropagation();
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='v'&&textarea)textarea.pastePlain=e.shiftKey;
 if(e.key==='Escape'||e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();finishText();return;}
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&['b','i','u'].includes(e.key.toLowerCase())){e.preventDefault();document.execCommand({b:'bold',i:'italic',u:'underline'}[e.key.toLowerCase()]);}};
 inner.oninput=e=>{materializeSize(inner);markdownShortcut(inner,e);positionRichToolbar(el);};
 inner.oncontextmenu=e=>showClipMenu(e,inner,true);
 inner.onpaste=e=>{
  e.preventDefault();e.stopPropagation();
  const dt=e.clipboardData,html=dt.getData('text/html'),text=dt.getData('text/plain');
  if(textarea?.pastePlain){textarea.pastePlain=false;document.execCommand('insertText',false,text);return;}
  insertRichHtml(inner,html&&html.trim()?sanitizeHtml(html):textToHtml(text));
 };
 inner.ondrop=e=>{e.preventDefault();e.stopPropagation();const drop=captureDrop(e.dataTransfer);caretAt(e.clientX,e.clientY);const range=getSelection().rangeCount?getSelection().getRangeAt(0).cloneRange():null;run(async()=>{const html=await richFromDrop(drop);if(!html||!textarea)return;inner.focus({preventScroll:true});if(range){const s=getSelection();s.removeAllRanges();s.addRange(range);}insertRichHtml(inner,html);});};
 inner.ondragover=e=>{e.preventDefault();e.stopPropagation();};
 inner.onclick=e=>{const m=e.target.closest('.math[data-tex]');if(m)run(()=>editMath(inner,m));};
 const z=()=>S.zoom;
 el.querySelector('.rich-grip').onpointerdown=e=>{e.preventDefault();e.stopPropagation();const g=e.currentTarget;g.setPointerCapture(e.pointerId);const a=textarea.draft,sx=e.clientX,sy=e.clientY,ox=a.x,oy=a.y;
  g.onpointermove=m=>{a.x=Math.max(page().infinite?0:-a.w+20,ox+(m.clientX-sx)/z());a.y=Math.max(page().infinite?0:-20,oy+(m.clientY-sy)/z());placeRich(el,a);positionRichToolbar(el);};
  g.onpointerup=g.onpointercancel=()=>{g.onpointermove=g.onpointerup=g.onpointercancel=null;inner.focus({preventScroll:true});};};
 el.querySelector('.rich-resize').onpointerdown=e=>{e.preventDefault();e.stopPropagation();const g=e.currentTarget;g.setPointerCapture(e.pointerId);const a=textarea.draft,sx=e.clientX,ow=a.w;
  g.onpointermove=m=>{a.w=Math.round(clamp(ow+(m.clientX-sx)/z(),60,4000));placeRich(el,a);positionRichToolbar(el);};
  g.onpointerup=g.onpointercancel=()=>{g.onpointermove=g.onpointerup=g.onpointercancel=null;inner.focus({preventScroll:true});};};
}
// Typing "# ", "## ", "- ", "1. ", "> " or "```" at the start of a line turns it into that block, as in OneNote/Notion.
function markdownShortcut(inner,e){
 if(e.inputType!=='insertText'||e.data!==' ')return;const sel=getSelection();if(!sel.rangeCount)return;const node=sel.anchorNode;if(node?.nodeType!==3)return;
 const block=node.parentElement.closest('p,div,h1,h2,h3');if(!block||block===inner||!inner.contains(block)||block.closest('pre,li,blockquote'))return;
 if(node!==firstText(block))return;const mark=node.data.slice(0,sel.anchorOffset).replace(/ /g,' ').trimEnd();
 const kind={'#':'h1','##':'h2','###':'h3','>':'blockquote','-':'ul','*':'ul','•':'ul','1.':'ol','1)':'ol'}[mark];if(!kind)return;
 node.data=node.data.slice(sel.anchorOffset);
 const target=document.createElement(kind==='ul'||kind==='ol'?'li':kind);while(block.firstChild)target.append(block.firstChild);if(!target.textContent)target.innerHTML='<br>';
 if(kind==='ul'||kind==='ol'){const prev=block.previousElementSibling;let list=prev?.tagName===kind.toUpperCase()?prev:null;if(!list){list=document.createElement(kind);block.before(list);}list.append(target);block.remove();}
 else block.replaceWith(target);
 const r=document.createRange(),first=firstText(target);if(first)r.setStart(first,0);else r.setStart(target,0);r.collapse(true);sel.removeAllRanges();sel.addRange(r);
}
function firstText(el){const w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);return w.nextNode();}
const RICH_COLORS=['#1f1f1f','#1a73e8','#d93025','#188038','#9334e6','#e37400'];
function showClipMenu(e,root,editing){
 e.preventDefault();
 document.querySelector('.clip-menu')?.remove();
 const panel=document.createElement('div');panel.className='clip-menu';
 const action=(title,key,fn)=>{
  const b=document.createElement('button');b.type='button';b.textContent=title;
  const k=document.createElement('small');k.textContent=key;b.append(k);
  b.onmousedown=m=>m.preventDefault();
  b.onclick=()=>{panel.remove();fn();};panel.append(b);
 };
 if(editing)action('剪切','Ctrl+X',()=>document.execCommand('cut'));
 action('复制','Ctrl+C',copyReading);
 if(editing){
  action('保留源格式','Ctrl+V',()=>pasteInto(root,false));
  action('仅粘贴文字','Ctrl+Shift+V',()=>pasteInto(root,true));
  action('全选','Ctrl+A',()=>document.execCommand('selectAll'));
 }
 (root.closest('dialog')||document.body).append(panel);
 panel.style.left=clamp(e.clientX,4,innerWidth-panel.offsetWidth-5)+'px';
 panel.style.top=clamp(e.clientY,4,innerHeight-panel.offsetHeight-5)+'px';
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.clip-menu'))$('.clip-menu')?.remove();},true);
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('.clip-menu')){e.stopImmediatePropagation();$('.clip-menu').remove();}},true);
async function pasteInto(inner,plain){
 inner.focus({preventScroll:true});
 if(window.desktop?.pasteText){if(textarea)textarea.pastePlain=plain;window.desktop.pasteText(plain);return;}
 try{
  const data=await navigator.clipboard.read();
  if(!inner.isConnected||!inner.isContentEditable)return;
  for(const item of data){
   if(!plain&&item.types.includes('text/html')){insertRichHtml(inner,sanitizeHtml(await (await item.getType('text/html')).text()));return;}
   if(item.types.includes('text/plain')){document.execCommand('insertText',false,await (await item.getType('text/plain')).text());return;}
  }
 }catch{toast(plain?'按 Ctrl+Shift+V 粘贴纯文本':'按 Ctrl+V 保留格式粘贴');}
}
function materializeSize(inner){
 for(const f of inner.querySelectorAll('font[size="7"]')){
  f.removeAttribute('size');f.style.fontSize=(textarea?.pendingPt||12)+'pt';
 }
}
function typePickers(bar,el){
 const inner=el.querySelector('.rich'),font=bar.querySelector('.typeface'),pt=bar.querySelector('.points');
 let saved;
 function capture(){
  const s=getSelection();if(s.rangeCount&&inner.contains(s.anchorNode)&&inner.contains(s.focusNode))saved=s.getRangeAt(0).cloneRange();
 }
 const reflect=()=>{
  if(!textarea||!el.isConnected)return;
  capture();
  if(!saved||!inner.contains(saved.startContainer))return;
  const node=saved.startContainer,css=getComputedStyle(node.nodeType===3?node.parentElement:node);
  pt.value=+(parseFloat(css.fontSize)*.75).toFixed(1);
  const face=css.fontFamily.split(',')[0].replace(/["']/g,'').trim();
  if([...font.options].some(o=>o.value===face))font.value=face;
 };
 inner.addEventListener('keyup',reflect);inner.addEventListener('pointerup',()=>requestAnimationFrame(reflect));
 bar.onpointerdown=e=>{capture();if(!e.target.closest('input,select'))e.preventDefault();};
 function apply(kind){
  if(!textarea)return;
  const n=clamp(parseFloat(pt.value)||12,6,96);pt.value=n;
  inner.focus({preventScroll:true});
  if(saved&&inner.contains(saved.startContainer)){const s=getSelection();s.removeAllRanges();s.addRange(saved);}
  document.execCommand('styleWithCSS',false,false);
  if(kind==='font')document.execCommand('fontName',false,font.value);
  else{
   textarea.pendingPt=n;
   if(!inner.textContent&& !inner.querySelector('.math')){
    textarea.draft.size=n*4/3;placeRich(el,textarea.draft);
   }else{
    document.execCommand('fontSize',false,'7');materializeSize(inner);
   }
  }
  capture();positionRichToolbar(el);
 }
 font.onchange=()=>apply('font');pt.onchange=()=>apply('size');
 pt.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();apply('size');}};
 reflect();
}

function showRichToolbar(el){
 $('.rich-toolbar')?.remove();const bar=document.createElement('div');bar.className='rich-toolbar';bar.setAttribute('role','toolbar');bar.setAttribute('aria-label','文字格式');
 const b=(cmd,label,title,extra='')=>`<button type="button" data-rich="${cmd}" title="${title}" aria-label="${title}" ${extra}>${label}</button>`;
 bar.innerHTML='<select class="typeface" aria-label="字体">'+['Segoe UI','Calibri','Arial','Times New Roman','Georgia','Consolas','Microsoft YaHei','宋体','黑体','楷体','仿宋'].map(name=>'<option>'+name+'</option>').join('')+'</select><input class="points" aria-label="字号 (pt)" type="number" step="0.5" min="6" max="96" list="pt-options"><datalist id="pt-options">'+[8,9,10,11,12,14,16,18,20,22,24,28,32,36,48,56,72,96].map(n=>'<option>'+n+'</option>').join('')+'</datalist>'+b('paste-rich','保留格式','保留源格式')+b('paste-plain','纯文本','仅粘贴文字')+b('p','正文','正文')+b('h1','H1','标题 1')+b('h2','H2','标题 2')+b('h3','H3','标题 3')+'<span class="rt-sep"></span>'+
  b('bold','<b>B</b>','加粗 (Ctrl B)')+b('italic','<i>I</i>','斜体 (Ctrl I)')+b('underline','<u>U</u>','下划线 (Ctrl U)')+b('strikeThrough','<s>S</s>','删除线')+b('color','<span class="rt-color"></span>','文字颜色')+b('mark','<span class="rt-mark">ab</span>','高亮')+'<span class="rt-sep"></span>'+
  b('ul',icon('list'),'项目符号列表')+b('ol','1.','编号列表')+b('quote','❝','引用')+b('code','&lt;/&gt;','代码')+b('math','∑','插入公式（LaTeX）')+'<span class="rt-sep"></span>'+b('clear','✕','清除格式');
 $('#page-wrapper').append(bar);
 typePickers(bar,el);
 bar.onclick=e=>{const btn=e.target.closest('[data-rich]');if(!btn||!textarea)return;const inner=richEls.get(textarea.id)?.querySelector('.rich');if(!inner)return;inner.focus({preventScroll:true});richCommand(btn.dataset.rich,inner,btn);positionRichToolbar(el);};
 positionRichToolbar(el);
}
function positionRichToolbar(el){
 const bar=$('.rich-toolbar');if(!bar||!textarea)return;
 const w=$('#page-wrapper').getBoundingClientRect(),r=el.getBoundingClientRect(),ws=$('#workspace').getBoundingClientRect();
 const above=r.top-bar.offsetHeight-23;
 const top=above>=ws.top+4?above:Math.min(ws.bottom-bar.offsetHeight-8,r.bottom+12);
 bar.style.left=(clamp(r.left,ws.left+6,Math.max(ws.left+6,ws.right-bar.offsetWidth-8))-w.left)+'px';
 bar.style.top=(Math.max(ws.top+5,top)-w.top)+'px';
}
function richCommand(cmd,inner,btn){
 if(cmd==='paste-plain'||cmd==='paste-rich')return pasteInto(inner,cmd==='paste-plain');
 const exec=(c,v)=>document.execCommand(c,false,v);exec('styleWithCSS',false);
 if(['bold','italic','underline','strikeThrough'].includes(cmd))return exec(cmd);
 if(cmd==='p'||cmd==='h1'||cmd==='h2'||cmd==='h3')return exec('formatBlock','<'+cmd+'>');
 if(cmd==='quote')return exec('formatBlock','<blockquote>');
 if(cmd==='ul')return exec('insertUnorderedList');if(cmd==='ol')return exec('insertOrderedList');
 if(cmd==='clear'){exec('removeFormat');return exec('formatBlock','<p>');}
 if(cmd==='code'){const t=getSelection().toString();if(t.includes('\n'))return exec('insertHTML','<pre><code>'+E(t)+'</code></pre>');return exec('insertHTML','<code>'+E(t||'代码')+'</code>&#8203;');}
 if(cmd==='mark'){exec('styleWithCSS',true);exec('hiliteColor','#ffeb8a');return exec('styleWithCSS',false);}
 if(cmd==='color'){
  $('.rich-colors')?.remove();const pop=document.createElement('div');pop.className='rich-colors';pop.innerHTML=RICH_COLORS.map(c=>`<button type="button" style="--swatch:${c}" data-c="${c}" title="${c}" aria-label="颜色 ${c}"></button>`).join('');
  pop.onpointerdown=e=>e.preventDefault();pop.onclick=e=>{const c=e.target.closest('[data-c]')?.dataset.c;if(!c)return;inner.focus({preventScroll:true});exec('styleWithCSS',true);exec('foreColor',c);exec('styleWithCSS',false);pop.remove();};
  const r=btn.getBoundingClientRect(),w=$('#page-wrapper').getBoundingClientRect();pop.style.left=(r.left-w.left)+'px';pop.style.top=(r.bottom-w.top+6)+'px';$('#page-wrapper').append(pop);return;
 }
 if(cmd==='math')return run(()=>editMath(inner,null));
}
async function editMath(inner,node){
 const sel=getSelection(),range=sel.rangeCount?sel.getRangeAt(0).cloneRange():null,old=node?.dataset.tex||'';
 const tex=await new Promise(resolve=>{dialog(node?'编辑公式':'插入公式',`<label class="field-label" for="tex">LaTeX</label><textarea class="field-input tex-input" id="tex" name="tex" rows="3" placeholder="例如 \\frac{a}{b}、x^2+y^2=r^2、\\int_0^1 f(x)\\,dx" spellcheck="false">${E(old)}</textarea><label class="switch setting-switch"><input type="checkbox" name="display" role="switch" ${node?.classList.contains('math-display')?'checked':''}><span class="switch-track" aria-hidden="true"></span><span class="switch-label"><strong>单独成行</strong><small>大号居中显示，适合较长的公式</small></span></label><div class="tex-preview rich" id="tex-preview"></div>${actions(node?'保存':'插入')}`,{submit:f=>{closeModal();resolve({tex:String(f.get('tex')||'').trim(),display:f.get('display')==='on'});}});
  modal.addEventListener('close',function c(){if(modal.open)return;modal.removeEventListener('close',c);resolve(null);});
  const input=$('#tex'),preview=$('#tex-preview'),show=()=>{preview.innerHTML=input.value.trim()?`<span class="math${modal.querySelector('[name=display]').checked?' math-display':''}" data-tex="${E(input.value.trim())}"></span>`:'<span class="field-hint">这里显示预览</span>';renderMath(preview);};
  input.oninput=show;modal.querySelector('[name=display]').onchange=show;show();});
 if(!textarea)return;inner.focus({preventScroll:true});
 if(range){const s=getSelection();s.removeAllRanges();s.addRange(range);}
 if(!tex)return;
 if(!tex.tex){node?.remove();return;}
 const html=`<span class="math${tex.display?' math-display':''}" data-tex="${E(tex.tex)}"></span>`;
 if(node){const t=document.createElement('template');t.innerHTML=html;node.replaceWith(t.content.firstChild);renderMath(inner);}else insertRichHtml(inner,html+'&#8203;');
}
// Read everything a drop carries while the event is still running (DataTransfer is emptied afterwards).
function captureDrop(dt){return {files:[...(dt.files||[])],html:dt.getData('text/html'),text:dt.getData('text/plain')};}
async function richFromDrop(drop){
 const files=drop.files.filter(f=>/\.(md|markdown|txt)$/i.test(f.name)&&f.size<20*1024*1024);
 if(files.length){const parts=[];for(const f of files)parts.push(/\.txt$/i.test(f.name)?textToHtml(await f.text()):markdownToHtml(await f.text()));return parts.join('');}
 if(drop.html&&drop.html.trim())return sanitizeHtml(drop.html);if(drop.text&&drop.text.trim())return textToHtml(drop.text);return '';
}
// Paste or drop formatted content straight onto the page (not into a box): a new box is made for it.
function addRichBox(html,at){
 if(!page()||!html)return null;const p=page(),v=p.infinite?S.viewport:null;
 const x=Math.max(0,at?at.x:(v?.x||0)+48),y=Math.max(0,at?at.y:Math.max((v?.y||0)+48,pageHeader(p).bottom+12));
 const a={id:uid(),type:'rich',x,y,w:defaultRichWidth(x),size:S.textSize,color:S.color,html};a.plain=richPlainText(html).slice(0,20000);a.h=measureRich(a);
 const before=pageSnapshot();p.annotations.push(a);S.selection=new Set([a.id]);if(S.tool!=='lasso'){S.tool='lasso';refreshTools();}remember(before);redrawPage();return a;
}

async function goPage(i,{at='top'}={}){finishText();if(!doc()||i<0||i>=doc().pages.length)return;if(i!==S.page){S.commentDraft=null;S.activeThread=null;}S.page=i;await showPage({at});const active=document.querySelector('.page-thumb.active');active?.scrollIntoView({block:'nearest'});}
async function changeZoom(delta){finishText();S.zoom=clamp(Math.round((S.zoom+delta)*10)/10,.3,3);await showPage({resetScroll:false});}
async function fitIfOverflow(){const p=page(),w=$('#workspace');if(p&&!p.infinite&&!p.reading&&w&&p.width*S.zoom>w.clientWidth-fitMargin(w))await fit();}
async function fit(){const w=$('#workspace');S.zoom=page().infinite?1:clamp((w.clientWidth-fitMargin(w))/page().width,.3,1.8);await showPage();}
// Android: leave exactly the workspace's own side padding (narrow on phones), so a page fills the width.
const fitMargin=w=>{if(!NATIVE)return 65;const c=getComputedStyle(w);return (parseFloat(c.paddingLeft)||0)+(parseFloat(c.paddingRight)||0)+4;};
function nativeFitZoom(){const p=page(),w=$('#workspace');if(!p||p.infinite||!w)return;const room=w.clientWidth-fitMargin(w);if(p.width*S.zoom>room)S.zoom=clamp(Math.floor(room/p.width*100)/100,.3,1.8);}
async function goHome(){if(EMBED){finishText();await flush();host()?.closeSplit();return;}const ticket=++navigation;finishText();await flush();if(S.split)await closeSplit();if(ticket!==navigation)return;S.pdf=null;renderLibrary();await releasePdfs(null);}
async function addPage({append=false}={}){
 finishText();
 const d=doc(),cur=page();
 if(!cur||d.kind==='discussion'||gesture)return;
 if(cur.infinite){toast('这张画布会自动延展');return;}
 const before=pageSnapshot(),pos=append?d.pages.length:S.page+1;
 const next=samePaper(d,cur);
 d.pages.splice(pos,0,next);
 const stay=append&&S.scrollMode==='continuous';
 const ws=$('#workspace'),top=ws.scrollTop,left=ws.scrollLeft;
 if(!stay)S.page=pos;
 remember(before);renderThumbList();
 await showPage({resetScroll:!stay});
 if(stay&&doc()===d){ws.scrollTop=top;ws.scrollLeft=left;}
 await renderThumbnails();
}
function samePaper(d,cur){
 const next=makeCanvasPage(titleEditable(cur)?cur.template:'blank',false,d.canvasType||'plain',{spacing:cur.spacing,margin:!!cur.margin});
 // Inherit the paper, never page contents, bookmarks, PDF backing, or matrix ink.
 for(const k of ['width','height','ink','paper','portable','spacingMm','spacing','margin']){
  if(cur[k]!==undefined&&(!['width','height'].includes(k)||Number.isFinite(cur[k])))next[k]=cur[k];
 }
 delete next.title;
 return next;
}
function canAppend(){
 return S.active&&page()&&!page().infinite&&doc().kind!=='discussion'&&S.page===doc().pages.length-1;
}
function bindPagePull(ws){
 const badge=document.createElement('div');badge.className='gx-pull';badge.hidden=true;
 ws.parentNode.append(badge);
 let amount=0,start=null,timer,lock=0,source=null;
 function reset(){amount=0;start=null;badge.hidden=true;source=null;clearTimeout(timer);}
 function progress(n){
  amount=Math.max(0,n);badge.hidden=amount<12;
  badge.textContent=amount>=112?'松开添加新页面':'继续上拉以添加新页面';
  badge.classList.toggle('ready',amount>=112);
 }
 function release(){
  const ok=amount>=112&&source===page()&&canAppend()&&ws.isConnected;
  reset();if(ok){lock=performance.now()+850;run(()=>addPage({append:true}));}
 }
 const bottom=()=>ws.scrollTop+ws.clientHeight>=ws.scrollHeight-3;
 ws.addEventListener('pointerdown',e=>{
  if(!e.isPrimary){reset();return;}
  if(!canAppend()||performance.now()<lock||!(S.tool==='hand'||(S.penOnly&&e.pointerType==='touch')||e.target===ws))return;
  if(e.pointerType==='touch')return;
  start=e.clientY;source=page();
 },true);
 ws.addEventListener('pointermove',e=>{
  if(start==null)return;
  if(!bottom()){start=e.clientY;progress(0);return;}
  start=Math.max(start,e.clientY);progress(start-e.clientY);
 },true);
 ws.addEventListener('pointerup',()=>{if(start!=null)setTimeout(release,0);},true);
 ws.addEventListener('pointercancel',e=>{if(e.pointerType!=='touch')reset();},true);
 let touchY;
 ws.addEventListener('touchstart',e=>{
  touchY=null;
  if((S.penOnly||S.tool==='hand'||e.target===ws)&&e.touches.length===1&&canAppend()&&performance.now()>lock){touchY=e.touches[0].clientY;source=page();}
  else if(e.touches.length>1)reset();
 },{passive:true});
 ws.addEventListener('touchmove',e=>{
  if(touchY==null||!e.touches.length)return;
  const y=e.touches[0].clientY;if(!bottom())touchY=y;
  progress(touchY-y);
 },{passive:true});
 ws.addEventListener('touchend',()=>{if(touchY!=null)release();touchY=null;});
 ws.addEventListener('touchcancel',reset);
 ws.addEventListener('wheel',e=>{
  if(e.ctrlKey||e.shiftKey||!canAppend()||!bottom()||e.deltaY<=0||Math.abs(e.deltaX)>e.deltaY){reset();return;}
  e.stopImmediatePropagation();e.preventDefault();
  if(performance.now()<lock)return;
  source=page();progress(amount+Math.min(52,e.deltaY*(e.deltaMode?20:1)));
  clearTimeout(timer);timer=setTimeout(release,190);
 },{capture:true,passive:false});
}
function editorMenu(){const p=page(),n=doc().pages.length,canvas=titleEditable(p);dialog('页面与笔记',`<div class="menu-choices"><button type="button" data-page-menu="rename-page">${icon('title')}重命名页面</button>${canvas?`<button type="button" data-page-menu="setup">${icon('spacing')}<span>纸张样式<small>横线、方格、点阵，线距宽窄，左侧边距线</small></span></button>`:''}<button type="button" data-page-menu="date" class="narrow-only">${icon('date-add')}插入日期和时间</button><button type="button" data-page-menu="find" class="narrow-only">${icon('search')}查找原文与批注</button><button type="button" data-page-menu="bookmark">${icon('bookmark')}${p.bookmark?'移除当前页书签':'给当前页加书签'}</button><button type="button" data-page-menu="duplicate">${icon('duplicate')}复制当前页</button>${p.infinite?'':'<button type="button" data-page-menu="add">'+icon('plus')+'添加页面</button>'}<button type="button" data-page-menu="up" ${S.page===0?'disabled':''}>${icon('up')}页面上移</button><button type="button" data-page-menu="down" ${S.page===n-1?'disabled':''}>${icon('down-arrow')}页面下移</button><div class="menu-sep"></div><button type="button" data-page-menu="rename">${icon('edit')}重命名笔记</button>${EMBED?'':`<button type="button" data-page-menu="split">${icon('split')}${S.split?'关闭分屏':'在右侧分屏打开另一本'}</button>`}<button type="button" data-page-menu="backup">${icon('download')}<span>导出可编辑备份<small>.inknote 文件，可在其他电脑导入继续编辑</small></span></button><button type="button" data-page-menu="help">${icon('help')}快捷键与帮助</button><div class="menu-sep"></div><button type="button" data-page-menu="clear" class="danger">${icon('eraser')}清除当前页全部批注</button><button type="button" data-page-menu="delete" class="danger" ${n===1?'disabled':''}>${icon('trash')}删除当前页</button></div>`,{subtitle:`第 ${S.page+1} 页，共 ${n} 页${p.title?' · '+p.title:''}`});
 modal.querySelectorAll('[data-page-menu]').forEach(b=>b.onclick=()=>run(async()=>{const a=b.dataset.pageMenu;closeModal();if(a==='rename')return renameDoc();if(a==='rename-page')return renamePage();if(a==='setup')return pageSetupDialog();if(a==='split')return splitChooser();if(a==='date')return insertDate();if(a==='find')return toggleFind();if(a==='backup')return exportBackup(doc());if(a==='add')return addPage();if(a==='help')return showHelp();if(a==='clear'||a==='delete'){dialog(a==='clear'?'清除这一页的批注？':'删除这一页？',`<p class="help-note">${a==='clear'?'这一页的手写、文字和形状将被清除。':'当前页及该页批注将被移除。'}可以用 Ctrl Z 撤销。</p>${actions(a==='clear'?'清除':'删除',true)}`,{submit:async()=>{closeModal();await pageMutation(a);}});return;}await pageMutation(a);}));
}
async function pageMutation(a){const before=pageSnapshot();if(a==='bookmark')page().bookmark=!page().bookmark;if(a==='clear')page().annotations=[];if(a==='duplicate'){const clone=structuredClone(page());clone.id=uid();clone.annotations.forEach(x=>x.id=uid());doc().pages.splice(S.page+1,0,clone);S.page++;}if(a==='delete'&&doc().pages.length>1){doc().pages.splice(S.page,1);S.page=clamp(S.page,0,doc().pages.length-1);}if((a==='up'&&S.page>0)||(a==='down'&&S.page<doc().pages.length-1)){const j=S.page+(a==='up'?-1:1),ps=doc().pages;[ps[S.page],ps[j]]=[ps[j],ps[S.page]];S.page=j;}remember(before);renderThumbList();await showPage();await renderThumbnails();}

async function download(data,name,mime){
 if(EMBED&&host()?.download)return host().download(data,name,mime);
 const blob=data instanceof Blob?data:new Blob([data],{type:mime});
 if(NATIVE)return Native.saveFile(blob,name,{dialog:savedDialog,toast});
 if(window.desktop?.saveBegin){
  const r=await window.desktop.saveBegin({name,size:blob.size});if(r?.error)throw new Error(r.error);if(!r?.token)return false;
  let ok=false;try{const step=16*1024*1024;for(let o=0;o<blob.size||o===0;o+=step){const res=await window.desktop.saveChunk(r.token,new Uint8Array(await blob.slice(o,o+step).arrayBuffer()));if(res?.error)throw new Error(res.error);if(!blob.size)break;}ok=true;}
  finally{const end=await window.desktop.saveEnd(r.token,ok);if(ok&&end?.error)throw new Error(end.error);}
  return true;
 }
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.hidden=true;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);return true;
}
// Android: an export lands in 文档 › 墨页 (the Files app shows it); it can be sent on to another app right away.
function savedDialog(file,uri){dialog('已保存到手机',`<p class="help-note">保存在「文档 › 墨页」文件夹里：<br><strong>${E(file)}</strong></p><p class="field-hint">可以在手机的「文件」应用里找到它，也可以现在发送到微信、网盘、邮件等应用。</p><div class="modal-actions"><button class="btn ghost" type="button" data-cancel>完成</button><button class="btn primary" type="button" id="saved-share">${icon('share')}发送…</button></div>`);$('#saved-share').onclick=()=>run(async()=>{closeModal();await Native.shareUri(uri,file);});}
function filename(s){return s.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/,'').slice(0,100)||'InkNote';}
function exportDialog(){finishText();const d=doc();dialog('导出',`<div class="menu-choices"><button type="button" data-export="pdf">${icon('file')}<span>导出 PDF<small>${d.kind==='pdf'?'保留原文和可检索文字，批注合并为图层':'无限画布按内容分成 A4 页导出'}</small></span></button><button type="button" data-export="backup">${icon('book')}<span>导出可编辑备份 · .inknote<small>包含原始文档、可编辑笔迹、图片与页面设置</small></span></button></div><p class="help-note">想继续修改笔迹，请保留 .inknote 备份；PDF 适合阅读与分享。</p>`);modal.querySelectorAll('[data-export]').forEach(b=>b.onclick=()=>run(async()=>{const type=b.dataset.export;closeModal();if(type==='backup')return exportBackup(doc());await doExport();}));}
async function doExport(){finishText();await flush();const d=doc();const btn=$('[data-action="export"]');if(btn)btn.disabled=true;toast('正在生成 PDF…');try{const copy=structuredClone(d);for(const q of copy.pages)q.annotations=displayAnns(q,copy);await decodePictures(copy.pages.flatMap(q=>q.annotations));const bytes=await exportPdf(copy,()=>{},{pdf:S.pdf,prepareRich});if(await download(bytes,filename(d.title)+'-批注.pdf','application/pdf'))toast('PDF 已导出');}finally{if(btn?.isConnected)btn.disabled=false;}}
function toBase64(bytes){let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s);}
const BIG_BACKUP=48*1024*1024;
// v1: JSON with the original base64-encoded (older versions read it). v2 (originals over 48 MB): a stored ZIP
// holding inknote.json and source.bin, so 1 GB files never pass through a giant string.
async function backupBlob(d){
 finishText();await flush();const binary=await store.binary(d.id),copy=structuredClone(d);
 if(binary&&binary.byteLength>BIG_BACKUP)return writeZip([{name:'inknote.json',data:JSON.stringify({format:'inknote',version:2,document:copy,source:{entry:'source.bin',kind:d.kind,format:d.format||null,bytes:binary.byteLength}})},{name:'source.bin',data:new Uint8Array(binary)}]);
 const payload={format:'inknote',version:1,document:copy,pdf:d.kind==='pdf'&&binary?toBase64(new Uint8Array(binary)):null,source:d.kind==='ebook'&&binary?{format:d.format,base64:toBase64(new Uint8Array(binary))}:null};
 return new Blob([JSON.stringify(payload)],{type:'application/json'});
}
async function exportBackup(d){const blob=await backupBlob(d);if(await download(blob,filename(d.title)+'.inknote','application/json'))toast('可编辑备份已导出');}
async function readBackup(file){
 if(await isZip(file)){
  const z=await readZip(file),meta=z.get('inknote.json');if(!meta||meta.size>256*1024*1024)throw new Error('不是有效的 InkNote 备份文件。');
  const data=JSON.parse(new TextDecoder().decode(await readEntry(meta)));if(data?.version!==2)throw new Error('不是有效的 InkNote 备份文件。');
  const src=z.get('source.bin');return {data,source:src?()=>readEntry(src):null};
 }
 if(file.size>512*1024*1024)throw new Error('备份文件过大，无法读取。');
 const data=JSON.parse(await file.text());if(data?.version!==1)throw new Error('不是有效的 InkNote 备份文件。');
 const b64=typeof data.pdf==='string'?data.pdf:typeof data.source?.base64==='string'?data.source.base64:null;
 return {data,source:b64?async()=>Uint8Array.from(atob(b64),c=>c.charCodeAt(0)):null};
}
async function importFiles(files){
 if(importing){toast('正在导入，请稍候');return;}importing=true;let last;const paired=new Set(),list=[...files].sort((a,b)=>(/\.inknote$/i.test(b.name)?1:0)-(/\.inknote$/i.test(a.name)?1:0));
 try{finishText();await flush();for(const f of list){if(paired.has(f))continue;try{if(f.size>1024*1024*1024)throw new Error('文件超过 1 GB，请先拆分再导入。');if(f.name.toLowerCase().endsWith('.inknote')){const {data,source}=await readBackup(f),mate=!source&&typeof data?.sourceFile==='string'?list.find(x=>x.name===data.sourceFile):null;if(mate)paired.add(mate);last=await importBackup(null,{data,source:mate?async()=>new Uint8Array(await mate.arrayBuffer()):source});}else{const imp=P.importerFor(f.name)||(f.type==='application/pdf'?P.importerFor('file.pdf'):null);if(!imp)throw new Error(unsupportedFile(f.name));const r=await imp.import(f);if(typeof r==='string')last=r;}}catch(e){failure(new Error(`${f.name}：${e.message}`));}}if(last){await openDoc(last);toast('导入完成，可以开始批注了');}}finally{importing=false;$('#file-input').value='';}}
async function importPdf(file){
 toast('正在读取 '+file.name);const bytes=new Uint8Array(await file.arrayBuffer());const {pdf}=await readPdf(bytes,passwordPrompt);if(pdf.numPages>2000){await pdf.destroy();throw new Error('第一版最多支持 2000 页文档，请先拆分。');}
 const d={id:uid(),title:file.name.replace(/\.pdf$/i,''),kind:'pdf',color:'sand',folder:S.view.startsWith('folder:')?S.view.slice(7):'',createdAt:Date.now(),updatedAt:Date.now(),pages:[],lastPage:0};
 for(let i=0;i<pdf.numPages;i++){const p=await pdf.getPage(i+1),v=p.getViewport({scale:1});d.pages.push({id:uid(),sourceIndex:i,width:v.width,height:v.height,template:'blank',annotations:[],bookmark:false});}
 try{await store.putBinary(d.id,bytes);await store.save(d);}catch(e){await store.remove(d.id);await pdf.destroy();throw e;}S.docs.push(d);cachePdf(d.id,pdf);return d.id;
}
async function importBackup(file,opts={}){
 const sync=!!opts.keepId,{data,source}=opts.data?opts:await readBackup(file);if(data.format!=='inknote'||!data.document||!Array.isArray(data.document.pages))throw new Error('不是有效的 InkNote 备份文件。');
 const raw=data.document;if(raw.kind==='discussion'&&raw.pages.length!==1)throw new Error('帖子备份必须是一页一个帖子。');if(typeof raw.title!=='string'||raw.pages.length<1||raw.pages.length>2000)throw new Error('备份内容无效。');
 const numeric=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
 const color=v=>typeof v==='string'&&/^#[\da-f]{6}$/i.test(v);
 let count=0;
 const checkAnnotation=(a,p)=>{if(!a||typeof a!=='object')throw new Error('批注数据无效。');if(!['pen','marker','text','rect','rich'].includes(a.type)||!color(a.color))throw new Error('批注数据无效。');if(a.type==='rich'){if(typeof a.html!=='string'||a.html.length>400000||![a.x,a.y].every(n=>numeric(n,p.infinite?0:-100000,p.infinite?1e12:100000))||!numeric(a.w,20,5000)||!numeric(a.size,1,200))throw new Error('文本框数据无效。');const html=sanitizeHtml(a.html);return {id:uid(),type:'rich',flow:a.flow===true,color:a.color,x:a.x,y:a.y,w:a.w,h:numeric(a.h,0,1e6)?a.h:undefined,size:a.size,html,plain:richPlainText(html).slice(0,20000)};}if(a.type==='text'){if(typeof a.text!=='string'||a.text.length>10000||![a.x,a.y].every(n=>numeric(n,p.infinite?0:-100000,p.infinite?1e12:100000))||!numeric(a.size,1,200))throw new Error('文字批注无效。');return {id:uid(),type:'text',color:a.color,text:a.text,dateISO:typeof a.dateISO==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(a.dateISO)?a.dateISO:undefined,x:a.x,y:a.y,size:a.size,w:numeric(a.w,0,100000)?a.w:undefined,h:numeric(a.h,0,100000)?a.h:undefined};}
 if(!numeric(a.width,.1,100))throw new Error('笔迹宽度无效。');if(a.type==='rect'){if(![a.x,a.y].every(n=>numeric(n,p.infinite?0:-100000,p.infinite?1e12:100000))||![a.w,a.h].every(n=>numeric(n,p.infinite?-1e12:-100000,p.infinite?1e12:100000)))throw new Error('形状数据无效。');return {id:uid(),type:'rect',color:a.color,width:a.width,x:a.x,y:a.y,w:a.w,h:a.h,...restoreExtra(a)};}
 if(!Array.isArray(a.points)||!a.points.length||(count+=a.points.length)>2000000||!a.points.every(q=>[q.x,q.y].every(n=>numeric(n,p.infinite?0:-100000,p.infinite?1e12:100000))&&numeric(q.p,0,1)))throw new Error('笔迹数据无效或过大。');return {id:uid(),type:a.type,color:a.color,width:a.width,pressure:!!a.pressure,...restoreExtra(a),points:a.points.map(q=>({x:q.x,y:q.y,p:q.p,t:Number.isFinite(q.t)?q.t:0}))};};
 // Page extension data (e.g. the template × layer matrix) is checked by the plugin that owns it.
 const extOf=p=>{if(!p.ext||typeof p.ext!=='object'||Array.isArray(p.ext))return undefined;const out={};for(const [k,v] of Object.entries(p.ext)){if(!/^[\w-]{1,40}$/.test(k))continue;const h=P.canvasTypes().map(c=>c.page).find(x=>x&&x.key===k);if(h)out[k]=h.validate(v,{annotation:a=>checkAnnotation(a,p)});else{if(JSON.stringify(v).length>64*1024*1024)throw new Error('页面扩展数据过大。');out[k]=structuredClone(v);}}return Object.keys(out).length?out:undefined;};
 const pages=raw.pages.map(p=>{if(!numeric(p.width,1,p.infinite?1e12:20000)||!numeric(p.height,1,p.infinite?1e12:20000)||!Array.isArray(p.annotations)||p.annotations.length>50000)throw new Error('页面数据无效。');if(p.sourceIndex!==null&&(!Number.isInteger(p.sourceIndex)||p.sourceIndex<0))throw new Error('PDF 页面索引无效。');
 const annotations=p.annotations.map(a=>checkAnnotation(a,p));
 if(p.infinite&&p.sourceIndex!==null)throw new Error('无限画布不能引用 PDF 页面');
 return {...restoreStyle(p),id:uid(),infinite:!!p.infinite,reading:p.reading?validateReading(p.reading):undefined,timeCanvas:!!p.timeCanvas,nextFloorNumber:Number.isSafeInteger(p.nextFloorNumber)&&p.nextFloorNumber>0&&p.nextFloorNumber<1e9?p.nextFloorNumber:undefined,canvasCreatedAt:p.timeCanvas&&numeric(p.canvasCreatedAt,0,8e15)?p.canvasCreatedAt:Date.now(),comments:validateComments(p.comments,new Map(p.annotations.map((a,i)=>[a.id,annotations[i].id]))),sourceIndex:p.sourceIndex,width:p.width,height:p.height,template:['blank','ruled','grid','dot','guide'].includes(p.template)?p.template:'blank',guide:numeric(p.guide,0,2)?p.guide:0,title:typeof p.title==='string'?p.title.slice(0,120):undefined,spacing:SPACINGS.includes(p.spacing)?p.spacing:undefined,margin:p.margin===true||undefined,annotations,bookmark:!!p.bookmark,ext:extOf(p)};});
 if(sync&&typeof raw.folder==='string'&&raw.folder&&raw.folder.length<=420&&!S.folders.includes(raw.folder)){S.folders=expanded([...S.folders,raw.folder],[]);await store.setSetting('folders',S.folders);}
 const d={id:sync&&typeof raw.id==='string'&&/^[\w-]{8,64}$/.test(raw.id)?raw.id:uid(),title:raw.title.slice(0,160),kind:pages.some(p=>p.sourceIndex!==null)?'pdf':pages.some(p=>p.reading)?'ebook':raw.kind==='discussion'?'discussion':'notebook',format:typeof raw.format==='string'?raw.format.slice(0,16):undefined,canvasType:raw.kind==='discussion'?'discussion':raw.kind==='notebook'&&typeof raw.canvasType==='string'&&/^[a-z][\w-]{0,40}$/.test(raw.canvasType)&&raw.canvasType!=='discussion'?raw.canvasType:pages.some(p=>p.timeCanvas)?'time':'plain',color:['olive','sand','blue','pink'].includes(raw.color)?raw.color:'olive',folder:!sync?currentFolder():S.folders.includes(raw.folder)?raw.folder:'',favorite:!!raw.favorite,createdAt:(sync||raw.kind==='discussion')&&numeric(raw.createdAt,0,8e15)?raw.createdAt:Date.now(),updatedAt:sync&&numeric(raw.updatedAt,0,8e15)?raw.updatedAt:Date.now(),lastPage:0,pages};
 if(d.kind==='discussion')ensureDiscussionFloors(d.pages[0]);
 const reuse=sync&&opts.keepBinary&&S.docs.some(x=>x.id===d.id);
 let bytes,pdf;if(pages.some(p=>p.sourceIndex!==null)&&!reuse){bytes=await source?.();if(!bytes)throw new Error(typeof data.sourceFile==='string'?`这是「${data.sourceFile}」的批注文件，请把它和原文件一起选择导入，或放进笔记库文件夹。`:'备份缺少原始 PDF。');if(!sync){({pdf}=await readPdf(bytes,passwordPrompt));for(const p of pages){if(p.sourceIndex===null)continue;if(p.sourceIndex>=pdf.numPages){await pdf.destroy();throw new Error('备份页面与原始 PDF 不匹配。');}const v=(await pdf.getPage(p.sourceIndex+1)).getViewport({scale:1});if(Math.abs(v.width-p.width)>1||Math.abs(v.height-p.height)>1){await pdf.destroy();throw new Error('备份页面尺寸不匹配。');}}}}
 if(d.kind==='ebook'&&source&&!reuse)bytes=await source();
 if(sync){if(bytes)await store.putBinary(d.id,bytes);await store.save(d);const i=S.docs.findIndex(x=>x.id===d.id);if(i>=0)S.docs[i]=d;else S.docs.push(d);history.delete(d.id);searchCache.delete(d.id);await releasePdfs(S.active===d.id?d.id:S.active);return d.id;}
 try{if(bytes)await store.putBinary(d.id,bytes);await store.save(d);}catch(e){await store.remove(d.id);if(pdf)await pdf.destroy();throw e;}S.docs.push(d);if(pdf)cachePdf(d.id,pdf);return d.id;
}

function toggleFind(){S.findOpen=!S.findOpen;$('.pdf-find')?.remove();if(!S.findOpen)return;const f=document.createElement('div');f.className='pdf-find';f.setAttribute('role','search');f.innerHTML=`${icon('search')}<input id="pdf-find-input" placeholder="查找原文、文字与批注" aria-label="查找文档内容" value="${E(S.findQuery)}" autocomplete="off"><span id="find-count"></span><button class="icon-btn tiny" data-action="find-prev" title="上一个 (Shift Enter)" aria-label="上一个结果">${icon('left')}</button><button class="icon-btn tiny" data-action="find-next" title="下一个 (Enter)" aria-label="下一个结果">${icon('chevron')}</button><button class="icon-btn tiny" data-action="find" title="关闭 (Esc)" aria-label="关闭查找">${icon('close')}</button>`;$('.editor').append(f);const input=$('#pdf-find-input');input.focus();input.select();let timer,epoch=0;input.oninput=()=>{clearTimeout(timer);const token=++epoch;S.findQuery=input.value.trim();const q=S.findQuery,id=S.active;S.find=[];$('#find-count').textContent=q?'查找中…':'';timer=setTimeout(()=>run(async()=>{if(!q)return;const matches=await pdfTextMatches(doc(),q,passwordPrompt);if(token!==epoch||id!==S.active||!$('#find-count'))return;S.find=matches;S.findIndex=0;$('#find-count').textContent=matches.length?`1 / ${matches.length} 页`:'没有结果';if(matches.length)await goPage(matches[0]);}),300);};input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();run(()=>findNext(e.shiftKey?-1:1));}if(e.key==='Escape')toggleFind();};}
async function findNext(delta){if(!S.find.length)return;S.findIndex=(S.findIndex+delta+S.find.length)%S.find.length;$('#find-count').textContent=`${S.findIndex+1} / ${S.find.length} 页`;await goPage(S.find[S.findIndex]);}
function showHelp(){
 if(NATIVE)return nativeHelp();
 const keys=(...k)=>k.map(x=>`<kbd class="shortcut">${x}</kbd>`).join('');
 const rows=[['画笔 · 荧光笔 · 橡皮擦',keys('P','H','E')],['文字 · 矩形 · 套索',keys('T','R','L')],['拖动浏览 · 插入批注',keys('V','C')],['撤销 · 重做',keys('Ctrl Z','Ctrl Shift Z')],['保存',keys('Ctrl S')],['文档内查找 · 搜索笔记',keys('Ctrl F','Ctrl K')],['导出 PDF',keys('Ctrl Shift E')],['缩放页面',keys('Ctrl 滚轮')],['翻页',keys('PageUp','PageDown')],['复制 · 剪切 · 粘贴所选',keys('Ctrl C','Ctrl X','Ctrl V')],['复制一份 · 全选',keys('Ctrl D','Ctrl A')],['删除所选内容',keys('Delete')],['切换整笔 / 局部擦除',keys('E','再按 E')],['分屏打开另一本',keys('Ctrl \\')],['完成文字 · 发送回复',keys('Ctrl Enter')]];
 dialog('快捷键与帮助',`<div class="shortcut-list">${rows.map(([a,b])=>`<div class="menu-row"><span>${a}</span><span class="keys">${b}</span></div>`).join('')}</div><div class="help-grid"><div><strong>${icon('pen')}书写</strong><p>开启「仅用笔」后只有触控笔能书写，手指用于滚动。画笔会随笔压变化粗细。</p></div><div><strong>${icon('lasso')}套索</strong><p>框出内容后可拖动、复制、粘贴或删除；双击文字直接修改。</p></div><div><strong>${icon('title')}页面标题</strong><p>在页面顶部写标题，日期和时间显示在标题下方。第 1 页的标题会同步成笔记名称。</p></div><div><strong>${icon('split')}分屏</strong><p>点击顶栏的分屏按钮，在右侧打开另一本笔记，两边各自编辑、各自保存。</p></div><div><strong>${icon('eraser')}橡皮擦</strong><p>「整笔」碰到就删除整条笔迹；「局部」只擦掉经过的部分。</p></div><div><strong>${icon('comment')}批注与帖子</strong><p>批注固定在页面或笔迹上；帖子一页一帖，可多楼层、逐层回复。</p></div><div><strong>${icon('shield')}保存</strong><p>笔记自动保存在本机。左下角「笔记库文件夹」可以选一个文件夹（网盘同步文件夹、U 盘都行），全部笔记会以普通文件放在里面，和侧边栏一致；复制进去的 PDF、电子书会自动导入。</p></div></div>`);
}
async function settings(){const storage=await navigator.storage?.estimate?.().catch(()=>({}));const used=(storage?.usage||0)/1024/1024;dialog('偏好设置',`<button id="gx-manage" type="button"><strong>模板管理</strong><span>导入与导出　›</span></button><div class="settings-section"><label class="switch setting-switch"><input type="checkbox" id="setting-pen" role="switch" ${S.penOnly?'checked':''}><span class="switch-track" aria-hidden="true"></span><span class="switch-label"><strong>仅允许触控笔书写</strong><small>${NATIVE?'开启后手指只用来滚动和缩放；关闭时一指书写，两指滚动和缩放。第一次用触控笔时会自动开启。':'手指用于滚动和缩放；关闭时鼠标、触控笔和手指都可以书写。'}</small></span></label></div><div class="field-label">翻页方式</div>${scrollModeChoice(S.scrollMode)}<p class="field-hint">连续滚动：页面上下相连，像 PDF 阅读器一样一直滚下去。单页翻页：一次显示一页，滚到页面底部再滚动就翻到下一页。</p><div class="field-label">书写工具栏位置</div>${dockChoice(S.toolbarDock)}<p class="field-hint">也可以直接拖动工具栏左端的把手，放到页面的任意一边。</p><div class="field-label">本机笔记</div><div class="storage-meter" style="--amount:${Math.min(100,Math.max(1,(storage?.usage||0)/(storage?.quota||1)*100))}%"><span></span></div><p class="storage-text">${S.docs.length} 本笔记 · 已使用约 ${used.toFixed(1)} MB</p>${NATIVE?'<p class="help-note">笔记保存在这台设备的应用数据中。<strong>卸载墨页会同时删除这些笔记</strong>：换手机或卸载之前，请先在「导入导出」里一键导出全部笔记。</p>':'<p class="help-note">笔记保存在这台电脑的应用数据中，同时可以在「笔记库文件夹」里放一份普通文件。换电脑时，在新电脑上选同一个文件夹即可。</p>'}<div class="menu-choices"><button type="button" id="settings-plugins">${icon('plugin')}<span>插件<small>启用、停用、安装或卸载功能模块（画布、帖子、阅读…）</small></span></button><button type="button" id="settings-exchange">${icon('folder')}${NATIVE?'<span>导入导出<small>一键导出全部笔记（.zip），或导入 .inknote 备份和导出的压缩包</small></span>':'<span>笔记库文件夹<small>笔记以普通文件放在你选的文件夹里，和侧边栏一致；复制进去的文件自动导入</small></span>'}</button><button type="button" id="settings-converter">${icon('reading')}<span>选择 Calibre 转换组件<small>用于 MOBI、AZW3、RTF 等格式；需先在本机安装 Calibre</small></span></button><button type="button" id="settings-help">${icon('help')}<span>快捷键与使用帮助</span></button></div>${actions('保存设置')}`,{submit:async f=>{S.penOnly=$('#setting-pen').checked;await store.setSetting('penOnly',S.penOnly);setToolbarDock(f.get('dock'));setScrollMode(f.get('scrollMode'),{quiet:true});closeModal();if(S.active&&$('#pen-only')){$('#pen-only').checked=S.penOnly;updateTouch();}toast('设置已保存');}});$('#gx-manage').onclick=()=>run(()=>transfer(dialog,download));$('#settings-help').onclick=showHelp;$('#settings-plugins').onclick=()=>run(async()=>{closeModal();await pluginManager();});$('#settings-exchange').onclick=()=>run(async()=>{closeModal();await exchangeDialog();});$('#settings-converter').onclick=()=>run(async()=>{if(!window.desktop?.chooseConverter)throw new Error('请在独立桌面版中选择 Calibre 的 ebook-convert.exe');const r=await window.desktop.chooseConverter();if(r?.error)throw new Error(r.error);if(r?.selected)toast('Calibre 转换组件已设置');});}
async function newDiscussion(initial={}){
 let images=[],reading=false;
 dialog('新建帖子',`<label class="field-label" for="post-title">标题</label><input class="field-input" name="title" id="post-title" maxlength="160" required placeholder="这一页想记录什么？" autocomplete="off"><label class="field-label" for="post-body">主楼 · 1楼</label><textarea class="field-input" name="body" id="post-body" rows="6" maxlength="20000" placeholder="写下正文。发表后可以继续发 2 楼、3 楼，或逐层回复。" required></textarea><div class="compose-image-row"><label class="btn tonal small" for="post-image-files">${icon('image')}添加图片</label><input id="post-image-files" class="visually-hidden" type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple><span class="field-hint">最多 12 张，显示为正方形缩略图，点击看原图</span></div><div class="comment-images" id="post-images-preview"></div><p class="help-note">每个帖子单独占一页，创建日期和时间自动记录。</p>${actions('发表帖子')}`,{submit:async f=>{
  if(reading){toast('图片正在准备，请稍候');return;}const title=f.get('title').trim(),body=f.get('body').trim();if(!title||!body)return;
  const d=createDiscussion(title,S.view.startsWith('folder:')?S.view.slice(7):'',Date.now(),body,images);if(initial.draft)d.pages[0].commentOrder=initial.order;await flush();await store.save(d);S.docs.push(d);closeModal();await openDoc(d.id);toast('帖子已发表，日期和时间已自动记录');
 }});
 if(initial.draft){$('#post-title').value=initial.title;$('#post-body').value=initial.starter;}
 markdownTools($('#post-body'));
 $('#post-image-files').onchange=e=>run(async()=>{const files=[...e.target.files];if(images.length+files.length>12)throw new Error('每个主楼最多 12 张图片');reading=true;try{for(const file of files){const image=await readCommentImage(file);if(images.reduce((n,p)=>n+p.src.length,0)+image.src.length>64*1024*1024)throw new Error('图片合计超过 48 MB');images.push(image);}paint();}finally{reading=false;e.target.value='';}});
 function paint(){const target=$('#post-images-preview');if(!target)return;target.innerHTML=images.map((image,i)=>`<div class="draft-image"><img class="comment-image-thumb" src="${image.thumbnail||image.src}" alt="${E(image.name)}"><button class="draft-image-remove" type="button" data-remove-post-image="${i}" aria-label="移除图片" title="移除">×</button></div>`).join('');target.querySelectorAll('[data-remove-post-image]').forEach(b=>b.onclick=()=>{images.splice(+b.dataset.removePostImage,1);paint();});}
}
function renderDiscussion(){
 extUnmount();const d=doc();S.commentsOpen=true;queueMicrotask(placeToolbar);
 view.innerHTML=`<main class="editor discussion-app">${titlebar(['discussion-home','返回文档'],`<button class="icon-btn" data-action="undo" title="撤销 (Ctrl Z)" aria-label="撤销">${icon('undo')}</button><button class="icon-btn" data-action="redo" title="重做 (Ctrl Shift Z)" aria-label="重做">${icon('redo')}</button><button class="icon-btn" data-action="discussion-backup" title="导出 .inknote 备份 (Ctrl Shift E)" aria-label="导出备份">${icon('download')}</button><button class="btn primary" data-action="new-discussion">${icon('plus')}<span class="btn-label">新建帖子</span></button>`)}
 <div class="discussion-scroll" id="discussion-scroll"><div class="discussion-column">
  <div class="discussion-intro"><div class="post-kicker"><span class="kicker-icon">${icon('post')}</span><span>帖子</span><span aria-hidden="true">·</span><time datetime="${new Date(d.createdAt).toISOString()}">创建于 ${E(formatTimestamp(d.createdAt))}</time>${d.folder?`<span aria-hidden="true">·</span><span>${E(d.folder)}</span>`:''}</div>
   <h1 data-action="rename" tabindex="0" role="button" title="点击重命名">${E(d.title)}</h1>
   <div class="post-toolbar"><span class="post-stats" id="discussion-total"></span><span class="spacer"></span><label class="search-bar compact">${icon('search')}<input type="search" id="discussion-search" placeholder="搜索本帖正文、回复和图片名" aria-label="搜索帖子回复" autocomplete="off"></label></div>
  </div>
  <section class="comments-panel" id="comments-panel" aria-label="楼层与回复"></section>
 </div></div></main>`;
 refreshTitle();bindTabRename();renderComments();refreshHistory();refreshDiscussionStats();status();$('#discussion-search').oninput=e=>{S.discussionQuery=e.target.value;renderComments();};
}
function refreshDiscussionStats(){const el=$('#discussion-total');if(!el||doc()?.kind!=='discussion')return;const stats=discussionStats(doc());el.textContent=`${stats.threads} 个楼层 · ${stats.replies} 条回复 · ${stats.images} 张图片`;}
// Scroll a just-posted reply into view above the sticky composer, which would otherwise cover its last lines.
function revealComment(el){if(!el)return;el.scrollIntoView({block:'nearest'});const c=document.querySelector('.comment-compose');if(!c)return;const over=el.getBoundingClientRect().bottom-c.getBoundingClientRect().top+12;if(over<=0)return;let p=el.parentElement;while(p&&!(p.scrollHeight>p.clientHeight&&/auto|scroll/.test(getComputedStyle(p).overflowY)))p=p.parentElement;p?.scrollBy(0,over);}
function newDiscussionThread(){if(doc()?.kind==='discussion'){if(S.commentImagesBusy){toast('图片正在准备，请稍候');return;}const previous=S.commentDraft;S.commentDraft=discussionDraft(page());if(previous?.pageId===page().id){S.commentDraft.text=$('#comment-composer')?.value??previous.text??'';S.commentDraft.images=previous.images||[];}S.commentFocus=true;renderComments();$('#comment-composer')?.scrollIntoView({block:'center',behavior:'smooth'});return;}const v=page().infinite?S.viewport:null;startThreadAt({x:(v?.x||0)+46,y:(v?.y||0)+110});}
function makeCanvasPage(template,infinite=true,kind='plain',{spacing='standard',margin,title=''}={}){
 const p=infinite?newInfinitePage(template):newPage(template);p.comments=[];p.title=title;p.spacing=SPACINGS.includes(spacing)?spacing:'standard';p.margin=margin===undefined?template==='ruled'||template==='grid':!!margin;
 const ct=P.canvasType(kind);if(ct){try{ct.initPage?.(p);ct.page?.init(p);}catch(e){console.error('canvas type',e);}}else if(kind==='time'){p.timeCanvas=true;p.canvasCreatedAt=Date.now();}return p;
}
function drawCommentPins(ctx,p){
 ctx.save();const all=roots(p);all.forEach((root,i)=>{
  const a=commentPosition(p,root);if(p.infinite&&S.viewport&&!inside(a,{x:S.viewport.x,y:S.viewport.y,w:S.viewport.w,h:S.viewport.h},20/S.zoom))return;
  const active=S.activeThread===root.id,r=(active?12.5:11)/S.zoom;
  ctx.fillStyle='rgba(60,64,67,.22)';ctx.beginPath();ctx.arc(a.x,a.y+1.2/S.zoom,r+.6/S.zoom,0,Math.PI*2);ctx.fill();
  ctx.fillStyle=active?S.accent.tertiary:S.accent.primary;ctx.strokeStyle='#ffffff';ctx.lineWidth=2/S.zoom;ctx.beginPath();ctx.arc(a.x,a.y,r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle='#ffffff';ctx.font=`600 ${10.5/S.zoom}px "Segoe UI","Microsoft YaHei",sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(i+1),a.x,a.y+.4/S.zoom);
 });ctx.restore();
}
function toggleComments(){if(doc().kind==='discussion'){newDiscussionThread();return;}S.commentsOpen=!S.commentsOpen;S.panelPref=S.commentsOpen;renderComments();}
function startThreadAt(position,annotationIds=[]){
 S.commentDraft={pageId:page().id,anchor:{...position},annotationIds,parentId:null,text:'',images:[]};S.commentsOpen=true;S.commentFocus=true;renderComments();
}
function beginReply(id){const parent=(page().comments||[]).find(n=>n.id===id);if(!parent)return;S.commentDraft=doc().kind==='discussion'?discussionDraft(page(),id):{pageId:page().id,parentId:id,text:'',images:[]};S.activeThread=parent.threadId;S.commentsOpen=true;S.commentFocus=true;renderComments();drawInk();}
// Posts are stored as Markdown: a small format row above each post editor, and pasted formatted content
// (web pages, AI answers, Word) arrives as Markdown with its headings, lists, bold, links and formulas.
function markdownTools(area){
 if(!area||area.previousElementSibling?.classList.contains('md-tools'))return;
 const bar=document.createElement('div');bar.className='md-tools';bar.setAttribute('role','toolbar');bar.setAttribute('aria-label','格式');
 const items=[['bold','<b>B</b>','加粗'],['italic','<i>I</i>','斜体'],['heading','H','标题'],['ul','•','列表'],['ol','1.','编号'],['quote','❝','引用'],['code','&lt;/&gt;','代码'],['math','∑','公式（LaTeX）'],['link','链接','链接']];
 bar.innerHTML=items.map(([k,l,tt])=>`<button type="button" data-md="${k}" title="${tt}" aria-label="${tt}">${l}</button>`).join('')+'<span class="md-hint">支持 Markdown 和 $公式$</span>';
 area.before(bar);bar.onpointerdown=e=>e.preventDefault();
 bar.onclick=e=>{const k=e.target.closest('[data-md]')?.dataset.md;if(!k)return;const s=area.selectionStart,en=area.selectionEnd,v=area.value,sel=v.slice(s,en);
  const lineStart=v.lastIndexOf('\n',s-1)+1;let text,cs,ce;
  const wrap=(l,r,ph)=>{const body=sel||ph;text=v.slice(0,s)+l+body+r+v.slice(en);cs=s+l.length;ce=cs+body.length;};
  const prefix=p=>{const block=v.slice(lineStart,en)||'';const lines=(block||'').split('\n').map((x,i)=>(typeof p==='function'?p(i):p)+x);text=v.slice(0,lineStart)+lines.join('\n')+v.slice(en);cs=ce=lineStart+lines.join('\n').length;};
  if(k==='bold')wrap('**','**','粗体');else if(k==='italic')wrap('*','*','斜体');else if(k==='code')sel.includes('\n')?wrap('```\n','\n```','代码'):wrap('`','`','代码');
  else if(k==='math')sel.includes('\n')?wrap('$$\n','\n$$','x^2'):wrap('$','$','x^2');else if(k==='link')wrap('[',`](https://)`,'链接文字');
  else if(k==='heading')prefix('## ');else if(k==='ul')prefix('- ');else if(k==='ol')prefix(i=>`${i+1}. `);else if(k==='quote')prefix('> ');
  area.value=text;area.focus();area.setSelectionRange(cs,ce);area.dispatchEvent(new Event('input',{bubbles:true}));};
 area.addEventListener('paste',e=>{const html=e.clipboardData.getData('text/html');if(!html||!html.trim())return;const md=htmlToMarkdown(html);if(!md)return;e.preventDefault();const s=area.selectionStart,en=area.selectionEnd;area.setRangeText(md,s,en,'end');area.dispatchEvent(new Event('input',{bubbles:true}));});
}
function renderComments(){
 const panel=$('#comments-panel');if(!panel||!page())return;const forum=doc().kind==='discussion';
 if(S.commentDraft?.pageId!==page().id)S.commentDraft=null;
 if(forum&&!S.commentDraft)S.commentDraft=discussionDraft(page());if(forum)S.commentsOpen=true;
 const layout=forum?discussionLayout(page()):null;
 const all=forum?sortThreads(page(),matchingThreads(page(),S.discussionQuery)):roots(page()),count=$('#comment-count');if(count){count.textContent=all.length;count.classList.toggle('has',all.length>0);}
 panel.hidden=!S.commentsOpen;$('.comment-pane-toggle')?.classList.toggle('on',!!S.commentsOpen);if(!S.commentsOpen)return;
 const draft=S.commentDraft,parent=draft?.parentId?(page().comments||[]).find(n=>n.id===draft.parentId):null,parentInfo=parent&&layout?.get(parent.id);
 const composeLabel=forum?(parentInfo?`回复 ${parentInfo.label}`:`发布 ${page().nextFloorNumber}楼`):(parent?'回复批注':'新的页面批注');
 const composeDetail=forum?(parentInfo?`发布到第 ${parentInfo.depth+2} 层`:'独立的新楼层'):'';
 const submitLabel=forum?(parent?'发布回复':`发布 ${page().nextFloorNumber}楼`):(parent?'回复':'保存批注');
 const total=forum?roots(page()).length:all.length;
 panel.innerHTML=`<div class="comments-head"><strong>${forum?'楼层与回复':icon('comment')+'页面批注'}</strong><span class="count-badge">${forum&&S.discussionQuery?`${all.length} / ${total}`:all.length}</span><span class="spacer"></span>${forum?`<button class="btn tonal" data-action="new-discussion-thread" title="在本帖发布一个独立的新楼层">${icon('plus')}发新楼层</button>`:`<button class="icon-btn" data-action="comments" aria-label="收起批注面板" title="收起">${icon('close')}</button>`}</div><div class="comments-scroll">${!all.length?`<div class="comments-empty">${icon(forum&&S.discussionQuery?'search':'comment')}<p>${forum?(S.discussionQuery?'没有找到相关楼层或回复。':'还没有楼层。<br>在下面发布 1 楼，文字或图片都可以。'):'在页面上固定一个想法。<br>选择批注工具 <kbd class="shortcut">C</kbd> 后点击页面，<br>或先用套索框选笔迹再添加。'}</p></div>`:''}${all.map((root,i)=>{
  const nodes=commentTree(page(),root.id),folded=S.collapsedThreads.has(root.id);
  const visible=nodes.filter(({depth})=>!folded||depth===0),renderItem=({node,depth})=>{
   const info=layout?.get(node.id),indent=forum?0:Math.min(depth,5)*14;
   const where=info?(depth?`<span class="comment-location">${E(info.label)}</span><span class="comment-depth">第${depth+1}层</span><button class="comment-parent" data-action="comment-focus" data-id="${node.parentId}" title="跳到 ${E(info.parentLabel)}">${icon('reply')}${E(info.parentLabel)}</button>`:`<span class="comment-location floor">${E(info.label)}</span>`):'';
   const edited=node.updatedAt&&node.updatedAt-node.createdAt>1000?`<span class="comment-edited" title="编辑于 ${E(formatTimestamp(node.updatedAt))}">已编辑</span>`:'';
   return `<article class="comment-item ${depth?'comment-reply':'comment-root'}" id="comment-${node.id}" ${indent?`style="margin-left:${indent}px"`:''}><span class="comment-avatar" aria-hidden="true">我</span><div class="comment-content"><div class="comment-meta"><span class="comment-author">我</span>${where}<time datetime="${new Date(node.createdAt).toISOString()}">${E(formatTimestamp(node.createdAt))}</time>${edited}</div>${node.body?`<div class="comment-body rich">${postHtml(node.body)}</div>`:''}${commentImages(node)}<div class="comment-actions"><button data-action="comment-reply" data-id="${node.id}">${icon('reply')}回复</button><button data-action="comment-edit" data-id="${node.id}">编辑</button><button data-action="comment-delete" data-id="${node.id}">删除</button></div></div></article>`;
  };
  return `<section class="comment-thread ${S.activeThread===root.id?'active':''}" id="thread-${root.id}">${forum?'':`<div class="thread-bar"><button class="thread-number" data-action="comment-locate" data-id="${root.id}" title="在页面上定位">${i+1}</button><span>页面批注</span><span class="spacer"></span><button class="link-btn" data-action="comment-locate" data-id="${root.id}">定位</button></div>`}${forum?renderCommentTree(visible,renderItem):visible.map(renderItem).join('')}${nodes.length>1?`<button class="thread-collapse ${folded?'folded':''}" data-action="comment-collapse" data-id="${root.id}" aria-expanded="${!folded}">${icon('down')}${folded?'展开':'收起'} ${nodes.length-1} 条回复</button>`:''}</section>`;
 }).join('')}</div><div class="comment-compose ${parent?'is-reply':''}">${draft?`<div class="compose-label"><span class="compose-target">${icon(parent?'reply':forum?'plus':'comment')}${E(composeLabel)}</span>${composeDetail?`<span class="compose-detail">${E(composeDetail)}</span>`:''}<span class="spacer"></span>${forum&&parent?`<button class="link-btn compose-new-floor" data-action="new-discussion-thread">改发新楼层</button>`:''}<button class="icon-btn tiny" data-action="comment-cancel" title="${forum&&!parent?'清空':'取消'}" aria-label="取消输入">${icon('close')}</button></div><textarea id="comment-composer" maxlength="20000" rows="3" placeholder="${forum?(parent?`回复 ${E(parentInfo?.label||'')}…`:'在本帖发布一个新楼层…'):'写下你的批注…'}" aria-label="${forum?'回复内容':'批注内容'}">${E(draft.text||'')}</textarea>${draftImages(draft)}<div class="compose-footer"><button class="icon-btn" data-action="comment-image-add" ${S.commentImagesBusy?'disabled':''} title="添加图片（显示为正方形缩略图）" aria-label="添加图片">${S.commentImagesBusy?'<i class="loading-inline"></i>':icon('image')}</button><span class="compose-hint">Ctrl Enter 发送 · 自动记录时间</span><button class="btn primary send-btn" data-action="comment-submit">${icon('send')}${E(submitLabel)}</button></div>`:`<button class="btn tonal block" data-action="tool" data-value="comment">${icon('plus')}在页面上插入批注</button><p>批注和回复保存在本机，随备份一起导出。</p>`}</div>`;
 renderMath(panel);const composer=$('#comment-composer');if(composer){markdownTools(composer);composer.oninput=()=>{if(S.commentDraft)S.commentDraft.text=composer.value;};composer.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();run(submitComment);}};if(S.commentFocus){S.commentFocus=false;composer.focus();}}
}
function focusDiscussionComment(id){
 if(doc()?.kind!=='discussion')return;const node=(page().comments||[]).find(n=>n.id===id);if(!node)return;
 S.activeThread=node.threadId;S.collapsedThreads.delete(node.threadId);S.discussionQuery='';const input=$('#discussion-search');if(input)input.value='';
 renderComments();document.querySelector('#comment-'+id)?.scrollIntoView({block:'center',behavior:'smooth'});
}
async function submitComment(){
 const draft=S.commentDraft;if(!draft||draft.pageId!==page().id)return;if(S.commentImagesBusy){toast('图片正在准备，请稍候');return;}const value=$('#comment-composer')?.value||draft.text,before=pageSnapshot();let node;
 if(doc().kind==='discussion'){node=publishDiscussionDraft(page(),draft,value);S.discussionQuery='';const input=$('#discussion-search');if(input)input.value='';}else if(draft.parentId)node=replyTo(page(),draft.parentId,value,Date.now(),draft.images||[]);else node=addThread(page(),draft.anchor,value,draft.annotationIds,Date.now(),draft.images||[]);
 S.commentDraft=null;S.activeThread=node.threadId;S.collapsedThreads.delete(node.threadId);remember(before);renderComments();if(doc().kind==='discussion'){refreshDiscussionStats();}if(page().infinite)paintInfinite(false);else drawInk();revealComment(document.querySelector('#comment-'+node.id));
}
function collapseThread(id){if(S.collapsedThreads.has(id))S.collapsedThreads.delete(id);else S.collapsedThreads.add(id);renderComments();}
async function locateComment(id){
 const root=roots(page()).find(n=>n.id===id);if(!root)return;S.activeThread=id;if(doc().kind==='discussion'){renderComments();document.querySelector('#thread-'+id)?.scrollIntoView({block:'nearest'});return;}const p=commentPosition(page(),root),w=$('#workspace');w.scrollTo({left:Math.max(0,p.x*S.zoom-w.clientWidth/2),top:Math.max(0,p.y*S.zoom-w.clientHeight/2),behavior:'smooth'});renderComments();drawInk();
}
function editCommentDialog(id){const node=(page().comments||[]).find(n=>n.id===id);if(!node)return;dialog(doc().kind==='discussion'?'编辑内容':'编辑批注',`<label class="field-label" for="comment-edit-body">内容</label><textarea class="field-input" id="comment-edit-body" name="body" rows="8" maxlength="20000" required>${E(node.body)}</textarea>${actions('保存')}`,{submit:async f=>{const before=pageSnapshot();editComment(page(),id,f.get('body'));closeModal();remember(before);drawInk();}});markdownTools($('#comment-edit-body'));}
function deleteCommentDialog(id){const node=(page().comments||[]).find(n=>n.id===id);if(!node)return;dialog(doc().kind==='discussion'?'删除这一条及其回复？':'删除这条批注？',`<p class="help-note">${doc().kind==='discussion'?'这一条和它下面的所有回复会一起移除，其他楼层的编号不会改变。':'这条批注和它下面的回复会一起移除。'}可以用 Ctrl Z 撤销。</p>${actions('删除',true)}`,{submit:async()=>{const before=pageSnapshot();removeComment(page(),id);S.commentDraft=null;closeModal();remember(before);drawInk();}});}
function paintInfinite(allowGrowth=false){
 const p=page(),workspace=$('#workspace'),wrapper=$('#page-wrapper');if(!p?.infinite||!workspace||!wrapper)return;
 const zoom=S.zoom,ratio=Math.min(devicePixelRatio||1,2),pad=getComputedStyle(workspace),left=parseFloat(pad.paddingLeft)||35,top=parseFloat(pad.paddingTop)||30;
 if(allowGrowth && p.portable==='infinite' && (!gesture||gesture.mode==='pan') && !S.editingText){
   const dx=workspace.scrollLeft<100?2048:0,dy=workspace.scrollTop<100?2048:0;
   if(dx||dy){
     extendPlane(p,dx,dy);
     wrapper.style.width=p.width*zoom+'px';wrapper.style.height=p.height*zoom+'px';
     workspace.scrollLeft+=dx*zoom;workspace.scrollTop+=dy*zoom;
     if(gesture?.mode==='pan'){gesture.scroll.x+=dx*zoom;gesture.scroll.y+=dy*zoom;}
     save(false);
   }
 }
 const x=Math.max(0,(workspace.scrollLeft-left)/zoom-8),y=Math.max(0,(workspace.scrollTop-top)/zoom-8);
 if(allowGrowth&&growExtent(p,x+workspace.clientWidth/zoom,y+workspace.clientHeight/zoom))save(false);
 wrapper.style.width=p.width*zoom+'px';wrapper.style.height=p.height*zoom+'px';
 const w=Math.max(1,Math.min(p.width-x,workspace.clientWidth/zoom+16)),h=Math.max(1,Math.min(p.height-y,workspace.clientHeight/zoom+16));
 S.viewport={x,y,w,h,width:w,height:h,scale:zoom*ratio};
 for(const c of [$('#pdf-canvas'),$('#ink-canvas')]){c.width=Math.ceil(w*zoom*ratio);c.height=Math.ceil(h*zoom*ratio);c.style.width=w*zoom+'px';c.style.height=h*zoom+'px';c.style.left=x*zoom+'px';c.style.top=y*zoom+'px';}
 const ctx=$('#pdf-canvas').getContext('2d');ctx.save();ctx.scale(zoom*ratio,zoom*ratio);ctx.translate(-x,-y);drawInfinitePaper(ctx,p,S.viewport);ctx.restore();drawInk();
}
async function insertDate(){
 finishText();const now=new Date(),fmt=o=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',...o}).format(now),today=fmt({year:'numeric',month:'2-digit',day:'2-digit'}),time=fmt({hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 dialog('插入日期和时间',`<div class="field-row"><div><label class="field-label" for="date-value">日期</label><input class="field-input" type="date" id="date-value" name="date" value="${today}" required></div><div><label class="field-label" for="time-value">时间</label><input class="field-input" type="time" id="time-value" name="time" value="${time}"></div></div><div class="settings-section"><label class="switch setting-switch"><input type="checkbox" name="withTime" role="switch"><span class="switch-track" aria-hidden="true"></span><span class="switch-label"><strong>同时插入时间</strong><small>例如「2026年11月7日 15:06」。时间按北京时间。</small></span></label></div><p class="help-note">会作为文字插入到当前视野左上方，可用套索移动，点击可修改。</p>${actions('插入')}`,{submit:async f=>{
  const iso=f.get('date'),withTime=f.get('withTime')==='on'&&/^\d{2}:\d{2}$/.test(f.get('time')||''),label=dateLabel(iso)+(withTime?' '+f.get('time'):''),before=pageSnapshot(),v=page().infinite?S.viewport:null,g=pageHeader(page());
  const y=Math.max((v?.y||0)+36,g.bottom+12);page().annotations.push({id:uid(),type:'text',text:label,dateISO:iso,x:(v?.x||0)+45,y,size:16,w:label.length*12,h:24,color:S.color});remember(before);closeModal();redrawPage();toast(withTime?'日期和时间已插入':'日期已插入，可用套索移动');
 }});
}
async function importEbook(file){
 const format=file.name.split('.').at(-1).toLowerCase(),original=new Uint8Array(await file.arrayBuffer());let bytes=original,parseFormat=format;
 toast('正在读取电子书 '+file.name);
 if(CONVERT_BOOK_FORMATS.includes(format)){
  if(!window.desktop?.convertEbook)throw new Error('此格式需要独立桌面版和 Calibre 转换组件。EPUB、TXT、FB2、CBZ 可以直接导入。');
  toast('正在使用本机 Calibre 转换…');const converted=await window.desktop.convertEbook({name:file.name,bytes});if(!converted?.ok)throw new Error(converted?.error||'电子书转换未完成');bytes=new Uint8Array(converted.bytes);parseFormat='epub';
 }
 const book=await parseBook(bytes,file.name,parseFormat),pages=await paginateBook(book);
 const d={id:uid(),title:book.title,author:book.author,kind:'ebook',format:format.toUpperCase(),color:'blue',folder:S.view.startsWith('folder:')?S.view.slice(7):'',createdAt:Date.now(),updatedAt:Date.now(),lastPage:0,pages};
 try{await store.putBinary(d.id,original);await store.save(d);}catch(e){await store.remove(d.id);throw e;}S.docs.push(d);return d.id;
}
function commentImages(node){return !node.images?.length?'':`<div class="comment-images">${node.images.map((image,i)=>`<button class="comment-image-thumb" data-action="comment-image-open" data-comment-id="${node.id}" data-index="${i}" title="点击查看原图：${E(image.name)}"><img loading="lazy" src="${image.thumbnail||image.src}" alt="${E(image.name)}"></button>`).join('')}</div>`;}
function draftImages(draft){return !draft.images?.length?'':`<div class="comment-images draft-images">${draft.images.map((image,i)=>`<div class="draft-image"><button class="comment-image-thumb" data-action="comment-draft-image-open" data-index="${i}" title="查看原图"><img src="${image.thumbnail||image.src}" alt="${E(image.name)}"></button><button class="draft-image-remove" data-action="comment-draft-image-remove" data-index="${i}" title="移除图片">×</button></div>`).join('')}</div>`;}
async function addCommentImages(files){
 const draft=S.commentDraft;if(!draft)return;if((draft.images?.length||0)+files.length>12)throw new Error('每条批注最多 12 张图片');S.commentImagesBusy=true;renderComments();
 try{for(const file of files){const image=await readCommentImage(file);if(S.commentDraft!==draft)return;draft.images??=[];const total=draft.images.reduce((n,p)=>n+p.src.length,0)+image.src.length;if(total>64*1024*1024)throw new Error('这条批注的图片合计超过 48 MB，请分条插入');draft.images.push(image);}}
 finally{S.commentImagesBusy=false;$('#comment-image-input').value='';renderComments();}
}
function previewImage(image){if(!image)return;dialog(image.name||'图片',`<img class="lightbox-image" src="${image.src}" alt="${E(image.name||'图片')}"><p class="lightbox-caption">原图 ${image.width} × ${image.height} · 按窗口比例显示 · Esc 关闭</p>`);modal.classList.add('image-lightbox');}
function openCommentImage(id,index){const node=(page().comments||[]).find(n=>n.id===id);previewImage(node?.images?.[index]);}
function openDraftImage(index){previewImage(S.commentDraft?.images?.[index]);}
// ---------- Split view (like Chrome's split tabs) ----------
function applySplitRatio(){if(S.split)view.style.flex=`0 0 ${Math.round(S.splitRatio*1000)/10}%`;}
function refreshSplitButton(){document.querySelectorAll('.split-toggle').forEach(b=>{b.classList.toggle('on',!!S.split);b.setAttribute('aria-pressed',!!S.split);b.title=S.split?'关闭分屏':'分屏：在右侧打开另一本笔记 (Ctrl \\)';});}
async function reloadDoc(id){
 const fresh=await store.get(id);history.delete(id);searchCache.delete(id);
 const i=S.docs.findIndex(d=>d.id===id);if(fresh){if(i>=0)S.docs[i]=fresh;else S.docs.push(fresh);}else if(i>=0)S.docs.splice(i,1);
 if(S.active)refreshTitle();
}
function bindDivider(divider){
 const setRatio=r=>{S.splitRatio=clamp(r,.25,.75);applySplitRatio();};
 divider.onpointerdown=e=>{e.preventDefault();divider.setPointerCapture(e.pointerId);document.body.classList.add('split-dragging');const rect=app.getBoundingClientRect();
  divider.onpointermove=m=>setRatio((m.clientX-rect.left)/rect.width);
  divider.onpointerup=divider.onpointercancel=()=>{divider.onpointermove=null;alignGlobalBar();document.body.classList.remove('split-dragging');run(()=>store.setSetting('splitRatio',S.splitRatio));if(page()?.infinite)paintInfinite(false);};};
 divider.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();setRatio(S.splitRatio+(e.key==='ArrowLeft'?-.05:.05));run(()=>store.setSetting('splitRatio',S.splitRatio));}};
 divider.ondblclick=()=>{setRatio(.5);run(()=>store.setSetting('splitRatio',.5));};
}
async function openSplit(id){
 if(EMBED)return;const d=S.docs.find(x=>x.id===id);if(!d)return;
 if(id===S.active){toast('左右两侧不能打开同一本笔记',true);return;}
 if(S.split){if(S.split.id===id)return;await closeSplit();}
 finishText();await flush();
 const divider=document.createElement('div');divider.className='split-divider';divider.tabIndex=0;divider.setAttribute('role','separator');divider.setAttribute('aria-orientation','vertical');divider.setAttribute('aria-label','分隔条：拖动或用方向键调整宽度，双击恢复一半');divider.title='拖动调整宽度，双击恢复一半';
 const pane=document.createElement('section');pane.className='split-pane';pane.setAttribute('aria-label','右侧分屏：'+d.title);
 const frame=document.createElement('iframe');frame.title='右侧分屏：'+d.title;frame.src='index.html?pane=split&doc='+encodeURIComponent(id);pane.append(frame);
 app.append(divider,pane);S.split={id,pane,divider,frame};document.body.classList.add('split-open');applySplitRatio();bindDivider(divider);refreshTitle();refreshSplitButton();
 placeToolbar();requestAnimationFrame(()=>{if(page()?.infinite)paintInfinite(false);else run(fitIfOverflow);});
}
async function closeSplit({reload=true}={}){
 const s=S.split;if(!s)return;
 try{await Promise.race([s.frame.contentWindow?.__inknoteEmbed?.flush(),new Promise(r=>setTimeout(r,5000))]);}catch{}
 s.pane.remove();s.divider.remove();S.split=null;document.body.classList.remove('split-open');view.style.flex='';placeToolbar();
 if(reload)await reloadDoc(s.id);refreshTitle();refreshSplitButton();
 if(page()?.infinite)requestAnimationFrame(()=>paintInfinite(false));
}
async function swapSplit(){const s=S.split;if(!s||!S.active)return;const left=S.active,right=s.id;await closeSplit();await openDoc(right);await openSplit(left);toast('已交换左右两侧');}
function splitChooser(){
 if(S.split){run(closeSplit);return;}
 const others=S.docs.filter(d=>d.id!==S.active),tabs=S.tabs.filter(id=>id!==S.active).map(id=>others.find(d=>d.id===id)).filter(Boolean);
 const rest=others.filter(d=>!S.tabs.includes(d.id)).sort((a,b)=>(b.lastOpened||b.updatedAt)-(a.lastOpened||a.updatedAt)).slice(0,40);
 const item=d=>`<button type="button" data-split="${d.id}">${typeIcon(d,'menu-type')}<span>${E(d.title)}<small>${E(typeInfo(d).label)} · ${relative(d.updatedAt)}${d.folder?' · '+E(d.folder):''}</small></span></button>`;
 dialog('在右侧分屏打开',`${tabs.length?`<div class="field-label">已打开的标签</div><div class="menu-choices">${tabs.map(item).join('')}</div>`:''}<div class="field-label">${tabs.length?'其他笔记':'选择一本笔记'}</div><div class="menu-choices">${rest.map(item).join('')||'<p class="help-note">没有其他笔记。先新建或导入一本，再来分屏。</p>'}</div>`,{subtitle:'左右两侧各自编辑、各自保存。同一本笔记不能同时在两侧打开。拖动中间的分隔条可以调整宽度。'});
 modal.querySelectorAll('[data-split]').forEach(b=>b.onclick=()=>run(async()=>{closeModal();await openSplit(b.dataset.split);}));
}

// ---------- OneNote-style page title ----------
const DEFAULT_TITLES=['未命名笔记'];
function titleEditable(p){return !!p&&p.sourceIndex===null&&!p.reading&&p.template!=='guide'&&doc()?.kind==='notebook';}
function updateThumbTitle(i,text){const label=document.querySelector(`.page-thumb[data-index="${i}"] .thumb-title`);if(label)label.textContent=text;}
// Page 1's title and the notebook name stay linked while they match (or while the notebook is still untitled).
function setPageTitle(i,value){
 const d=doc(),p=d.pages[i];if(!p)return false;value=String(value||'').trim().slice(0,120);const old=p.title||'';
 if(value===old&&p.title!==undefined)return false;if(p.title===undefined&&!value)return false;
 p.title=value;if(i===0&&value&&(d.title===old||DEFAULT_TITLES.includes(d.title))){d.title=value;searchCache.delete(d.id);refreshTitle();}
 updateThumbTitle(i,value);return true;
}
async function renamePage(i=S.page){
 const p=doc()?.pages[i];if(!p)return;const value=await ask('重命名页面','页面标题',p.title||'',{ok:'保存'});if(value===null)return;
 const before=pageSnapshot();if(setPageTitle(i,value)){remember(before);if(i===S.page)await showPage({resetScroll:false});updateThumb(i);}
}
function placeTitleInput(){
 const p=page(),wrapper=$('#page-wrapper');if(!wrapper)return;let input=$('#page-title');
 if(!titleEditable(p)||!p.infinite||p.portable==='infinite'){input?.remove();return;}
 if(!input){input=document.createElement('input');input.id='page-title';input.className='page-title-input';input.maxLength=120;input.autocomplete='off';input.spellcheck=false;input.setAttribute('aria-label','页面标题');wrapper.append(input);bindTitleInput(input);}
 const g=pageHeader(p),z=S.zoom;
 if(document.activeElement!==input)input.value=p.title||'';
 input.placeholder=p.title===undefined?'添加页面标题':'页面标题';input.classList.toggle('legacy',p.title===undefined);input.dataset.pageId=p.id;
 Object.assign(input.style,{left:(g.x-6)*z+'px',top:g.top*z+'px',width:(g.width+12)*z+'px',height:g.h*z+'px',fontSize:g.size*z+'px',padding:`0 ${6*z}px`});
}
function bindTitleInput(input){
 let before=null,old='';
 input.onfocus=()=>{before=pageSnapshot();old=page()?.title||'';};
 input.oninput=()=>updateThumbTitle(S.page,input.value.trim());
 input.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();input.blur();}if(e.key==='Escape'){input.value=old;input.blur();}};
 input.onblur=()=>{if(!S.active||input.dataset.pageId!==page()?.id)return;if(setPageTitle(S.page,input.value)){remember(before);run(()=>showPage({resetScroll:false}));}else updateThumbTitle(S.page,page().title||'');};
}

// ---------- Text boxes: click an existing one to edit it ----------

// ---------- Eraser: whole strokes, or only the part you rub over ----------
function densify(points,step){const out=[points[0]];for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/step);for(let k=1;k<n;k++){const t=k/n;out.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,p:a.p+(b.p-a.p)*t});}out.push(b);}return out;}
function rectToStroke(a){const x2=a.x+a.w,y2=a.y+a.h;return {id:a.id,type:'pen',color:a.color,width:a.width,pressure:false,points:[[a.x,a.y],[x2,a.y],[x2,y2],[a.x,y2],[a.x,a.y]].map(([x,y])=>({x,y,p:.75}))};}
function partialErase(from,to,r){
 const box={x:Math.min(from.x,to.x)-r-60,y:Math.min(from.y,to.y)-r-60,w:Math.abs(to.x-from.x)+2*r+120,h:Math.abs(to.y-from.y)+2*r+120},out=[];let changed=false;
 const steps=Math.max(1,Math.ceil(Math.hypot(to.x-from.x,to.y-from.y)/Math.max(1,r/2)));
 for(const a of page().annotations){
  if(!erasable(a)||!intersects(bounds(a),box)){out.push(a);continue;}
  if(a.type==='text'||a.type==='rich'||a.bitmap||a.tape){let hit=false;for(let i=0;i<=steps&&!hit;i++)hit=hitAnnotation(a,{x:from.x+(to.x-from.x)*i/steps,y:from.y+(to.y-from.y)*i/steps},r);if(hit)changed=true;else out.push(a);continue;}
  const stroke=a.type==='rect'?rectToStroke(a):a,pad=r+stroke.width/2,pts=densify(stroke.points,Math.max(.4,r/3)),hit=pts.map(q=>distanceToSegment(q,from,to)<=pad);
  if(!hit.some(Boolean)){out.push(a);continue;}
  changed=true;let piece=[],first=true;const keep=()=>{if(piece.length>=2){out.push({...stroke,id:first?a.id:uid(),points:piece});first=false;}piece=[];};
  pts.forEach((q,i)=>{if(hit[i])keep();else piece.push(q);});keep();
 }
 if(changed)page().annotations=out;return changed;
}

// ---------- Selection: copy, cut, paste, duplicate, select all ----------
function redrawPage(){if(page()?.infinite)paintInfinite(false);else drawInk();}
function selectedItems(){return page().annotations.filter(a=>S.selection.has(a.id));}
function copySelection(cut=false,quiet=false){
 const items=selectedItems();if(!items.length)return false;S.clipboard=structuredClone(items);
 if(cut){const before=pageSnapshot();page().annotations=page().annotations.filter(a=>!S.selection.has(a.id));S.selection.clear();remember(before);redrawPage();}
 if(!quiet)toast(cut?`已剪切 ${items.length} 项`:`已复制 ${items.length} 项，Ctrl V 粘贴`);return true;
}
function pasteClipboard(){
 if(!S.clipboard?.length||!page())return false;const before=pageSnapshot(),items=structuredClone(S.clipboard).map(a=>({...a,id:uid()}));
 const bs=items.map(bounds),b={x:Math.min(...bs.map(v=>v.x)),y:Math.min(...bs.map(v=>v.y))};b.w=Math.max(...bs.map(v=>v.x+v.w))-b.x;b.h=Math.max(...bs.map(v=>v.y+v.h))-b.y;
 const area=page().infinite&&S.viewport?{x:S.viewport.x,y:S.viewport.y,w:S.viewport.w,h:S.viewport.h}:{x:0,y:0,w:page().width,h:page().height};
 let dx=24,dy=24;const moved={x:b.x+dx,y:b.y+dy,w:b.w,h:b.h};
 if(!intersects(moved,area)||moved.x<area.x||moved.y<area.y||(!page().infinite&&(moved.x+moved.w>area.w||moved.y+moved.h>area.h))){dx=area.x+40-b.x;dy=area.y+80-b.y;}
 if(page().infinite){dx=Math.max(dx,-b.x);dy=Math.max(dy,-b.y);}
 items.forEach(a=>translate(a,dx,dy));page().annotations.push(...items);S.selection=new Set(items.map(a=>a.id));
 if(S.tool!=='lasso'){S.tool='lasso';refreshTools();}remember(before);redrawPage();return true;
}
function deleteSelection(){if(!S.selection.size)return;const before=pageSnapshot();page().annotations=page().annotations.filter(a=>!S.selection.has(a.id));S.selection.clear();remember(before);redrawPage();}
function selectAll(){if(!page()?.annotations.length)return;S.tool='lasso';S.selection=new Set(page().annotations.map(a=>a.id));refreshTools();redrawPage();}
function refreshSelectionBar(){const sizeButton=$('[data-action=picture-size]');if(sizeButton)sizeButton.hidden=!selectedItems().some(a=>a.bitmap);const bar=$('#selection-bar');if(!bar)return;const show=S.selection.size>0||(S.tool==='lasso'&&!!S.clipboard?.length);bar.hidden=!show;if(!show)return;const n=S.selection.size;bar.querySelector('.sel-count').textContent=n?`已选 ${n} 项`:'剪贴板';bar.querySelectorAll('[data-needs-selection]').forEach(b=>b.disabled=!n);bar.querySelector('[data-action="sel-paste"]').disabled=!S.clipboard?.length;}

// ---------- Paper: line spacing and margin line ----------
function spacingChoice(value='standard',name='spacing'){return `<div class="segmented" role="radiogroup" aria-label="线距">${[['narrow','窄'],['standard','标准'],['wide','宽']].map(([v,l])=>`<label><input type="radio" name="${name}" value="${v}" ${v===value?'checked':''}><span>${icon('check')}${l}</span></label>`).join('')}</div>`;}
function pageSetupDialog(){
 const p=page();if(!titleEditable(p)){toast('PDF 和电子书页面不能更改纸张样式',true);return;}
 if(p.portable || (p.infinite && !p.ext && ['plain','time'].includes(doc().canvasType||'plain')))return openTemplates(p);
 let template=p.template;
 dialog('纸张样式',`<div class="field-label">内页样式</div>${templateChoices(template)}<div class="field-label">线距（横线、方格、点阵的间距）</div>${spacingChoice(p.spacing||'standard')}
 <div class="settings-section"><label class="switch setting-switch"><input type="checkbox" name="margin" role="switch" ${p.margin?'checked':''}><span class="switch-track" aria-hidden="true"></span><span class="switch-label"><strong>左侧边距线</strong><small>像笔记本纸张那样，在左侧画一条竖向基准线，方便对齐书写。</small></span></label></div>
 <div class="field-label">应用到</div><div class="segmented" role="radiogroup" aria-label="应用范围"><label><input type="radio" name="scope" value="page" checked><span>${icon('check')}当前页</span></label><label><input type="radio" name="scope" value="all"><span>${icon('check')}全部页面</span></label></div>${actions('应用')}`,{subtitle:'页面标题、日期时间和已有内容都不会改变。',submit:async f=>{
  const before=pageSnapshot(),targets=f.get('scope')==='all'?doc().pages.filter(t=>titleEditable(t)&&!!t.infinite===!!p.infinite&&!t.portable):[p];
  for(const t of targets){t.template=template;t.spacing=f.get('spacing');t.margin=f.get('margin')==='on';}
  closeModal();remember(before);await showPage({resetScroll:false});renderThumbList();await renderThumbnails();toast(targets.length>1?`已应用到 ${targets.length} 页`:'纸张样式已更新');
 }});
 bindChoices('template',v=>template=v);
}

// ---------- Library full-text search ----------
const searchCache=new Map();
function searchText(d){
 const hit=searchCache.get(d.id);if(hit&&hit.at===d.updatedAt&&hit.title===d.title)return hit.text;
 const parts=[],ext=P.pageExtension(d),dt=P.docTypeOf(d);if(dt?.searchText){try{parts.push(String(dt.searchText(d)??''));}catch{}}for(const p of d.pages){if(p.title)parts.push(p.title);if(ext?.searchText&&p.ext?.[ext.key]){try{parts.push(...ext.searchText(p).filter(x=>typeof x==='string'));}catch{}}for(const a of p.annotations)if(a.type==='text')parts.push(a.text);else if(a.type==='rich')parts.push(a.plain||richPlainText(a.html));for(const n of p.comments||[]){parts.push(n.body);for(const im of n.images||[])parts.push(im.name);}if(p.reading)for(const b of p.reading.blocks||[])if(typeof b.text==='string')parts.push(b.text);}
 const raw=parts.join('\n');const text={raw,lower:raw.toLocaleLowerCase()};searchCache.set(d.id,{at:d.updatedAt,title:d.title,text});return text;
}
function matchDoc(d,q){if(!q)return {ok:true};if(d.title.toLocaleLowerCase().includes(q))return {ok:true};const t=searchText(d),i=t.lower.indexOf(q);if(i<0)return {ok:false};const a=Math.max(0,i-16),b=Math.min(t.raw.length,i+q.length+28);return {ok:true,snippet:{pre:(a?'…':'')+t.raw.slice(a,i).replace(/\s+/g,' '),hit:t.raw.slice(i,i+q.length),post:t.raw.slice(i+q.length,b).replace(/\s+/g,' ')+(b<t.raw.length?'…':'')}};}


// ---------- Page scrolling: continuous (pages stacked, like a PDF reader) or single page (wheel flips pages) ----------
let ghostObserver=null,stackFrame=null,wheelAcc=0,wheelAt=0,flipLock=0;
function continuousOn(){const d=doc(),p=page();return S.scrollMode==='continuous'&&!!d&&d.kind!=='discussion'&&!!p&&!p.infinite&&d.pages.length>1;}
function scrollModeTitle(){return S.scrollMode==='single'?'单页翻页：滚到页面底部再滚动就翻页（点击切换为连续滚动）':'连续滚动：页面上下相连（点击切换为单页翻页）';}
function scrollModeChoice(value){return `<div class="segmented" role="radiogroup" aria-label="翻页方式">${[['continuous','连续滚动'],['single','单页翻页']].map(([v,l])=>`<label><input type="radio" name="scrollMode" value="${v}" ${v===value?'checked':''}><span>${icon('check')}${l}</span></label>`).join('')}</div>`;}
function setScrollMode(mode,{quiet=false}={}){
 if(mode!=='single'&&mode!=='continuous'||mode===S.scrollMode)return;S.scrollMode=mode;run(()=>store.setSetting('scrollMode',mode));
 const b=$('.scroll-mode-btn');if(b){b.innerHTML=icon(mode==='single'?'single-page':'continuous');b.title=scrollModeTitle();}
 if(S.active&&page()&&!page().infinite&&doc().kind!=='discussion')run(()=>showPage());
 if(!quiet)toast(mode==='single'?'单页翻页：滚到页面底部继续滚动即可翻页':'连续滚动：页面上下相连');
}
function ghostSize(q){const w=q.infinite?PAPER.width:q.width,h=q.infinite?PAPER.height:q.height;return {w:Math.round(w*S.zoom),h:Math.round(h*S.zoom)};}
function makeGhost(i){const q=doc().pages[i],g=document.createElement('div'),s=ghostSize(q);g.className='page-ghost'+(q.infinite?' ghost-infinite':'');g.dataset.index=i;g.style.width=s.w+'px';g.style.height=s.h+'px';
 if(q.infinite)g.innerHTML=`<span class="ghost-label">${icon('draw')}无限画布 · 点击打开</span>`;return g;}
function layoutStack(){
 const ws=$('#workspace'),wrapper=$('#page-wrapper');if(!ws||!wrapper)return;ghostObserver?.disconnect();ghostObserver=null;
 ws.querySelectorAll('.page-ghost').forEach(g=>g.remove());const on=continuousOn();ws.classList.toggle('continuous',on);if(!on)return;
 const before=document.createDocumentFragment(),after=document.createDocumentFragment();
 doc().pages.forEach((q,i)=>{if(i<S.page)before.append(makeGhost(i));else if(i>S.page)after.append(makeGhost(i));});
 ws.insertBefore(before,wrapper);ws.append(after);
 ghostObserver=new IntersectionObserver(entries=>{for(const en of entries){if(en.isIntersecting)run(()=>paintGhost(en.target));else releaseGhost(en.target);}},{root:ws,rootMargin:'100% 0px'});
 ws.querySelectorAll('.page-ghost').forEach(g=>ghostObserver.observe(g));
}
function releaseGhost(g){const c=g.querySelector('canvas');if(c){c.width=0;c.height=0;c.remove();}g._bg=null;delete g.dataset.painted;}
async function paintGhost(g){
 if(g.dataset.painted||g.dataset.painting||!g.isConnected)return;const d=doc(),q=d?.pages[+g.dataset.index];if(!q)return;g.dataset.painting='1';await decodePictures(displayAnns(q,d));
 const ratio=Math.min(devicePixelRatio||1,2),s=ghostSize(q),docId=S.active;
 try{
  const c=document.createElement('canvas'),ctx=c.getContext('2d');c.width=Math.round(s.w*ratio);c.height=Math.round(s.h*ratio);
  if(q.infinite){await prepareRich(q.annotations,1);const e=contentExtent(q),k=Math.min(c.width/e.width,c.height/e.height);ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.save();ctx.scale(k,k);drawInfinitePaper(ctx,q,{x:0,y:0,width:e.width,height:e.height});q.annotations.forEach(a=>drawAnnotation(ctx,a));ctx.restore();}
  else{const bg=document.createElement('canvas'),list=displayAnns(q,d);await renderBackground(bg,q,S.pdf,{cssWidth:s.w,pixelRatio:ratio});await prepareRich(list,ratio*S.zoom);if(!g.isConnected||docId!==S.active)return;c.width=bg.width;c.height=bg.height;ctx.drawImage(bg,0,0);g._bg=bg;ctx.save();ctx.scale(c.width/q.width,c.height/q.height);list.forEach(a=>drawAnnotation(ctx,a));drawCommentPins(ctx,q);ctx.restore();}
  if(!g.isConnected)return;g.querySelector('canvas')?.remove();g.prepend(c);g.dataset.painted='1';
 }finally{delete g.dataset.painting;}
}
// The page under the middle of the view becomes the live, editable page; the others are pictures of themselves.
function swapActive(j){
 const ws=$('#workspace'),wrapper=$('#page-wrapper'),g=ws?.querySelector(`.page-ghost[data-index="${j}"]`);if(!g||j===S.page||doc().pages[j]?.infinite)return false;
 finishText();if(S.selection.size){S.selection.clear();drawInk();}
 const og=makeGhost(S.page),pdfc=$('#pdf-canvas'),ink=$('#ink-canvas');
 if($('#page-loading').hidden&&pdfc.width>1&&!page().annotations.some(a=>a.type==='rich')){const c=document.createElement('canvas'),bg=document.createElement('canvas');c.width=bg.width=pdfc.width;c.height=bg.height=pdfc.height;bg.getContext('2d').drawImage(pdfc,0,0);const x=c.getContext('2d');x.drawImage(bg,0,0);x.drawImage(ink,0,0,c.width,c.height);og.append(c);og._bg=bg;og.dataset.painted='1';}
 const prefill=g._bg;ws.insertBefore(og,wrapper);ghostObserver?.unobserve(g);g.replaceWith(wrapper);ghostObserver?.observe(og);
 S.commentDraft=null;S.activeThread=null;S.page=j;showPage({resetScroll:false,keepStack:true,prefill}).catch(failure);
 document.querySelector('.page-thumb.active')?.scrollIntoView({block:'nearest'});return true;
}
function checkActivePage(){
 const ws=$('#workspace');if(!S.active||gesture||textarea||!ws?.classList.contains('continuous'))return;
 const top=ws.scrollTop,bottom=top+ws.clientHeight;let best=null,bestFrac=0,cur=0;
 for(const el of ws.children){
  if(!(el.classList.contains('page-ghost')||el.id==='page-wrapper'))continue;const a=el.offsetTop,b=a+el.offsetHeight;if(b<top||a>bottom)continue;
  const frac=Math.max(0,Math.min(b,bottom)-Math.max(a,top))/Math.max(1,Math.min(el.offsetHeight,ws.clientHeight));
  if(el.id==='page-wrapper')cur=frac;if(frac>bestFrac){bestFrac=frac;best=el;}
 }
 // Keep the live page while it is (almost) fully in view; switch only to a page that is clearly more visible.
 if(!best||best.id==='page-wrapper'||cur>=.98||bestFrac<cur+.08)return;swapActive(+best.dataset.index);
}
function ghostPointerDown(e){
 const g=e.target.closest?.('.page-ghost');if(!g||e.button!==0)return;const j=+g.dataset.index;
 if(doc().pages[j]?.infinite){e.preventDefault();run(()=>goPage(j));return;}
 if(swapActive(j))pointerDown(e);
}
function flipOnWheel(e){
 if(S.scrollMode!=='single'||!S.active||!page()||page().infinite||doc().kind==='discussion'||e.shiftKey)return;const dy=e.deltaY;if(!dy||Math.abs(e.deltaX)>Math.abs(dy))return;
 const ws=$('#workspace'),atBottom=ws.scrollTop+ws.clientHeight>=ws.scrollHeight-2,atTop=ws.scrollTop<=1;
 if(dy>0?!atBottom:!atTop){wheelAcc=0;return;}
 e.preventDefault();const now=performance.now();if(now<flipLock)return;if(now-wheelAt>450)wheelAcc=0;wheelAt=now;wheelAcc+=e.deltaMode===1?dy*40:dy;
 if(Math.abs(wheelAcc)<90)return;wheelAcc=0;flipLock=now+380;
 const next=S.page+(dy>0?1:-1);if(next<0||next>=doc().pages.length){toast(dy>0?'已经是最后一页':'已经是第一页');return;}
 run(async()=>{await goPage(next,{at:dy>0?'top':'bottom'});$('#page-wrapper')?.animate([{transform:`translateY(${dy>0?28:-28}px)`,opacity:.55},{transform:'none',opacity:1}],{duration:220,easing:'cubic-bezier(.2,0,0,1)'});});
}

// ---------- One pen toolbar for both sides of the split view ----------
let remoteTools=false;
function toolState(){return {writing:{...S.writing},tool:S.tool,color:S.color,marker:S.marker,width:S.width,markerWidth:S.markerWidth,textSize:S.textSize,eraserSize:S.eraserSize,eraserMode:S.eraserMode};}
function syncTools(){if(remoteTools)return;const st=toolState();clearTimeout(saveToolTimer);saveToolTimer=setTimeout(()=>run(()=>store.setSetting('inkOptions',st)),180);try{if(EMBED)host()?.toolsChanged?.(st);else S.split?.frame.contentWindow?.__inknoteEmbed?.applyTools?.(st);}catch{}}
function applyTools(st){
 if(!st||typeof st!=='object')return;const hex=v=>typeof v==='string'&&/^#[\da-f]{6}$/i.test(v),num=(v,a,b)=>typeof v==='number'&&v>=a&&v<=b,next={};
 if(st.writing)next.writing=readConfig(st.writing);
 if(Object.hasOwn(extraTools,st.tool)||TOOLS.some(([v])=>v===st.tool))next.tool=st.tool;if(hex(st.color))next.color=st.color;if(hex(st.marker))next.marker=st.marker;
 if(num(st.width,.5,8))next.width=st.width;if(num(st.markerWidth,6,35))next.markerWidth=st.markerWidth;if(num(st.textSize,10,48))next.textSize=st.textSize;if(num(st.eraserSize,6,60))next.eraserSize=st.eraserSize;if(st.eraserMode==='stroke'||st.eraserMode==='partial')next.eraserMode=st.eraserMode;
 const toolChanged=next.tool&&next.tool!==S.tool;remoteTools=true;
 try{Object.assign(S,next);if(S.active&&$('#color-dots')){if(toolChanged){finishText();S.selection.clear();}refreshTools();drawInk();}}finally{remoteTools=false;}
}
// While the split view is open the parent's toolbar floats over the whole window and drives both panes.
// Docked left, the shared toolbar sits just inside the left page area rather than over the thumbnails.
function alignGlobalBar(){const bar=app.querySelector(':scope>.toolbar.global'),stage=view.querySelector('.stage');if(bar&&stage)bar.style.setProperty('--stage-left',Math.round(stage.getBoundingClientRect().left)+'px');}
window.addEventListener('resize',()=>{if(S.split)alignGlobalBar();});
function placeToolbar(){
 if(EMBED)return;const stage=view.querySelector('.stage');let bar=stage?.querySelector('.toolbar')||null;
 for(const x of app.querySelectorAll(':scope>.toolbar')){if(!bar&&stage)bar=x;else x.remove();}
 if(bar&&S.split){bar.classList.add('global');if(bar.parentElement!==app)app.append(bar);alignGlobalBar();}
 else if(bar){bar.classList.remove('global');if(bar.parentElement!==stage)stage.append(bar);}
 try{S.split?.frame.contentWindow?.__inknoteEmbed?.globalTools?.(!!(bar&&S.split));}catch{}
}

// ---------- Movable toolbar: dock it at the bottom, top, left or right of the page area ----------
const DOCKS=['bottom','top','left','right'],DOCK_NAMES={bottom:'底部',top:'顶部',left:'左侧',right:'右侧'};
function nearestDock(x,y,r){const d={bottom:(r.bottom-y)/r.height,top:(y-r.top)/r.height,left:(x-r.left)/r.width,right:(r.right-x)/r.width};return Object.entries(d).sort((a,b)=>a[1]-b[1])[0][0];}
function markDock(){const bar=$('.toolbar');if(bar){bar.dataset.dock=S.toolbarDock;bar.classList.toggle('vertical',S.toolbarDock==='left'||S.toolbarDock==='right');}}
function setToolbarDock(dock,{save=true}={}){
 if(!DOCKS.includes(dock))return;const changed=dock!==S.toolbarDock;S.toolbarDock=dock;const stage=$('.stage');markDock();
 if(stage&&stage.dataset.dock!==dock){stage.dataset.dock=dock;$('.toolbar')?.animate([{opacity:.3,scale:.92},{opacity:1,scale:1}],{duration:320,easing:'cubic-bezier(.34,1.36,.64,1)'});if(page()?.infinite)requestAnimationFrame(()=>paintInfinite(false));}
 if(save&&changed)run(()=>store.setSetting('toolbarDock',dock));
}
function bindToolbarDock(){
 const bar=$('.toolbar'),handle=bar?.querySelector('.tb-handle'),stage=$('.stage');if(!handle||!stage)return;markDock();
 handle.onpointerdown=e=>{
  if(e.button!==0)return;e.preventDefault();e.stopPropagation();handle.setPointerCapture(e.pointerId);
  const global=bar.classList.contains('global'),area=global?app:stage,sr=area.getBoundingClientRect(),br=bar.getBoundingClientRect(),off={x:e.clientX-br.left,y:e.clientY-br.top},start={x:e.clientX,y:e.clientY};let moved=false;
  handle.onpointermove=m=>{if(!moved&&Math.hypot(m.clientX-start.x,m.clientY-start.y)<6)return;moved=true;bar.classList.add('dragging');
   Object.assign(bar.style,{left:clamp(m.clientX-sr.left-off.x,4,sr.width-br.width-4)+(global?sr.left:0)+'px',top:clamp(m.clientY-sr.top-off.y,4,sr.height-br.height-4)+(global?sr.top:0)+'px',bottom:'auto',right:'auto',transform:'none'});
   area.dataset.dockPreview=nearestDock(m.clientX,m.clientY,sr);};
  handle.onpointerup=handle.onpointercancel=u=>{handle.onpointermove=handle.onpointerup=handle.onpointercancel=null;bar.classList.remove('dragging');for(const k of ['left','top','bottom','right','transform'])bar.style.removeProperty(k);delete area.dataset.dockPreview;
   if(moved&&u.type==='pointerup'){const dock=nearestDock(u.clientX,u.clientY,sr);setToolbarDock(dock);toast('工具栏已移到'+DOCK_NAMES[dock]);}};
 };
 handle.ondblclick=()=>setToolbarDock('bottom');
 handle.onkeydown=e=>{const dock={ArrowDown:'bottom',ArrowUp:'top',ArrowLeft:'left',ArrowRight:'right'}[e.key];if(dock){e.preventDefault();e.stopPropagation();setToolbarDock(dock);handle.focus();}};
}
function dockChoice(value){return `<div class="segmented" role="radiogroup" aria-label="工具栏位置">${DOCKS.map(v=>`<label><input type="radio" name="dock" value="${v}" ${v===value?'checked':''}><span>${icon('check')}${DOCK_NAMES[v]}</span></label>`).join('')}</div>`;}
// ---------- 笔记库文件夹 (library folder) ----------
// The user picks one folder (it may sit inside a OneDrive / 百度网盘 sync folder or on a USB stick) and 墨页 keeps it as
// a plain-file copy of the library that matches the sidebar: one sub-folder per sidebar folder; notebooks and posts as
// "<title>-<id>.inknote"; imported PDFs and e-books as the original file plus "<file>.inknote" next to it holding the
// annotations. Files and folders the user copies in are imported, moving a file to another sub-folder moves the note,
// renaming or moving a note in 墨页 renames or moves its files. IndexedDB stays the primary copy: a file that disappears
// from the folder never deletes a note by itself — 墨页 asks first.
const EXCHANGE={shown:new Map(),state:null,status:null,busy:false,again:false,recheck:false,retryHome:false,timer:0,progress:'',seen:new Map(),meta:new Map()};
const exchangeDesktop=()=>!!window.desktop?.exchange&&!EMBED;
async function xcall(channel,payload){const r=await window.desktop.exchange(channel,payload);if(r?.error)throw new Error(r.error);return r?.value;}
function ago(t){const s=Math.max(0,(Date.now()-t)/1000);return s<60?'刚刚':s<3600?Math.floor(s/60)+' 分钟前':s<86400?Math.floor(s/3600)+' 小时前':new Date(t).toLocaleDateString('zh-CN',{month:'short',day:'numeric'});}
const SOURCE_EXT=new Set(['pdf','epub','txt','md','fb2','html','htm','cbz','mobi','azw','azw3','azw4','prc','rtf','docx','odt','chm','lit','lrf','pdb','snb','tcr','djvu','cbr']);
const SYSTEM_DIR=/^(\$recycle\.bin|system volume information|recycler|found\.\d+)$/i;
const isNoteFile=n=>/\.inknote$/i.test(n);
const baseOfPath=p=>p.split('/').pop();
const dirOfPath=p=>p.includes('/')?p.slice(0,p.lastIndexOf('/')):'';
const extOfName=n=>{const b=baseOfPath(n);return b.includes('.')?b.split('.').pop().toLowerCase():'';};
const stemOf=n=>{const b=baseOfPath(n),i=b.lastIndexOf('.');return i>0?b.slice(0,i):b;};
const samePath=(a,b)=>!!a&&!!b&&a.toLowerCase()===b.toLowerCase();
const stampOf=f=>f.size+':'+f.mtime;
const sizeText=n=>n>=1073741824?(n/1073741824).toFixed(1)+' GB':Math.max(1,Math.round(n/1048576))+' MB';
// A file or folder name Windows accepts: no reserved characters or device names, no leading dot, no trailing dot or space.
function seg(s,max=100){let v=String(s||'').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/^[.\s]+/,'').slice(0,max).replace(/[.\s]+$/,'');if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(v))v+='_';return v||'未命名';}
const dirOfFolder=f=>f?f.split('/').map(part=>seg(part,200)).join('/'):'';
const folderOfDir=dir=>!dir?'':S.folders.find(f=>samePath(dirOfFolder(f),dir))??dir;
const shortId=id=>String(id).replace(/[^\w-]/g,'').slice(0,8);
const noteName=d=>{const dir=dirOfFolder(d.folder);return (dir?dir+'/':'')+seg(d.title,80)+'-'+shortId(d.id)+'.inknote';};
const ofNote=(name,id)=>baseOfPath(name).toLowerCase().endsWith('-'+shortId(id).toLowerCase()+'.inknote');
// PDFs and e-books are mirrored as their original file (the one that was imported); everything else as .inknote.
function sourceExt(d){if(d.kind==='pdf')return 'pdf';if(d.kind==='ebook'){const f=String(d.format||'').toLowerCase();return SOURCE_EXT.has(f)?f:null;}return null;}
const mirrored=d=>!(d.sample&&d.sample===d.updatedAt); // untouched sample notes exist on every computer already
async function exchangeState(){
 if(!EXCHANGE.state){
  const s=await store.setting('exchangeState'),o=s&&typeof s==='object'?s:{},obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
  EXCHANGE.state={map:obj(o.map),lastExport:o.lastExport||0,lastImport:o.lastImport||0,lastSync:o.lastSync||0,auto:o.auto!==false,folder:typeof o.folder==='string'?o.folder:null,dirs:Array.isArray(o.dirs)?o.dirs:[],ignore:obj(o.ignore),retired:o.retired||[],ignoreDirs:Array.isArray(o.ignoreDirs)?o.ignoreDirs:[],failed:obj(o.failed),gone:Array.isArray(o.gone)?o.gone:[]};
 }
 return EXCHANGE.state;
}
async function saveExchangeState(){await store.setSetting('exchangeState',EXCHANGE.state);}
// Another folder was chosen: forget where files were (versions are kept, so conflicts are still noticed).
function adoptFolder(st,folder){
 if(st.folder===folder)return;
 if(st.folder!==null){
  for(const [id,e] of Object.entries(st.map)){if(e.deleted){delete st.map[id];continue;}for(const k of ['file','fileStamp','side','sideStamp','src','srcStamp','srcSize'])delete e[k];}
  st.dirs=[];st.retired=[];st.ignore={};st.ignoreDirs=[];st.failed={};st.gone=[];
 }
 st.folder=folder;EXCHANGE.seen.clear();EXCHANGE.meta.clear();
}
async function refreshExchangeBadge(){
 const el=$('#exchange-status');if(!el)return;const st=await exchangeState().catch(()=>null),text=el.querySelector('.exchange-text');
 if(exchangeDesktop()&&!EXCHANGE.status)EXCHANGE.status=await xcall('exchange:status').catch(()=>null);
 const f=EXCHANGE.status?.folder,gone=st?.gone?.length||0;let t;
 if(!exchangeDesktop()){const last=Math.max(st?.lastExport||0,st?.lastImport||0);t=last?(st.lastExport>=st.lastImport?'上次导出 · ':'上次导入 · ')+ago(last):'一键导入导出';}
 else if(!f)t='笔记库文件夹 · 未设置';
 else if(!EXCHANGE.status.exists)t='笔记库文件夹 · 找不到';
 else if(EXCHANGE.busy)t=EXCHANGE.progress||'正在同步…';
 else if(gone)t=gone+' 个文件已从文件夹删除';
 else if(!st?.auto)t='笔记库文件夹 · 自动同步已关';
 else t=st?.lastSync?'笔记库已同步 · '+ago(st.lastSync):'笔记库文件夹';
 if(text)text.textContent=t;
 el.classList.toggle('syncing',EXCHANGE.busy);el.classList.toggle('attention',!!gone||(!!f&&EXCHANGE.status?.exists===false));
 el.title=f?'笔记库文件夹：'+f:exchangeDesktop()?'选择一个文件夹，墨页会把全部笔记以普通文件放在里面':'一键导出全部笔记，或从文件导入';
 if(EXCHANGE.retryHome&&!S.active){EXCHANGE.retryHome=false;scheduleSync('home',800);}

}
function markExchangeDeleted(id){run(async()=>{const st=await exchangeState(),e=st.map[id];st.gone=st.gone.filter(g=>g.id!==id);if(e)e.deleted=true;await saveExchangeState();if(e)scheduleSync('delete',600);});}
function scheduleSync(reason,delay=2500){
 if(!exchangeDesktop()||closing||(EXCHANGE.status&&!EXCHANGE.status.folder))return;
 // A pending manual request or recheck is not downgraded by a later save / focus / watch trigger.
 const rank=r=>r==='manual'?3:r==='recheck'||r==='gone'?2:1;
 if(EXCHANGE.scheduled&&rank(EXCHANGE.nextReason)>rank(reason))reason=EXCHANGE.nextReason;
 clearTimeout(EXCHANGE.timer);EXCHANGE.scheduled=true;EXCHANGE.nextReason=reason;
 EXCHANGE.timer=setTimeout(()=>{EXCHANGE.scheduled=false;EXCHANGE.nextReason=null;run(()=>syncLibrary({reason}));},delay);
}
async function writeExchangeFile(name,blob,replaces=[]){
 const {token}=await xcall('exchange:write-begin',{name,size:blob.size});let ok=false,result=null;
 try{const step=16*1024*1024;for(let o=0;o<blob.size;o+=step)await xcall('exchange:write-chunk',{token,bytes:new Uint8Array(await blob.slice(o,o+step).arrayBuffer())});ok=true;}
 finally{result=await xcall('exchange:write-end',{token,ok,replaces}).catch(e=>{if(ok)throw e;return null;});}
 if(!result?.entry)throw new Error('写入「'+name+'」失败。');return result.entry;
}
async function readExchangeFile(f){
 const step=16*1024*1024,parts=[];
 for(let o=0;o<f.size;o+=step)parts.push(await xcall('exchange:read',{name:f.name,start:o,end:Math.min(f.size,o+step)-1}));
 return new Blob(parts);
}
const fileBytes=async f=>new Uint8Array(await (await readExchangeFile(f)).arrayBuffer());
// A file copied in while it is still being written must not be imported half-way: it has to look the same twice.
function settled(f,now){
 if(now-f.mtime>30000)return true;const s=stampOf(f),seen=EXCHANGE.seen.get(f.name);
 if(seen&&seen.stamp===s&&now-seen.at>=1500)return true;
 if(!seen||seen.stamp!==s)EXCHANGE.seen.set(f.name,{stamp:s,at:now});EXCHANGE.recheck=true;return false;
}
// What a library .inknote holds (id, version, the original it belongs to), read once per version of the file.
async function libraryMeta(f){
 const stamp=stampOf(f),c=EXCHANGE.meta.get(f.name);if(c&&c.stamp===stamp)return c;
 if(f.size>1024*1024*1024)throw new Error('文件超过 1 GB。');
 const {data,source}=await readBackup(await readExchangeFile(f)),raw=data?.document;
 if(data?.format!=='inknote'||!raw||!Array.isArray(raw.pages))throw new Error('不是有效的墨页文件。');
 const light={stamp,folder:typeof raw.folder==='string'?raw.folder:'',id:typeof raw.id==='string'&&/^[\w-]{8,64}$/.test(raw.id)?raw.id:null,updatedAt:Number.isFinite(raw.updatedAt)?raw.updatedAt:0,sourceFile:typeof data.sourceFile==='string'&&data.sourceFile&&!/[/\\]/.test(data.sourceFile)?data.sourceFile:null};
 EXCHANGE.meta.set(f.name,light);return {...light,data,source};
}
const fullMeta=async(f,m)=>m.data?m:(EXCHANGE.meta.delete(f.name),libraryMeta(f));
function scanIndex(scan){
 const files=new Map(scan.files.map(f=>[f.name.toLowerCase(),f]));
 return {files,has:p=>!!p&&files.has(p.toLowerCase()),get:p=>p?files.get(p.toLowerCase())||null:null};
}
function knownPaths(st){
 const known=new Map();
 for(const [id,e] of Object.entries(st.map)){if(e.file)known.set(e.file.toLowerCase(),{id,role:'file',stamp:e.fileStamp});if(e.side)known.set(e.side.toLowerCase(),{id,role:'side',stamp:e.sideStamp});if(e.src)known.set(e.src.toLowerCase(),{id,role:'src',stamp:e.srcStamp});}
 return known;
}
const ignoredDir=(st,name)=>{const d=dirOfPath(name);return !!d&&st.ignoreDirs.some(x=>samePath(x,d));};
// Folder → 墨页: new sub-folders, new or changed files, files moved or renamed in Explorer.
async function pullLibrary(st,scan,c){
 const now=Date.now(),ix=scanIndex(scan);let foldersChanged=false;
 const dirs=scan.folders.filter(n=>!SYSTEM_DIR.test(n)&&!st.retired.includes(n)&&!st.ignoreDirs.some(x=>samePath(x,n)));
 for(const n of dirs)if(!S.folders.some(f=>samePath(dirOfFolder(f),n))){S.folders.push(n);foldersChanged=true;c.folders++;}
 // .inknote files, grouped by note id
 let known=knownPaths(st);const byId=new Map();
 for(const f of scan.files){
  if(!isNoteFile(f.name)||ignoredDir(st,f.name))continue;const stamp=stampOf(f),k=known.get(f.name.toLowerCase());
  if(k&&k.role!=='src'&&k.stamp===stamp)continue; // written by 墨页 and not touched since
  if(st.ignore[f.name]===stamp||st.failed[f.name]===stamp||!settled(f,now))continue;
  try{
   const m=await libraryMeta(f);
   if(!m.id){ // a note without an id (hand-made or very old): imported once, then renamed to the library's naming
    const full=await fullMeta(f,m);full.data.document.folder=folderOfDir(dirOfPath(f.name));const nid=await importBackup(null,{data:full.data,source:full.source}),d=S.docs.find(x=>x.id===nid);
    st.map[nid]={file:f.name,fileStamp:stamp,local:d.updatedAt,title:d.title};c.added++;continue;
   }
   if(!byId.has(m.id))byId.set(m.id,[]);byId.get(m.id).push({f,m});
  }catch(e){st.failed[f.name]=stamp;c.failed++;c.errors.push(baseOfPath(f.name)+'：'+e.message);}
 }
 for(const [id,list] of byId){
  const e=st.map[id],knownPath=e?.side||e?.file,mine=list.find(x=>samePath(x.f.name,knownPath));
  // The same note in a second place while the known file is still there: a copy made in Explorer, which becomes a
  // note of its own once it has stayed for a while (a cloud client moving a file passes through this state briefly).
  if(!mine&&knownPath&&ix.has(knownPath)){
   for(const x of list){
    const key='copy:'+x.f.name,seen=EXCHANGE.seen.get(key),stamp=stampOf(x.f);
    if(!seen||seen.stamp!==stamp){EXCHANGE.seen.set(key,{stamp,at:now});EXCHANGE.later=true;continue;}
    if(now-seen.at<15000){EXCHANGE.later=true;continue;}
    try{await pullCopy(st,x.f,x.m,c,ix);}catch(err){st.failed[x.f.name]=stamp;c.failed++;c.errors.push(baseOfPath(x.f.name)+'：'+err.message);}
   }
   continue;
  }
  const pick=mine||list.sort((a,b)=>a.f.name.localeCompare(b.f.name))[0];
  // 0.6.1 put every note at the top level whatever its folder: such a file does not move the note out of its folder.
  const legacy=!dirOfPath(pick.f.name)&&ofNote(pick.f.name,id)&&(e?e.local!==undefined&&!e.file&&!e.side&&!e.src:!!pick.m.folder);
  try{await pullNote(st,id,pick.f,pick.m,c,ix,!mine&&!legacy,legacy);}catch(err){st.failed[pick.f.name]=stampOf(pick.f);c.failed++;c.errors.push(baseOfPath(pick.f.name)+'：'+err.message);}
 }
 // originals (PDF / e-book) without an annotation file next to them
 known=knownPaths(st);const fresh=[];
 for(const f of scan.files){
  if(isNoteFile(f.name)||ignoredDir(st,f.name))continue;const stamp=stampOf(f),k=known.get(f.name.toLowerCase());
  if(k){if(k.role==='src'&&k.stamp!==stamp){st.map[k.id].srcStamp=stamp;st.map[k.id].srcSize=f.size;}continue;}
  if(ix.has(f.name+'.inknote'))continue; // its annotation file brings it in
  if(st.ignore[f.name]===stamp||st.failed[f.name]===stamp)continue;
  // moved or renamed in Explorer: a note whose original vanished, same type and size
  const ext=extOfName(f.name),hit=Object.entries(st.map).find(([id,e])=>e.src&&!e.deleted&&!ix.has(e.src)&&extOfName(e.src)===ext&&e.srcSize===f.size&&S.docs.some(d=>d.id===id));
  if(hit){
   const [id,e]=hit,d=S.docs.find(x=>x.id===id),folder=folderOfDir(dirOfPath(f.name));let changed=false;
   if(d.folder!==folder){d.folder=folder;changed=true;}
   if(stemOf(f.name)!==stemOf(e.src)&&stemOf(f.name)){d.title=stemOf(f.name).slice(0,160);d.updatedAt=Date.now();changed=true;}
   if(changed)await store.save(d);
   Object.assign(e,{src:f.name,srcStamp:stamp,srcSize:f.size,title:d.title});st.gone=st.gone.filter(g=>g.id!==id);c.moved++;continue;
  }
  if(settled(f,now))fresh.push(f);
 }
 // still open in another program (a copy in progress): next round
 if(fresh.length){const held=new Set((await xcall('exchange:busy',{names:fresh.map(f=>f.name)}).catch(()=>[])).map(n=>n.toLowerCase()));if(held.size){EXCHANGE.recheck=true;for(let i=fresh.length-1;i>=0;i--)if(held.has(fresh[i].name.toLowerCase()))fresh.splice(i,1);}}
 for(let i=0;i<fresh.length;i++){
  const f=fresh[i],name=baseOfPath(f.name);EXCHANGE.progress=`正在导入 ${i+1}/${fresh.length}`;refreshExchangeBadge();
  try{
   if(f.size>1024*1024*1024)throw new Error('文件超过 1 GB，请先拆分再导入。');
   const imp=P.importerFor(name);if(!imp)throw new Error(unsupportedFile(name));
   const before=new Set(S.docs.map(d=>d.id)),r=await imp.import(new File([await readExchangeFile(f)],name));
   const id=typeof r==='string'?r:S.docs.find(d=>!before.has(d.id))?.id,d=S.docs.find(x=>x.id===id);if(!d)throw new Error('导入没有完成。');
   d.folder=folderOfDir(dirOfPath(f.name));await store.save(d);
   st.map[id]={src:f.name,srcStamp:stampOf(f),srcSize:f.size,title:d.title};c.added++;
  }catch(e){st.failed[f.name]=stampOf(f);c.failed++;c.errors.push(name+'：'+e.message);}
 }
 // notes whose file was deleted in Explorer: never deleted here without asking
 const goneNow=[];st.gone=st.gone.filter(g=>{const d=S.docs.find(x=>x.id===g.id),e=st.map[g.id];return d&&e&&!e.deleted&&!ix.has(sourceExt(d)?e.src:e.file);});
 // (not while files are still settling or a file of this note turned up elsewhere: that is a move, not a deletion)
 for(const d of EXCHANGE.recheck?[]:S.docs){
  const e=st.map[d.id];if(!e||e.deleted||!mirrored(d)||st.gone.some(g=>g.id===d.id)||byId.has(d.id))continue;
  const primary=sourceExt(d)?e.src:e.file;if(!primary||ix.has(primary))continue;
  if(e.local!==d.updatedAt)continue; // edited here since: it is simply written again
  goneNow.push({id:d.id,title:d.title,path:primary});
 }
 st.gone.push(...goneNow);c.gone+=goneNow.length;
 // sub-folders deleted or renamed in Explorer → the sidebar folder goes too, once nothing is left in it
 for(const n of [...st.dirs].sort((a,b)=>b.length-a.length)){
  if(dirs.some(x=>samePath(x,n)))continue;const f=S.folders.find(x=>samePath(dirOfFolder(x),n));if(!f)continue;
  if(S.folders.some(x=>parentOf(x)===f)||S.docs.some(d=>d.folder===f))continue;
  S.folders=S.folders.filter(x=>x!==f);if(S.view==='folder:'+f)S.view='all';foldersChanged=true;c.folders++;
 }
 if(foldersChanged)await store.setSetting('folders',S.folders);
}
async function pullCopy(st,f,m,c,ix){
 const dir=dirOfPath(f.name),src=m.sourceFile?ix.get((dir?dir+'/':'')+m.sourceFile)||ix.get(f.name.replace(/\.inknote$/i,'')):null;
 if(m.sourceFile&&(!src||knownPaths(st).has(src.name.toLowerCase()))){st.ignore[f.name]=stampOf(f);return;} // annotations without an original of their own
 const full=await fullMeta(f,m);full.data.document.folder=folderOfDir(dir);
 const nid=await importBackup(null,{data:full.data,source:src?()=>fileBytes(src):full.source}),d=S.docs.find(x=>x.id===nid);
 st.map[nid]=src?{side:f.name,sideStamp:stampOf(f),src:src.name,srcStamp:stampOf(src),srcSize:src.size,title:d.title}:{file:f.name,fileStamp:stampOf(f),title:d.title};
 c.added++;
}
async function pullNote(st,id,f,m,c,ix,moved,legacy){
 const e=st.map[id]||(st.map[id]={}),local=S.docs.find(d=>d.id===id),stamp=stampOf(f),dir=dirOfPath(f.name),fUpd=m.updatedAt;
 if(e.deleted)return; // deleted here; the push removes the file
 const folder=legacy&&m.folder?m.folder:folderOfDir(dir);
 // the original next to its annotation file (also when both were renamed together in Explorer)
 const src=m.sourceFile?ix.get((dir?dir+'/':'')+m.sourceFile)||ix.get(f.name.replace(/\.inknote$/i,'')):null;
 const was=m.sourceFile?e.src:e.file,now=m.sourceFile?src?.name:f.name;
 const record=v=>{
  if(m.sourceFile){e.side=f.name;e.sideStamp=stamp;delete e.file;delete e.fileStamp;if(src){e.src=src.name;e.srcStamp=stampOf(src);e.srcSize=src.size;}}
  else{e.file=f.name;e.fileStamp=stamp;}
  e.local=v;st.gone=st.gone.filter(g=>g.id!==id);
 };
 const sourceOf=full=>src?()=>fileBytes(src):full.source;
 if(!local){ // new on this computer
  const full=await fullMeta(f,m);if(m.sourceFile&&!src&&!full.source)throw new Error('找不到原文件「'+m.sourceFile+'」，请把它和这个 .inknote 放在同一个文件夹里。');
  if(folder&&!S.folders.includes(folder)){S.folders.push(folder);await store.setSetting('folders',S.folders);}
  full.data.document.folder=folder;await importBackup(null,{data:full.data,source:sourceOf(full),keepId:true});
  const d=S.docs.find(x=>x.id===id);record(d.updatedAt);e.title=d.title;c.added++;return;
 }
 const hist=e.local!==undefined,open=S.active===id||S.split?.id===id;
 if(moved&&local.folder!==folder){local.folder=folder;await store.save(local);c.moved++;}
 if(fUpd===local.updatedAt||hist&&fUpd===e.local){ // same version (perhaps moved or renamed in Explorer)
  record(fUpd);
  const stem=n=>m.sourceFile?stemOf(n):stemOf(n).replace(new RegExp('-'+shortId(id)+'$','i'),'');
  if(was&&now&&!samePath(was,now)&&stem(now)&&seg(stem(now),80)!==seg(stem(was),80)){local.title=stem(now).slice(0,160);local.updatedAt=Date.now();await store.save(local);e.title=local.title;c.moved++;}
  return;
 }
 if(!hist&&fUpd<local.updatedAt){record(fUpd);return;} // first meeting and the copy here is newer: it is written over the file
 if(hist&&local.updatedAt===e.local&&fUpd>e.local){ // changed only in the folder (another computer, a cloud drive)
  if(open){c.busy++;EXCHANGE.retryHome=true;return;} // taken in once the note is closed
  const full=await fullMeta(f,m);full.data.document.folder=local.folder;
  await importBackup(null,{data:full.data,source:sourceOf(full),keepId:true,keepBinary:true});record(fUpd);e.title=S.docs.find(x=>x.id===id)?.title;c.updated++;return;
 }
 // changed in both places, or an older version was put back: the folder's version comes in as a copy, nothing is lost
 const full=await fullMeta(f,m),raw=full.data.document;raw.title=String(raw.title||'').slice(0,140)+'（导入版本）';raw.folder=local.folder;
 const binary=sourceExt(local)?await store.binary(id):null;
 await importBackup(null,{data:full.data,source:binary?async()=>new Uint8Array(binary):sourceOf(full)});
 record(fUpd);c.copies++;
}
// 墨页 → folder: sub-folders for every sidebar folder, new / changed / renamed / moved notes, deleted notes.
async function pushLibrary(st,scan,c){
 const ix=scanIndex(scan),taken=new Set(ix.files.keys()),gone=new Set(st.gone.map(g=>g.id));
 const unique=(dir,stem,ext,id,self)=>{const at=s=>(dir?dir+'/':'')+s+'.'+ext;let n=at(stem);if(!taken.has(n.toLowerCase())||samePath(n,self))return n;n=at(stem+' ('+shortId(id)+')');for(let i=2;taken.has(n.toLowerCase())&&!samePath(n,self);i++)n=at(stem+' ('+shortId(id)+'-'+i+')');return n;};
 const dirs=new Set(scan.folders.map(n=>n.toLowerCase()));
 for(const f of S.folders){const n=dirOfFolder(f);if(n&&!dirs.has(n.toLowerCase())){await xcall('exchange:mkdir',{folder:n});dirs.add(n.toLowerCase());}}
 // A file changed in the folder that the pull has not taken in yet (note open, still being copied) is left alone.
 const pending=(path,recorded)=>{const f=ix.get(path);return !!(f&&recorded&&stampOf(f)!==recorded&&st.failed[f.name]!==stampOf(f));};
 // 0.6.1 kept every note as "<title>-<id>.inknote" at the top level: those are replaced by the new layout.
 const legacy=(d,e,target)=>e.file||e.side?[]:scan.files.filter(f=>!f.folder&&isNoteFile(f.name)&&ofNote(f.name,d.id)&&!samePath(f.name,target)).map(f=>f.name);
 const docs=S.docs.filter(d=>mirrored(d)&&!gone.has(d.id)&&!st.map[d.id]?.deleted);
 for(let i=0;i<docs.length;i++){
  const d=docs[i],e=st.map[d.id]||(st.map[d.id]={}),ext=sourceExt(d);
  if(i%10===0){EXCHANGE.progress=`正在同步 ${i+1}/${docs.length}`;refreshExchangeBadge();}
  try{
   if(ext){
    if(pending(e.side,e.sideStamp)||pending(e.file,e.fileStamp))continue;
    let src=e.src&&ix.has(e.src)?ix.get(e.src).name:null;
    if(src){
     const renamed=e.title!=null&&e.title!==d.title,wrongDir=!samePath(dirOfPath(src),dirOfFolder(d.folder));
     if(renamed||wrongDir){
      const own=extOfName(src)||ext,to=unique(dirOfFolder(d.folder),renamed?seg(d.title):stemOf(src),own,d.id,src);
      if(!samePath(to,src)){const entry=await xcall('exchange:rename',{from:src,to});if(!entry)throw new Error('重命名「'+src+'」失败。');taken.delete(src.toLowerCase());taken.add(to.toLowerCase());Object.assign(e,{src:to,srcStamp:stampOf(entry),srcSize:entry.size});src=to;c.written++;}
     }
    }else{
     const binary=await store.binary(d.id);if(!binary?.byteLength)throw new Error('「'+d.title+'」缺少原始文件。');
     const to=unique(dirOfFolder(d.folder),seg(d.title),ext,d.id);EXCHANGE.progress='正在写入「'+d.title.slice(0,16)+'」';refreshExchangeBadge();
     const entry=await writeExchangeFile(to,new Blob([binary]));taken.add(to.toLowerCase());Object.assign(e,{src:to,srcStamp:stampOf(entry),srcSize:entry.size});src=to;c.written++;
    }
    const side=src+'.inknote',stale=[e.side,e.file].filter(p=>p&&!samePath(p,side)&&ix.has(p)).concat(legacy(d,e,side)),cur=ix.get(side);
    if(!(cur&&samePath(e.side,side)&&e.local===d.updatedAt&&e.sideStamp===stampOf(cur)&&!stale.length&&e.title===d.title)){
     const blob=new Blob([JSON.stringify({format:'inknote',version:1,document:structuredClone(d),pdf:null,source:null,sourceFile:baseOfPath(src),sourceBytes:e.srcSize})],{type:'application/json'});
     const entry=await writeExchangeFile(side,blob,stale);taken.add(side.toLowerCase());Object.assign(e,{side,sideStamp:stampOf(entry),local:d.updatedAt});delete e.file;delete e.fileStamp;c.written++;
    }
    e.title=d.title;
   }else{
    const target=noteName(d),cur=ix.get(target),stale=[e.file,e.side].filter(p=>p&&!samePath(p,target)&&ix.has(p)).concat(legacy(d,e,target));
    if(pending(e.file,e.fileStamp))continue;
    if(cur&&samePath(e.file,target)&&e.local===d.updatedAt&&e.fileStamp===stampOf(cur)&&!stale.length){e.title=d.title;continue;}
    const blob=new Blob([JSON.stringify({format:'inknote',version:1,document:structuredClone(d),pdf:null,source:null})],{type:'application/json'});
    const entry=await writeExchangeFile(target,blob,stale);taken.add(target.toLowerCase());Object.assign(e,{file:target,fileStamp:stampOf(entry),local:d.updatedAt,title:d.title});delete e.side;delete e.sideStamp;c.written++;
   }
  }catch(err){c.failed++;c.errors.push(d.title+'：'+err.message);}
 }
 // notes deleted in 墨页: their files go to the Recycle Bin
 for(const [id,e] of Object.entries(st.map)){
  if(!e.deleted||e.removed)continue;
  if(S.docs.some(d=>d.id===id)){delete e.deleted;continue;}
  const names=[e.file,e.side,e.src].filter(p=>ix.has(p)).map(p=>ix.get(p).name);
  for(const f of scan.files)if(!f.folder&&isNoteFile(f.name)&&ofNote(f.name,id)&&!names.includes(f.name))names.push(f.name);
  if(names.length){const r=await xcall('exchange:remove',{names,trash:true});c.removed+=r.removed;for(const n of r.failed||[]){const f=ix.get(n);if(f)st.ignore[f.name]=stampOf(f);}}
  e.removed=true;
 }
 // forget notes that are gone for good, and failures of files no longer there
 for(const [id,e] of Object.entries(st.map))if(e.removed&&![e.file,e.side,e.src].some(p=>ix.has(p)))st.map[id]={deleted:true,removed:true};
 for(const k of Object.keys(st.failed))if(!ix.has(k))delete st.failed[k];
 for(const k of Object.keys(st.ignore))if(!ix.has(k))delete st.ignore[k];
 for(const name of [...st.retired].sort((a,b)=>b.length-a.length)){
  if(await xcall('exchange:prune',{folder:name}).catch(()=>false))st.retired=st.retired.filter(n=>n!==name);
 }
 st.dirs=[...new Set([...scan.folders.filter(n=>!SYSTEM_DIR.test(n)&&!st.retired.includes(n)&&!st.ignoreDirs.some(x=>samePath(x,n))),...S.folders.map(dirOfFolder).filter(Boolean)])];
}
// One round: folder → 墨页, then 墨页 → folder. Runs a moment after saving, when 墨页 comes back to the front, when
// something changes in the folder, at start-up, and from the dialog.
async function syncLibrary({reason='manual'}={}){
 if(!exchangeDesktop()||closing)return;
 const manual=reason==='manual';
 if(folderBusy||EXCHANGE.busy||importing){EXCHANGE.again=true;if(manual){EXCHANGE.againManual=true;toast('正在同步，请稍候');}return;}
 EXCHANGE.busy=true; // claimed before the first await, so two rounds never interleave
 const c={added:0,updated:0,moved:0,copies:0,folders:0,written:0,removed:0,failed:0,busy:0,gone:0,errors:[]};let started=false,ok=false;
 try{
  const st=await exchangeState(),status=EXCHANGE.status=await xcall('exchange:status').catch(()=>null);
  if(!status?.folder||!status.exists){if(manual)toast(status?.folder?'找不到笔记库文件夹，请重新选择':'还没有选择笔记库文件夹',true);return;}
  if(!manual&&!st.auto&&!['recheck','gone','later'].includes(reason))return;
  adoptFolder(st,status.folder);if(manual)st.failed={};
  started=true;EXCHANGE.again=false;EXCHANGE.recheck=false;EXCHANGE.later=false;EXCHANGE.progress='正在同步…';refreshExchangeBadge();
  await flush();
  await pullLibrary(st,await xcall('exchange:scan'),c);
  // Files still being copied or moved: writing now could put back what is only moving. The next round (2 s) writes.
  if(!EXCHANGE.recheck)await pushLibrary(st,await xcall('exchange:scan'),c);
  st.lastSync=Date.now();if(c.added||c.updated||c.copies)st.lastImport=st.lastSync;if(c.written)st.lastExport=st.lastSync;ok=true;
 }catch(e){if(manual)failure(e);else console.warn('笔记库同步：',e);}
 finally{
  if(started)await saveExchangeState().catch(()=>{});
  EXCHANGE.busy=false;EXCHANGE.progress='';
  if(c.added||c.updated||c.moved||c.copies||c.folders||c.gone){if(!S.active)renderLibrary();else refreshTitle();}
  refreshExchangeBadge();
  // Files still settling win over a plain repeat (a repeat does nothing while automatic sync is off; a recheck does).
  let next=null;
  if(started)next=EXCHANGE.recheck?'recheck':EXCHANGE.again?(EXCHANGE.againManual?'manual':'again'):null;
  if(started&&!next&&EXCHANGE.later)next='later';
  else if(EXCHANGE.againManual)next='manual';
  if(!started)EXCHANGE.again=false;
  EXCHANGE.againManual=false;if(next)scheduleSync(next,next==='recheck'?2000:next==='later'?16000:1200);
 }
 if(!started)return;
 const parts=[c.added&&`导入 ${c.added} 个`,c.updated&&`更新 ${c.updated} 本`,c.moved&&`${c.moved} 本跟着文件移动或改名`,c.copies&&`${c.copies} 本两边都改过，另存为「…（导入版本）」`,c.folders&&'侧边栏文件夹已更新',c.busy&&`${c.busy} 本正在打开，关闭后再更新`].filter(Boolean);
 // the same problem (a file locked by another program, say) is reported once every ten minutes, not after every save
 const errors=c.errors.filter(m=>manual||Date.now()-(EXCHANGE.shown.get(m)||0)>600000);for(const m of errors)EXCHANGE.shown.set(m,Date.now());
 if(errors.length)toast('笔记库文件夹：'+errors.slice(0,2).join('；')+(errors.length>2?` 等 ${errors.length} 个问题`:''),true);
 if(parts.length)toast('笔记库文件夹：'+parts.join('，'));
 else if(manual&&ok&&!EXCHANGE.recheck)toast(c.written||c.removed?`已同步：写入 ${c.written} 个文件`+(c.removed?`，${c.removed} 个移到回收站`:''):'笔记库文件夹已是最新');
 if(c.gone){if(!S.active&&!modal.open)goneDialog();else toast(`笔记库文件夹里删除了 ${c.gone} 个文件，回到主页后处理`);}
}
function goneDialog(){
 const st=EXCHANGE.state;if(!st?.gone?.length)return;
 dialog('文件夹里删除了一些文件',`<p class="help-note">下面 ${st.gone.length} 本笔记对应的文件已经不在笔记库文件夹里了。墨页还保留着它们。</p><ul class="gone-list">${st.gone.slice(0,50).map(g=>`<li><strong>${E(g.title)}</strong><small>${E(g.path)}</small></li>`).join('')}${st.gone.length>50?`<li><small>…以及另外 ${st.gone.length-50} 本</small></li>`:''}</ul>
  <div class="menu-choices"><button type="button" id="gone-keep">${icon('refresh')}<span>保留，并把文件放回文件夹<small>墨页里的笔记不变，文件会重新写回去</small></span></button><button type="button" id="gone-delete">${icon('trash')}<span>在墨页中也删除<small>这些笔记会从墨页移除，无法撤销</small></span></button></div>`,{size:'mid'});
 $('#gone-keep').onclick=()=>run(async()=>{closeModal();await resolveGone(true);});
 $('#gone-delete').onclick=()=>run(async()=>{closeModal();await resolveGone(false);});
}
async function resolveGone(keep){
 const st=await exchangeState(),open=new Set([S.active,S.split?.id].filter(Boolean)),todo=st.gone.filter(g=>keep||!open.has(g.id));
 st.gone=st.gone.filter(g=>!todo.includes(g));let n=0;
 if(keep){
  for(const g of todo){const e=st.map[g.id];if(e)for(const k of ['file','fileStamp','src','srcStamp','srcSize'])delete e[k];const d=S.docs.find(x=>x.id===g.id);if(d?.folder&&!S.folders.includes(d.folder))S.folders.push(d.folder);}
  await store.setSetting('folders',S.folders);
 }else{
  await flush();
  for(const g of todo){if(!S.docs.some(d=>d.id===g.id))continue;await store.remove(g.id);S.docs=S.docs.filter(x=>x.id!==g.id);S.tabs=S.tabs.filter(x=>x!==g.id);history.delete(g.id);const e=st.map[g.id];if(e)e.deleted=true;n++;}
 }
 await saveExchangeState();if(!S.active)renderLibrary();
 toast(keep?`已保留 ${todo.length} 本笔记，文件会放回文件夹`:`已删除 ${n} 本笔记`+(st.gone.length?`，${st.gone.length} 本正在打开，先保留`:''));
 await syncLibrary({reason:'gone'});
}
// Picking the folder. A folder that already holds other things (Documents, say) is not taken over silently.
async function chooseLibraryFolder(){
 const s=EXCHANGE.status=await xcall('exchange:choose');refreshExchangeBadge();if(!s?.folder)return;
 const st=await exchangeState();if(st.folder===s.folder){await syncLibrary({reason:'manual'});return;}
 adoptFolder(st,s.folder);await saveExchangeState();
 const scan=await xcall('exchange:scan'),dirs=scan.folders.filter(n=>!SYSTEM_DIR.test(n));
 const notes=new Set(scan.files.filter(f=>isNoteFile(f.name)).map(f=>dirOfPath(f.name).toLowerCase()));
 const foreign=dirs.filter(n=>!S.folders.some(f=>samePath(dirOfFolder(f),n))&&!notes.has(n.toLowerCase()));
 const ix=scanIndex(scan),sources=scan.files.filter(f=>!isNoteFile(f.name)&&!ix.has(f.name+'.inknote'));
 if(!foreign.length&&!sources.length){toast('笔记库文件夹已设为 '+s.folder);await syncLibrary({reason:'manual'});return;}
 // Until the user answers, nothing that was already there is imported.
 for(const f of sources)st.ignore[f.name]=stampOf(f);st.ignoreDirs=foreign;await saveExchangeState();
 dialog('这个文件夹里已经有东西了',`<p class="help-note">「${E(s.folder)}」里有 ${foreign.length} 个子文件夹、${sources.length} 个 PDF / 电子书${sources.length?'（共 '+sizeText(sources.reduce((n,f)=>n+f.size,0))+'）':''}。笔记库文件夹里的子文件夹会变成侧边栏的文件夹，PDF 和电子书会导入墨页。</p>
  <div class="menu-choices"><button type="button" id="lib-sub">${icon('folder-open')}<span>在里面新建「墨页笔记库」文件夹（推荐）<small>已有的东西保持原样，墨页只用这个新文件夹</small></span></button>
  <button type="button" id="lib-all">${icon('download')}<span>就用这个文件夹，导入里面的东西<small>子文件夹变成侧边栏文件夹，PDF / 电子书导入墨页</small></span></button>
  <button type="button" id="lib-skip">${icon('check')}<span>就用这个文件夹，但不导入已有的东西<small>只放进墨页的笔记；以后新复制进来的文件才会导入</small></span></button></div>`,{size:'mid'});
 $('#lib-sub').onclick=()=>run(async()=>{closeModal();EXCHANGE.status=await xcall('exchange:use-sub',{folder:'墨页笔记库'});adoptFolder(st,EXCHANGE.status.folder);await saveExchangeState();toast('笔记库文件夹已设为 '+EXCHANGE.status.folder);await syncLibrary({reason:'manual'});});
 $('#lib-all').onclick=()=>run(async()=>{closeModal();st.ignore={};st.ignoreDirs=[];await saveExchangeState();await syncLibrary({reason:'manual'});});
 $('#lib-skip').onclick=()=>run(async()=>{closeModal();await syncLibrary({reason:'manual'});});
}
// Browser (no desktop app): one ZIP with every note, and import from picked files.
async function exportAll(){
 if(EXCHANGE.busy){toast('正在处理，请稍候');return;}
 const st=await exchangeState();finishText();await flush();const notes=S.docs.filter(mirrored);
 EXCHANGE.busy=true;
 try{toast(`正在打包 ${notes.length} 本笔记…`);const entries=[];for(const d of notes)entries.push({name:filename(d.title).slice(0,80)+'-'+shortId(d.id)+'.inknote',data:new Uint8Array(await (await backupBlob(d)).arrayBuffer())});
  for(const d of notes)st.map[d.id]={...st.map[d.id],local:d.updatedAt};st.lastExport=Date.now();
  if(await download(await writeZip(entries),'墨页全部笔记-'+new Date().toISOString().slice(0,10)+'.zip','application/zip')){await saveExchangeState();toast(`已导出 ${entries.length} 本笔记`);}
 }finally{EXCHANGE.busy=false;refreshExchangeBadge();}
}
// sources: [{name, blob:()=>Promise<Blob>}] the user picked (.inknote files, or a ZIP of them).
async function mergeImport(sources,{explicit=false}={}){
 if(folderBusy||EXCHANGE.busy||importing){toast('正在处理，请稍候');return;}
 const st=await exchangeState();finishText();await flush();EXCHANGE.busy=true;
 const open=new Set([S.active,S.split?.id].filter(Boolean)),c={added:0,updated:0,same:0,older:0,copies:0,deleted:0,busy:0,failed:0};
 const expand=async s=>{const blob=await s.blob();if(!await isZip(blob))return [{name:s.name,blob}];const z=await readZip(blob);if(z.has('inknote.json'))return [{name:s.name,blob}];
  const out=[];for(const [n,entry] of z)if(/\.inknote$/i.test(n)&&!n.split('/').pop().startsWith('.'))out.push({name:n.split('/').pop(),entry});return out;};
 try{
  if(sources.length)toast(`正在导入 ${sources.length} 个文件…`);
  for(const s of sources){
   let items;try{items=await expand(s);}catch(e){c.failed++;failure(new Error(`${s.name}：${e.message}`));continue;}
   for(const it of items){
    try{
     const file=it.blob||new Blob([await readEntry(it.entry)]);if(file.size>1024*1024*1024)throw new Error('文件超过 1 GB。');
     const {data,source}=await readBackup(file);const raw=data?.document;if(data?.format!=='inknote'||!raw)throw new Error('不是有效的 InkNote 备份文件。');
     const id=typeof raw.id==='string'&&/^[\w-]{8,64}$/.test(raw.id)?raw.id:null;
     if(!id){await importBackup(null,{data,source});c.added++;continue;}
     const e=st.map[id],local=S.docs.find(d=>d.id===id),fUpd=Number.isFinite(raw.updatedAt)?raw.updatedAt:0;
     if(e?.deleted&&!local&&!explicit){c.deleted++;continue;}
     if(!local){await importBackup(null,{data,source,keepId:true});if(e?.deleted)delete e.deleted;c.added++;continue;}
     if(fUpd===local.updatedAt){c.same++;continue;}
     if(fUpd<local.updatedAt){c.older++;continue;}
     if(open.has(id)){c.busy++;continue;}
     if(!e||e.local!==local.updatedAt){raw.title=String(raw.title||'').slice(0,140)+'（导入版本）';await importBackup(null,{data,source});c.copies++;continue;}
     await importBackup(null,{data,source,keepId:true,keepBinary:!source});c.updated++;
    }catch(err){c.failed++;failure(new Error(`${it.name}：${err.message}`));}
   }
  }
  st.lastImport=Date.now();await saveExchangeState();
  if(!S.active)renderLibrary();else refreshTitle();
  const parts=[c.added&&`新增 ${c.added} 本`,c.updated&&`更新 ${c.updated} 本`,c.copies&&`${c.copies} 本两边都改过，另存为「…（导入版本）」`,(c.same+c.older)&&`${c.same+c.older} 本本机已是最新`,c.deleted&&`跳过 ${c.deleted} 本你在本机删除过的笔记`,c.busy&&`${c.busy} 本正在打开，关闭后再导入一次`,c.failed&&`${c.failed} 个文件失败`].filter(Boolean);
  toast(parts.length?'导入完成：'+parts.join('，'):'没有找到墨页笔记（.inknote）');
 }finally{EXCHANGE.busy=false;refreshExchangeBadge();scheduleSync('import',1500);}
}
async function exchangeDialog(){
 if(!exchangeDesktop()){
  dialog('导入导出',`<div class="menu-choices"><button type="button" id="x-export">${icon('download')}<span>一键导出全部笔记<small>${NATIVE?'打包成一个 .zip 文件，保存到「文档 › 墨页」':'打包成一个 .zip 文件下载'}</small></span></button><button type="button" id="x-pick">${icon('file')}<span>选择文件导入…<small>选一个或多个 .inknote 文件，或导出的 .zip 压缩包</small></span></button></div>${NATIVE?'<p class="help-note">导出的 .zip 可以发送到电脑或新手机，再用「选择文件导入」恢复。<strong>卸载墨页会删除手机上的笔记</strong>，卸载之前请先导出。</p>':'<p class="help-note">在桌面版里可以设置「笔记库文件夹」：笔记以普通文件放在你选的文件夹里，复制进去的 PDF、电子书会自动导入。</p>'}`);
  $('#x-export').onclick=()=>run(async()=>{closeModal();await exportAll();});$('#x-pick').onclick=()=>{closeModal();$('#merge-input').click();};return;
 }
 const st=await exchangeState();EXCHANGE.status=await xcall('exchange:status').catch(()=>null);
 const f=EXCHANGE.status?.folder,missing=!!f&&!EXCHANGE.status.exists,ready=!!f&&!missing;
 dialog('笔记库文件夹',`<div class="exchange-folder">${icon('folder')}<div><strong>${f?E(f):'还没有选择文件夹'}</strong><small>${missing?'<span class="exchange-error">找不到这个文件夹（可能被移动、改名，或 U 盘没有插上）。插上后会自动恢复，也可以重新选择。</span>':f?'上次同步：'+E(st.lastSync?ago(st.lastSync):'还没有'):'选好以后，墨页会把全部笔记以普通文件放进去，并和侧边栏保持一致'}</small></div></div>
  ${st.gone.length?`<button type="button" class="exchange-alert" id="x-gone">${icon('info')}<span>${st.gone.length} 个文件已从文件夹删除 · 点这里处理</span></button>`:''}
  ${ready?`<label class="switch setting-switch exchange-auto"><input type="checkbox" id="x-auto" role="switch" ${st.auto?'checked':''}><span class="switch-track" aria-hidden="true"></span><span class="switch-label"><strong>自动同步</strong><small>保存笔记后、切回墨页时、文件夹里有变化时自动同步</small></span></label>`:''}
  <div class="menu-choices">${ready?`<button type="button" id="x-sync">${icon('sync')}<span>立即同步<small>导入文件夹里新增或改过的文件，并把墨页里的改动写进去</small></span></button><button type="button" id="x-open">${icon('folder-open')}<span>在资源管理器中打开<small>可以直接把 PDF、电子书或整个文件夹复制进去</small></span></button>`:''}
  <button type="button" id="x-choose">${icon('folder')}<span>${f?'更换文件夹':'选择笔记库文件夹'}<small>可以选网盘的同步文件夹（OneDrive、百度网盘等），或 U 盘里的文件夹</small></span></button>
  <button type="button" id="x-pick">${icon('file')}<span>从文件导入…<small>选一个或多个 .inknote 文件，或导出的 .zip 压缩包</small></span></button></div>
  <details class="exchange-help"><summary>文件夹里是什么样子？</summary><ul>
   <li>每个子文件夹对应侧边栏的一个文件夹，直接放在最外面的是「我的文档」。新建子文件夹，侧边栏里就会多一个文件夹。</li>
   <li>导入的 PDF、电子书就是原来的文件；旁边同名的「….pdf.inknote」保存你的批注，两个放在一起。</li>
   <li>手写笔记、帖子保存为「标题-编号.inknote」。</li>
   <li>把 PDF、电子书复制到某个子文件夹里，就会导入到侧边栏对应的文件夹。在子文件夹之间移动文件，笔记也跟着移动。</li>
   <li>在墨页里重命名、移动笔记，文件也会跟着改；在墨页里删除笔记，对应的文件移到回收站。</li>
   <li>在文件夹里删除了文件，墨页会先问你要不要也删掉笔记。</li>
   <li>换电脑：两台电脑选同一个网盘同步文件夹；或者把整个文件夹复制过去，在新电脑上选它。</li></ul></details>`,{size:'mid'});
 $('#x-choose').onclick=()=>run(async()=>{closeModal();await chooseLibraryFolder();});
 $('#x-pick').onclick=()=>{closeModal();$('#merge-input').click();};
 if($('#x-sync'))$('#x-sync').onclick=()=>run(async()=>{closeModal();await syncLibrary({reason:'manual'});});
 if($('#x-open'))$('#x-open').onclick=()=>run(()=>xcall('exchange:open'));
 if($('#x-gone'))$('#x-gone').onclick=()=>goneDialog();
 if($('#x-auto'))$('#x-auto').onchange=e=>run(async()=>{st.auto=e.target.checked;await saveExchangeState();refreshExchangeBadge();if(st.auto)scheduleSync('auto',300);});
}
// Keep the folder up to date: after saves (store.save covers renames and moves too), on focus, on folder changes.
function startLibrarySync(){
 if(!exchangeDesktop())return;
 const save0=store.save;store.save=async d=>{const r=await save0(d);if(!EXCHANGE.busy)scheduleSync('save',3000);else EXCHANGE.again=true;return r;};
 window.desktop.onExchangeChange?.(()=>scheduleSync('watch',700));
 window.addEventListener('focus',()=>scheduleSync('focus',600));
 scheduleSync('startup',1500);
}
window.__inknoteLibrary=()=>({busy:EXCHANGE.busy,scheduled:!!EXCHANGE.scheduled,lastSync:EXCHANGE.state?.lastSync||0,gone:(EXCHANGE.state?.gone||[]).map(g=>g.id),folder:EXCHANGE.status?.folder||null,map:EXCHANGE.state?.map||{}}); // for diagnostics and tests
// ---------- Plugins (host side) ----------
// Canvases, posts and reading are plugins (app/plugins/<id>/, plus user-installed ones in the app data folder).
// The page editor calls the active note's page extension at a few fixed points: mount → pageShown → changed → unmount,
// underlay (drawn under the live annotations) and displayAnnotations (thumbnails, page pictures, PDF export).
let mountedExt=null,pluginState={},pluginsReady=false;
const nativePlugins=NATIVE?Native.pluginBridge():null;let nativePluginRoot=null;
// The Android build keeps the built-in plugins in builtin-plugins/: Capacitor reserves a top-level plugins/ folder for Cordova.
const BUILTIN_DIR=Native.NATIVE?'builtin-plugins/':'plugins/';
const pluginBridge=()=>{if(nativePlugins)return nativePlugins;try{return window.desktop?.plugins?window.desktop:(EMBED&&window.parent.desktop?.plugins?window.parent.desktop:null);}catch{return null;}};
const pluginFolders=()=>pluginBridge()?.capabilities?.folders!==false;
async function pcall(channel,payload){const b=pluginBridge();if(!b)throw new Error('安装插件只在墨页桌面版中可用。');const r=await b.plugins(channel,payload);if(r?.error)throw new Error(r.error);return r?.value;}
function extCall(name){const d=S.active?doc():null,p=d?page():null;if(!p||d.kind==='discussion')return;const ext=P.pageExtension(d);if(!ext?.[name])return;try{ext[name](p);}catch(e){console.error('plugin '+name,e);}}
function extUnmount(){const m=mountedExt;mountedExt=null;if(m?.unmount){try{m.unmount();}catch(e){console.error('plugin unmount',e);}}}
function displayAnns(q,d=doc()){const ext=P.pageExtension(d);if(ext?.displayAnnotations&&q.ext?.[ext.key]){try{const list=ext.displayAnnotations(q);if(Array.isArray(list))return list;}catch(e){console.error('plugin displayAnnotations',e);}}return q.annotations;}
function unsupportedFile(name){const ext=name.split('.').pop().toLowerCase(),owner=P.plugins().find(p=>p.manifest.fileTypes?.includes(ext));if(owner)return `打开 .${ext} 文件需要「${owner.manifest.name}」插件，请在「设置 → 插件」中${owner.removed?'重新安装':'启用'}它。`;return `墨页还不能打开 .${ext} 文件：没有插件处理这种格式。`;}
function refreshAccept(){const input=$('#file-input');if(!input)return;if(NATIVE){input.removeAttribute('accept');return;}const exts=new Set(['inknote']);for(const i of P.importers())for(const e of i.extensions)exts.add(e);input.accept=[...exts].map(e=>'.'+e).join(',');}
function copyText(text){const t=document.createElement('textarea');t.value=text;t.style.cssText='position:fixed;left:-9999px;top:0';document.body.append(t);t.select();const ok=document.execCommand('copy');t.remove();return ok;}
function pluginMenu(title,items,{subtitle=''}={}){
 dialog(title,`<div class="menu-choices">${items.map((it,i)=>it.separator?'<div class="menu-sep"></div>':`<button type="button" data-menu-item="${i}" class="${it.danger?'danger':''}" ${it.disabled?'disabled':''}>${icon(it.icon||'chevron')}<span>${E(it.label)}${it.sub?`<small>${E(it.sub)}</small>`:''}</span></button>`).join('')}</div>`,{subtitle});
 modal.querySelectorAll('[data-menu-item]').forEach(b=>b.onclick=()=>{const it=items[+b.dataset.menuItem];closeModal();run(()=>it.run?.());});
}
function pluginMissing(d){
 const o=P.ownerOf(d);
 if(o&&!o.error){dialog('需要插件',`<p class="help-note">「${E(d.title)}」需要「${E(o.manifest.name)}」插件才能打开。这个插件现在${o.removed?'已卸载':'停用了'}，笔记内容都还在。</p><div class="modal-actions"><button class="btn ghost" type="button" data-cancel>取消</button><button class="btn primary" type="button" id="enable-owner">${o.removed?'重新安装并打开':'启用并打开'}</button></div>`);$('#enable-owner').onclick=()=>run(async()=>{closeModal();await setPluginEnabled(o.manifest.id,true);await openDoc(d.id);});return;}
 dialog('需要插件',`<p class="help-note">「${E(d.title)}」由${o?`「${E(o.manifest.name)}」插件创建，但这个插件启动失败：${E(o.error)}`:'一个还没有安装的插件创建，请先安装对应的插件'}。笔记内容都还在，也可以先在「⋮」菜单里导出备份。</p>${actions('知道了')}`,{submit:()=>closeModal()});
}
const pluginServices={
 appVersion:APP_VERSION,icon:(n,c)=>icon(n,c),escape:s=>E(s),toast,dialog,closeModal,ask,actions,run,menu:pluginMenu,
 refreshLibrary:()=>{if(pluginsReady&&!S.active&&$('.gx-main'))renderLibrary();},
 createNotebook:async(o={})=>{const ct=P.canvasType(o.canvasType||'plain');if(!ct)throw new Error('没有这种画布类型：'+o.canvasType);const mode=ct.paperModes.includes(o.mode)?o.mode:ct.paperModes[0],template=['blank','ruled','grid','dot'].includes(o.template)?o.template:ct.defaultTemplate,title=String(o.title||'未命名笔记').slice(0,100);
  const d={id:uid(),title,kind:'notebook',canvasType:ct.id,color:TONES.includes(o.color)?o.color:'olive',folder:S.folders.includes(o.folder)?o.folder:currentFolder(),createdAt:Date.now(),updatedAt:Date.now(),pages:[makeCanvasPage(template,mode==='infinite',ct.id,{spacing:o.spacing||'standard',title:DEFAULT_TITLES.includes(title)?'':title})],lastPage:0};await store.save(d);S.docs.push(d);return d;},
 newNotebookDialog:o=>newNotebook(o.canvasType),pickFiles:()=>$('#file-input').click(),
 importPdf:f=>importPdf(f),importEbook:f=>importEbook(f),newPost:()=>newDiscussion(),uid,
 docs:{all:()=>S.docs.slice(),get:id=>S.docs.find(d=>d.id===id),
  create:async d=>{if(!d||typeof d.title!=='string'||!Array.isArray(d.pages)||!d.pages.length)throw new Error('笔记数据无效：需要 title 和 pages。');d.id=d.id||uid();d.createdAt=d.createdAt||Date.now();d.updatedAt=Date.now();d.lastPage=d.lastPage||0;await store.save(d);S.docs.push(d);return d;},
  save:async(d,{touch=true}={})=>{if(touch)d.updatedAt=Date.now();await store.save(d);},open:id=>openDoc(id)},
 ink:{drawAnnotation,bounds,hitAnnotation,PAPER,COLORS,MARKERS,prepareRich:(list,scale)=>prepareRich(list,scale)},
 editor:{
  doc:()=>S.active?doc()||null:null,page:()=>S.active?page()||null:null,pageIndex:()=>S.page,
  stage:()=>document.querySelector('.editor .stage'),
  redraw:()=>{if(S.active&&page()&&!page().infinite)drawInk();},
  snapshot:()=>pageSnapshot(),commit:before=>{remember(before);if(page()&&!page().infinite)drawInk();},
  save:(touch=false)=>save(touch),refreshThumbnail:()=>updateThumb(S.page),
  zoom:()=>S.zoom,inkSize:()=>{const c=$('#ink-canvas');return c?{width:c.width,height:c.height}:null;},
  finishText:()=>finishText(),clearSelection:()=>{if(S.selection.size){S.selection.clear();refreshSelectionBar();}},
  dock:()=>S.toolbarDock,
 },
};
const makeApi=p=>P.createApi(p,pluginServices);
const userBase=id=>nativePluginRoot?nativePluginRoot+encodeURIComponent(id)+'/':new URL(`user-plugins/${encodeURIComponent(id)}/`,location.href).href;
async function userPluginSources(){if(!pluginBridge())return [];if(nativePlugins&&!nativePluginRoot){try{nativePluginRoot=await Native.pluginRoot();}catch(e){console.warn('plugin folder',e);return [];}}try{return (await pcall('plugins:list')||[]).map(x=>({id:x.id,base:userBase(x.id),source:'user',stamp:x.stamp}));}catch(e){console.warn('user plugins',e);return [];}}
async function loadPlugins(){
 pluginState=await store.setting('plugins')||{};
 let builtin=[];try{builtin=await (await fetch(BUILTIN_DIR+'builtin.json',{cache:'no-store'})).json();}catch(e){console.warn('built-in plugins',e);}
 const sources=(Array.isArray(builtin)?builtin:[]).filter(id=>typeof id==='string'&&/^[a-z0-9][a-z0-9-]{1,40}$/.test(id)).map(id=>({id,base:new URL(`${BUILTIN_DIR}${id}/`,location.href).href,source:'builtin'}));
 sources.push(...await userPluginSources());
 await P.discover(sources,pluginState,APP_VERSION);await P.activateAll(makeApi);
 pluginsReady=true;refreshAccept();
}
setPageDecorator((ctx,q)=>{for(const c of P.canvasTypes()){const h=c.page;if(h?.decorate&&q.ext?.[h.key]){try{h.decorate(ctx,q);}catch(e){console.error('plugin decorate',e);}}}});
P.onPluginsChanged(()=>{if(!pluginsReady)return;refreshAccept();if(!S.active&&$('.gx-main'))renderLibrary();});
window.__inknoteState=()=>({active:S.active,view:S.view,pluginsReady,embedded:EMBED});  // read-only, for tests and diagnostics
async function savePluginState(){await store.setSetting('plugins',pluginState);}
async function leaveIfOpen(id){const uses=x=>{const d=S.docs.find(y=>y.id===x);return d&&(P.ownerOf(d)?.manifest.id===id||P.docTypeOf(d)?.pluginId===id);};if((S.active&&uses(S.active))||(S.split&&uses(S.split.id)))await goHome();}
async function setPluginEnabled(id,on){
 const p=P.plugin(id);if(!p)return;if(!on)await leaveIfOpen(id);
 pluginState[id]={enabled:on,removed:on?false:!!pluginState[id]?.removed};await savePluginState();
 p.enabled=on;if(on){p.removed=false;await P.activate(id,makeApi);if(p.error)throw new Error(`「${p.manifest.name}」启动失败：${p.error}`);}else{await P.deactivate(id);P.removeStyles(id);}
}
async function uninstallPlugin(id){
 const p=P.plugin(id);if(!p)return;await leaveIfOpen(id);await P.deactivate(id);P.removeStyles(id);
 if(p.source==='user'){await pcall('plugins:remove',{id});P.forget(id);pluginState[id]={enabled:true,removed:false};
  if(p.builtinBase){await P.discover([{id,base:p.builtinBase,source:'builtin'}],pluginState,APP_VERSION);await P.activate(id,makeApi);}}
 else{p.enabled=false;p.removed=true;pluginState[id]={enabled:false,removed:true};}
 await savePluginState();
}
async function afterInstall(id,stamp){
 if(P.plugin(id)?.active){await leaveIfOpen(id);await P.deactivate(id);}P.removeStyles(id);
 pluginState[id]={enabled:true,removed:false};await savePluginState();
 await P.discover([{id,base:userBase(id),source:'user',stamp}],pluginState,APP_VERSION);
 const p=await P.activate(id,makeApi);if(p?.error)throw new Error(`「${p.manifest.name}」已复制到插件文件夹，但没有启动：${p.error}`);
 toast(`插件「${p.manifest.name}」已安装并启用`);
}
async function installPluginFile(file){
 if(!window.JSZip)throw new Error('解压组件没有加载。');if(file.size>64*1024*1024)throw new Error('插件包超过 64 MB。');
 const zip=await window.JSZip.loadAsync(file),names=Object.keys(zip.files).filter(n=>!zip.files[n].dir);
 const mf=names.filter(n=>n.split('/').pop()==='plugin.json').sort((a,b)=>a.split('/').length-b.split('/').length)[0];if(!mf)throw new Error('插件包里没有 plugin.json。');
 const prefix=mf.slice(0,-'plugin.json'.length),manifest=P.checkManifest(JSON.parse(await zip.file(mf).async('string')));
 const files=[];let total=0;
 for(const n of names){if(!n.startsWith(prefix))continue;const rel=n.slice(prefix.length);if(!rel||rel.split('/').some(x=>!x||x==='..'||x.startsWith('.')))continue;const bytes=await zip.file(n).async('uint8array');total+=bytes.length;if(total>64*1024*1024||files.length>=2000)throw new Error('插件包过大。');files.push({path:rel,bytes});}
 const r=await pcall('plugins:install',{id:manifest.id,files});await afterInstall(manifest.id,r.stamp);
}
async function rescanPlugins({quiet=false}={}){
 const list=await userPluginSources(),changes=[];
 for(const src of list){const cur=P.plugin(src.id);if(cur&&cur.source==='user'&&cur.stamp===src.stamp)continue;if(cur?.active){await leaveIfOpen(src.id);await P.deactivate(src.id);}P.removeStyles(src.id);await P.discover([src],pluginState,APP_VERSION);const p=P.plugin(src.id);if(p.enabled&&!p.error)await P.activate(src.id,makeApi);changes.push(p.manifest.name);}
 for(const p of P.plugins())if(p.source==='user'&&!list.some(x=>x.id===p.manifest.id)){const id=p.manifest.id;await leaveIfOpen(id);await P.deactivate(id);P.removeStyles(id);P.forget(id);if(p.builtinBase){await P.discover([{id,base:p.builtinBase,source:'builtin'}],pluginState,APP_VERSION);await P.activate(id,makeApi);}changes.push(p.manifest.name);}
 if(changes.length)toast(`插件文件夹有变化，已更新：${changes.join('、')}`);else if(!quiet)toast('插件文件夹没有变化');
 return changes.length;
}
let rescanTimer=0;window.addEventListener('focus',()=>{if(!pluginsReady||EMBED||!pluginBridge())return;clearTimeout(rescanTimer);rescanTimer=setTimeout(()=>run(()=>rescanPlugins({quiet:true})),400);});
async function pluginManager(){
 const bridge=!!pluginBridge(),folders=bridge&&pluginFolders(),all=P.plugins(),order=p=>p.source==='builtin'?0:1;
 const row=p=>`<div class="plugin-row ${p.enabled?'':'off'}" data-plugin="${E(p.manifest.id)}"><span class="plugin-icon">${pIcon(p.manifest.icon,p.manifest.id)}</span><div class="plugin-text"><strong>${E(p.manifest.name)}</strong><span class="plugin-meta">${E(p.manifest.version)} · ${p.source==='user'?'已安装':'内置'}${p.manifest.author?' · '+E(p.manifest.author):''}</span><small>${E(p.manifest.description)}</small>${p.error?`<small class="plugin-error">${E(p.error)}</small>`:''}</div><label class="switch plugin-switch" title="${p.enabled?'点击停用':'点击启用'}"><input type="checkbox" role="switch" data-plugin-toggle ${p.enabled?'checked':''} ${p.error?'disabled':''} aria-label="启用「${E(p.manifest.name)}」"><span class="switch-track" aria-hidden="true"></span></label><button type="button" class="icon-btn" data-plugin-remove title="卸载" aria-label="卸载「${E(p.manifest.name)}」">${icon('trash')}</button></div>`;
 const gone=p=>`<div class="plugin-row off" data-plugin="${E(p.manifest.id)}"><span class="plugin-icon">${pIcon(p.manifest.icon,p.manifest.id)}</span><div class="plugin-text"><strong>${E(p.manifest.name)}</strong><span class="plugin-meta">${E(p.manifest.version)} · 内置 · 已卸载</span><small>${E(p.manifest.description)}</small></div><button type="button" class="btn tonal small" data-plugin-restore>${icon('install')}重新安装</button></div>`;
 const active=all.filter(p=>!p.removed).sort((a,b)=>order(a)-order(b)),removed=all.filter(p=>p.removed);
 dialog('插件',`<p class="help-note">墨页本身是一个载体：能新建和打开什么，由下面的插件决定。停用或卸载插件后，它的入口会隐藏，已有笔记都会保留，重新启用即可打开。</p><div class="plugin-list">${active.map(row).join('')||'<p class="help-note">还没有插件。</p>'}</div>${removed.length?`<div class="field-label">已卸载的内置插件</div><div class="plugin-list">${removed.map(gone).join('')}</div>`:''}
  <div class="menu-choices">${bridge?`<button type="button" id="plugin-install-file">${icon('install')}<span>从文件安装插件…<small>.inkplugin 或 .zip 插件包</small></span></button>${folders?`<button type="button" id="plugin-install-folder">${icon('folder-open')}<span>从文件夹安装插件…<small>选一个包含 plugin.json 的文件夹</small></span></button><button type="button" id="plugin-open-folder">${icon('folder')}<span>打开插件文件夹<small>也可以把插件文件夹直接复制进去，回到墨页时会自动扫描</small></span></button>`:''}`:''}<button type="button" id="plugin-guide">${icon('code')}<span>插件开发指南<small>想让其他 AI 做新模块：把需求和这份指南一起发给它</small></span></button></div>${bridge?'':'<p class="field-hint">浏览器预览版只能使用内置插件，安装插件请使用墨页桌面版。</p>'}`,{subtitle:`插件接口版本 ${P.API_VERSION} · 墨页 ${APP_VERSION}`,size:'mid'});
 modal.querySelectorAll('[data-plugin-toggle]').forEach(t=>t.onchange=()=>run(async()=>{const id=t.closest('[data-plugin]').dataset.plugin,name=P.plugin(id)?.manifest.name;try{await setPluginEnabled(id,t.checked);toast(t.checked?`已启用「${name}」`:`已停用「${name}」：入口已隐藏，笔记保留`);}finally{await pluginManager();}}));
 modal.querySelectorAll('[data-plugin-remove]').forEach(b=>b.onclick=()=>{const id=b.closest('[data-plugin]').dataset.plugin,p=P.plugin(id);
  dialog(`卸载「${p.manifest.name}」？`,`<p class="help-note">${p.source==='user'?'会从插件文件夹删除这个插件。':'这是内置插件，卸载后可以随时在这里重新安装。'}用它创建的笔记都会保留，重新安装后就能打开。</p>${actions('卸载',true)}`,{submit:async()=>{closeModal();try{await uninstallPlugin(id);toast(`已卸载「${p.manifest.name}」`);}finally{await pluginManager();}}});});
 modal.querySelectorAll('[data-plugin-restore]').forEach(b=>b.onclick=()=>run(async()=>{const id=b.closest('[data-plugin]').dataset.plugin;try{await setPluginEnabled(id,true);toast(`已重新安装「${P.plugin(id).manifest.name}」`);}finally{await pluginManager();}}));
 $('#plugin-guide').onclick=()=>run(pluginGuide);
 if(!bridge)return;
 $('#plugin-install-file').onclick=()=>{closeModal();$('#plugin-input').click();};
 if(!folders)return;
 $('#plugin-install-folder').onclick=()=>run(async()=>{closeModal();const r=await pcall('plugins:install-folder');if(r?.id)await afterInstall(r.id,r.stamp);});
 $('#plugin-open-folder').onclick=()=>run(()=>pcall('plugins:open-folder'));
}
async function pluginGuide(){
 let md='';try{const r=await fetch('plugin-sdk/'+encodeURIComponent('插件开发指南.md'),{cache:'no-store'});if(r.ok)md=await r.text();}catch{}
 if(!md)throw new Error('找不到插件开发指南文件。');
 dialog('插件开发指南',`<div class="guide-view rich">${markdownToHtml(md)}</div><div class="modal-actions">${pluginBridge()&&pluginFolders()?`<button class="btn ghost" type="button" id="guide-folder">${icon('folder-open')}打开开发包文件夹</button>`:''}<button class="btn tonal" type="button" id="guide-copy">${icon('copy')}复制全文（发给 AI）</button><button class="btn primary" type="button" data-cancel>完成</button></div>`,{subtitle:`插件接口版本 ${P.API_VERSION} · 开发包里还有接口类型文件和示例插件`,size:'wide'});
 $('#guide-copy').onclick=()=>{const ok=copyText(md);toast(ok?'已复制。把它和你的需求一起发给 AI，它就知道新模块要遵守哪些约定':'复制没有成功，请打开开发包文件夹复制文件',!ok);};
 $('#guide-folder')?.addEventListener('click',()=>run(()=>pcall('plugins:open-sdk')));
}
let folderBusy=false;
const currentFolder=()=>S.view.startsWith('folder:')?S.view.slice(7):'';
const folderView=p=>p?'folder:'+p:'all';
async function changeFolder(source,parent,name){
 if(folderBusy||EXCHANGE.busy){toast('正在同步，请稍后重试');return;}
 folderBusy=true;
 try{
  await flush();
  const state=await exchangeState();
  const target=name===null?null:destination(S.folders,parent,name,source);
  const {folders,map}=source?relocate(S.folders,source,target):{folders:[...S.folders,target],map:x=>x};
  const edits=S.docs.filter(d=>map(d.folder)!==d.folder).map(d=>({...d,folder:map(d.folder)}));
  const active=new Set(folders.map(f=>dirOfFolder(f).toLowerCase()));
  const retired=state.folder?[...new Set([...state.retired,...S.folders.map(dirOfFolder)])].filter(n=>!active.has(n.toLowerCase())):[];
  await saveFolders(folders,edits,{...state,retired});
  for(const d of edits)S.docs.find(old=>old.id===d.id).folder=d.folder;
  S.folders=folders;state.retired=retired;
  S.view=folderView(source?map(currentFolder()):target);
  S.folded.clear();S.query='';if(modal.open)closeModal();renderLibrary();
 }finally{folderBusy=false;scheduleSync('folders',600);}
}
async function addFolder(parent){
 const n=await ask('新建文件夹','位置 · '+(parent||'我的文档'),'',{ok:'创建'});
 if(n)await changeFolder('',parent,n);
}
function folderMenu(path){
 const parent=parentOf(path);
 dialog(leaf(path),`<div class="menu-choices"><button type="button" id="subfolder">新建子文件夹</button>
 <button type="button" id="edit-folder">重命名或移动</button><button type="button" id="remove-folder">删除文件夹</button></div>`,{subtitle:path});
 $('#subfolder').onclick=()=>run(()=>addFolder(path));
 $('#edit-folder').onclick=()=>dialog('重命名或移动',`<label>文件夹名称<input class="field-input" name="name" value="${E(leaf(path))}" required maxlength="100"></label>
 <label>上级文件夹<select class="field-input" name="parent">${['',...S.folders].filter(p=>!within(p,path)).map(p=>`<option value="${E(p)}" ${p===parent?'selected':''}>${E(p||'我的文档')}</option>`).join('')}</select></label>${actions()}`,{submit:f=>changeFolder(path,f.get('parent'),f.get('name'))});
 $('#remove-folder').onclick=()=>dialog('删除「'+leaf(path)+'」？',`<p>里面的笔记和子文件夹将移到「${E(parent||'我的文档')}」。同名文件夹会自动加上序号。</p>${actions('删除文件夹',true)}`,{submit:()=>changeFolder(path,parent,null)});
}
const handlers={
 'nav-open':()=>app.classList.add('nav-open'),'nav-close':()=>app.classList.remove('nav-open'),
 'view':b=>{S.view=b.dataset.value;S.folded.delete(currentFolder());S.query='';renderLibrary();},
 'layout':b=>{S.list=b.dataset.value==='list';renderLibrary();},
 'open':b=>openDoc(b.dataset.id), 'tab':b=>openDoc(b.dataset.id),
 'close-tab':async b=>{const id=b.dataset.id,idx=S.tabs.indexOf(id);S.tabs=S.tabs.filter(x=>x!==id);if(id===S.active){const next=S.tabs[Math.min(idx,S.tabs.length-1)];if(next)await openDoc(next);else await goHome();}else refreshTitle();},
 'discussion-home':async()=>{await goHome();},'home':goHome,'new-discussion':newDiscussion,'new-discussion-thread':newDiscussionThread,'discussion-backup':()=>exportBackup(doc()), 'new':b=>newNotebook(b.dataset.value), 'gx-sidebar':()=>view.classList.toggle('gx-compact'),'new-chooser':newChooser,'theme':themeDialog, 'import':()=>$('#file-input').click(),
 'new-folder':()=>addFolder(currentFolder()),
 'folder-menu':b=>folderMenu(b.dataset.value),
 'folder-fold':b=>{const p=b.dataset.value;S.folded.has(p)?S.folded.delete(p):S.folded.add(p);renderLibrary();},
 'guide':async()=>{let d=S.docs.find(x=>x.guide);if(!d){d=makeGuide();await store.save(d);S.docs.push(d);}await openDoc(d.id);},
 'doc-menu':b=>showDocMenu(b.dataset.id),'rename':()=>renameDoc(),'settings':settings,'help':showHelp,'plugins':()=>pluginManager(),'plugin-tile':b=>{const i=b.dataset.id.indexOf(':'),t=P.tiles().find(x=>x.pluginId===b.dataset.id.slice(0,i)&&x.id===b.dataset.id.slice(i+1));return t?.run();},'plugin-newcard':b=>P.categories().find(x=>x.id===b.dataset.id)?.newCard?.run(),
 'pick-text':toggleSelectText,'pick-copy':copyReading,'book-aa':openBook,'ruler':()=>ruler?.toggle(),'toolbox':toolsPopover,'picture-size':resizePicture,
 'tool':b=>{if(S.tool===b.dataset.value&&['pen','eraser','marker','rect','text'].includes(S.tool))return toolsPopover(b);finishText();if(b.dataset.value==='comment'&&S.selection.size){const box=selectionBounds();startThreadAt({x:box.x+box.w+16,y:Math.max(12,box.y)},[...S.selection]);}S.tool=b.dataset.value;S.selection.clear();refreshTools();drawInk();},
 'color':b=>{if(S.tool==='marker')S.marker=b.dataset.value;else S.color=b.dataset.value;refreshTools();},
 'toggle-sidebar':b=>{setTimeout(alignGlobalBar,320);S.sidebar=!S.sidebar;$('.page-sidebar').classList.toggle('collapsed',!S.sidebar);$('.page-controls').classList.toggle('no-sidebar',!S.sidebar);b.classList.toggle('on',S.sidebar);b.setAttribute('aria-pressed',S.sidebar);if(page()?.infinite)requestAnimationFrame(()=>paintInfinite(false));},
 'undo':()=>undo(),'redo':()=>undo(true),'page':b=>goPage(+b.dataset.index),
 'prev':()=>goPage(S.page-1),'next':()=>goPage(S.page+1),'zoom-in':()=>changeZoom(.1),'zoom-out':()=>changeZoom(-.1),'fit':fit,
 'jump':async()=>{const n=await ask('跳到页面',`页码（1–${doc().pages.length}）`,String(S.page+1),{type:'number',ok:'前往'});if(n&&Number.isInteger(+n)&&+n>=1&&+n<=doc().pages.length)await goPage(+n-1);else if(n)toast('请输入有效页码',true);},
 'split':splitChooser,'exchange':()=>exchangeDialog(),'scroll-mode':()=>setScrollMode(S.scrollMode==='single'?'continuous':'single'),'split-swap':()=>host()?.swapSplit(),'eraser-mode':b=>{S.eraserMode=b.dataset.value;run(()=>store.setSetting('eraserMode',S.eraserMode));refreshTools();},'sel-copy':()=>copySelection(),'sel-cut':()=>copySelection(true),'sel-dup':()=>{if(copySelection(false,true))pasteClipboard();},'sel-paste':()=>pasteClipboard(),'sel-delete':deleteSelection,
 'date':insertDate,'comments':toggleComments,'comment-image-add':()=>$('#comment-image-input').click(),'comment-image-open':b=>openCommentImage(b.dataset.commentId,+b.dataset.index),'comment-draft-image-open':b=>openDraftImage(+b.dataset.index),'comment-draft-image-remove':b=>{S.commentDraft?.images.splice(+b.dataset.index,1);renderComments();},'comment-submit':submitComment,'comment-reply':b=>beginReply(b.dataset.id),'comment-collapse':b=>collapseThread(b.dataset.id),'comment-focus':b=>focusDiscussionComment(b.dataset.id),'comment-locate':b=>locateComment(b.dataset.id),'comment-edit':b=>editCommentDialog(b.dataset.id),'comment-delete':b=>deleteCommentDialog(b.dataset.id),'comment-cancel':()=>{S.commentDraft=null;renderComments();},'add-page':()=>addPage(),'editor-menu':editorMenu,'export':exportDialog,'find':toggleFind,'find-next':()=>findNext(1),'find-prev':()=>findNext(-1)
};
app.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(b&&!b.disabled){e.stopPropagation();run(()=>handlers[b.dataset.action]?.(b));}});
app.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('[role=button][data-action]:not(button)')){e.preventDefault();const b=e.target;run(()=>handlers[b.dataset.action]?.(b));}});
$('#file-input').onchange=e=>run(()=>importFiles([...e.target.files]));
$('#plugin-input').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)run(()=>installPluginFile(f));};
$('#merge-input').onchange=e=>{const files=[...e.target.files];e.target.value='';run(()=>mergeImport(files.map(f=>({name:f.name,blob:async()=>f})),{explicit:true}));};
$('#comment-image-input').onchange=e=>run(()=>addCommentImages([...e.target.files]));
let dragDepth=0;
function dropIntoPage(){return S.active&&page()&&doc().kind!=='discussion';}
function dropOverlay(show){const o=$('#drop-overlay');o.hidden=!show;if(!show)return;const into=dropIntoPage();o.querySelector('h2').textContent=into?'松开即可放进这一页':'松开即可导入';o.querySelector('p').textContent=into?'Markdown、文本和网页内容会变成带格式的文本框（公式自动排版）；PDF、电子书和 .inknote 备份导入为新笔记':'PDF · EPUB · TXT · FB2 · HTML · CBZ · Markdown · .inknote 备份';}
window.addEventListener('dragenter',e=>{const t=e.dataTransfer?.types||[];if(t.includes('Files')&&(!EMBED||dropIntoPage())){e.preventDefault();dragDepth++;dropOverlay(true);}});
window.addEventListener('dragover',e=>{const t=e.dataTransfer?.types||[];if(t.includes('Files')||dropIntoPage()&&(t.includes('text/plain')||t.includes('text/html')))e.preventDefault();});
window.addEventListener('dragleave',()=>{if(--dragDepth<=0){dragDepth=0;dropOverlay(false);}});
window.addEventListener('drop',e=>{
 e.preventDefault();dragDepth=0;dropOverlay(false);const dt=e.dataTransfer;if(!dt)return;
 const drop=captureDrop(dt),pageFiles=drop.files.filter(f=>/\.(md|markdown|txt)$/i.test(f.name)),others=drop.files.filter(f=>!pageFiles.includes(f));
 if(dropIntoPage()){
  const ws=$('#workspace'),r=ws?.getBoundingClientRect(),inside=r&&e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;
  const at=inside?point(e):null;
  if(pageFiles.length||!drop.files.length&&(drop.html||drop.text))run(async()=>{const html=await richFromDrop({...drop,files:pageFiles});if(html){addRichBox(html,at&&{x:Math.max(0,at.x),y:Math.max(0,at.y)});toast(pageFiles.length?'已插入 '+pageFiles.map(f=>f.name).join('、'):'已插入，格式已保留');}});
  if(others.length){if(EMBED){toast('PDF、电子书请拖到左侧窗口导入',true);return;}run(()=>importFiles(others));}
  return;
 }
 if(!EMBED&&drop.files.length)run(()=>importFiles(drop.files));
});
window.addEventListener('keydown',e=>{
 if(modal.open)return;const input=e.target.matches('input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=color]),textarea,select,[contenteditable=true]');const ctrl=e.ctrlKey||e.metaKey,key=e.key.toLowerCase();
 if(ctrl&&key==='s'){e.preventDefault();finishText();run(async()=>{await flush();toast('已保存在本机');});return;}
 if(ctrl&&key==='k'&&!S.active){e.preventDefault();$('#library-search')?.focus();return;}
 if(ctrl&&(e.key==='\\'||e.code==='Backslash')&&S.active&&!EMBED&&!NATIVE){e.preventDefault();splitChooser();return;}
 if(input)return;
 if(S.active){
  if(doc().kind==='discussion'){if(ctrl&&key==='z'){e.preventDefault();run(()=>undo(e.shiftKey));}else if(ctrl&&key==='y'){e.preventDefault();run(()=>undo(true));}else if(ctrl&&key==='f'){e.preventDefault();$('#discussion-search')?.focus();}else if(ctrl&&e.shiftKey&&key==='e'){e.preventDefault();run(()=>exportBackup(doc()));}return;}
  if(ctrl&&key==='z'){e.preventDefault();run(()=>undo(e.shiftKey));return;}if(ctrl&&key==='y'){e.preventDefault();run(()=>undo(true));return;}
  if(ctrl&&key==='f'){e.preventDefault();toggleFind();return;}if(ctrl&&e.shiftKey&&key==='e'){e.preventDefault();run(doExport);return;}
  if(ctrl&&!e.shiftKey){if(key==='c'||key==='x'||key==='v')return;if(key==='d'){e.preventDefault();if(copySelection(false,true))pasteClipboard();return;}if(key==='a'){e.preventDefault();selectAll();return;}}
  if(!ctrl&&!e.altKey){const tool={p:'pen',h:'marker',e:'eraser',t:'text',r:'rect',l:'lasso',v:'hand',c:'comment'}[key];if(tool){if(tool==='eraser'&&S.tool==='eraser'){S.eraserMode=S.eraserMode==='partial'?'stroke':'partial';run(()=>store.setSetting('eraserMode',S.eraserMode));toast(S.eraserMode==='partial'?'局部擦除：只擦掉经过的部分':'整笔擦除：碰到就删除整条笔迹');}S.tool=tool;S.selection.clear();refreshTools();drawInk();return;}}
  if((key==='delete'||key==='backspace')&&S.selection.size){e.preventDefault();deleteSelection();}
  if(key==='escape'){S.selection.clear();drawInk();}if(key==='pagedown'){e.preventDefault();run(()=>goPage(S.page+1));}if(key==='pageup'){e.preventDefault();run(()=>goPage(S.page-1));}
 }
});
const CLIP_TYPE='application/x-inknote-items';
function canvasFocus(e){return !document.querySelector('.book-window[open]')&&S.active&&page()&&doc().kind!=='discussion'&&!modal.open&&!e.target.closest?.('input,textarea,select,[contenteditable=true],.comments-panel,.pdf-find');}
document.addEventListener('copy',e=>{if(!canvasFocus(e)||!S.selection.size)return;const items=selectedItems();e.preventDefault();S.clipboard=structuredClone(items);
 e.clipboardData.setData(CLIP_TYPE,JSON.stringify(items));
 const text=items.map(a=>a.type==='text'?a.text:a.type==='rich'?(a.plain||richPlainText(a.html)):'').filter(Boolean).join('\n\n');if(text)e.clipboardData.setData('text/plain',text);
 const html=items.map(a=>a.type==='rich'?a.html:a.type==='text'?plainToHtml(a.text):'').join('');if(html)e.clipboardData.setData('text/html',html);
 toast(`已复制 ${items.length} 项，Ctrl V 粘贴`);});
document.addEventListener('cut',e=>{if(!canvasFocus(e)||!S.selection.size)return;e.preventDefault();copySelection(true,true);e.clipboardData.setData(CLIP_TYPE,JSON.stringify(S.clipboard));toast('已剪切');});
document.addEventListener('paste',e=>{
 if(!canvasFocus(e))return;const dt=e.clipboardData;let items=null;
 if(selecting)toggleSelectText();
 try{const raw=dt.getData(CLIP_TYPE);if(raw)items=JSON.parse(raw);}catch{}
 if(Array.isArray(items)&&items.length){e.preventDefault();S.clipboard=items.filter(a=>['pen','marker','text','rect','rich'].includes(a?.type));if(S.clipboard.some(a=>a.type==='rich'))S.clipboard=S.clipboard.map(a=>a.type==='rich'?{...a,html:sanitizeHtml(a.html)}:a);pasteClipboard();return;}
 const html=dt.getData('text/html'),text=dt.getData('text/plain');
 if(html&&html.trim()||text&&text.trim()){e.preventDefault();addRichBox(html&&html.trim()?sanitizeHtml(html):textToHtml(text),lastCanvasPoint());toast('已粘贴为文本框，格式已保留');return;}
 if(S.clipboard?.length){e.preventDefault();pasteClipboard();}
});
let lastPointer=null;window.addEventListener('pointermove',e=>{lastPointer={clientX:e.clientX,clientY:e.clientY};},{passive:true});
function lastCanvasPoint(){const ws=$('#workspace');if(!lastPointer||!ws||!page())return null;const r=ws.getBoundingClientRect();if(lastPointer.clientX<r.left||lastPointer.clientX>r.right||lastPointer.clientY<r.top||lastPointer.clientY>r.bottom)return null;const q=point(lastPointer);if(!page().infinite&&(q.x<0||q.y<0||q.x>page().width-40||q.y>page().height-20))return null;return q;}
window.addEventListener('beforeunload',e=>{finishText();if(!closing&&(pending.size||saving)){void flush();e.preventDefault();e.returnValue='';}});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')run(flush);});
function makeGuide(){return{id:uid(),title:'把想法，写下来',kind:'notebook',color:'olive',guide:true,folder:'',createdAt:Date.now(),updatedAt:Date.now(),favorite:true,lastPage:0,pages:[0,1,2].map(i=>({...newPage('guide'),guide:i}))};}
async function loadToolSettings(){const saved=await store.setting('inkOptions');if(saved)applyTools({...saved,tool:'pen'});const sm=await store.setting('scrollMode');if(sm==='single'||sm==='continuous')S.scrollMode=sm;const dock=await store.setting('toolbarDock');if(DOCKS.includes(dock))S.toolbarDock=dock;const mode=await store.setting('eraserMode');if(mode==='partial'||mode==='stroke')S.eraserMode=mode;const r=+await store.setting('splitRatio');if(r>=.25&&r<=.75)S.splitRatio=r;}
// The right-hand split pane is this same page in an iframe, opened with ?pane=split&doc=ID.
async function initEmbedded(){
 document.body.classList.add('embedded');try{if(window.parent.desktop)document.body.classList.add('caption-space');}catch{}
 try{S.docs=await store.all();S.folders=expanded(await store.setting('folders')||[],S.docs);S.penOnly=await store.setting('penOnly')||false;await loadToolSettings();useTheme(await store.setting('theme')||(NATIVE?DEFAULT_THEME:{...DEFAULT_THEME,preset:'ocean',seed:'#1b6ef3'}),false);
  window.__inknoteEmbed={docId:EMBED_DOC,flush:async()=>{finishText();await flush();},theme:t=>useTheme(t,false),applyTools:st=>applyTools(st),globalTools:on=>document.body.classList.toggle('global-tools',!!on)};
  await loadPlugins();
  if(!S.docs.some(d=>d.id===EMBED_DOC))throw new Error('这本笔记已不存在。');
  try{const h=host(),st=h?.toolState?.();if(st)applyTools(st);document.body.classList.toggle('global-tools',!!h?.hasToolbar?.());}catch{}
  await openDoc(EMBED_DOC);await fitIfOverflow();
 }catch(e){view.innerHTML=`<div class="boot boot-error"><img class="brand-logo boot-logo" src="icon.svg" alt="" aria-hidden="true"><h3>无法在分屏中打开</h3><p>${E(e.message)}</p><button class="btn tonal" data-action="home">${icon('close')}关闭分屏</button></div>`;}
}
async function init(){
 S.theme=applyTheme(DEFAULT_THEME,themeChanged).theme;themeChanged();
 try{new ResizeObserver(()=>document.body.classList.toggle('narrow-editor',view.clientWidth-(document.body.classList.contains('caption-space')?150:0)<=700)).observe(view);}catch{}
 if(EMBED)return initEmbedded();
 window.__inknoteHost={toolsChanged:st=>applyTools(st),toolState:()=>toolState(),hasToolbar:()=>!!document.querySelector('.toolbar.global'),download:(bytes,name,mime)=>download(bytes,name,mime),closeSplit:()=>run(closeSplit),swapSplit:()=>run(swapSplit),docSaved:id=>{scheduleSync('save',3000);return run(()=>reloadDoc(id));},toast:(m,e)=>toast(m,e)};
 view.innerHTML='<div class="boot"><img class="brand-logo boot-logo" src="icon.svg" alt="" aria-hidden="true"><p>正在打开墨页…</p></div>';
 try{S.docs=await store.all();S.folders=expanded(await store.setting('folders')||[],S.docs);S.penOnly=await store.setting('penOnly')||false;await loadToolSettings();useTheme(await store.setting('theme')||(NATIVE?DEFAULT_THEME:{...DEFAULT_THEME,preset:'ocean',seed:'#1b6ef3'}),false);
  await loadPlugins();
  if(!await store.setting('initialized')){const guide=makeGuide(),learning={id:uid(),title:'每周学习计划',kind:'notebook',color:'sand',folder:'',createdAt:Date.now(),updatedAt:Date.now()-300000,lastPage:0,pages:[makeCanvasPage('ruled',false,'plain',{title:'每周学习计划'}),makeCanvasPage('ruled',false,'plain')]},ideas={id:uid(),title:'灵感与随记',kind:'notebook',color:'blue',folder:'',createdAt:Date.now(),updatedAt:Date.now()-3600000,lastPage:0,pages:[makeCanvasPage('dot',false,'plain',{title:'灵感与随记'})]};
    learning.pages[0].annotations=[{id:uid(),type:'text',x:52,y:106,size:14,w:400,h:140,color:'#5f5a68',text:'这一周，给自己一点专注的时间。\n\n周一 / 阅读并整理一份课件\n\n周三 / 写下三个值得追问的问题\n\n周五 / 回顾本周的收获与想法'}];
    ideas.pages[0].annotations=[{id:uid(),type:'text',x:44,y:104,size:24,w:400,h:36,color:'#4f6b76',text:'好想法，值得被记住。'},{id:uid(),type:'text',x:46,y:150,size:13,w:400,h:40,color:'#7c8d92',text:'给突然出现的灵感，留一个位置。'}];
    for(const d of [guide,learning,ideas]){d.sample=d.updatedAt;await store.save(d);S.docs.push(d);}await store.setSetting('initialized',true);
  }
  renderLibrary();
  if(NATIVE)await startNative();
  if(window.desktop){document.body.classList.add('desktop');$('#windowbar').hidden=false;document.querySelectorAll('[data-window]').forEach(b=>b.onclick=()=>window.desktop.windowAction(b.dataset.window));startLibrarySync();window.desktop.onBeforeClose(async()=>{try{finishText();await flush();if(S.split)await closeSplit({reload:false});closing=true;window.desktop.closeReady(true);}catch(e){failure(e);window.desktop.closeReady(false);}});}
 }catch(e){window.desktop?.reportStartupError(e?.message||String(e));view.innerHTML=`<div class="boot boot-error"><img class="brand-logo boot-logo" src="icon.svg" alt="" aria-hidden="true"><h3>暂时无法打开本机笔记</h3><p>${E(e.message)}</p><p>请关闭后重新打开墨页。如仍无法启动，请保留错误信息和笔记数据。</p></div>`;failure(e);}
}
run(init);

