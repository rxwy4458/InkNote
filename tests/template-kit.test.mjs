import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {modules,preset,encode,decode,instantiate,fromPage,applyStyle,restoreStyle,sortThreads} from '../app/template-kit.mjs';
import {extendPlane,spacingStep,exportTiles} from '../app/infinite.mjs';

for(const [id] of modules) test('portable preset: '+id,async()=>{
 const source=await readFile(new URL('../docs/templates/'+id+'.gnxt',import.meta.url),'utf8');
 const p=decode(source);
 assert.deepEqual(JSON.parse(encode(p)),JSON.parse(source));
 const a=instantiate(p,'',10),b=instantiate(p,'',20);
 assert.notEqual(a,b);
 if(id==='discussion'){
   assert.equal(a.draft,true);
   assert.equal(a.starter,p.settings.starter);
   assert.equal(a.pages,undefined);
 }else{
   const q=a.pages[0];
   assert.notEqual(q.id,b.pages[0].id);
   assert.equal(!!q.infinite,id!=='a4');
   assert.deepEqual(fromPage(q,p.name),p);
   assert.equal(restoreStyle(q).portable,id);
   assert.equal(spacingStep(q),p.settings.spacingMm*72/25.4);
   assert.throws(()=>applyStyle(q,preset(id==='a4'?'infinite':'a4')));
   q.annotations.push({type:'rect',x:20,y:25,w:44,h:10});
   extendPlane(q,2048,2048);
   assert.equal(q.annotations[0].x,id==='infinite'?2068:20);
   if(q.infinite)assert.equal(exportTiles(q).length,1);
   assert.equal(b.pages[0].annotations.length,0);
   assert.equal(encode(fromPage(q,p.name)).includes('annotations'),false);
 }
});
test('reject foreign fields, unrecognized versions and unsafe sizes',()=>{
 for(const item of [{...preset('a4'),version:2},{...preset('infinite'),module:'free'},preset('discussion','bad',{order:'top',starter:'',pattern:'none'}),preset('a4','')])assert.throws(()=>encode(item));
 for(const change of [{pattern:'guide'},{width:100},{spacingMm:0},{spacingMm:3.2},{paper:'#00111111'},{stamp:'false'},{originY:0}]){
   const p=preset('infinite');Object.assign(p.settings,change);assert.throws(()=>encode(p));
 }
 assert.throws(()=>decode(' '.repeat(65537)));
 assert.throws(()=>decode(encode(preset('infinite'))+'{}'));
});
test('main post remains first and comment order does not mutate stored floors',()=>{
 const roots=[1,2,3].map(n=>({floorNumber:n,id:n,threadId:n}));
 const page={comments:roots.concat({threadId:2}),commentOrder:'newest'};
 assert.deepEqual(sortThreads(page,roots).map(t=>t.id),[1,3,2]);
 page.commentOrder='top';
 assert.deepEqual(sortThreads(page,roots).map(t=>t.id),[1,2,3]);
 assert.equal(roots[1].id,2);
});
