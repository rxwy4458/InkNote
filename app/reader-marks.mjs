// Stored as ordinary flat strokes for export. quote links the fragments of a single
// gesture and, on reflowable pages, records the selected substring of each line.
import {uid,clamp} from './core.mjs';
const mid=b=>b.y+b.h/2;
const sameLine=(a,b)=>Math.abs(mid(a)-mid(b))<Math.min(a.h,b.h)*.35;
export function mergeRuns(rows){
 const out=[];
 for(const b of rows.filter(b=>b.end>b.x&&b.h>0).sort((a,b)=>a.y-b.y||a.x-b.x)){
  const a=out.findLast(a=>a.index===b.index&&sameLine(a,b)&&a.x<=b.end+.35&&a.end+.35>=b.x);
  if(!a){out.push({...b});continue;}
  a.x=Math.min(a.x,b.x);a.end=Math.max(a.end,b.end);
  if(b.index!=null){a.from=Math.min(a.from,b.from);a.to=Math.max(a.to,b.to);}
 }
 return out;
}
function isMark(a){
 if(!a.square||!['marker','pen'].includes(a.type)||a.points?.length!==2)return false;
 const [p,r]=a.points;
 return p.y===r.y&&p.x<r.x&&(a.quote?.group||
  (!a.nib&&p.p===1&&r.p===1&&!p.t&&!r.t&&(a.type==='marker'||a.width===1.3||a.width===1.25)));
}
function meets(a,b){
 if(!isMark(a))return false;
 const [p,r]=a.points;
 return p.x<b.end-.01&&r.x>b.x+.01&&
   Math.abs(p.y-(a.type==='marker'?mid(b):b.y+b.h))<Math.max(2,b.h*.4);
}
export function matches(q,rows){
 return q.annotations.filter(a=>rows.some(b=>meets(a,b)));
}
export function marksAt(q,x,y,line){
 const hit=q.annotations.filter(a=>{
  if(!isMark(a))return false;
  const [p,r]=a.points;
  return x>=p.x-1&&x<=r.x+1&&(line?meets(a,line):Math.abs(y-p.y)<=Math.max(4,a.width/2));
 });
 if(!hit.length)return [];
 const groups=new Set(hit.map(a=>a.quote?.group).filter(Boolean));
 return q.annotations.filter(a=>hit.includes(a)||groups.has(a.quote?.group));
}
export function cover(q,rows,kind){
 const items=q.annotations.filter(a=>a.type===kind);
 return !!items.length&&rows.length>0&&rows.every(b=>{
  let x=b.x;
  for(const a of items.filter(a=>meets(a,b)).sort((a,b)=>a.points[0].x-b.points[0].x)){
   if(a.points[0].x>x+.8)return false;
   x=Math.max(x,a.points[1].x);
  }
  return x>=b.end-.8;
 });
}
function subtract(a,b){
 if(!meets(a,b))return [a];
 const [l,r]=a.points,out=[];
 function keep(x,end,left){
  if(end-x<=.45)return;
  const item={...a,id:out.length?uid():a.id,points:[{...l,x},{...r,x:end}]};
  if(a.quote?.index!=null){
   item.quote={...a.quote};
   if(a.quote.index===b.index){
    if(left)item.quote.to=b.from;else item.quote.from=b.to;
   }else item.quote={group:a.quote.group};
  }
  out.push(item);
 }
 keep(l.x,b.x,true);keep(b.end,r.x,false);
 return out;
}
export function changeMarks(q,rows,kind,style,group=uid(),remove=kind==='clear'||cover(q,rows,kind)){
 // Cut any overlap before adding color. Repeating the action toggles it off.
 let items=q.annotations;
 for(const b of rows)items=items.flatMap(a=>kind==='clear'||a.type===kind?subtract(a,b):[a]);
 if(!remove)for(const b of rows){
  const high=kind==='marker',y=high?mid(b):b.y+b.h;
  const quote=b.index==null?{group}:{group,index:b.index,from:b.from,to:b.to};
  items.push({id:uid(),type:kind,width:high?clamp(b.h,2,98):1.3,square:true,quote,
   color:high?style.marker:style.color,opacity:high?style.opacity:1,
   points:[{x:b.x,y,p:1},{x:b.end,y,p:1}]});
 }
 q.annotations=items;
}
