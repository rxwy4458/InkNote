import {paginateBook} from './ebooks.mjs';
import {uid,bounds,translate,clamp} from './core.mjs';

// Stable offsets in extracted book text. An image occupies one position.
function positions(pages){
 let n=0;
 return pages.map((q,i)=>q.reading.blocks.map((b,index)=>{
  const at=n;
  n+=b.type==='line'?b.text.length:1;
  return {b,i,index,at};
 }));
}
function chapters(pages){
 const chapters=[];
 let chapter,previous;
 for(const q of pages){
  if(chapter?.title!==q.reading.chapter){
   chapter={title:q.reading.chapter,blocks:[]};
   chapters.push(chapter);previous=null;
  }
  for(const b of q.reading.blocks){
   if(b.type==='image'){chapter.blocks.push(b);previous=null;continue;}
   if(!previous||previous.end||b.heading!==previous.heading||b.y-previous.y>previous.size*1.95)
    chapter.blocks.push({type:b.heading?'heading':'paragraph',text:''});
   chapter.blocks.at(-1).text+=b.text;
   previous=b;
  }
 }
 return chapters;
}
async function resizeSection(old,current,size,adapters){
 const pages=await paginateBook({title:old[0].reading.bookTitle,chapters:chapters(old)},{...adapters,fontSize:size});
 const source=positions(old),target=positions(pages).flat();
 const ctx=(adapters.createCanvas?.()||document.createElement('canvas')).getContext('2d');
 function width(b,n){
  ctx.font=(b.heading?'600 ':'')+b.size+'px "Segoe UI","Microsoft YaHei",sans-serif';
  return ctx.measureText(b.text.slice(0,n)).width;
 }
 function locate(offset){
  let lo=0,hi=target.length;
  while(lo+1<hi){
   const mid=(lo+hi)>>1;
   if(target[mid].at<=offset)lo=mid;else hi=mid;
  }
  return lo;
 }
 function rewrap(i,a){
  const quote=a.quote,line=source[i][quote?.index];
  if(!line||line.b.type!=='line'||quote.from<0||quote.to>line.b.text.length||quote.from>=quote.to)return;
  const start=line.at+quote.from,end=line.at+quote.to;
  let first;
  for(let k=locate(start);k<target.length&&target[k].at<end;k++){
   const {b,at,i:page,index}=target[k];
   if(b.type!=='line')continue;
   const from=Math.max(0,start-at),to=Math.min(b.text.length,end-at);
   if(to<=from)continue;
   const y=b.y+b.size*(a.type==='marker'?.5:1);
   const points=[from,to].map(n=>({x:b.x+width(b,n),y,p:1}));
   pages[page].annotations.push({...a,id:first?uid():a.id,points,
    quote:{group:quote.group,index,from,to},width:a.type==='marker'?b.size:a.width});
   first??={page:pages[page],dx:points[0].x-a.points[0].x,dy:y-a.points[0].y};
  }
  return first;
 }
 function project(i,x,y){
  const {b,at}=source[i].reduce((best,p)=>Math.abs(p.b.y-y)<Math.abs(best.b.y-y)?p:best);
  let n=0;
  if(b.type==='line'){
   let hi=b.text.length;
   while(n+1<hi){
    const mid=(hi+n)>>1;
    if(width(b,mid)<=x-b.x)n=mid;else hi=mid;
   }
  }
  const offset=at+n;
  const lo=locate(offset);
  const dest=target[lo],t=dest.b;
  const shift=b.type==='line'&&t.type==='line'?width(t,offset-dest.at)-width(b,n):0;
  return {page:pages[dest.i],index:dest.i,dx:t.x-b.x+shift,dy:t.y-b.y};
 }
 let index=0;
 for(const [i,q] of old.entries()){
  const first=source[i][0].b,top=project(i,first.x,first.y);
  if(current===i)index=top.index;
  if(q.bookmark)top.page.bookmark=true;
  if(q.title)top.page.title=q.title;
  const moved=new Map();
  for(const a of q.annotations){
   const wrapped=a.quote&&rewrap(i,a);
   if(wrapped){moved.set(a.id,wrapped);continue;}
   const box=bounds(a),p=a.points?.[0]||box,where=project(i,p.x,p.y),copy=structuredClone(a);
   translate(copy,clamp(where.dx,-box.x,Math.max(-box.x,where.page.width-box.x-box.w)),
     clamp(where.dy,-box.y,Math.max(-box.y,where.page.height-box.y-box.h)));
   where.page.annotations.push(copy);
   moved.set(a.id,where);
  }
  const threads=new Map();
  for(const c of q.comments||[]){
   if(!c.anchor)continue;
   const {x,y,annotationIds}=c.anchor;
   threads.set(c.threadId,annotationIds?.map(id=>moved.get(id)).find(Boolean)||project(i,x,y));
  }
  for(const c of q.comments||[]){
   const {page,dx,dy}=threads.get(c.threadId)||top,copy=structuredClone(c);
   if(copy.anchor){
    copy.anchor.x=clamp(copy.anchor.x+dx,12,page.width-12);
    copy.anchor.y=clamp(copy.anchor.y+dy,12,page.height-12);
   }
   (page.comments??=[]).push(copy);
  }
 }
 return {pages,index};
}

// Keep inserted note pages in order. Never mutate the saved layout or undo history.
export async function resizeBook(input,current,size,adapters={}){
 const pages=[];
 let index=0;
 const flowing=q=>q?.reading?.blocks.length>0&&!q.ext;
 for(let i=0;i<input.length;){
  if(!flowing(input[i])){
   if(i===current)index=pages.length;
   pages.push(input[i++]);continue;
  }
  const start=i;
  while(flowing(input[i]))i++;
  const section=await resizeSection(input.slice(start,i),current-start,size,adapters);
  if(current>=start&&current<i)index=pages.length+section.index;
  pages.push(...section.pages);
 }
 if(pages.length>2000)throw new Error('调整后的页数超过 2000，请减小字号');
 return {pages,index};
}
