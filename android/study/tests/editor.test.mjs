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
test('legacy sheets expose only a static archive',async()=>{
 const ui=await run('board');
 assert.equal(ui.eval('typeof board'), 'undefined');
 assert.equal(ui.eval("fresh('board','').kind"), 'discussion')
});
test('bundled renderer handles inline, display and pasted HTML math sources',async()=>{
 const ui=await run('discussion');
 assert.equal(ui.eval("modules.richtext.extractMath('正文 $x^2$ 和 $$y$$').math.length"),2);
 assert.match(ui.eval("modules['vendor/richtext-libs'].katex.renderToString('\\\\frac{1}{2}')"),/mfrac/);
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
