// Refract only the pixels behind the chrome. The displacement texture is geometric:
// no page, ink or text is copied into it, and it only changes on resize.
const svgNS='http://www.w3.org/2000/svg';
function node(name,attrs){
 const el=document.createElementNS(svgNS,name);
 for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
 return el;
}
function lensMap(w,h,r){
 const canvas=document.createElement('canvas');
 const scale=Math.min(.75,1800/Math.max(w,h));
 const W=canvas.width=Math.max(1,Math.round(w*scale)),H=canvas.height=Math.max(1,Math.round(h*scale));
 const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(W,H);
 for(let j=0,k=0;j<H;j++)for(let i=0;i<W;i++,k+=4){
  const x=((i+.5)/W-.5)*w,y=((j+.5)/H-.5)*h;
  const dx=Math.max(0,Math.abs(x)-w/2+r)*Math.sign(x),dy=Math.max(0,Math.abs(y)-h/2+r)*Math.sign(y);
  const len=Math.hypot(dx,dy),t=Math.max(0,Math.min(1,(r-len)/Math.min(15,r)));
  const shift=len>0?122*Math.sin(Math.PI*Math.sqrt(t))*(1-t)/len:0;
  pixels.data[k]=128-dx*shift;pixels.data[k+1]=128-dy*shift;pixels.data[k+3]=255;
 }
 ctx.putImageData(pixels,0,0);
 return canvas.toDataURL();
}
export function installGlass(view){
 const defs=node('svg',{width:0,height:0,'aria-hidden':'true'});
 defs.style.position='fixed';
 defs.style.pointerEvents='none';
 document.body.append(defs);
 const surfaces=new Map();
 const size=new ResizeObserver(entries=>{
  for(const {target:el} of entries){
   const f=surfaces.get(el);
   if(!f)continue;
   const w=el.offsetWidth,h=el.offsetHeight;
   if(w<8||h<8||f.dim===w+'x'+h)continue;
   f.dim=w+'x'+h;
   const r=Math.min(w/2,h/2,parseFloat(getComputedStyle(el).borderTopLeftRadius)||22);
   const map=node('feImage',{x:0,y:0,width:w,height:h,preserveAspectRatio:'none',result:'lens',href:lensMap(w,h,r)});
   const warp=node('feDisplacementMap',{in:'SourceGraphic',in2:'lens',scale:19,xChannelSelector:'R',yChannelSelector:'G'});
   f.replaceChildren(map,warp);
   el.style.backdropFilter='blur(9px) saturate(165%) url("#'+f.id+'")';
  }
 });
 function refresh(){
  const on=document.documentElement.dataset.glass==='yes';
  for(const [el,f] of surfaces){
   if(!el.isConnected||!on){
    size.unobserve(el);f.remove();surfaces.delete(el);
    el.style.removeProperty('backdrop-filter');el.style.removeProperty('--shine');
   }
  }
  if(!on||!CSS.supports('backdrop-filter','url("#lens")'))return;
  for(const [i,sel] of ['.editor .titlebar','.toolbar'].entries()){
   const el=document.querySelector(sel);
   if(!el||surfaces.has(el))continue;
   const f=node('filter',{id:'ink-lens-'+i,x:0,y:0,width:'100%',height:'100%','color-interpolation-filters':'sRGB'});
   surfaces.set(el,f);defs.append(f);size.observe(el);
  }
 }
 new MutationObserver(refresh).observe(view,{childList:true});
 new MutationObserver(refresh).observe(document.documentElement,{attributes:true,attributeFilter:['data-glass']});
 let frame=0;
 document.addEventListener('pointermove',e=>{
  const el=e.target.closest?.('.toolbar,.editor .titlebar');
  if(!el||!surfaces.has(el)||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  cancelAnimationFrame(frame);
  frame=requestAnimationFrame(()=>{
   const rect=el.getBoundingClientRect();
   el.style.setProperty('--shine',(e.clientX-rect.left)+'px '+(e.clientY-rect.top)+'px');
  });
 },{passive:true});
 refresh();
}
