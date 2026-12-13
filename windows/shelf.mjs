import {leaf,ancestors,parentOf,within} from './folders.mjs';
import {escapeHTML as E} from './core.mjs';
import {icon} from './icons.mjs';

const paths={
 home:'M3 10 12 3l9 7v10h-6v-7H9v7H3z',book:'M5 3h14v18H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 0v18m3-13h6',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',
 star:'m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
 folder:'M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2z',
 plus:'M12 4v16M4 12h16',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
 edit:'M12 5H5Q3 5 3 7v12q0 2 2 2h12q2 0 2-2v-7M9 15l1-4 9-9 3 3-9 9z',
 file:'M6 2h8l5 5v15H5V2zm8 0v6h5',post:'M3 4h18v13H9l-6 4zM7 9h10M7 13h6',
 grid:'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
 list:'M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13',
 draw:'M3 6h18M3 12h14M3 18h18',upload:'M12 16V3m-5 5 5-5 5 5M3 14v6h18v-6',
 more:'M5 12h.2M12 12h.2M19 12h.2',settings:'M3 6h3m4 0h11M3 12h11m4 0h3M3 18h5m4 0h9M6 4h4v4H6zm8 6h4v4h-4zm-6 6h4v4H8z',
 sidebar:'M2 4h20v16H2zM9 4v16',down:'m7 10 5 5 5-5',matrix:'M3 7l9-5 9 5-9 5zM3 12l9 5 9-5M3 17l9 5 9-5'
};
export function glyph(id){
 return Object.hasOwn(paths,id)?'<svg aria-hidden="true" class="gx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(id==='more'?3.6:1.8)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[id]+'"/></svg>':icon(id);
}
const btn=(action,ic,label,value='')=>'<button type="button" class="gx-action" data-action="'+action+'" data-value="'+E(value)+'" title="'+E(label)+'" aria-label="'+E(label)+'">'+glyph(ic)+'</button>';
const symbol={plain:'book',time:'clock',discussion:'post',matrix:'matrix',all:'home',recent:'clock',favorites:'star'};
function entry(d,detail,kind,relative){
 const sheet=d.pages[0]||{};
 const style=d.kind==='discussion'?'post':d.kind==='pdf'?'pdf':d.kind==='ebook'?'read':sheet.portable==='infinite'?'plane':sheet.infinite?'free':'bound';
 const texture=['ruled','grid','dot'].includes(sheet.template)?sheet.template:'blank';
 const hue={olive:'#458474',pink:'#bc647c',sand:'#bd8445',blue:'#3669ab'}[d.color]||'#426793';
 const mark=style==='post'?'post':style==='plane'?'grid':style==='free'?'draw':style==='pdf'?'file':'book';
 return `<article tabindex="0" role="button" data-action="open" data-id="${E(d.id)}" aria-label="打开 ${E(d.title)}" class="gx-record">
 <div class="gx-cover gx-${style} gx-${texture}" style="--hue:${hue}">
 ${d.favorite?'<i>★</i>':''}<span>${glyph(mark)}<strong>${E(d.title)}</strong></span></div>
 <div class="gx-info"><h3>${E(d.title)}</h3><small>${E(detail?.hit||((kind.missing?'需要插件 · ':'')+kind.label+' · '+relative(d.updatedAt)))}</small></div>
 <button class="gx-options" title="更多操作" aria-label="${E(d.title)} 的更多操作" data-action="doc-menu" data-id="${E(d.id)}">${glyph('down')}</button></article>`;
}
export function library({state:s,items,matches,nav,inView,title,typeInfo,relative}){
 const row=([id,ic,name])=>`<button data-action="view" data-value="${E(id)}" aria-current="${s.view===id?'page':'false'}">${glyph(symbol[id]||ic)}<span>${E(name)}</span><small>${s.docs.filter(d=>inView(d,id)).length||''}</small></button>`;
 const option=(v,n)=>'<option value="'+v+'" '+(s.sort===v?'selected':'')+'>'+n+'</option>';
 const current=s.view.startsWith('folder:')?s.view.slice(7):'';
 const children=new Map();
 for(const path of s.folders){
  const parent=parentOf(path);
  if(!children.has(parent))children.set(parent,[]);
  children.get(parent).push(path);
 }
 const tree=(parent,depth=0)=>(children.get(parent)||[]).map(path=>{
  const open=!s.folded.has(path);
  return `<div class="gx-branch" style="padding-left:${Math.min(depth,6)*10}px">
   ${children.has(path)?btn('folder-fold','down',open?'折叠':'展开',path):'<i></i>'}
   ${row(['folder:'+path,'folder',leaf(path)])}${btn('folder-menu','more',leaf(path)+' 的操作',path)}
   </div>${open?tree(path,depth+1):''}`;
 }).join('');
 const crumb=path=>`<button data-action="view" data-value="${path?'folder:'+E(path):'all'}">${E(leaf(path)||'我的文档')}</button>`;
 const subfolders=s.query||(!current&&s.view!=='all')?[]:children.get(current)||[];
 return `<aside class="gx-nav"><div class="gx-logo drag"><img width="30" height="30" src="icon.svg" alt=""><b>InkNote</b></div>
 <nav>${nav.map(row).join('')}
 <h4>文件夹 ${btn('new-folder','plus',current?'新建子文件夹':'新建文件夹')}</h4>${tree('')}</nav>
 <footer><button id="exchange-status" data-action="exchange">${glyph('folder')}<span class="exchange-text">笔记库文件夹</span></button>
 <button data-action="settings">${glyph('settings')}偏好设置</button></footer></aside>
 <main class="gx-main"><header class="gx-head drag">${btn('gx-sidebar','sidebar','切换侧栏')}<b>文档</b>
 <label>${glyph('search')}<input type="search" id="library-search" placeholder="搜索文档" aria-label="搜索文档" value="${E(s.query)}"></label>
 ${btn('theme','palette','配色与外观')}${btn('help','help','帮助')}${btn('settings','gear','设置')}</header>
 <section class="gx-scroll">${current?`<div class="gx-crumbs">${['',...ancestors(current)].map(crumb).join(' › ')}${btn('folder-menu','more','当前文件夹操作',current)}</div>`:''}<div class="gx-heading"><h1>${E(s.query?'搜索结果':s.view==='all'?'我的文档':current?leaf(current):title)}</h1>
 <select id="sort-select" aria-label="排序方式">${option('updated','最近编辑')}${option('created','创建时间')}${option('title','名称')}</select>
 <div class="gx-segment" data-list="${s.list}">${btn('layout','grid','网格','grid')}${btn('layout','list','列表','list')}</div></div>
 <div id="documents" class="gx-books ${s.list?'gx-list':''}">
 ${s.query?'':'<button class="gx-new" data-action="new-chooser"><span>'+glyph('plus')+'</span>新建</button>'}
 ${subfolders.map(p=>`<div class="gx-directory"><button data-action="view" data-value="folder:${E(p)}">${glyph('folder')}<strong>${E(leaf(p))}</strong></button>${btn('folder-menu','more','管理文件夹',p)}</div>`).join('')}
 ${items.map(d=>entry(d,matches.get(d.id),typeInfo(d),relative)).join('')}
 ${!items.length&&s.query?'<p>没有找到匹配的文档</p>':''}</div></section></main>`;
}

