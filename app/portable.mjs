// Android DocumentCodec and CanvasCodec v1. Coordinates are pixels in the
// archive, points in the desktop editor. Text sizes are points on both sides.
import {readZip,readEntry,writeZip} from './bundle.mjs';
import {uid,escapeHTML} from './core.mjs';
const MB=1024**2;
const patterns={none:'blank',lines:'ruled',grid:'grid',dots:'dot'};
const hex=n=>Math.max(0,Math.min(255,Math.round(n))).toString(16).padStart(2,'0');
const rgb=(a=[24,32,40])=>'#'+a.slice(0,3).map(hex).join('');
const argb=a=>'#'+hex(a[3]??255)+rgb(a).slice(1);
function rgba(value){
 const digits=value.slice(1),v=digits.slice(-6)+(digits.length===8?digits.slice(0,2):'ff');
 return v.match(/../g).map(s=>parseInt(s,16));
}
const bound=(n,min,max)=>Math.min(max,Math.max(min,n));
function check(value,message='跨端文件格式无效或版本过高'){if(!value)throw Error(message);}
export function retireLegacy(doc){
 if(doc?.kind!=='notebook'||!Array.isArray(doc.pages))return doc;
 for(const p of doc.pages){
  if(p.portable!=='free'&&doc.canvasType!=='time'&&!(p.infinite&&!p.portable&&!p.ext))continue;
  p.infinite=false;p.timeCanvas=false;p.portable='a4';
  p.spacingMm??=8;p.paper??='#ffffffff';p.ink??='#ff9ac6ec';
 }
 if(doc.canvasType==='time')doc.canvasType='plain';
 return doc;
}
function toPaper(s={},dpi,plane){
 const color=s.page_color||s.paper_color||[255,255,255,255];
 return {template:patterns[s.pattern]||'blank',paper:argb([...color.slice(0,3),255]),
  ink:argb(s.pattern_color||[154,198,236,255]),spacingMm:bound(Math.round((s.spacing||dpi*8/25.4)*25.4/dpi),3,32),
  margin:!!s.margin,portable:plane?'infinite':'a4'};
}
function toStyle(p,dpi,plane){
 return {pattern:Object.keys(patterns).find(k=>patterns[k]===p.template)||'none',
  [plane?'paper_color':'page_color']:rgba(p.paper||'#ffffff'),pattern_color:rgba(p.ink||'#9ac6ec'),
  spacing:(p.spacingMm||8)*dpi/25.4,...(plane?{margin:!!p.margin}:{})};
}
function base64(bytes){
 let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s);
}
function readText(t,k){
 const plain=String(t.text||''),size=bound(t.point_size||16,1,200);
 const w=bound((t.width||400)*k,20,5000);
 return {type:'rich',id:uid(),x:t.pos[0]*k,y:t.pos[1]*k,w,size,color:rgb(t.rgba),
  html:escapeHTML(plain).replaceAll('\n','<br>'),plain,h:Math.max(1,plain.split('\n').reduce((n,line)=>n+Math.max(1,Math.ceil(line.length*size*.6/w)),0))*size*1.45};
}
function flowText(bytes){
 const xml=new DOMParser().parseFromString(new TextDecoder().decode(bytes),'application/xml');
 check(!xml.querySelector('parsererror'),'正文格式损坏');
 const content=n=>n.nodeType===3?n.nodeValue:n.localName==='s'?' '.repeat(bound(Number(n.getAttribute('text:c'))||1,1,2048)):
  n.localName==='tab'?'\t':n.localName==='line-break'?'\n':Array.from(n.childNodes,content).join('');
 return Array.from(xml.getElementsByTagNameNS('*','p'),content).join('\n');
}
function readMatrix(rows,items){
 check(Array.isArray(rows)&&rows.length&&rows.length<=300);
 const templates=rows.map(t=>{
  check(Array.isArray(t.layers)&&t.layers.length&&t.layers.length<=300);
  const layers=t.layers.map(l=>({id:uid(),title:l.title,locked:!!l.pinned,strokes:items(l.items)}));
  return {id:uid(),title:t.title,layers,active:layers[Math.max(0,t.layers.findIndex(l=>l.selected))].id};
 });
 const t=templates[Math.max(0,rows.findIndex(r=>r.selected))];
 return {matrix:{v:1,templates,active:t.id,live:t.active}};
}
function planeBounds(p){
 let left=0,top=0,right=0,bottom=0;
 function visit(x,y){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);}
 for(const a of p.annotations){
  if(a.points)for(const q of a.points)visit(q.x,q.y);
  else{visit(a.x,a.y);visit(a.x+a.w,a.y+a.h);}
 }
 p.originX=-left+1024;p.originY=-top+1024;
 p.width=p.originX+right+1024;p.height=p.originY+bottom+1024;
 for(const a of p.annotations)for(const q of a.points||[a]){q.x+=p.originX;q.y+=p.originY;}
}
export async function readPortable(file){
 const z=await readZip(file,{native:true});
 async function get(name,max=64*MB){
  const e=z.get(name);check(e&&e.size<=max,'缺少附件或附件过大 · '+name);return readEntry(e);
 }
 const json=async name=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await get(name)));
 const m=await json('manifest.json'),plane=m.format==='xcanvas';
 check(m.version===1&&(plane||m.format==='xnote')&&Number.isFinite(m.dpi)&&m.dpi>0);
 const title=(file.name||'InkNote').replace(/\.(xnote|xcanvas)$/i,'');
 const wrap=(document,source)=>({data:{format:'inknote',version:1,document},source});
 if(z.has('study.json')){
  const d=await json('study.json');
  check(d.kind==='discussion'&&Array.isArray(d.pages)&&d.pages.length===1,'仅支持新版讨论帖');
  check(!d.draft?.text&&!d.draft?.images?.length,'请在手机端先发布或保存草稿内容，再导入讨论帖');
  return wrap({...d,title:d.title||title,canvasType:'discussion'});
 }
 const k=72/m.dpi,images=new Map();
 let imageSize=0,pointCount=0;
 for(const [name,entry] of z){
  if(!/^assets\/image-\d+\.(png|jpe?g|webp)$/i.test(name))continue;
  imageSize+=entry.size;check(imageSize<=128*MB,'图片总量过大，请拆分笔记');
  const ext=name.split('.').pop().toLowerCase().replace(/^jpg$/,'jpeg');
  images.set(name,'data:image/'+ext+';base64,'+base64(await get(name,9000000)));
 }
 function items(list=[]){
  check(Array.isArray(list)&&list.length<=50000);
  return list.map(t=>{
   if(t.kind==='text')return readText(t,k);
   if(t.kind==='image'){
    const [x,y,w,h]=t.rect.map(n=>n*k),bitmap=images.get(t.asset);
    check(bitmap,'图片损坏或格式不受支持');
    return {id:uid(),type:'rect',x,y,w,h,bitmap,width:1,color:'#000000'};
   }
   check(t.kind==='stroke','包含暂不支持的对象（'+t.kind+'），请保留原文件');
   check(Array.isArray(t.samples)&&(pointCount+=t.samples.length)<=2000000,'笔迹点数过多');
   const c=t.config||{},marker=t.tool==='highlighter';
   return {id:uid(),type:marker?'marker':'pen',width:bound((c.base_width||2)*k,.1,100),pressure:!!c.pressure_enabled,
    color:rgb(c.rgba),nib:t.tool==='dashed'?'dash':t.tool,opacity:marker?c.highlighter_alpha??.38:c.opacity??1,
    points:t.samples.map(([x,y,p,time])=>({x:x*k,y:y*k,p:bound(p??.5,0,1),t:time||0}))};
  });
 }
 const rows=plane?[m]:m.pages;
 check(Array.isArray(rows)&&rows.length>0&&rows.length<=2000);
 const pages=rows.map((r,i)=>{
  const p={id:uid(),...toPaper(plane?m.background:{...m.style,...r.style},m.dpi,plane),infinite:plane,
   width:r.width*k,height:r.height*k,annotations:items(r.items),sourceIndex:r.pdf_page??null,
   bookmark:m.bookmarks?.some(b=>b.page===i)||false,comments:[]};
  if(plane)planeBounds(p);
  if(r.matrix_v1)p.ext=readMatrix(r.matrix_v1,items);
  return p;
 });
 if(z.has('flow.xml')){
  const plain=flowText(await get('flow.xml',12*MB));
  if(plain.trim()){
   const p=pages.find(q=>q.sourceIndex===null)||pages[0];
   p.annotations.push({...readText({text:plain,pos:[32,32],width:p.width-64,point_size:14},1),flow:true});
  }
 }
 const pdf=pages.some(p=>p.sourceIndex!==null);
 if(pdf)check(z.has('assets/source.pdf'),'缺少 PDF 原件');
 return wrap({kind:pdf?'pdf':'notebook',title,pages,canvasType:pages.some(p=>p.ext?.matrix)?'matrix':'plain'},
  pdf?()=>get('assets/source.pdf',1024*MB):undefined);
}
export async function writePortable(doc,binary){
 const entries=[],dpi=150,k=dpi/72,plane=!!doc.pages[0]?.infinite,post=doc.kind==='discussion';
 const m={format:plane?'xcanvas':'xnote',version:1,writer:plane?47:67,dpi,created:new Date(doc.createdAt||Date.now()).toISOString()};
 check(doc.kind!=='ebook'&&doc.pages.length>0&&doc.pages.length<=2000);
 check(plane?doc.pages.length===1:doc.pages.every(p=>!p.infinite),'请分别导出不同类型的画布');
 let pictures=0;
 function items(list,p){
  const X=x=>(x-(p.originX||0))*k,Y=y=>(y-(p.originY||0))*k;
  return list.map(a=>{
   if(a.type==='rich'||a.type==='text'){
    check(!plane,'Android 无限画布暂不支持文字，请导出 .inknote 备份');
    const text=a.type==='text'?a.text:a.plain;
    check(typeof text==='string'&&(text||!a.html),'文本未保存，请先结束编辑');
    return {kind:'text',text,pos:[X(a.x),Y(a.y)],width:(a.w||260)*k,point_size:a.size||16,rgba:rgba(a.color)};
   }
   if(a.type==='rect'&&a.bitmap){
    const match=/^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(a.bitmap);
    check(match&&a.bitmap.length<=12000000,'请使用 PNG、JPEG 或 WebP 小图');
    const asset='assets/image-'+String(pictures++).padStart(3,'0')+'.'+match[1].replace('jpeg','jpg');
    entries.push({name:asset,data:Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0))});
    return {kind:'image',asset,rect:[X(a.x),Y(a.y),a.w*k,a.h*k],src_w:Math.round(a.w*k),src_h:Math.round(a.h*k)};
   }
   const marker=a.type==='marker',tool=marker?'highlighter':a.nib==='dash'?'dashed':a.nib||'pen';
   const c={base_width:a.width*k,pressure_enabled:!!a.pressure,pressure_min_factor:.25,direction_strength:0,rgba:rgba(a.color)};
   if(marker)c.highlighter_alpha=a.opacity??.38;
   else if(a.opacity!=null)c.opacity=a.opacity;
   let pts=a.points;
   if(a.type==='rect'){
    check(!a.fill&&!a.tape,'填充形状或遮挡胶带请使用 .inknote 备份');
    const {x,y,w,h}=a;pts=[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]].map(([x,y])=>({x,y,p:1}));
   }
   check(pts?.length,'无法转换这个对象，请使用 .inknote 备份');
   return {kind:'stroke',tool,config:c,samples:pts.map(q=>[X(q.x),Y(q.y),q.p??.5])};
  });
 }
 if(post){
  check(doc.pages.length===1);
  const data=JSON.stringify({kind:'discussion',title:doc.title,createdAt:doc.createdAt||Date.now(),pages:doc.pages,order:doc.pages[0].commentOrder||'top'});
  check(new TextEncoder().encode(data).length<=40*MB,'帖子内容过大');
  entries.push({name:'study.json',data});
 }
 if(plane){
  const p=doc.pages[0];m.background=toStyle(p,dpi,true);m.items=items(p.annotations,p);
 }else{
  m.has_pdf=doc.pages.some(p=>p.sourceIndex!=null);
  if(m.has_pdf){
   check(binary,'缺少 PDF 原件');
   entries.push({name:'assets/source.pdf',data:binary instanceof Blob?binary:new Uint8Array(binary)});
  }
  m.bookmarks=[];
  m.pages=doc.pages.map((p,i)=>{
   if(p.bookmark)m.bookmarks.push({page:i,label:p.title||String(i+1)});
   const r={width:p.width*k,height:p.height*k,pdf_page:p.sourceIndex??null,items:items(p.annotations,p),style:toStyle(p,dpi,false)};
   const matrix=p.ext?.matrix;
   if(matrix)r.matrix_v1=matrix.templates.map(t=>({title:t.title,selected:t.id===matrix.active,
    layers:t.layers.map(l=>({title:l.title,selected:t.active===l.id,pinned:!!l.locked,items:items(l.strokes,p)}))}));
   return r;
  });
 }
 const data=new TextEncoder().encode(JSON.stringify(m));
 check(data.length<=64*MB&&entries.length<8192,'笔记太大，请拆分后再导出');
 entries.push({name:'manifest.json',data});
 const blob=await writeZip(entries);check(blob.size<=1024*MB,'文件超过 1 GB');
 return {blob,ext:'.'+m.format};
}
