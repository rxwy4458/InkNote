// Exercise the actual asset and its native host protocol without an Android emulator.
// The small view double below only covers the controls used in these input sequences.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
const html=readFileSync(new URL('../../app/src/main/assets/study.html',import.meta.url),'utf8');
const script=html.split('<script>')[1].split('</script>')[0];
test('offline script matches CSP and uses embedded fonts',()=>{
 assert(html.includes("sha256-"+createHash('sha256').update(script).digest('base64')));
 assert(!html.includes('url(fonts/'));
 new vm.Script(script)
});
class View {
 constructor(tag='div'){
  this.tag=tag;this.children=[];this.dataset={};this.style={};this.scrollHeight=24;
  this.clientWidth=900;this.clientHeight=610;this.value='';this.innerHTML='';this.className='';
  this.classList={toggle(){},remove(){},add(){}};
 }
 append(v){v.parent=this;this.children.push(v)}
 before(v){this.parent.append(v)}
 replaceChildren(){this.children=[]}
 focus(){} blur(){} remove(){} addEventListener(){} setSelectionRange(){}
 getContext(){return new Proxy({}, {get:()=>()=>{}})}
 getBoundingClientRect(){return {left:0,top:0,bottom:this.clientHeight,height:this.clientHeight}}
 querySelector(q){return this.querySelectorAll(q)[0]||null}
 querySelectorAll(q){return this.children.filter(c=>q===c.tag||q==='.'+c.className.split(' ')[0])}
 setAttribute(){} setPointerCapture(){} showModal(){} close(){}
}
async function run(kind){
 let saved={kind,title:'笔记',init:true};
 const views={};
 const get=q=>views[q]??=new View(q);
 const page={addEventListener(){},querySelector:get,querySelectorAll:q=>get('#blocks').querySelectorAll(q),createElement:t=>new View(t)};
 const host={load:()=>JSON.stringify(saved),commit:json=>{saved=JSON.parse(json);return true}};
 const env={window:{StudyHost:host},crypto,innerWidth:900,devicePixelRatio:1,console,
   clearTimeout,setTimeout:()=>1,cancelAnimationFrame(){},requestAnimationFrame:()=>1,
   ResizeObserver:class {observe(){}disconnect(){}},page};
 get('main').append(get('#composer'));
 vm.createContext(env);
 // Delay installing the view double until after vendor initialisation.
 await vm.runInContext(script.replace('const native=window.StudyHost','globalThis.document=page;const native=window.StudyHost'),env);
 const click=(a,id)=>get('main').onclick({target:{closest:q=>q==='[data-act]'?{dataset:{act:a},closest:()=>id?{dataset:{id}}:null}:null}});
 const drag=(x,y,X=x,Y=y,handle=null,id=null)=>{
  const desk=get('.desk');
  const event=(clientX,clientY)=>({clientX,clientY,preventDefault(){},pointerType:'mouse',pointerId:5,button:0,
   target:{closest:q=>q==='[data-handle]'&&handle?{dataset:{handle}}:q==='.block'&&id?{dataset:{id}}:null}});
  desk.onpointerdown(event(x,y));
  if(x!==X||y!==Y)desk.onpointermove(event(X,Y));
  desk.onpointerup(event(X,Y));
 };
 return {get,click,drag,read:()=>saved,eval:js=>vm.runInContext(js,env)}
}
test('main post, two nested replies, edit, collapse, draft, search, undo and redo',async()=>{
 const ui=await run('discussion'),a=ui.get('#composer'),posts=()=>ui.read().pages[0].comments;
 const type=t=>{a.value=t;a.oninput()};
 type('光与波长');ui.click('publish');assert.equal(posts().length,1);
 ui.click('reply',posts()[0].id);type('二级');ui.click('publish');
 ui.click('reply',posts()[1].id);type('三级');ui.click('publish');
 assert.equal(posts()[2].parentId,posts()[1].id);
 assert.match(ui.get('#lead').innerHTML,/1\.1\.1/);
 ui.click('fold',posts()[0].id);assert(!ui.get('#lead').innerHTML.includes('三级'));
 const q=ui.get('#query');q.value='三级';q.oninput();assert(ui.get('#lead').innerHTML.includes('光与波长'));
 type('另一个草稿');ui.click('edit',posts()[1].id);type('修改');ui.click('publish');
 assert.equal(ui.read().draft.text,'另一个草稿');assert.equal(posts()[1].body,'修改');
 ui.click('undo');assert.equal(posts()[1].body,'二级');
 ui.click('redo');assert.equal(posts()[1].body,'修改');
 ui.click('new');ui.click('publish');assert.equal(posts()[3].floorNumber,2);
});
test('board text placements, width, movement, ink and inserted space at large coordinates',async()=>{
 const {get,click,drag,read}=await run('board');
 const type=t=>{const area=get('#blocks').children.map(el=>el.querySelector('textarea')).find(Boolean);area.value=t;area.oninput()};
 drag(200,180);type('第一段');click('done');
 drag(550,300);type('第二段');click('done');
 assert.deepEqual(read().blocks.map(b=>[b.x,b.y]),[[200,180],[550,300]]);
 const id=read().blocks[0].id;
 drag(200,180,200,180,null,id);type('改写');
 drag(200,160,250,180,'drag',id);
 drag(300,160,385,160,'resize',id);click('done');
 assert.equal(read().blocks[0].w,490);assert.equal(read().blocks[0].x,250);
 click('pen');drag(300,330,388,340);assert.equal(read().ink.length,1);
 click('space');drag(10,275,10,395);assert.equal(read().blocks[0].y,200);
 assert.equal(read().blocks[1].y,420);assert.equal(read().ink[0].min,450);
 click('erase');drag(300,450);assert.equal(read().ink.length,0);
 click('undo');assert.equal(read().ink.length,1);
 get('.desk').onwheel({target:{closest(){return null}},deltaX:0,deltaY:150000,preventDefault(){}});
 click('text');drag(889,120);type('远端内容');click('done');
 assert.equal(read().blocks[2].y,150120);assert(read().blocks[2].x+read().blocks[2].w<=read().width);
 click('top');click('text');drag(200,180);type('回到开头');click('done');assert.equal(read().blocks[3].y,180)
});
test('bundled renderer handles inline, display and pasted HTML math sources',async()=>{
 const ui=await run('board');
 assert.equal(ui.eval("modules.richtext.extractMath('正文 $x^2$ 和 $$y$$').math.length"),2);
 assert.match(ui.eval("modules['vendor/richtext-libs'].katex.renderToString('\\\\frac{1}{2}')"),/mfrac/);
 assert.equal(ui.eval("sample('board').blocks[0].text.includes('\\\\frac')"),true);
 assert.equal(ui.eval("sample('discussion').pages[0].comments.length"),4)
});
test('InkNote backup carries public threads and photos, excludes draft and rejects cycles',async()=>{
 const {eval:execute}=await run('discussion');
 const body=execute("(()=>{const d=sample('discussion');d.draft={text:'private'};d.pages[0].comments[0].images=[{name:'图.png',src:'data:image/png;base64,AAAA',width:1,height:1}];return exportDiscussion(d)})()");
 assert(!body.includes('private'));
 const imported=execute('readDiscussion('+JSON.stringify(body)+')');
 assert.equal(imported.pages[0].comments.length,4);
 assert.equal(imported.pages[0].comments[0].images[0].name,'图.png');
 assert.equal(imported.pages[0].comments[2].parentId,imported.pages[0].comments[1].id);
 const p=JSON.parse(body);const row=p.document.pages[0].comments[1];row.parentId=row.id;
 assert.throws(()=>execute('readDiscussion('+JSON.stringify(JSON.stringify(p))+')'),/循环/)
});
test('select and drag ink and text as one group, clamp to both edges and undo',async()=>{
 const {get,click,drag,read}=await run('board');
 drag(100,150);const area=get('#blocks').children[0].querySelector('textarea');
 area.value='并排笔记';area.oninput();click('done');
 click('pen');drag(110,300,280,320);
 click('select');drag(55,110,640,360);drag(170,220,270,310);
 assert.equal(read().blocks[0].x,200);assert.equal(read().ink[0].min,390);
 drag(270,310,1550,310);assert.equal(read().blocks[0].x+read().blocks[0].w,900);
 drag(570,310,-700,310);assert.equal(read().blocks[0].x,0);
 click('undo');assert.equal(read().blocks[0].x,495)
});
test('local YouTube-style ranking and replies keep the opening post separate',async()=>{
 const ui=await run('discussion');
 const publish=text=>{const box=ui.get('#composer');box.value=text;box.oninput();ui.click('publish')};
 publish('Original post');publish('First');publish('Second');
 const id=ui.read().pages[0].comments[1].id;
 ui.click('like',id);
 const list=()=>ui.get('#threads').innerHTML;
 assert(!list().includes('Original post'));
 assert(list().indexOf('First')<list().indexOf('Second'));
 ui.click('newest');assert(list().indexOf('First')>list().indexOf('Second'));
 ui.click('reply',id);publish('Nested response');ui.click('fold',id);
 assert(!list().includes('Nested response'));ui.click('fold',id);
 assert(list().includes('Nested response'));assert.equal(ui.read().pages[0].comments[1].liked,true)
});