export function createMenu(anchor,extras,select){
 const menu=document.createElement('div');
 menu.className='gx-popover';menu.popover='auto';menu.setAttribute('role','menu');
 const choices=[['a4','edit','新建笔记本'],['quick','file','快速笔记'],['free','draw','自由笔记画布'],['discussion','post','新建讨论帖'],['infinite','grid','新建画布'],...extras,['import','upload','导入 PDF 或其他文件'],['new-folder','folder','新建文件夹']];
 choices.forEach(([id,ic,title])=>{
   const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');
   b.dataset.create=id;b.innerHTML=glyph(ic)+E(title);
   b.onclick=()=>{menu.hidePopover();select(id);};menu.append(b);
 });
 document.body.append(menu);menu.showPopover();
 const r=anchor?.getBoundingClientRect?.()||{left:36,top:80};
 menu.style.left=Math.max(8,Math.min(innerWidth-menu.offsetWidth-12,r.left))+'px';
 menu.style.top=Math.max(8,Math.min(innerHeight-menu.offsetHeight-12,r.top))+'px';
 menu.ontoggle=()=>{if(!menu.matches(':popover-open'))menu.remove();};
 menu.onkeydown=e=>{
   if(!['ArrowUp','ArrowDown'].includes(e.key))return;
   e.preventDefault();const list=[...menu.children];list[(list.indexOf(document.activeElement)+(e.key==='ArrowUp'?-1:1)+list.length)%list.length].focus();
 };
 menu.firstElementChild.focus();
}
