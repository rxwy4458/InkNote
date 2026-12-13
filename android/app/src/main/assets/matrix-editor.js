'use strict';
const $=q=>document.querySelector(q), ink=$('#ink'),c=ink.getContext('2d');
const doc=JSON.parse(StudyHost.load()),undo=[],redo=[];
let page=doc.page||{annotations:[]},tool='pen',tipTimer,stroke=null;
const matrix=()=>M.get(page),template=()=>M.tpl(matrix()),layer=()=>M.layerOf(template());
if(!matrix()){
 M.init(page);
 if(doc.preset){
  doc.preset.templates.forEach((name,i)=>{
   if(i)M.addTemplate(page,name);else M.renameTemplate(page,template().id,name);
   doc.preset.layers.forEach((label,j)=>{
    if(j)M.addLayer(page,label);else M.renameLayer(page,layer().id,label);
   });
   M.selectLayer(page,template().layers[0].id);
  });
  M.selectTemplate(page,matrix().templates[0].id);
 }
}
function tip(msg){
 $('#tip').textContent=msg;$('#tip').hidden=false;clearTimeout(tipTimer);
 tipTimer=setTimeout(()=>$('#tip').hidden=true,2400);
}
function paint(a){
 c.strokeStyle=c.fillStyle=a.color;c.lineWidth=2.6;c.lineCap=c.lineJoin='round';
 if(a.text){
  c.font='18px sans-serif';a.text.split('\n').forEach((line,i)=>c.fillText(line,a.x,a.y+23*i));
 }else{
  c.beginPath();a.points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
  if(a.points.length===1)c.lineTo(a.points[0][0]+.1,a.points[0][1]);c.stroke();
 }
}
function draw(){
 c.setTransform(2,0,0,2,0,0);c.clearRect(0,0,595,842);
 M.visible(page).forEach(paint);if(stroke)paint(stroke);
}
function chips(node,items,active){
 const prev=[...node.children];
 items.forEach((x,i)=>{
  const b=prev[i]||node.appendChild(document.createElement('button'));
  b.dataset.id=x.id;b.textContent=(x.locked?'● ':'')+x.title;
  b.setAttribute('aria-pressed',String(x.id===active));
 });
 prev.slice(items.length).forEach(b=>b.remove());
}
function show(){
 M.bind(page);
 chips($('#templates'),matrix().templates,matrix().active);
 chips($('#layers'),template().layers,template().active);
 $('#lock').textContent=layer().locked?'解锁':'锁定';
 $('#status').textContent=matrix().templates.length+' 模板 · '+template().layers.length+' 图层';
 draw();
}
function save(){
 show();doc.page=page;
 if(!StudyHost.commit(JSON.stringify(doc))){$('#status').textContent='保存失败';tip('文件过大，请撤销上一步');}
}
function change(fn){
 const before=JSON.stringify(page);
 if(fn()===false)return;
 undo.push(before);while(undo.length>32||undo.length>1&&undo.reduce((n,s)=>n+s.length,0)>8000000)undo.shift();
 redo.length=0;save();
 for(const b of document.querySelectorAll('[data-id][aria-pressed=true]'))b.scrollIntoView({block:'nearest',inline:'nearest'});
}
function historyStep(from,to){
 if(!from.length)return;
 to.push(JSON.stringify(page));page=JSON.parse(from.pop());save();
}
$('#undo').onclick=()=>historyStep(undo,redo);
$('#redo').onclick=()=>historyStep(redo,undo);
$('#newT').onclick=()=>change(()=>M.addTemplate(page));
$('#newL').onclick=()=>change(()=>M.addLayer(page));
$('#fork').onclick=()=>change(()=>tip('已复制 '+M.fork(page).copied+' 个锁定层'));
$('#lock').onclick=()=>change(()=>{M.toggleLock(page,layer().id);});
$('#merge').onclick=()=>change(()=>{
 const {result}=M.mergeDown(page);
 tip({'locked':'已设为锁定底稿','is-locked':'请选择草稿层','merged':'已并入锁定层'}[result]);
});
$('#zoom').onclick=e=>{
 const zoom=ink.style.width!=='180%';ink.style.width=zoom?'180%':'100%';
 e.target.textContent=zoom?'适宽':'放大';
};
for(const [selector,choose] of [['#templates',M.selectTemplate],['#layers',M.selectLayer]]){
 const bar=$(selector);
 const slide=e=>{
  if(!bar.hasPointerCapture(e.pointerId))return;
  const r=bar.getBoundingClientRect();
  if(selector==='#layers')bar.scrollTop+=e.clientY>r.bottom-12?18:e.clientY<r.top+12?-18:0;
  else bar.scrollLeft+=e.clientX>r.right-12?18:e.clientX<r.left+12?-18:0;
  const el=document.elementFromPoint(e.clientX,e.clientY);
  if(el&&bar.contains(el)&&el.dataset.id&&choose(page,el.dataset.id))show();
 };
 bar.onpointerdown=e=>{if(stroke)return;bar.setPointerCapture(e.pointerId);slide(e);};
 bar.onpointermove=slide;
 bar.onlostpointercapture=save;
 bar.onclick=e=>{if(e.target.dataset.id&&choose(page,e.target.dataset.id))save();};
}
function edit(title,value,manage,done){
 const dlg=$('dialog'),field=$('textarea');
 $('h3').textContent=title;field.value=value;field.maxLength=manage?40:2000;
 $('#moves').hidden=!manage;dlg.returnValue='cancel';
 dlg.onclose=()=>{if(dlg.returnValue!=='cancel')done(dlg.returnValue,field.value.trim());};
 dlg.showModal();field.focus();field.select();
}
function manage(isT){
 const item=isT?template():layer();
 edit(isT?'管理模板':'管理图层',item.title,true,(action,value)=>change(()=>{
  if(action==='save')return !!value&&(isT?M.renameTemplate:M.renameLayer)(page,item.id,value);
  if(action==='del'){
   if(!(isT?M.removeTemplate:M.removeLayer)(page,item.id)){tip('至少保留一项');return false;}
   tip('已删除，可撤销');return;
  }
  return (isT?M.moveTemplate:M.moveLayer)(page,item.id,action==='up'?-1:1);
 }));
}
$('#editT').onclick=()=>manage(true);$('#editL').onclick=()=>manage(false);
for(const b of document.querySelectorAll('[data-tool]'))b.onclick=()=>{
 tool=b.dataset.tool;
 for(const el of document.querySelectorAll('[data-tool]'))el.setAttribute('aria-pressed',String(el===b));
};
function xy(e){
 const r=ink.getBoundingClientRect();return [(e.clientX-r.left)*595/r.width,(e.clientY-r.top)*842/r.height];
}
function hit(a,x,y){
 if(a.text)return Math.abs(a.x-x)<Math.max(22,a.text.length*10)&&y>=a.y-24&&y<a.y+23*a.text.split('\n').length;
 return a.points.some(([px,py])=>Math.hypot(px-x,py-y)<14);
}
let pointer;
ink.onpointerdown=e=>{
 if(!e.isPrimary||stroke)return;
 if(layer().locked)return tip('当前层已锁定，请切换草稿层或解锁');
 const [x,y]=xy(e),a=[...page.annotations].reverse().find(a=>hit(a,x,y));
 const color=$('#color').value;
 if(tool==='text'){
  const old=a&&a.text?a:null;
  edit('文字',old?old.text:'',false,(_,text)=>change(()=>{
   if(old&&text)old.text=text;else if(old)page.annotations.splice(page.annotations.indexOf(old),1);
   else if(text)page.annotations.push({x,y,text,color});else return false;
  }));return;
 }
 if(tool==='erase'){if(a)change(()=>page.annotations.splice(page.annotations.indexOf(a),1));return;}
 pointer=e.pointerId;ink.setPointerCapture(pointer);stroke={color,points:[[x,y]]};draw();
};
ink.onpointermove=e=>{if(stroke&&pointer===e.pointerId){stroke.points.push(xy(e));draw();}};
ink.onlostpointercapture=e=>{
 if(!stroke||pointer!==e.pointerId)return;
 const done=stroke;stroke=null;change(()=>page.annotations.push(done));
};
save();
