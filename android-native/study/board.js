// World coordinates are independent of the viewport. There is no document height or page count.
function board(){
 doc.blocks=doc.blocks.filter(b=>b.image||b.text.trim());
 for(const b of doc.blocks)delete b.fresh;
 let tool='text',ink='#1f3450',size=2.6,zoom=1,scale=1,left=0,panX=0,top=doc.viewY||0;
 let gesture=null,pinch=null,active=null,editing=false,live=true,raf=0,penOnly=!!doc.penOnly;
 const pointers=new Map();
 main.innerHTML='<div class="rail boardbar">'+btn('undo','undo','撤销')+btn('redo','redo','重做')+'<em></em>'+
 btn('text','text','文字')+btn('pen','edit','钢笔')+btn('highlight','highlight','荧光笔')+btn('erase','erase','橡皮擦')+btn('select','select','框选并移动')+btn('move','move','移动画布')+btn('space','space','插入空白')+btn('image','photo','插入图片')+
 '<em></em>'+['#1f3450','#196ed4','#cf4055','#2b956f'].map(c=>'<button class="swatch" title="墨色 '+c+'" data-act="color" data-color="'+c+'" style="--dot:'+c+'"></button>').join('')+
 '<button data-act="size" title="笔宽">2.6</button><span class="grow"></span>'+btn('paper','paper','纸张选项',true)+'</div>'+
 '<div id="formatRow" hidden></div><div class="stage board"><div class="desk"><div class="world"><div class="page-head"><input maxlength="160" id="title" placeholder="无标题" aria-label="页面标题"><time></time></div><div id="blocks"></div></div><canvas id="ink"></canvas><div id="selection" hidden></div><div id="gap" hidden></div></div><div class="zoomBar">'+btn('top','top','回顶部')+btn('minus','minus','缩小')+'<button data-act="fit" title="适应窗口">100%</button>'+btn('plus','plus','放大')+btn('end','unfold','最后一条笔记')+'</div></div><input type="file" id="files" accept="image/*" multiple hidden>';
 const desk=$('.desk'),world=$('.world'),blocks=$('#blocks'),cn=$('#ink'),ctx=cn.getContext('2d'),title=$('#title'),gap=$('#gap'),files=$('#files');
 const selection=$('#selection');let group=null;
 function box(rect){
   selection.hidden=!rect;if(!rect)return;
   Object.assign(selection.style,{left:(left+rect.x*scale)+'px',top:(rect.y-top)*scale+'px',width:rect.w*scale+'px',height:rect.h*scale+'px'})
 }
 function rectangle(a,b){
   return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)}
 }
 function inside(p,r){return p.x>=r.x&&p.x<=r.x+r.w&&p.y>=r.y&&p.y<=r.y+r.h}
 function pick(r){
   const blocks=doc.blocks.filter(b=>inside({x:b.x+b.w/2,y:b.y+(card(b.id)?.offsetHeight||24)/2},r)||inside(b,r));
   const strokes=doc.ink.filter(s=>s.max>=r.y&&s.min<=r.y+r.h&&s.pts.some(q=>inside(q,r)));
   if(!blocks.length&&!strokes.length){group=null;box(null);return}
   let x=Infinity,y=Infinity,right=-Infinity,bottom=-Infinity;
   for(const b of blocks){x=Math.min(x,b.x);y=Math.min(y,b.y);right=Math.max(right,b.x+b.w);bottom=Math.max(bottom,b.y+(card(b.id)?.offsetHeight||24))}
   for(const s of strokes)for(const p of s.pts){x=Math.min(x,p.x);y=Math.min(y,p.y);right=Math.max(right,p.x);bottom=Math.max(bottom,p.y)}
   group={blocks,strokes,x,y,w:right-x,h:bottom-y};box(group)
 }
 function translate(dx,dy){
   dx=clamp(dx,-group.x,W-group.x-group.w);dy=Math.max(dy,-group.y);
   group.x+=dx;group.y+=dy;
   for(const b of group.blocks){b.x+=dx;b.y+=dy;position(card(b.id),b)}
   for(const s of group.strokes){s.min+=dy;s.max+=dy;for(const p of s.pts){p.x+=dx;p.y+=dy}}
   box(group);redraw()
 }
 const W=doc.width||Math.max(340,desk.clientWidth);doc.width=W;
 title.value=doc.title;title.oninput=()=>{doc.title=title.value;persist()};
 $('time').textContent=new Date(doc.createdAt).toLocaleString('zh-CN',{year:'numeric',month:'long',day:'numeric',weekday:'long',hour:'2-digit',minute:'2-digit',hour12:false});
 title.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addText(guideX(),130)}};
 const guideX=()=>doc.margin?Math.min(76,W*.092):20;
 const local=e=>{const r=desk.getBoundingClientRect();return {x:(e.clientX-r.left-left)/scale,y:(e.clientY-r.top)/scale+top,p:e.pointerType==='pen'?Math.max(.12,e.pressure):.5}};
 let saveTimer;
 function saveView(){doc.viewY=top;clearTimeout(saveTimer);saveTimer=setTimeout(()=>{if(live)persist()},350)}
 function rule(){
  const step=doc.spacing*scale,thin='1px';
  const line='linear-gradient(to bottom, #c5e1fa '+thin+', transparent '+thin+')';
  const cross='linear-gradient(to right, #c5e1fa '+thin+', transparent '+thin+')';
  const bs=step+'px '+step+'px',pos=left+'px '+(((125-top)*scale)%step)+'px';
  const bg=[];
  if(doc.margin)bg.push('linear-gradient(#ef8b8b,#ef8b8b) '+(left+(guideX()-5)*scale)+'px 0 / 1px 100% no-repeat');
  if(doc.ruling!=='blank'){
    bg.push((doc.ruling==='dot'?'radial-gradient(circle at 1px 1px,#a7cbe9 1px, transparent 1.5px)':line)+' '+pos+' / '+bs+' repeat');
    if(doc.ruling==='grid')bg.push(cross+' '+pos+' / '+bs+' repeat')
  }
  desk.style.background=bg.length?bg.join(',')+', white':'white';
  const head=$('.page-head');head.style.paddingLeft=guideX()+'px';
  head.style.background=doc.margin?'linear-gradient(90deg,white '+(guideX()-5)+'px,#ef8b8b '+(guideX()-5)+'px,#ef8b8b '+(guideX()-4)+'px,white '+(guideX()-4)+'px)':'white';
  $('time').hidden=!doc.stamp
 }
 function viewport(){
   const w=desk.clientWidth,h=desk.clientHeight,dpr=Math.min(devicePixelRatio||1,2);
   if(!w||!h)return;
   scale=w/W*zoom;
   panX=clamp(panX,0,Math.max(0,W-w/scale));top=Math.max(0,top);left=-panX*scale;
   const current=$('.selected textarea',blocks);
   if(current&&document.activeElement===current&&!gesture&&current.offsetHeight*scale<h*.78){
      const bottom=(selected().y-top+current.offsetHeight)*scale;
      if(bottom>h-48)top=Math.max(0,top+(bottom-h+56)/scale)
   }
   world.style.width=W+'px';world.style.transform='translate('+left+'px,'+(-top*scale)+'px) scale('+scale+')';
   if(cn.width!==Math.round(w*dpr)||cn.height!==Math.round(h*dpr)){cn.width=Math.round(w*dpr);cn.height=Math.round(h*dpr)}
   $('[data-act=fit]').textContent=Math.round(zoom*100)+'%';box(group);rule();paint()
 }
 function stroke(s){
   if(s.max<top-30||s.min>top+desk.clientHeight/scale+30)return;
   const pts=s.pts,p=pts[0];if(!p)return;
   ctx.strokeStyle=s.color;ctx.fillStyle=s.color;ctx.lineJoin='round';ctx.lineCap='round';
   if(s.marker){ctx.globalAlpha=.35;ctx.lineWidth=s.size;ctx.beginPath();ctx.moveTo(p.x,p.y);for(const q of pts)ctx.lineTo(q.x,q.y);ctx.stroke();ctx.globalAlpha=1;return}
   ctx.beginPath();ctx.arc(p.x,p.y,s.size*.5,0,Math.PI*2);ctx.fill();
   for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i];ctx.lineWidth=s.size*(.35+(a.p+b.p)*.65);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()}
 }
 function paint(){
  const d=cn.width/desk.clientWidth;ctx.resetTransform();ctx.clearRect(0,0,cn.width,cn.height);
  ctx.setTransform(scale*d,0,0,scale*d,d*left,-top*scale*d);
  for(const s of doc.ink)stroke(s);if(gesture?.s)stroke(gesture.s)
 }
 function redraw(){if(!raf)raf=requestAnimationFrame(()=>{raf=0;if(live)paint()})}
 function select(t){
   tool=t;group=null;box(null);
   if(t==='select')toast('框选笔迹和笔记，再拖动选区')
   for(const b of all('.boardbar button'))b.classList.toggle('on',b.dataset.act===t||b.dataset.color===ink);
   desk.dataset.mode=t;
   if(t==='space')toast('在想插入空白的位置向下拖动')
 }
 function card(id){return all('.block').find(el=>el.dataset.id===id)}
 function selected(){return doc.blocks.find(b=>b.id===active)}
 function position(el,b){el.style.left=b.x+'px';el.style.top=b.y+'px';el.style.width=b.w+'px'}
 function render(){
  blocks.replaceChildren();
  const formatRow=$('#formatRow');formatRow.replaceChildren();formatRow.hidden=true;
  for(const b of doc.blocks){
    const el=document.createElement('div');el.className='block'+(active===b.id?' selected':'')+(b.tone==='lemon'?' lemon':'');
    el.dataset.id=b.id;position(el,b);
    const isEditor=active===b.id&&editing&&!b.image;
    if(active===b.id)el.innerHTML='<div class="grip" data-handle="drag" title="拖动笔记">'+icon('move')+'<span></span><div data-handle="resize" title="调整宽度">↔</div></div>';
    if(b.image){
      const pic=new Image();pic.alt=b.image.name;pic.draggable=false;pic.src=picture(b.image);el.append(pic)
    }else if(isEditor){
      const area=document.createElement('textarea');area.value=b.text;area.setAttribute('aria-label','编辑笔记');area.placeholder='输入内容或粘贴公式…';area.rows=1;
      el.append(area);
      markdownTools(area);formatRow.append($('.md-tools',el));formatRow.hidden=false;
      const liveMath=document.createElement('div');liveMath.className='mathPreview rich';el.append(liveMath);
      const previewMath=()=>{
        liveMath.hidden=!/[$\\^]/.test(area.value);
        if(!liveMath.hidden){liveMath.innerHTML=rich(area.value);renderMath(liveMath)}
      };
      previewMath();
      let changed=false;
      const fit=()=>{area.style.height='1px';area.style.height=(area.scrollHeight+3)+'px'};
      area.oninput=()=>{if(!changed&&!b.fresh){checkpoint();changed=true}b.text=area.value;fit();previewMath();persist();
        const r=desk.getBoundingClientRect(),y=area.getBoundingClientRect().bottom-r.bottom;
        if(y>0&&area.clientHeight*scale<r.height*.85){top+=(y+48)/scale;viewport()}};
      area.onkeydown=e=>{if(e.key==='Escape'||e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();finish()}};
    }else{
      const div=document.createElement('div');div.className='rich';div.innerHTML=rich(b.text);renderMath(div);el.append(div)
    }
    if(active===b.id){
      const controls=document.createElement('div');controls.className='cardActions';
      controls.innerHTML=(isEditor?btn('done','check','完成'):b.image?btn('view','search','查看'):btn('type','edit','编辑'))+
       (!b.image?btn('tint','note','便签底色'):'')+btn('duplicate','copy','复制')+btn('remove','trash','删除');
      el.append(controls)
    }
    blocks.append(el);
    const area=$('textarea',el);if(area){area.style.height=(area.scrollHeight+3)+'px';area.focus({preventScroll:true});area.setSelectionRange(area.value.length,area.value.length)}
  }
 }
 function finish(){
  if(active===null)return;
  const b=selected();if(b){delete b.fresh;if(!b.image&&!b.text.trim())doc.blocks=doc.blocks.filter(t=>t!==b)}
  active=null;editing=false;render();persist()
 }
 function addText(x,y){
  finish();checkpoint();
  const start=clamp(x,4,W-130);
  const b={id:uid(),x:start,y:Math.max(54,y),w:Math.min(W-start-6,Math.max(235,W*.45)),text:'',fresh:true};
  doc.blocks.push(b);active=b.id;editing=true;render()
 }
 function erase(p){
  doc.ink=doc.ink.filter(s=>s.min>p.y+30||s.max<p.y-30||!s.pts.some((q,i)=>modules.core.distanceToSegment(p,s.pts[i-1]||q,q)<(12/scale+s.size/2)));
  redraw()
 }
 function pan(z,x,y){
  const a=panX+x/scale,b=top+y/scale;
  zoom=clamp(z,1,4);scale=desk.clientWidth/W*zoom;
  panX=a-x/scale;top=b-y/scale;viewport();saveView()
 }
 function addSpace(at,amount){
  if(amount<3)return;
  checkpoint();
  for(const b of doc.blocks)if(b.y>=at)b.y+=amount;
  for(const s of doc.ink)if(s.min>=at){s.min+=amount;s.max+=amount;for(const v of s.pts)v.y+=amount}
  render();paint();persist()
 }
 function pair(){
  const [a,b]=Array.from(pointers.values()),r=desk.getBoundingClientRect();
  return {x:(a.x+b.x)/2-r.left,y:(a.y+b.y)/2-r.top,len:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}
 }
 desk.onpointerdown=e=>{
  if(e.button!==0||e.target.closest('input,textarea,button,a'))return;
  if(gesture?.stylus&&e.pointerType==='touch')return;
  const p=local(e),block=e.target.closest('.block'),id=block?.dataset.id,handle=e.target.closest('[data-handle]')?.dataset.handle;
  e.preventDefault();desk.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size>1){if(gesture?.origin||gesture?.start||gesture?.kind==='erase')persist();gesture=null;gap.hidden=true;pinch={...pair(),zoom,top,panX,scale};paint();return}
  const kind=e.pointerType==='touch'&&penOnly&&['pen','highlight','erase'].includes(tool)?'move':tool;
  const g=gesture={kind,id,p,x:e.clientX,y:e.clientY,top,panX,stylus:e.pointerType==='pen'};
  if(handle&&selected()){g.kind=handle;g.start={...selected()};return}
  if(kind!=='text')finish();
  if(kind==='select'){
    if(group&&inside(p,group)){g.kind='group';g.origin={x:group.x,y:group.y}}
    else{group=null;box(null)}
    return
  }
  if(kind==='pen'||kind==='highlight'){
    g.s={pts:[p],min:p.y,max:p.y,color:kind==='highlight'&&ink==='#1f3450'?'#ffd333':ink,size:kind==='pen'?size:Math.max(12,size*5),marker:kind==='highlight'};redraw()
  }else if(kind==='erase'){checkpoint();erase(p)}
 };
 desk.onpointermove=e=>{
  if(!pointers.has(e.pointerId))return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pinch&&pointers.size>=2){
    const a=pair();zoom=clamp(pinch.zoom*a.len/pinch.len,1,4);scale=desk.clientWidth/W*zoom;
    top=pinch.top+pinch.y/pinch.scale-a.y/scale;panX=pinch.panX+pinch.x/pinch.scale-a.x/scale;viewport();saveView();return
  }
  const g=gesture;if(!g)return;
  const p=local(e),dx=(e.clientX-g.x)/scale,dy=(e.clientY-g.y)/scale;
  if(!g.moved&&Math.hypot(dx,dy)*scale>4){g.moved=true;if(g.start||g.origin)checkpoint();else if(active&&g.kind==='text')finish()}
  if(g.s){const events=e.getCoalescedEvents?.()||[];
   for(const evt of events.length?events:[e]){
    const q=local(evt),prev=g.s.pts.at(-1);if(Math.hypot(q.x-prev.x,q.y-prev.y)*scale<.55)continue;
    q.x=clamp(q.x,0,W);q.y=Math.max(0,q.y);g.s.pts.push(q);g.s.min=Math.min(g.s.min,q.y);g.s.max=Math.max(g.s.max,q.y)}redraw()}
  else if(g.kind==='select')box(rectangle(g.p,p));
  else if(g.kind==='group'&&g.moved)translate(g.origin.x+dx-group.x,g.origin.y+dy-group.y);
  else if(g.kind==='erase')erase(p);
  else if(g.kind==='space'){gap.hidden=false;gap.style.top=(g.p.y-top)*scale+'px';gap.style.height=Math.max(0,dy*scale)+'px'}
  else if(g.start&&g.moved){
   const b=selected(),el=card(active);if(!b||!el)return;
   if(g.kind==='resize'){b.w=clamp(g.start.w+dx,110,W-b.x-2);position(el,b);const a=$('textarea',el);if(a){a.style.height='1px';a.style.height=a.scrollHeight+4+'px'}}
   else {b.x=clamp(g.start.x+dx,0,W-b.w);b.y=Math.max(40,g.start.y+dy)}
   position(el,b)
  }else if(g.moved){top=g.top-dy;panX=g.panX-dx;viewport();saveView()}
 };
 function up(e,cancel=false){
  if(!pointers.delete(e.pointerId))return;
  if(pointers.size<2)pinch=null;
  const g=gesture;gesture=null;gap.hidden=true;if(!g)return;
  if(cancel){if(g.origin)translate(g.origin.x-group.x,g.origin.y-group.y);box(group);if(g.start&&selected())Object.assign(selected(),g.start);render();paint();return}
  const p=local(e);
  if(g.s){checkpoint();doc.ink.push(g.s);persist();paint()}
  else if(g.kind==='select'){if(g.moved)pick(rectangle(g.p,p));else box(null)}
  else if(g.kind==='erase'||g.start||g.origin)persist();
  else if(g.kind==='space')addSpace(g.p.y,p.y-g.p.y);
  else if(g.kind==='text'&&!g.moved){
   if(g.id){if(active!==g.id)finish();active=g.id;editing=!selected().image;render()}
   else if(active)finish();else addText(p.x,p.y)
  }
 }
 desk.onpointerup=e=>up(e);desk.onpointercancel=e=>up(e,true);
 desk.onwheel=e=>{
  if(e.target.closest('textarea')&&e.target.scrollHeight>e.target.clientHeight+5)return;
  e.preventDefault();if(e.ctrlKey){const r=desk.getBoundingClientRect();pan(zoom*Math.exp(-e.deltaY*.002),e.clientX-r.left,e.clientY-r.top)}
  else{if(active)finish();top+=e.deltaY/scale;panX+=e.deltaX/scale;viewport();saveView()}
 };
 function settings(){
  modal('<div class="question"><footer><b>画布与基准线</b><span class="grow"></span>'+btn('dismiss','close','关闭')+'</footer><section class="opts">'+
   [['blank','空白'],['ruled','横线'],['grid','方格'],['dot','点阵']].map(([k,l])=>btn(k,null,l,true)).join('')+'</section><section class="opts">'+[22,28,36].map((n,i)=>btn('n'+n,null,['窄行距','标准','宽行距'][i],true)).join('')+'</section>'+
   [['margin','红色页边线'],['stamp','日期与时间'],['penOnly','仅用笔绘制，手指移动']].map(([k,l])=>btn(k,doc[k]?'check':null,l,true)).join('')+'</div>',a=>{
    if(a.startsWith('n'))doc.spacing=Number(a.slice(1));else if(['margin','stamp','penOnly'].includes(a)){doc[a]=!doc[a];penOnly=!!doc.penOnly}else doc.ruling=a;
    rule();persist();settings()
  });
  for(const b of all('button',pop))if(b.dataset.act===doc.ruling||b.dataset.act==='n'+doc.spacing)b.classList.add('on')
 }
 files.onchange=async()=>{
  try{
   const list=await images(Array.from(files.files));if(!live||!list.length)return;
   checkpoint();let y=top+105/scale;
   for(const im of list){const w=Math.min(W*.5,420/scale);doc.blocks.push({id:uid(),image:im,x:clamp(panX+25/scale,0,W-w),y,w});y+=w*im.height/im.width+16}
   active=doc.blocks.at(-1).id;render();persist()
  }catch(e){toast(e.message)}finally{files.value=''}
 };
 actions(main,(a,b)=>{
  const t=selected();
  if(a==='done')return finish();
  if(a==='view')return gallery([t.image]);
  if(a==='type'){editing=true;render();return}
  if(['remove','duplicate','tint'].includes(a)){
   checkpoint();
   if(a==='remove'){doc.blocks=doc.blocks.filter(q=>q!==t);active=null;editing=false}
   if(a==='duplicate'){const copy={...t,id:uid(),x:Math.min(t.x+16,W-t.w),y:t.y+card(active).offsetHeight+42};doc.blocks.push(copy);active=copy.id;editing=false}
   if(a==='tint')t.tone=t.tone?'':'lemon';
   render();persist();return
  }
  finish();
  if(['undo','redo'].includes(a))return travel(a==='undo');
  if(a==='color'){ink=b.dataset.color;select(tool==='highlight'?tool:'pen');return}
  if(a==='size'){size=size===2.6?5:size===5?1.4:2.6;b.textContent=size;return}
  if(a==='image'){select('text');files.click();return}
  if(a==='paper')return settings();
  if(a==='top'||a==='end'){
    let y=0;if(a==='end'){for(const s of doc.ink)y=Math.max(y,s.max);for(const q of doc.blocks)y=Math.max(y,q.y+(card(q.id)?.offsetHeight||0))}
    top=Math.max(0,y-desk.clientHeight*.52/scale);viewport();saveView();return
  }
  if(['fit','minus','plus'].includes(a)){pan(a==='fit'?1:zoom*(a==='plus'?1.25:.8),desk.clientWidth/2,desk.clientHeight/2);return}
  select(a)
 });
 const observer=new ResizeObserver(viewport);observer.observe(desk);viewport();render();select('text');
 teardown=()=>{live=false;clearTimeout(saveTimer);observer.disconnect();cancelAnimationFrame(raf);main.onclick=null};
}
