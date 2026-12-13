const {uid,escapeHTML:E,newPage}=modules.core;
const {roots,editComment,removeComment,formatTimestamp,validateImages}=modules.comments;
const {discussionLayout,discussionStats,matchingThreads,discussionDraft,publishDiscussionDraft,ensureDiscussionFloors,createDiscussion}=modules.discussion;
const {postHtml,renderMath,htmlToMarkdown}=modules.richtext;
const {readCommentImage}=modules['comment-images'];
const {renderCommentTree}=modules['comment-tree-view'];
const $=(s,root=document)=>root.querySelector(s), all=(s,root=document)=>Array.from(root.querySelectorAll(s));
const native=window.StudyHost, main=$('main'), pop=$('#pop');
const paths={
like:'M7 10H3v11h4m0-11 5-7c3 0 3 2 2 6h5a2 2 0 0 1 2 2l-2 8a3 3 0 0 1-3 2H7z',
select:'M8 3H3v5M16 3h5v5M3 16v5h5M16 21h5v-5M12 3v.1M12 21v.1M3 12v.1M21 12v.1',undo:'M9 5L3 11l6 6M4 11h10a6 6 0 0 1 6 6v1',redo:'M15 5l6 6-6 6M20 11H10a6 6 0 0 0-6 6v1',
photo:'M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5M15 8h.5v.5H15z',send:'M3 3l18 9-18 9 3-9zM6 12h15',
edit:'M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4',trash:'M4 6h16M9 3h6M6 6l1 15h10l1-15M10 10v7M14 10v7',
fold:'M5 14l7-7 7 7',unfold:'M5 9l7 7 7-7',back:'M15 5l-7 7 7 7',close:'M6 6l12 12M18 6L6 18',
search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',chat:'M3 4h18v13H10l-6 4v-4H3zM7 9h10M7 13h6',
text:'M4 8V4h16v4M12 5v15M8 20h8',highlight:'M4 16l9-13 7 5-9 13zM4 21h7M8 12l6 5',
erase:'M3 14L14 3l7 7-11 11H9zM7 10l7 7M9 21h12',move:'M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3',
space:'M3 12h18M12 2v7M8 6l4-4 4 4M12 15v7M8 18l4 4 4-4',paper:'M4 3h16v18H4zM8 3v18M4 9h16M4 15h16',
top:'M4 4h16M12 21V8M6 14l6-6 6 6',plus:'M5 12h14M12 5v14',minus:'M5 12h14',
copy:'M8 8h13v13H8zM4 15H3V3h12v1',pin:'M8 4h8M9 4v7l-4 4h14l-4-4V4M12 15v6',
check:'M4 12l5 5L20 6',more:'M5 12h.3m6.5 0h.3m6.5 0h.3',reply:'M9 5l-6 6 6 6M4 11h9q7 0 8 8',
save:'M4 13v7h16v-7M12 3v12M7 10l5 5 5-5',note:'M3 4h18v16H3zM8 4v16M11 9h6M11 13h5'};
function icon(k){return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[k]+'"/></svg>'}
function btn(a,k,l,show=false){return '<button type="button" title="'+l+'" aria-label="'+l+'" data-act="'+a+'">'+(k?icon(k):'')+(show?l:'')+'</button>'}
function actions(root,cb){root.onclick=e=>{let b=e.target.closest('[data-act]');if(b) cb(b.dataset.act,b,e)}}
let timer;function toast(t){$('#toast').textContent=t;clearTimeout(timer);timer=setTimeout(()=>$('#toast').textContent='',2800)}
function modal(html,handle){pop.innerHTML=html;actions(pop,(a,b)=>{if(a==='dismiss')pop.close();else handle(a,b)});if(!pop.open)pop.showModal()}
function ask(msg,fn){modal('<div class="question"><b>'+E(msg)+'</b><footer>'+btn('dismiss',null,'取消',true)+btn('yes','check','确定',true)+'</footer></div>',a=>{if(a==='yes'){pop.close();fn()}})}
function picture(im){return im && /^data:image\/(gif|jpeg|png|webp);base64,[\w+/=]+$/i.test(im.src)?im.src:''}
function gallery(list,i=0){
 const paint=()=>{const im=list[i];modal('<div class="viewer"><footer>'+btn('prev','back','上一张')+'<span>'+E(im.name)+' · '+(i+1)+' / '+list.length+'</span>'+btn('next','redo','下一张')+btn('dismiss','close','关闭')+'</footer><div class="zoom"><img alt="图片" src="'+picture(im)+'"></div></div>',a=>{i=(i+list.length+(a==='prev'?-1:1))%list.length;paint()});$('.zoom img').onclick=e=>e.target.classList.toggle('actual')};paint()
}
async function images(files,existing=[]){
 const result=[...existing];
 if(result.length+files.length>12)throw Error('每条内容最多 12 张图片');
 for(const file of files){
  let im=await readCommentImage(file);
  if(im.src.length>600000||Math.max(im.width,im.height)>2048){
   const pic=new Image();pic.src=im.src;await pic.decode();
   const r=Math.min(1,1800/Math.max(im.width,im.height)),c=document.createElement('canvas');
   c.width=Math.round(im.width*r)||1;c.height=Math.round(im.height*r)||1;c.getContext('2d').drawImage(pic,0,0,c.width,c.height);
   im={...im,width:c.width,height:c.height,src:c.toDataURL('image/webp',0.84)}
  }
  result.push(im)
 }
 return validateImages(result)
}
function rich(text){
 const s=String(text||'').trim();
 const raw=!/[$\u0060]/.test(s)&&!s.includes('\\[')&&!s.includes('\\(')&&!/[\u4e00-\u9fff]/.test(s)&&(/\\(?:frac|sqrt|begin|sum|prod|lim|int|alpha|theta|pi|vec|log|sin|cos)\b/.test(s)||/^[\w\s.+*/=(){}^-]+\^(\{|\d)/.test(s));
 try{return postHtml(raw?'$$'+s+'$$':text)}catch{return E(text)}
}
function pasteFormatted(e,field){
 const data=e.clipboardData;if(!data)return;
 const text=data.getData('text/plain'),html=data.getData('text/html');
 if(!html)return;
 // Browser clipboards often include a highlighted HTML copy of literal TeX.
 // In that case preserve the plain source instead of escaping backslashes twice.
 if(/\\(?:frac|sqrt|sum|int|begin|[([])|\$[^$]+\$/.test(text)&&!/<annotation\b/i.test(html))return;
 const md=htmlToMarkdown(html);if(!md)return;
 e.preventDefault();field.setRangeText(md,field.selectionStart,field.selectionEnd,'end');
 field.dispatchEvent(new Event('input',{bubbles:true}))
}
function format(field){
 markdownTools(field);
 field.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();$('#submit')?.click()}})
}
const clamp=(x,l,h)=>Math.max(l,Math.min(h,x));
let doc,db,undo=[],redo=[],teardown=()=>{},previewId='';
function persist(){
 if(native){
   const ok=native.commit(JSON.stringify(doc));
   $('#error').hidden=ok;
   if(!ok)$('#error').textContent='当前文档超过保存上限，请移除部分图片或撤销最后的操作。';
 }else if(db){
   const tx=db.transaction('docs','readwrite');tx.objectStore('docs').put(doc,previewId);
   tx.onabort=()=>toast('浏览器没有足够空间保存修改')
 }
}
function checkpoint(){
 const copy=JSON.stringify(doc);
 undo.push(copy);redo=[];
 let n=0;for(let i=undo.length-1;i>=0;i--){n+=undo[i].length;if(i<undo.length-35||n>12000000&&i<undo.length-1){undo.splice(0,i+1);break}}
}
function travel(toPast){
 const src=toPast?undo:redo,dest=toPast?redo:undo;
 if(!src.length)return toast(toPast?'没有可撤销的操作':'没有可重做的操作');
 const pos=$('.stage')?.scrollTop||0;
 dest.push(JSON.stringify(doc));const floor=doc.pages?.[0]?.nextFloorNumber||1;
 const oldDraft=doc.draft,view=doc.viewY;
 teardown();doc=JSON.parse(src.pop());
 if(doc.kind==='discussion'){
   doc.pages[0].nextFloorNumber=Math.max(floor,doc.pages[0].nextFloorNumber||1);
   if(oldDraft?.text||oldDraft?.images?.length)doc.draft=oldDraft;
   else if(doc.pages[0].postId){doc.draft=discussionDraft(doc.pages[0]);delete doc.shelved}
 }else doc.viewY=view||0;
 persist();mount();$('.stage').scrollTop=pos
}
function fresh(kind,title){
 const now=Date.now();
 if(kind==='board')return {kind,title,createdAt:now,blocks:[],ink:[],ruling:'ruled',spacing:28,margin:true,stamp:true,width:0};
 return {kind:'discussion',title,createdAt:now,folder:'',pages:[{...newPage('blank'),comments:[],timeCanvas:true,canvasCreatedAt:now,discussionPost:true,nextFloorNumber:1}]}
}
function mount(){main.innerHTML='';if(doc.kind==='discussion')forum();else if(doc.kind==='board')board();else throw Error('无法识别文档类型')}
function sample(kind){
 if(kind==='discussion'){
 const d=createDiscussion('为什么天空是蓝色的？','物理 · 光学',Date.now()-5400000,'## 从一束白光说起\n日光穿过大气层时，短波光更容易被散射。这种现象叫作 **瑞利散射**。\n\n$$I \\propto \\frac{1}{\\lambda^4}$$\n\n波长从 650 nm 变成 450 nm，散射强度会如何变化？');
 const p=d.pages[0],add=(id,t)=>publishDiscussionDraft(p,discussionDraft(p,id),t,Date.now()-3600000);
 const r=add(p.postId,'蓝光的散射约是红光的 **4.35 倍**。');add(r.id,'代入 $(650/450)^4$，结果确实在 4 和 5 之间。');add(null,'**日落为什么是橙红色？**\n光穿过更长的大气路径，蓝光在到达我们之前就已大量散射。');return d
 }
 const b=fresh(kind,'光的散射 · 课堂手记');
 b.width=980;b.blocks=[{id:uid(),x:96,y:147,w:434,text:'## 瑞利散射\n空气分子比可见光波长小得多。当光照射到它们时，散射光强度与波长的四次方成反比。\\n\\n$$I \\\\propto \\\\frac{1}{\\\\lambda^4}$$'.replaceAll('\\\\','\\').replaceAll('\\n','\n')},{id:uid(),x:595,y:174,w:288,text:'**课后思考**\n\n为什么日落时的天空偏红？\n\n- 光程变长\n- 短波光散射更多',tone:'lemon'}];
 if(innerWidth>=680){
   b.ink.push({color:'#196ed4',size:2.1,min:186,max:192,pts:[{x:102,y:187,p:.4},{x:158,y:186,p:.5},{x:198,y:189,p:.35}]});
   b.blocks.push({id:uid(),x:96,y:403,w:486,text:'**小实验**\n向清水中加入几滴牛奶，用手电从侧面照射，分别从侧面和对面观察光的颜色。'})
 }
 if(innerWidth<680){b.width=Math.max(340,innerWidth);b.blocks.forEach((n,i)=>{n.x=36;n.w=b.width-51;n.y=134+i*250})}
 return b
}
async function preview(id){
 teardown();teardown=()=>{};undo=[];redo=[];previewId=id;
 const kind=id.includes('board')?'board':'discussion';
 let saved;if(db)saved=await new Promise(ok=>{const req=db.transaction('docs').objectStore('docs').get(id);req.onsuccess=()=>ok(req.result);req.onerror=()=>ok(null)});
 if(id!==previewId)return;
 doc=saved||(id.startsWith('new')?fresh(kind,''):sample(kind));
 $('#tabs').innerHTML='<strong>GoodNotesX</strong>'+[['discussion','chat','讨论帖'],['board','note','自由笔记'],['newdiscussion','plus','写帖子'],['newboard','plus','新画布']].map(([a,k,l])=>btn(a,k,l,true)).join('');
 $('#tabs [data-act="'+id+'"]').classList.add('on');actions($('#tabs'),a=>preview(a));mount()
}
async function boot(){
 document.addEventListener('click',e=>{const a=e.target.closest('a');if(a){e.preventDefault();modal('<div class="question"><b>链接地址</b><textarea readonly>'+E(a.getAttribute('href'))+'</textarea>'+btn('dismiss','close','关闭')+'</div>')}})
 document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!e.target.matches('textarea,input')){e.preventDefault();travel(!e.shiftKey)}})
 if(native){
   $('#tabs').remove();doc=JSON.parse(native.load());
   const init=doc.init;if(init)doc=fresh(doc.kind,doc.title);
   mount();if(init)persist();return
 }
 try{db=await new Promise((ok,no)=>{let r=indexedDB.open('gnx-study-63',1);r.onupgradeneeded=()=>r.result.createObjectStore('docs');r.onsuccess=()=>ok(r.result);r.onerror=no})}catch{toast('当前浏览器无法保存预览')}
 await preview('discussion')
}
