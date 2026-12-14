// Only glyphs participate in hit testing. Layout nodes (including PDF.js line
// breaks) are never included in the geometry used for saved annotations.
import {mergeRuns} from './reader-marks.mjs';
const runs=layer=>[...layer.querySelectorAll('span:not(.markedContent)')].filter(s=>s.firstChild?.nodeType===3&&s.firstChild.length);
const parent=node=>node?.parentElement?.closest('.ink-select');
function project(layer,b){
 const box=layer.getBoundingClientRect(),x=layer.q.width/box.width,y=layer.q.height/box.height;
 return {x:(b.left-box.left)*x,end:(b.right-box.left)*x,y:(b.top-box.top)*y,h:b.height*y};
}
export function readSelection(){
 const s=getSelection();
 if(!s?.rangeCount||s.isCollapsed||!parent(s.anchorNode)||!parent(s.focusNode))return [];
 const range=s.getRangeAt(0),pages=[];
 for(const layer of document.querySelectorAll('#workspace .ink-select')){
  if(!range.intersectsNode(layer))continue;
  const rows=[],rects=[],parts=[];
  for(const span of runs(layer)){
   const t=span.firstChild;
   if(!range.intersectsNode(t))continue;
   const from=range.startContainer===t?range.startOffset:0,to=range.endContainer===t?range.endOffset:t.length;
   if(from>=to)continue;
   const r=new Range();
   r.setStart(t,from);r.setEnd(t,to);
   for(const b of r.getClientRects()){
    if(b.width<=0||b.height<1)continue;
    rects.push(b);
    const row=project(layer,b);
    if(span.dataset.block!=null)Object.assign(row,{index:+span.dataset.block,from,to});
    rows.push(row);
   }
   const end=span.dataset.end==='1'||span.nextElementSibling?.tagName==='BR';
   parts.push(t.data.slice(from,to)+(end&&to===t.length?'\n':''));
  }
  if(rows.length)pages.push({layer,q:layer.q,rects,rows:mergeRuns(rows),text:parts.join('').replace(/\n$/,'')});
 }
 return pages;
}
const edge=(n,l,r)=>Math.max(0,l-n,n-r);
function nearest(ws,x,y){
 let root,dist=Infinity;
 for(const layer of ws.querySelectorAll('.ink-select')){
  const r=layer.getBoundingClientRect();
  const d=edge(y,r.top,r.bottom);
  if(d<dist&&layer.querySelector('span:not(.markedContent)')){root=layer;dist=d;}
 }
 if(!root)return;
 let best;dist=Infinity;
 for(const span of runs(root)){
  const b=span.getBoundingClientRect();
  if(!b.width||!b.height)continue;
  // Resolve the closest line first, even when the pointer is in its right margin.
  const d=edge(y,b.top,b.bottom)*10000+edge(x,b.left,b.right);
  if(d<dist){best=span;dist=d;}
  if(!d)break;
 }
 return best;
}
function caret(span,x,y){
 const t=span.firstChild,range=new Range();
 // Use the browser's shaped glyph positions for bidi, ligatures and rotated PDF runs.
 const b=span.getBoundingClientRect();
 const cx=Math.max(b.left+.1,Math.min(x,b.right-.1));
 const cy=Math.max(b.top+.1,Math.min(y,b.bottom-.1));
 const pos=document.caretPositionFromPoint?.(cx,cy);
 if(pos?.offsetNode===t)return {t,n:pos.offset};
 let lo=0,hi=t.length;
 while(lo<hi){
  const m=(lo+hi)>>1;
  range.setStart(t,m);range.setEnd(t,m+1);
  const box=range.getBoundingClientRect();
  if((x<(box.left+box.right)/2)!==(span.dir==='rtl'))hi=m;else lo=m+1;
 }
 if(lo>0&&/[\uDC00-\uDFFF]/.test(t.data[lo]))lo++;
 return {t,n:lo};
}
const segmenter=new Intl.Segmenter(undefined,{granularity:'word'});
function unit({t,n},clicks){
 if(clicks===1)return [{t,n},{t,n}];
 if(clicks===2){
  const segments=segmenter.segment(t.data);
  let word=segments.containing(Math.min(n,t.length-1));
  if(!word?.isWordLike&&word?.index===n&&n>0)word=segments.containing(n-1);
  if(word)return [{t,n:word.index},{t,n:word.index+word.segment.length}];
 }
 let a=t.parentElement,b=a;
 if(a.dataset.block!=null){
  while(a.previousElementSibling?.dataset.end==='0'&&a.previousElementSibling.dataset.block!=null)a=a.previousElementSibling;
  while(b.dataset.end==='0'&&b.nextElementSibling?.dataset.block!=null)b=b.nextElementSibling;
 }
 return [{t:a.firstChild,n:0},{t:b.firstChild,n:b.firstChild.length}];
}
const precedes=(a,b)=>a.t===b.t?a.n<b.n:!!(a.t.compareDocumentPosition(b.t)&Node.DOCUMENT_POSITION_FOLLOWING);
export function selectPage(layer){
 const list=runs(layer);
 if(!list.length)return false;
 const last=list.at(-1).firstChild;
 getSelection().setBaseAndExtent(list[0].firstChild,0,last,last.length);
 return true;
}
export function bindReaderDrag(root,{begin,finish,pick}){
 // Own the mouse gesture from mousedown. Mixing default selection with a second
 // setBaseAndExtent during pointermove causes the anchor to jump on reversed drags.
 root.addEventListener('mousedown',e=>{
  if(e.button!==0||e.sourceCapabilities?.firesTouchEvents||!root.isConnected)return;
  const span=e.target.closest('span:not(.markedContent)');
  if(!span||span.firstChild?.nodeType!==3)return;
  e.preventDefault();e.stopPropagation();
  const ws=root.closest('#workspace'),s=getSelection(),anchor=caret(span,e.clientX,e.clientY);
  const count=e.shiftKey?1:Math.min(3,e.detail||1);
  const origin=unit(anchor,count);
  if(e.shiftKey&&parent(s.anchorNode))origin.fill({t:s.anchorNode,n:s.anchorOffset});
  begin();
  let moved=false,frame=0,x=e.clientX,y=e.clientY,done=false;
  function extend(p){
   const end=unit(p,count),rev=precedes(end[0],origin[0]);
   const a=origin[rev?1:0],b=end[rev?0:1];
   if(a.t.isConnected&&b.t.isConnected)s.setBaseAndExtent(a.t,a.n,b.t,b.n);
  }
  extend(anchor);
  function advance(){
   frame=0;
   if(done||!root.isConnected)return;
   const box=ws.getBoundingClientRect();
   const dy=y<box.top+22?y-box.top-22:y>box.bottom-22?y-box.bottom+22:0;
   const old=ws.scrollTop;
   if(dy)ws.scrollTop+=Math.max(-26,Math.min(26,dy*.55));
   const dest=nearest(ws,x,y);
   if(dest)extend(caret(dest,x,y));
   if(dy&&ws.scrollTop!==old)frame=requestAnimationFrame(advance);
  }
  function move(ev){
   if(!(ev.buttons&1)){stop();return;}
   x=ev.clientX;y=ev.clientY;
   if(!moved&&Math.hypot(x-e.clientX,y-e.clientY)<3)return;
   moved=true;
   if(!frame)frame=requestAnimationFrame(advance);
  }
  function stop(ev){
   if(done)return;
   cancelAnimationFrame(frame);
   if(ev?.type==='mouseup'&&root.isConnected){
    x=ev.clientX;y=ev.clientY;
    if(moved||Math.hypot(x-e.clientX,y-e.clientY)>=3){
     moved=true;advance();cancelAnimationFrame(frame);
    }else if(count===1&&!e.shiftKey){
     pick(root,x,y,project(root,span.getBoundingClientRect()));
    }
   }
   done=true;ac.abort();finish();
  }
  const ac=new AbortController(),options={capture:true,signal:ac.signal};
  window.addEventListener('mousemove',move,options);
  window.addEventListener('mouseup',stop,options);
  window.addEventListener('blur',stop,options);
 });
}
