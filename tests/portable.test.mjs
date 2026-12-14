import test from 'node:test';
import assert from 'node:assert/strict';
import {readPortable,writePortable,retireLegacy} from '../app/portable.mjs';
import {readZip,readEntry,writeZip} from '../app/bundle.mjs';
import {validate} from '../app/plugins/matrix-canvas/matrix.mjs';
const pen={type:'pen',color:'#203040',width:2,pressure:true,points:[{x:1,y:22,p:.3},{x:56,y:78,p:.7}]};
const text={type:'rich',plain:'hello <中文> & 🐟',x:56,y:72,w:230,size:21,color:'#204060'};
const page={sourceIndex:null,width:595.28,height:841.89,template:'ruled',spacingMm:8,paper:'#fffafaff',ink:'#cc123456',bookmark:true,annotations:[pen,text]};
const doc={title:'note',kind:'notebook',pages:[page]};
async function cycle(d,bytes){
 const {blob,ext}=await writePortable(d,bytes);
 const result=await readPortable(Object.assign(blob,{name:d.title+ext}));
 return [result.data.document.pages[0],result,ext];
}
test('Native notebook preserves geometry, ink, plain text and paper',async()=>{
 const [p,,ext]=await cycle(doc);
 assert.equal(ext,'.xnote');assert.equal(p.template,'ruled');assert.equal(p.spacingMm,8);assert.ok(p.bookmark);
 assert.equal(p.annotations[1].plain,text.plain);assert.match(p.annotations[1].html,/&lt;中文&gt;/);
 assert.ok(Math.abs(p.annotations[0].points[1].y-78)<.001);
 assert.equal(p.annotations[0].color,pen.color);
});
test('PDF asset and source page travel together',async()=>{
 const bytes=new Uint8Array([37,80,68,70,45]);
 const [p,r]=await cycle({...doc,kind:'pdf',pages:[{...page,sourceIndex:0}]},bytes);
 assert.equal(p.sourceIndex,0);assert.deepEqual(await r.source(),bytes);
});
test('Negative world coordinates survive a canvas round trip',async()=>{
 const [p,,ext]=await cycle({...doc,pages:[{...page,annotations:[pen],infinite:true,portable:'infinite',originX:256,originY:32}]});
 assert.equal(ext,'.xcanvas');assert.ok(Math.abs(p.annotations[0].points[0].x-p.originX+255)<.01);
});
test('Matrix keeps pinned drafts separate from current page items',async()=>{
 const matrix={v:1,active:'t',live:'b',templates:[{id:'t',title:'A',active:'b',layers:[{id:'a',title:'base',locked:true,strokes:[pen]},{id:'b',title:'draft',strokes:[]}]}]};
 const [p]=await cycle({...doc,canvasType:'matrix',pages:[{...page,ext:{matrix}}]});
 const m=validate(p.ext.matrix,{annotation:x=>x});
 assert.equal(m.templates[0].layers[0].strokes.length,1);assert.equal(m.templates[0].layers[0].locked,true);
 assert.equal(m.live,m.templates[0].layers[1].id);assert.equal(p.annotations.length,2);
});
test('Discussion carries the published reply tree',async()=>{
 const comments=[{id:'abc',body:'hello'},{parentId:'abc',id:'def',body:'world'}];
 const [p]=await cycle({...doc,kind:'discussion',pages:[{...page,annotations:[],comments}]});
 assert.deepEqual(p.comments,comments);
});
test('Reject duplicates, corrupted data and lossy canvas exports',async()=>{
 await assert.rejects(readPortable(await writeZip(['{}','{}'].map(data=>({name:'manifest.json',data})))));
 await assert.rejects(writePortable({...doc,pages:[{...page,infinite:true}]}));
 const z=await readZip((await writePortable(doc)).blob);
 const entry=z.get('manifest.json');entry.crc++;await assert.rejects(readEntry(entry));
});
test('Legacy free notes become finite without losing their extent',()=>{
 const d=retireLegacy({...doc,canvasType:'time',pages:[{...page,width:3000,portable:'free',infinite:true,timeCanvas:true}]});
 assert.equal(d.canvasType,'plain');assert.equal(d.pages[0].infinite,false);assert.equal(d.pages[0].width,3000);assert.equal(d.pages[0].annotations.length,2);
});
