const nibs={pen:'钢笔',dash:'虚线笔',calligraphy:'书法笔',speed:'速度笔',taper:'渐细笔'};
const shapes={rect:'矩形',oval:'椭圆',triangle:'三角形',line:'直线',arrow:'箭头',diamond:'菱形'};
const extra={freeSelect:'自由套索',shot:'区域截图',tape:'遮挡胶带',room:'插入空间',image:'插入图片',markup:'PDF 标记',box:'文本框'};
const defaults={nib:'pen',pressure:true,sensitivity:.65,speed:1,angle:42,dash:9,gap:6,opacity:1,stabilizer:.12,
 fixed:false,shape:'rect',fill:false,high:.38,square:false,straight:false,taper:.05,mark:'highlight',erase:'ink',body:true,marginMm:13};
export const config=()=>({...defaults});
export function readConfig(input){
 const c=config();if(!input)return c;
 for(const key in c){
  const value=input[key];
  if(typeof c[key]==='number'&&Number.isFinite(value))c[key]=Math.min(180,Math.max(0,value));
  if(typeof c[key]==='boolean'&&typeof value==='boolean')c[key]=value;
 }
 if(Object.hasOwn(nibs,input.nib))c.nib=input.nib;
 if(Object.hasOwn(shapes,input.shape))c.shape=input.shape;
 if(['ink','all','marker'].includes(input.erase))c.erase=input.erase;
 if(['highlight','underline','strike'].includes(input.mark))c.mark=input.mark;
 return c;
}
export function strokeOptions(s,pen,z){
 const c=s.writing;
 return s.tool==='marker'?{opacity:c.high,square:c.square,width:s.markerWidth/(c.fixed?z:1)}
 :{nib:c.nib,pressure:pen&&c.pressure,sensitivity:c.sensitivity,angle:c.angle,dash:c.dash,gap:c.gap,
 speed:c.speed,taper:c.taper,opacity:c.opacity,width:s.width/(c.fixed?z:1)};
}
export function restoreExtra(a){
 const extra={};
 for(const key of ['angle','dash','gap','speed','opacity','sensitivity','taper'])if(Number.isFinite(a[key]))extra[key]=Math.max(0,Math.min(180,a[key]));
 for(const key of ['fill','square','tape','open'])if(a[key]===true)extra[key]=true;
 if(['marker','pen'].includes(a.type)&&a.square&&a.points?.length===2&&
    typeof a.quote?.group==='string'&&/^[a-zA-Z0-9-]{1,64}$/.test(a.quote.group)){
  const {group,index,from,to}=a.quote;
  extra.quote={group};
  if([index,from,to].every(x=>Number.isSafeInteger(x)&&x>=0)&&from<to&&to<=2000)
   Object.assign(extra.quote,{index,from,to});
 }
 if(Object.hasOwn(nibs,a.nib))extra.nib=a.nib;
 if(a.type==='rect'&&typeof a.bitmap==='string'&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(a.bitmap)&&a.bitmap.length<=12000000)extra.bitmap=a.bitmap;
 return extra;
}
export function shapePoints(shape,start,end){
 const {x,y}=start,w=end.x-x,h=end.y-y,at=(u,v)=>({x:x+w*u,y:y+h*v,p:.75});
 if(shape==='oval')return Array.from({length:65},(_,i)=>at(.5+.5*Math.cos(i*Math.PI/32),.5+.5*Math.sin(i*Math.PI/32)));
 if(shape==='diamond')return [at(.5,0),at(1,.5),at(.5,1),at(0,.5),at(.5,0)];
 if(shape==='triangle')return [at(.5,0),at(1,1),at(0,1),at(.5,0)];
 if(shape==='arrow'){
  const a=Math.atan2(h,w),r=Math.min(18,Math.hypot(w,h)*.4);
  const wing=k=>({x:end.x-r*Math.cos(a+k),y:end.y-r*Math.sin(a+k),p:.75});
  return [at(0,0),at(1,1),wing(.48),at(1,1),wing(-.48)];
 }
 return [at(0,0),at(1,1)];
}
export function polygonContains(points,p){
 let yes=false;
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  const a=points[i],b=points[j];
  if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)yes=!yes;
 }
 return yes;
}

