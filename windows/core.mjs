// All desktop views and the export pipeline import this same painter.
export * from './base-core.mjs';
import {drawAnnotation as basic,hitAnnotation as hit,bounds,inside,clamp} from './base-core.mjs';

const images=new Map();
function imageFor(url){
 let el=images.get(url);
 if(!el){
  el=new Image();el.src=url;images.set(url,el);
  if(images.size>96)images.delete(images.keys().next().value);
  el.onload=()=>window.dispatchEvent(new Event('ink-image-ready'));
 }
 return el;
}
export async function decodePictures(annotations){
 await Promise.all(annotations.filter(a=>a.bitmap).map(a=>imageFor(a.bitmap).decode().catch(()=>{})));
}
export function hitAnnotation(a,p,r){
 if(a.bitmap||a.tape)return inside(p,bounds(a),r||0);
 return hit(a,p,r);
}
export function drawAnnotation(c,a){
 if(a.bitmap){
  const img=imageFor(a.bitmap);if(img.naturalWidth)c.drawImage(img,a.x,a.y,a.w,a.h);return;
 }
 if(a.tape){
  c.save();c.fillStyle=a.color;c.globalAlpha=a.open?.12:1;
  c.fillRect(a.x,a.y,a.w,a.h);c.globalAlpha=.55;c.strokeStyle=a.color;c.lineWidth=1;
  c.setLineDash([3,3]);c.strokeRect(a.x,a.y,a.w,a.h);c.restore();return;
 }
 if(!a.nib&&!a.opacity&&!a.fill&&!a.square)return basic(c,a);
 c.save();c.globalAlpha=clamp(a.opacity??1,.03,1);
 c.fillStyle=c.strokeStyle=a.color;c.lineWidth=a.width;c.lineJoin='round';c.lineCap=a.square?'butt':'round';
 if(a.type==='rect'){
  if(a.fill){c.save();c.globalAlpha*=.22;c.fillRect(a.x,a.y,a.w,a.h);c.restore();}
  c.strokeRect(a.x,a.y,a.w,a.h);c.restore();return;
 }
 const pts=a.points;
 if(!pts?.length){c.restore();return;}
 c.beginPath();c.moveTo(pts[0].x,pts[0].y);
 for(const p of pts)c.lineTo(p.x,p.y);
 if(a.fill){c.save();c.globalAlpha*=.22;c.fill();c.restore();}
 if(pts.length===1){const p=pts[0];c.beginPath();c.arc(p.x,p.y,a.width/2,0,Math.PI*2);c.fill();}
 else if(a.type==='marker'||a.nib==='dash'||!a.nib||a.nib==='pen'&&!a.pressure){
  if(a.nib==='dash')c.setLineDash([a.dash||8,a.gap||6]);
  c.stroke();
 }else{
  // A single filled path avoids seams when a translucent pen crosses its own joins.
  c.beginPath();
  const disks=(x,y,r)=>{c.moveTo(x+r,y);c.arc(x,y,r,0,Math.PI*2);};
  let lastR=0,velocity=0;
  for(let i=1;i<pts.length;i++){
   const p=pts[i-1],q=pts[i],dx=q.x-p.x,dy=q.y-p.y,len=Math.hypot(dx,dy)||.001;
   const nx=-dy/len,ny=dx/len;
   let width=a.pressure?(1-(a.sensitivity??.65)*(1-(p.p+q.p)*.5)):1;
   if(a.nib==='calligraphy')width*=.19+.96*Math.abs(Math.sin(Math.atan2(dy,dx)-(a.angle??42)*Math.PI/180));
   if(a.nib==='speed'){
    velocity=.72*velocity+.28*len/Math.max(1,(q.t??8)-(p.t??0));
    width*=.23+1.2/(1+velocity*(a.speed||1));
   }
   if(a.nib==='taper')width*=1-(1-(a.taper??.05))*Math.pow(i/pts.length,1.5);
   const r=Math.max(.05,a.width*width*.5),r0=lastR||r;
   c.moveTo(p.x+nx*r0,p.y+ny*r0);c.lineTo(p.x-nx*r0,p.y-ny*r0);
   c.lineTo(q.x-nx*r,q.y-ny*r);c.lineTo(q.x+nx*r,q.y+ny*r);c.closePath();
   disks(p.x,p.y,r0);lastR=r;
   if(i===pts.length-1)disks(q.x,q.y,r);
  }
  c.fill();
 }
 c.restore();
}
