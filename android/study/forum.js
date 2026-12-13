function forum(){
 const page=doc.pages[0],folded=new Set();
 ensureDiscussionFloors(page);
 for(const n of page.comments)if(n.parentId)folded.add(n.parentId);
 let order=doc.order==='newest'?'newest':'top',layout,filter=false,uploading=false,live=true;
 const byId=id=>page.comments.find(n=>n.id===id);
 const first=()=>!page.postId;
 const initial=doc.draft;
 if(!initial||initial.pageId!==page.id||initial.parentId&&!byId(initial.parentId)||initial.edit&&!byId(initial.edit))doc.draft=discussionDraft(page);
 main.innerHTML='<div class="rail"><span class="rail-name">'+icon('chat')+' 讨论帖</span><div class="grow"></div>'+btn('undo','undo','撤销')+btn('redo','redo','重做')+btn('outline','note','楼层目录')+btn('backup','save','InkNote 备份')+'<input id="backup-file" type="file" accept="*/*" hidden>'+btn('new','plus','评论',true)+'</div>'+
 '<div class="stage forum"><div class="column"><div class="intro"><div class="eyebrow">'+(doc.folder?E(doc.folder)+' &nbsp; / &nbsp; ':'')+'创建于 '+E(formatTimestamp(doc.createdAt))+'</div><input id="title" aria-label="帖子标题" maxlength="160" placeholder="帖子标题"><div class="filters"><label>'+icon('search')+'<input id="query" type="search" placeholder="搜索本帖、回复和图片名"></label>'+btn('pending',null,'未解决',true)+'</div></div><section id="lead"></section><div class="sortbar"><strong id="stats"></strong>'+btn('top',null,'热门',true)+btn('newest',null,'最新',true)+'</div><section id="threads"></section></div></div>'+
 '<div class="compose"><div class="inner"><div id="target"></div><textarea id="composer" rows="2" maxlength="20000" placeholder="写下内容，或粘贴文字、公式和图片…"></textarea><div class="rich" id="preview" hidden></div><div id="attachments"></div><footer>'+btn('image','photo','添加图片',true)+btn('preview',null,'预览',true)+'<span class="grow" id="draft-info"></span><button id="submit" class="primary" data-act="publish"></button></footer><input type="file" id="files" accept="image/*" multiple hidden></div></div>';
 const query=$('#query'),input=$('#composer'),stage=$('.stage'),files=$('#files'),title=$('#title'),panel=$('#threads'),preview=$('#preview');
 title.value=doc.title;title.oninput=()=>{doc.title=title.value;persist()};
 title.onkeydown=e=>{if(e.key==='Enter')input.focus()};
 input.value=doc.draft.text;format(input);
 function target(){
  const d=doc.draft,edit=layout.get(d.edit),parent=layout.get(d.parentId);
  let send=edit?'保存修改':parent?'发布回复':first()?'发表主帖':'发表评论';
  $('#target').innerHTML='<strong>'+E(edit?'编辑 '+edit.label:parent?'回复 '+parent.label:first()?'主帖正文':'添加评论')+'</strong><small>'+E(parent?parent.node.body.slice(0,60):edit?'修改内容与配图':'')+'</small>'+(parent||edit?btn('cancel','close','取消'):'');
  input.placeholder=first()?'写下正文，或粘贴文字、公式和图片…':parent?'添加回复…':'添加评论…';
  $('#submit').innerHTML=icon('send')+send;
  $('#attachments').innerHTML=d.images.map((im,i)=>'<span><img src="'+picture(im)+'" alt="'+E(im.name)+'"><button data-act="drop" data-i="'+i+'" aria-label="移除图片">×</button></span>').join('');
  $('#draft-info').textContent=uploading?'正在处理图片':d.images.length?d.images.length+' / 12 张':d.text?'草稿':'';
  const transfer=$('[data-act=backup]');transfer.title=first()?'导入 InkNote 帖子':'导出 InkNote 帖子';transfer.setAttribute('aria-label',transfer.title);
  transfer.innerHTML=icon('save')+(first()?'导入帖子':'导出');
  main.classList.toggle('writing',first());$('#submit').disabled=uploading;
 }
 function render(){
  layout=discussionLayout(page);
  for(const key of ['top','newest'])$('[data-act='+key+']').classList.toggle('on',key===order);
  $('#stats').textContent='评论 '+Math.max(0,page.comments.length-1);
  const q=query.value.trim(),matches=matchingThreads(page,q).filter(n=>!filter||!n.resolved);
  const groups=new Map(),count=new Map();
  for(const row of layout.values()){
   if(!groups.has(row.threadId))groups.set(row.threadId,[]);
   groups.get(row.threadId).push(row);
   if(row.node.parentId)count.set(row.node.parentId,1+(count.get(row.node.parentId)||0))
  }
  const nodeView=entry=>{
   const {node:n,label,depth,parentLabel}=entry;
   return '<article data-id="'+E(n.id)+'" class="'+(depth?'reply':'root')+(n.resolved?' solved':'')+'">'+
    '<div class="meta"><span class="avatar">'+(n.id===page.postId?'帖':'我')+'</span><b>'+E(n.id===page.postId?'主帖':label)+'</b>'+(n.pinned?'<i>置顶</i>':'')+(n.resolved?'<i>已解决</i>':'')+
    (parentLabel?'<button data-act="parent">↖ '+E(parentLabel)+'</button>':'')+
    '<time>'+E(formatTimestamp(n.createdAt))+(n.updatedAt>n.createdAt?' · 已编辑':'')+'</time></div>'+
    (n.body?'<div class="rich">'+rich(n.body)+'</div>':'')+
    (n.images?.length?'<div class="pics">'+n.images.map((im,i)=>'<button data-act="zoom" data-i="'+i+'"><img loading="lazy" alt="'+E(im.name)+'" src="'+picture(im)+'"></button>').join('')+'</div>':'')+
    '<div class="post-actions"><button data-act="like" aria-label="点赞" aria-pressed="'+!!n.liked+'">'+icon('like')+(n.liked?' 1':'')+'</button>'+
    (n.id===page.postId?btn('new','chat','评论',true):btn('reply','reply','回复',true))+
    (count.get(n.id)&&!q?btn('fold',folded.has(n.id)?'unfold':'fold',folded.has(n.id)?count.get(n.id)+' 条回复':'收起',true):'')+
    '<div class="grow"></div>'+btn('options','more','更多操作')+'</div></article>'
  };
  const score=n=>Number(!!n.liked)*2+groups.get(n.id).length;
  const thread=root=>{
    const hidden=new Set(),visible=groups.get(root.id).filter(row=>{
     if(q)return true;
     if(hidden.has(row.node.parentId)||folded.has(row.node.parentId)){hidden.add(row.node.id);return false}
     return true
    });
    return '<section class="thread">'+renderCommentTree(visible,nodeView)+'</section>'
  };
  const lead=$('#lead'),post=byId(page.postId);
  lead.innerHTML=post&&(!q||matches.includes(post))?thread(post):'';
  panel.innerHTML=matches.filter(r=>r!==post).sort((a,b)=>
    Number(!!b.pinned)-Number(!!a.pinned)||(order==='top'?score(b)-score(a):0)||
    b.createdAt-a.createdAt||b.floorNumber-a.floorNumber
  ).map(thread).join('')||(first()?'':'<div class="empty">'+(q||filter?'没有匹配的评论':lead.innerHTML&&page.comments.length===1?'还没有评论，写下第一条吧':'')+'</div>');
  renderMath(lead);renderMath(panel);target()
 }
 function reveal(id){
  query.value='';filter=false;$('[data-act=pending]').classList.remove('on');
  let p=byId(id);while(p){folded.delete(p.id);p=byId(p.parentId)}
  render();const node=all('article').find(a=>a.dataset.id===id);
  node?.scrollIntoView({block:'nearest'});node?.animate([{background:'#dfedff'},{background:'transparent'}],{duration:1200})
 }
 function source(){
  input.hidden=false;preview.hidden=true;$('[data-act=preview]').textContent='预览';
  input.value=doc.draft.text;input.rows=first()?6:2;$('.md-tools').hidden=false;
 }
 function setDraft(d){doc.draft=d;source();target();persist()}
 function compose(id){
  const previous=doc.draft;
  if(previous.edit)doc.draft=doc.shelved||discussionDraft(page);
  const d=discussionDraft(page,id);
  d.text=doc.draft.text;d.images=doc.draft.images;delete doc.shelved;
  setDraft(d);input.focus()
 }
 async function attach(list){
  if(uploading||!list.length)return;
  const d=doc.draft;uploading=true;target();
  try{const result=await images(list,d.images);if(live&&d===doc.draft){d.images=result;persist()}}
  catch(e){toast(e.message)}finally{if(live){uploading=false;target()}}
 }
 const backup=$('#backup-file');
 backup.onchange=async()=>{
   const f=backup.files[0];backup.value='';if(!f)return;
   try{
     if(f.size>40*1024*1024)throw Error('备份太大，请选择 40 MB 内的单帖文件');
     const next=readDiscussion(await f.text());if(!live)return;
     if(!first()||doc.draft.text||doc.draft.images.length)return toast('请在空白新帖中导入，以保留当前内容');
     teardown();doc=next;undo=[];redo=[];mount();persist()
   }catch(e){toast(e instanceof SyntaxError?'无法读取此备份，请选择 InkNote 的单帖文件':e.message)}
 };
 files.onchange=()=>{attach(Array.from(files.files));files.value=''};
 input.oninput=()=>{doc.draft.text=input.value;persist();$('#draft-info').textContent=input.value?'草稿':''};
 input.onpaste=e=>{const pics=Array.from(e.clipboardData.files).filter(f=>f.type.startsWith('image/'));if(pics.length){e.preventDefault();attach(pics)}};
 query.oninput=render;
 function submit(){
  if(uploading)return;
  const d=doc.draft;
  if(!doc.title.trim()){title.focus();return toast('请填写帖子标题')}
  if(!d.text.trim()&&!d.images.length)return toast('请写下内容或添加图片');
  if(d.text.trim().length>20000)return toast('每条内容最多 20000 字');
  
  checkpoint();
  try{
   let n;
   if(d.edit){n=byId(d.edit);n.images=validateImages(d.images);editComment(page,n.id,d.text)}
   else {n=publishDiscussionDraft(page,d);if(first())page.postId=n.id}
   setDraft(doc.shelved||discussionDraft(page));delete doc.shelved;persist();reveal(n.id);input.blur()
  }catch(e){undo.pop();toast(e.message)}
 }
 function perform(a,b,n){
  if(a==='options'){
   const list=[['edit','edit','编辑']];
   if(n.id!==page.postId){
    if(!n.parentId)list.push(['pin','pin',n.pinned?'取消置顶':'置顶'],['solve','check',n.resolved?'重新打开':'标记已解决']);
    list.push(['delete','trash','删除'])
   }
   modal('<div class="question post-menu">'+list.map(t=>btn(...t,true)).join('')+btn('dismiss','close','取消',true)+'</div>',
     action=>{pop.close();perform(action,b,n)});
   return
  }
  if(uploading)return;
  switch(a){
   case 'undo':case 'redo':return travel(a==='undo');
   case 'like':checkpoint();n.liked=!n.liked;persist();render();break;
   case 'top':case 'newest':order=doc.order=a;persist();render();stage.scrollTop=0;break;
   case 'publish':return submit();
   case 'backup':if(first()){
     if(doc.draft.text||doc.draft.images.length)return toast('请在空白新帖中导入，以保留当前内容');
     backup.click()
   }else{try{downloadPost()}catch(e){toast(e.message)}}break;
   case 'preview':if(!preview.hidden){source();input.focus()}else{preview.innerHTML=rich(input.value)||'暂无文字';renderMath(preview);input.hidden=true;$('.md-tools').hidden=true;preview.hidden=false;b.textContent='继续写'}break;
   case 'image':files.click();break;
   case 'drop':doc.draft.images.splice(+b.dataset.i,1);target();persist();break;
   case 'new':compose(null);break;
   case 'cancel':if(doc.draft.edit){const last=doc.shelved||discussionDraft(page);delete doc.shelved;setDraft(last)}else compose(null);break;
   case 'reply':compose(n.id);break;
   case 'parent':reveal(n.parentId);break;
   case 'fold':if(folded.has(n.id))folded.delete(n.id);else folded.add(n.id);render();break;
   case 'pending':filter=!filter;b.classList.toggle('on',filter);render();break;
   case 'zoom':gallery(n.images,+b.dataset.i);break;
   case 'edit':if(!doc.draft.edit)doc.shelved=doc.draft;
    setDraft({...discussionDraft(page),edit:n.id,text:n.body,images:[...n.images]});input.focus();break;
   case 'solve':case 'pin':checkpoint();const key=a==='pin'?'pinned':'resolved';n[key]=!n[key];persist();render();break;
   case 'delete':if(n.id===page.postId)return toast('主楼可编辑。删除整帖请在文档库中操作。');
    ask('删除 '+layout.get(n.id).label+' 及其下的全部回复？',()=>{
     checkpoint();removeComment(page,n.id);
     for(const d of [doc.draft,doc.shelved])if(d){if(d.parentId&&!byId(d.parentId))d.parentId=null;if(d.edit&&!byId(d.edit))delete d.edit}
     persist();render()
    });break;
   case 'outline':modal('<div class="question"><footer>楼层目录<span class="grow"></span>'+btn('dismiss','close','关闭')+'</footer>'+roots(page).map(r=>'<button class="toc" data-act="'+E(r.id)+'"><b>'+r.floorNumber+'楼</b> '+E(r.body.slice(0,48)||'图片')+'</button>').join('')+'</div>',id=>{pop.close();reveal(id)});break;
  }
 }
 actions(main,(a,b)=>perform(a,b,byId(b.closest('article')?.dataset.id)));
 source();render();teardown=()=>{live=false;main.onclick=null;main.classList.remove('writing')}
}
