// Points on an A4 page use the PDF scale of 72 points/inch.
const step=72/25.4;
export function installRuler(stage,zoom){
 const root=document.createElement('div');
 root.className='gx-ruler';root.hidden=true;root.setAttribute('aria-label','直尺');
 root.innerHTML='<div class="gx-scale"></div><button aria-label="旋转直尺" title="拖动旋转，按住 Shift 每次旋转 15°">↻</button><output></output><button aria-label="关闭直尺">×</button>';
 stage.append(root);
 const [turn,close]=root.querySelectorAll('button'),scale=root.firstElementChild,output=root.querySelector('output');
 let x,y,angle=0,z,oldWidth;
 const pts=new Map();
 function layout(){
  if(root.hidden)return;
  const width=Math.max(150,Math.min(stage.clientWidth*.76,930));
  if(z!==zoom()||oldWidth!==width){
   oldWidth=width;z=zoom();root.style.width=width+'px';scale.replaceChildren();
   const mm=step*z;
   for(let i=0;i*mm<width-24;i+=mm<1.3?5:1){
    const line=document.createElement('i');line.style.left=(12+i*mm)+'px';
    line.style.height=(i%10===0?17:i%5===0?12:7)+'px';
    if(i%10===0&&(mm>=1.6||i%20===0))line.textContent=i/10;
    scale.append(line);
   }
  }
  x=Math.max(12,Math.min(stage.clientWidth-12,x));y=Math.max(70,Math.min(stage.clientHeight-16,y));
  root.style.left=x+'px';root.style.top=y+'px';
  root.style.transform='translate(-50%,-50%) rotate('+angle+'rad)';
  output.value=Math.round(angle*180/Math.PI*10)/10+'° · cm';
 }
 function show(on){
  if(x===undefined){x=stage.clientWidth/2;y=stage.clientHeight*.55;}
  root.hidden=!on;layout();
  stage.querySelector('[data-action=ruler]')?.setAttribute('aria-pressed',String(on));
 }
 close.onclick=()=>show(false);
 const geometry=()=>{
  const [a,b]=pts.values(),cx=b?(a.x+b.x)/2:a.x,cy=b?(a.y+b.y)/2:a.y;
  return {cx,cy,r:b?Math.atan2(b.y-a.y,b.x-a.x):Math.atan2(cy-y,cx-x)};
 };
 const pos=e=>{const b=stage.getBoundingClientRect();return {x:e.clientX-b.left,y:e.clientY-b.top};};
 let anchor,rotate=false;
 const reset=()=>{anchor={...geometry(),x,y,angle};};
 root.onpointerdown=e=>{
  if(e.target===close)return;
  e.stopPropagation();e.preventDefault();root.setPointerCapture(e.pointerId);
  pts.set(e.pointerId,pos(e));rotate=e.target===turn||e.altKey;reset();
 };
 root.onpointermove=e=>{
  if(!pts.has(e.pointerId))return;
  pts.set(e.pointerId,pos(e));const now=geometry();
  if(!rotate||pts.size>1){x=anchor.x+now.cx-anchor.cx;y=anchor.y+now.cy-anchor.cy;}
  if(rotate||pts.size>1){
   angle=anchor.angle+now.r-anchor.r;
   if(e.shiftKey)angle=Math.round(angle*12/Math.PI)*Math.PI/12;
  }
  layout();
 };
 root.onlostpointercapture=e=>{pts.delete(e.pointerId);if(pts.size){rotate=false;reset();}};
 root.onwheel=e=>{e.preventDefault();angle+=Math.sign(e.deltaY)*Math.PI/180*(e.shiftKey?15:1);layout();};
 turn.onclick=e=>{if(!e.detail){angle+=Math.PI/12;layout();}};
 return {toggle:()=>show(root.hidden),layout,
  snap(e,p,edge){
   if(root.hidden)return null;
   const b=root.getBoundingClientRect(),dx=e.clientX-b.left-b.width/2,dy=e.clientY-b.top-b.height/2;
   const sin=Math.sin(angle),cos=Math.cos(angle),h=root.offsetHeight*.5;
   const u=dx*cos+dy*sin,v=-dx*sin+dy*cos;
   if(edge==null&&(Math.abs(u)>oldWidth*.5+32||Math.abs(v)>h+54))return null;
   const side=edge??(v<0?-1:1),d=side*h-v;
   return {side,point:{...p,x:p.x-d*sin/zoom(),y:p.y+d*cos/zoom()}};
  }};
}