export function toolbox(anchor,s,select,refresh,picture,hasPdf){
 const c=s.writing,el=document.createElement('div');
 el.className='gx-tools';el.popover='auto';
 const buttons=(options,key,active)=>Object.entries(options).map(([v,title])=>'<button type="button" data-'+key+'="'+v+'" aria-pressed="'+(v===active)+'">'+title+'</button>').join('');
 const field=(name,title,min,max,step)=>'<label>'+title+'<input data-set="'+name+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+c[name]+'"><output>'+c[name]+'</output></label>';
 const toggle=(name,label)=>'<label><input type="checkbox" data-set="'+name+'" '+(c[name]?'checked':'')+'>'+label+'</label>';
 const sections={pen:'书写',marker:'荧光笔',eraser:'橡皮擦',rect:'形状',text:'文字',other:'更多'};
 let tab=Object.hasOwn(sections,s.tool)?s.tool:'other';
 function render(){
  const cfg={
    pen:buttons(nibs,'nib',c.nib)+'<canvas width="600" height="76"></canvas>'+
      (c.nib==='dash'?field('dash','线长',1,35,1)+field('gap','间隔',1,30,1):
       c.nib==='calligraphy'?field('angle','笔尖角度',0,180,1):
       c.nib==='speed'?field('speed','速度响应',.2,4,.1):
       c.nib==='taper'?field('taper','收笔宽度',0,1,.05):'')+
      field('opacity','不透明度',.05,1,.05)+field('stabilizer','平滑',0,.85,.05)+
      toggle('pressure','压感')+field('sensitivity','灵敏度',0,1,.05)+toggle('fixed','缩放时保持屏幕笔宽'),
    marker:field('high','不透明度',.1,.95,.05)+toggle('straight','直线标记')+toggle('square','平头笔尖'),
    eraser:buttons({stroke:'整笔擦除',partial:'局部擦除'},'eraser',s.eraserMode)+'<h4>擦除范围</h4>'+buttons({ink:'笔迹和图形',marker:'只擦荧光笔',all:'全部对象'},'erase',c.erase),
    rect:buttons(shapes,'shape',c.shape)+toggle('fill','填充封闭图形'),
    text:buttons({flow:'整页正文',box:'自由文本框'},'layout',c.body?'flow':'box')+
      (c.body?field('marginMm','页边距 (mm)',5,40,1)+'<p>在普通纸张上点击空白处输入正文。完成编辑后，超出页面时自动续页。</p>':'<p>点击任意位置输入。拖动上边缘移动文本框，拖动右边缘调整宽度。</p>'),
    other:buttons(extra,'extra',s.tool=== 'text'&&!c.body?'box':s.tool)+'<h4>PDF 文字标记</h4>'+buttons({highlight:'高亮',underline:'下划线',strike:'删除线'},'mark',c.mark)
   };
  el.innerHTML='<nav>'+buttons(sections,'tab',tab)+'</nav><section>'+cfg[tab]+'</section>';
  if(!hasPdf)el.querySelectorAll('[data-mark],[data-extra=markup]').forEach(b=>{b.disabled=true;b.title='请在 PDF 原文页使用';});
  preview();
 }
 function preview(){
  const canvas=el.querySelector('canvas');if(!canvas)return;
  const ctx=canvas.getContext('2d');ctx.clearRect(0,0,600,76);
  drawAnnotation(ctx,{...strokeOptions({...s,tool:'pen'},true,1),width:s.width*3,color:s.color,type:'pen',
   points:Array.from({length:161},(_,i)=>({x:18+i*3.5,y:38+Math.sin(i*.075)*20,p:.6+.4*Math.sin(i*.05),t:i*5}))});
 }
 el.oninput=e=>{
  const k=e.target.dataset.set;if(!k)return;
  c[k]=e.target.type==='checkbox'?e.target.checked:+e.target.value;
  const label=e.target.nextElementSibling;if(label)label.value=c[k];preview();refresh();
 };
 el.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  const d=b.dataset;
  if(d.tab){tab=d.tab;if(tab!=='other')select(tab);render();return;}
  if(d.layout){c.body=d.layout==='flow';select('text');render();return;}
  if(d.extra){if(d.extra==='box')c.body=false;el.hidePopover();if(d.extra==='image')picture();else select(d.extra==='box'?'text':d.extra);return;}
  if(d.eraser)s.eraserMode=d.eraser;
  for(const k of ['nib','shape','erase','mark'])if(d[k])c[k]=d[k];
  select(d.mark?'markup':tab);render();
  if(d.mark||d.shape)el.hidePopover();
 };
 el.ontoggle=()=>{if(!el.matches(':popover-open'))el.remove();};
 document.body.append(el);render();el.showPopover();
 const r=anchor.getBoundingClientRect();
 el.style.left=Math.max(8,Math.min(innerWidth-el.offsetWidth-8,r.left-50))+'px';
 el.style.top=(r.top>innerHeight/2?Math.max(8,r.top-el.offsetHeight-6):Math.min(innerHeight-el.offsetHeight-8,r.bottom+6))+'px';
}
import {drawAnnotation} from './core.mjs';
