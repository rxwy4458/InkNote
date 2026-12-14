import {TextLayer} from './vendor/pdf.min.mjs';

// One selectable surface per visible page. PDF.js handles glyph metrics, transforms and RTL.
export async function mountText(host,q,pdf,zoom,bind){
 const old=host.querySelector('.ink-select');
 if(old?.q===q&&old.zoom===zoom&&old.pdf===pdf)return;
 old?.remove();
 if(!q.reading&&q.sourceIndex==null&&!q.annotations.some(a=>a.type==='text'))return;
 const layer=document.createElement('div');
 layer.className='ink-select';
 Object.assign(layer,{q,zoom,pdf});
 bind(layer);
 host.append(layer);
 function line(b,index){
  const span=document.createElement('span');
  span.textContent=b.text;
  Object.assign(span.style,{left:b.x*zoom+'px',top:b.y*zoom+'px',
   font:(b.heading?'600 ':'')+b.size*zoom+'px "Segoe UI","Microsoft YaHei",sans-serif'});
  layer.append(span);
  if(index!=null)span.dataset.block=index;
  // Older books used only y coordinates to separate paragraphs.
  const next=index!=null?q.reading.blocks[index+1]:null;
  const end=b.end??(!next||next.type!=='line'||b.heading!==next.heading||next.y-b.y>b.size*1.95);
  span.dataset.end=end?'1':'0';
 }
 q.reading?.blocks.forEach((b,i)=>{if(b.type==='line')line(b,i);});
 for(const b of q.annotations)if(b.type==='text')line(b);
 if(q.sourceIndex==null||!pdf)return;
 const source=await pdf.getPage(q.sourceIndex+1);
 if(!layer.isConnected)return;
 const viewport=source.getViewport({scale:zoom});
 const container=document.createElement('div');
 container.className='textLayer';
 container.style.setProperty('--scale-factor',zoom);
 container.style.setProperty('--total-scale-factor',zoom*(source.userUnit||1));
 layer.prepend(container);
 const task=new TextLayer({textContentSource:source.streamTextContent(),container,viewport});
 await task.render();
}
