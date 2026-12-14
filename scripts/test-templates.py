from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import json
import subprocess, atexit, time
Path('smoke').mkdir(exist_ok=True)
server=subprocess.Popen(['node','scripts/serve.mjs'])
atexit.register(server.terminate)
time.sleep(1)
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome')
 p=b.new_page(viewport={'width':1270,'height':840});p.set_default_timeout(12000)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('console', lambda m: print(m.text[:120]) if m.type=='error' else None)
 def shot(n):p.screenshot(path='smoke/ink'+n+'.png')
 def click(s):p.locator(s).first.click()
 def act(s):click('[data-action='+s+']')
 def gt(s):click('[data-gnxt='+s+']')
 def start():
  p.goto('http://127.0.0.1:43877');p.wait_for_timeout(500)
 try:
  start()
  assert p.locator('[data-action=exchange], #exchange-status').count()==0
  assert p.locator('[data-action=cloud]').count()==1
  assert '笔记库文件夹' not in p.locator('body').inner_text()
  assert p.evaluate("typeof window.__inknoteLibrary === 'undefined'")
  shot('home')
  assert p.locator('.gx-logo img').first.evaluate('async img=>{await img.decode();return img.naturalWidth===256}')
  p.locator('#file-input').set_input_files({'name':'Reader.txt','mimeType':'text/plain','buffer':(('文字选择测试 Hello world. '*5+'\n\n')*120).encode()})
  p.context.grant_permissions(['clipboard-read','clipboard-write'])
  def write_over_text(box):
   session=p.context.new_cdp_session(p)
   x,y=box['x']+6,box['y']+box['height']/2
   x0,y0=p.locator('#ink-canvas').evaluate("(c,[x,y])=>{let b=c.getBoundingClientRect();return [(x-b.x)*c.width/b.width,(y-b.y)*c.height/b.height]}",[x,y])
   def pixels():
    return p.locator('#ink-canvas').evaluate("(c,[x,y])=>c.getContext('2d').getImageData(x-2,y-6,40,14).data.some(v=>v>0)",[x0,y0])
   assert not pixels()
   for kind,dx in [('mousePressed',0),('mouseMoved',18),('mouseMoved',36),('mouseReleased',50)]:
    session.send('Input.dispatchMouseEvent',dict(type=kind,pointerType='pen',x=x+dx,y=y,button='left',buttons=0 if kind=='mouseReleased' else 1,force=.65,clickCount=1))
   session.detach()
   p.wait_for_timeout(200)
   assert pixels(), 'Pen did not write through the text layer'
  def select_line():
   line=p.locator('#page-wrapper .ink-select span').first
   line.wait_for()
   box=line.bounding_box()
   p.mouse.move(box['x']+1,box['y']+box['height']/2);p.mouse.down()
   p.mouse.move(box['x']+box['width']-1,box['y']+box['height']/2,steps=18);p.mouse.up()
   p.keyboard.press('Control+c')
   return box
  box=select_line()
  assert 'Hello world' in p.evaluate('()=>navigator.clipboard.readText()')
  shot('reader-selection')
  def inked():
   return p.locator('#ink-canvas').evaluate("c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v=>v>0)")
  def select_rows(reverse=False,double=False):
   lines=p.locator('#page-wrapper .ink-select span:not(.markedContent)')
   boxes=[lines.nth(i).bounding_box() for i in (0,4)]
   a,z=[(v['x']+v['width']*f,v['y']+v['height']*.51) for v,f in zip(boxes,(.13,.74))]
   if reverse:a,z=z,a
   p.mouse.move(*a)
   if double:p.mouse.click(*a)
   p.mouse.down(click_count=2 if double else 1)
   p.mouse.move(*z,steps=21)
   assert not p.locator('#quote-actions').is_visible()
   p.mouse.up(click_count=2 if double else 1)
   expect(p.locator('#quote-actions')).to_be_visible()
   picked=p.evaluate("""()=>{const s=getSelection(),r=s.getRangeAt(0);
   return [s.toString(),s.anchorNode.parentElement.dataset.block,s.focusNode.parentElement.dataset.block,
     [...r.getClientRects()].filter(b=>b.width>0&&b.left<document.querySelector('#page-wrapper').getBoundingClientRect().left+9).length]}""")
   assert picked[1:]==(['4','0',0] if reverse else ['0','4',0]),picked
   assert picked[0].count('Hello')>4, picked
   return picked[0]
  forward=select_rows()
  assert select_rows(reverse=True)==forward
  p.keyboard.press('Control+c')
  assert '\n' in p.evaluate('()=>navigator.clipboard.readText()'), 'Missing paragraph boundary'
  shot('reverse')
  select_rows(double=True)
  click('#quote-mark')
  assert inked()
  assert p.locator('#page-wrapper .ink-select').evaluate("el=>el.q.annotations.length")==5
  shot('marked')
  p.mouse.click(box['x']+box['width']*.62,box['y']+box['height']*.5)
  act('quote-clear')
  assert not inked()
  select_rows();act('quote-line')
  assert inked()
  select_rows(reverse=True)
  expect(p.locator('[data-action=quote-line]')).to_have_text('取消下划线')
  act('quote-line');assert not inked()
  select_rows();act('quote-mark')
  select_rows()
  expect(p.locator('[data-action=quote-mark]')).to_have_text('取消高亮')
  act('quote-clear');assert not inked()
  p.keyboard.press('Control+z')
  expect(p.locator('#page-wrapper .ink-select span').first).to_be_visible()
  p.wait_for_timeout(400)
  assert inked()
  p.keyboard.press('Control+y');p.wait_for_timeout(400);assert not inked()
  p.keyboard.press('Control+a')
  assert p.evaluate('()=>getSelection().toString().length')>len(forward)
  # Dragging upward after select-all must start afresh.
  assert select_rows(reverse=True)==forward
  act('quote-line')
  p.mouse.click(box['x']+box['width']*.62,box['y']+box['height']*.5)
  expect(p.locator('[data-action=quote-clear]')).to_be_visible()
  shot('clear')
  p.keyboard.press('Delete')
  assert not inked()
  p.keyboard.press('Escape')
  print('Mouse range, reverse drag, word drag, highlight removal, underline toggle and undo passed',flush=True)

  assert not p.locator('.toolbar [data-value=pen]').is_visible()
  p.mouse.move(box['x']+35,box['y']+5);p.mouse.down()
  p.mouse.move(box['x']+83,box['y']+5,steps=9);p.mouse.up()
  assert 0<len(p.evaluate('()=>getSelection().toString()'))<14
  click('#quote-mark')
  click('#larger');expect(p.locator('#reader-size')).to_have_text('18')
  assert p.locator('#page-wrapper .ink-select span').first.bounding_box()['height']>box['height']
  assert p.locator('#ink-canvas').evaluate("c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v=>v>0)")
  act('scroll-mode');act('next');expect(p.locator('#page-counter')).to_contain_text('2 /')
  act('scroll-mode');shot('reading');act('home');p.wait_for_selector('.gx-new')
  pdf=bytes(p.evaluate("""async()=>{const file=await PDFLib.PDFDocument.create();const page=file.addPage();page.drawText('Select these words',{x:50,y:600});page.drawText('Continue here',{x:50,y:560});page.drawText('Last line',{x:50,y:520});return Array.from(await file.save())}"""))
  p.locator('#file-input').set_input_files({'name':'select.pdf','mimeType':'application/pdf','buffer':pdf})
  box=select_line()
  assert 'Select these words' in p.evaluate('()=>navigator.clipboard.readText()')
  assert 'Select these words' in p.evaluate('()=>getSelection().toString()')
  shot('select')
  end=p.locator('#page-wrapper .ink-select .textLayer span').filter(has_text='Last line').first.bounding_box()
  p.mouse.move(end['x']+end['width']-1,end['y']+end['height']*.5)
  p.mouse.down();p.mouse.move(box['x']+1,box['y']+box['height']*.5,steps=14);p.mouse.up()
  p.keyboard.press('Control+c')
  picked=p.evaluate('()=>navigator.clipboard.readText()')
  assert all(s in picked for s in ['Select these words','Continue here','Last line']),picked
  shot('pdf-range')
  act('quote-line')
  assert p.locator('#page-wrapper .ink-select').evaluate("el=>el.q.annotations.length===3&&el.q.annotations.every(a=>a.points[0].x>40)")
  p.mouse.click(box['x']+box['width']*.45,box['y']+box['height']*.5)
  act('quote-clear');assert not inked()
  select_line()
  click('#quote-mark')
  def inked():
   return p.locator('#ink-canvas').evaluate("c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v=>v>0)")
  assert inked(), 'No highlight after selecting text'
  shot('highlight')
  p.mouse.click(box['x']+box['width']*.45,box['y']+box['height']*.5)
  act('quote-clear');assert not inked()
  select_line();click('#quote-mark')
  act('undo');p.wait_for_timeout(450)
  assert not inked()
  expect(p.locator('#ink-canvas')).to_have_attribute('data-tool','pointer')
  click('[data-action=tool][data-value=pen]')
  write_over_text(box);shot('pdf-pen')
  act('bookmarks');click('#bookmark-current');p.wait_for_selector('.thumb-bookmark')
  shot('bookmarks')
  click('[data-action=tool][data-value=pointer]')
  expect(p.locator('#ink-canvas')).to_have_attribute('data-tool','pointer')
  click('[data-action=tool][data-value=pen]')
  act('home');p.wait_for_selector('.gx-new')
  cards=p.locator('.gx-record')
  assert cards.count()>=2
  a=cards.first.bounding_box();b2=cards.nth(1).bounding_box()
  p.mouse.move(a['x']+12,a['y']+17);p.mouse.down()
  p.mouse.move(b2['x']+25,b2['y']+60,steps=12);p.mouse.up()
  expect(p.locator('.gx-picked')).to_have_count(2)
  cards.first.click(button='right')
  shot('batch');click('[data-batch=favorite]')
  expect(p.locator('.gx-cover i').nth(1)).to_be_visible()
  act('theme');click('[data-theme-preset=coral]');click('#glass-switch')
  click('[data-theme-mode=dark]');p.keyboard.press('Escape')
  assert p.locator('html').get_attribute('data-glass')=='yes'
  shot('dark');act('theme');click('[data-theme-mode=light]');p.keyboard.press('Escape')
  act('settings');p.wait_for_selector('#settings-theme');assert p.locator('#settings-plugins').count()==0
  assert '模板管理' not in p.locator('#modal-content').inner_text()
  assert '笔记库文件夹' not in p.locator('#modal-content').inner_text()
  assert not p.locator('#settings-exchange').count()
  p.wait_for_timeout(400);shot('preferences')
  click('#settings-cloud');p.wait_for_selector('#cloud-auth')
  assert p.locator('#cloud-folder').input_value()=='InkNote'
  p.wait_for_timeout(500);shot('baidu-login')
  print('Selectable PDF, reader type size and page turning passed',flush=True)
  modules=('infinite','a4','discussion')
  files=[Path('docs/templates',module+'.gnxt') for module in modules]
  assert not p.locator('#gx-manage').count()
  p.keyboard.press('Escape');click('.gx-new')
  assert not p.locator('[data-create=free]').count()
  click('[data-create=a4]')
  assert not p.locator('[data-gnxt=tab-free]').count()
  gt('manage')
  with p.expect_file_chooser() as choose:click('#gx-pick')
  choose.value.set_files([str(f) for f in files])
  p.wait_for_selector('.gx-checks label:nth-child(3)')
  click('#gx-all');shot('selection');click('#gx-confirm')
  p.get_by_text('已导入 3 个模板').wait_for()
  click('[data-mode=out]')
  for i in (3,4):
   p.locator('.gx-checks input').nth(i).check()
  with p.expect_download() as result:click('#gx-confirm')
  pack=json.loads(result.value.path().read_text(encoding='utf-8'))
  assert pack['templates']==[json.loads(f.read_text(encoding='utf-8')) for f in files[:2]]
  p.locator('.gx-checks input').nth(4).uncheck()
  with p.expect_download() as one:click('#gx-confirm')
  assert json.loads(one.value.path().read_text(encoding='utf-8'))==pack['templates'][0]
  click('[data-mode=in]')
  with p.expect_file_chooser() as choose:click('#gx-pick')
  choose.value.set_files({'name':'demo.gnxtpack','mimeType':'application/octet-stream','buffer':json.dumps(pack).encode()})
  p.wait_for_selector('.gx-checks label:nth-child(2)')
  assert p.locator('.gx-checks label').count()==2
  p.keyboard.press('Escape')
  for module in modules:
   print(module,flush=True)
   click('.gx-new');p.wait_for_selector('.gx-popover')
   assert not p.locator('.gx-popover').get_by_text('导入与导出').count()
   shot('menu');click('[data-create='+module+']')
   source=Path('docs/templates',module+'.gnxt');data=json.loads(source.read_text(encoding='utf-8'))
   p.locator('.gt-list').get_by_text(data['name'],exact=True).click()
   p.wait_for_function("name=>document.querySelector('[name=presetName]')?.value===name",arg=data['name'])
   p.wait_for_timeout(320);shot(module)
   click('#gnxt button[type=submit]');p.wait_for_timeout(350);shot(module+'doc')
   if module=='discussion':
    assert p.locator('#post-body').input_value()==data['settings']['starter']
    click('#modal button[type=submit]');p.wait_for_selector('#comments-panel');shot('posted')
   else:
    p.wait_for_selector('#workspace')
    print(p.locator('#workspace').evaluate('(e)=>[e.scrollLeft,e.scrollTop,e.scrollWidth,e.scrollHeight]'))
    if module=='a4':
     assert p.locator('#page-title').count()==0
     def paperPixels():
      return p.locator('#pdf-canvas').evaluate('c=>c.toDataURL()')
     p.wait_for_function("""()=>document.querySelector('#ink-lens-1 feDisplacementMap')&&document.querySelector('.toolbar').style.backdropFilter.includes('ink-lens')""")
     assert p.locator('.titlebar').evaluate("e=>parseFloat(getComputedStyle(e).borderRadius)>16")
     assert p.locator('.titlebar').evaluate("""e=>{
       const c=getComputedStyle(e).color;
       return ['.back-btn','.save-status','.split-toggle'].every(s=>getComputedStyle(e.querySelector(s)).color===c)
     }""")
     shot('glass')
     firstPaper=paperPixels()
     expect(p.locator('#ink-canvas')).to_have_attribute('data-tool','pointer')
     click('[data-action=tool][data-value=pen]')
     act('toolbox');p.wait_for_selector('.gx-tools')
     click('[data-tab=pen]');click('[data-nib=calligraphy]');shot('nib')
     p.keyboard.press('Escape')
     p.mouse.move(545,315);p.mouse.down();p.mouse.move(720,451,steps=18);p.mouse.up()
     act('ruler');p.wait_for_selector('.gx-ruler')
     rect=p.locator('.gx-ruler').bounding_box()
     y=rect['y'];x=rect['x']+rect['width']/2
     p.mouse.move(x-145,y-40);p.mouse.down();p.mouse.move(x-75,y-68,steps=6)
     p.mouse.move(x+48,y+95,steps=8);p.mouse.move(x+155,y-30,steps=7);p.mouse.up()
     ys=p.locator('#ink-canvas').evaluate('''(c,[cx,y])=>{
      const r=c.getBoundingClientRect(),z=c.height/r.height,xx=Math.floor((cx-r.left)*z),yy=Math.round((y-r.top)*z);
      const pixels=c.getContext('2d').getImageData(xx,yy-8,1,17).data;
      return Array.from(pixels).filter((v,i)=>i%4===3&&v>10).length;
     }''',[x+115,y])
     assert ys>0,'Ruler missed edge'
     shot('ruler-ink')
     handle=p.locator('.gx-ruler button').first.bounding_box()
     x=handle['x']+13;y=handle['y']+13
     p.mouse.move(x,y);p.mouse.down();p.mouse.move(x-45,y+105,steps=8);p.mouse.up()
     assert not p.locator('.gx-ruler output').inner_text().startswith('0°')
     shot('ruler');act('ruler')
     click('.gx-append');expect(p.locator('#page-counter')).to_have_text('2 / 2')
     assert not p.locator('#modal[open]').count()
     assert p.locator('#page-title').count()==0
     p.wait_for_timeout(300)
     assert paperPixels()==firstPaper,'New page background must match source pixels'
     shot('append')
     act('undo');expect(p.locator('#page-counter')).to_have_text('1 / 1')
     p.wait_for_timeout(300)
     p.locator('#workspace').evaluate("e=>{e.scrollTop=e.scrollHeight;for(let i=0;i<3;i++)e.dispatchEvent(new WheelEvent('wheel',{deltaY:55,bubbles:true,cancelable:true}))}")
     expect(p.locator('#page-counter')).to_contain_text('/ 2')
     act('undo');expect(p.locator('#page-counter')).to_have_text('1 / 1')
     result=p.evaluate('''async()=>{
       const {exportPdf}=await import('./export.mjs'),{newPage}=await import('./core.mjs');
       const pages=['ruled','grid','dot','blank'].map(t=>({...newPage(t),title:'A4 test',comments:[]}));
       const proto=CanvasRenderingContext2D.prototype,original=proto.fillText,labels=[];
       proto.fillText=function(s,...a){labels.push(s);return original.call(this,s,...a)};
       try{const pdf=await exportPdf({id:'test',title:'A4',pages});return [(await PDFLib.PDFDocument.load(pdf)).getPageCount(),labels]}
       finally{proto.fillText=original}
     }''')
     assert result==[4,[]],result
     print('Page insert, pull, undo and four PDF backgrounds passed',flush=True)
     click('[data-action=tool][data-value=text]');act('toolbox')
     click('[data-layout=flow]');p.keyboard.press('Escape')
     p.mouse.click(565,350)
     p.locator('.gx-body.editing .rich').wait_for()
     p.evaluate("s=>navigator.clipboard.writeText(s)",'### 考试重点\n\n\\- 选项 A\n\n|成分|作用|\n|---|---|\n|红细胞|运输|')
     p.keyboard.press('Control+v')
     body=p.locator('.gx-body.editing .rich')
     expect(body.locator('h3')).to_have_text('考试重点')
     expect(body.locator('li')).to_contain_text('选项 A')
     expect(body.locator('td').last).to_have_text('运输')
     shot('markdown')
     p.keyboard.press('Control+a')
     p.keyboard.insert_text('分段测试 abcdefg '*190+'末尾')
     p.keyboard.press('Escape')
     expect(p.locator('#page-counter')).not_to_have_text('1 / 1')
     shot('paragraphs')
     # Continuous mode may have followed the caret to the last page already.
     p.locator('#workspace').evaluate('ws=>ws.scrollTop=ws.scrollHeight')
     expect(p.locator('.gx-body .rich').first).to_contain_text('末尾')
     expect(p.locator('[data-action=next]').first).to_be_disabled()
     act('undo');expect(p.locator('#page-counter')).to_have_text('1 / 1')
     act('toolbox');click('[data-layout=box]');p.keyboard.press('Escape')
     p.mouse.click(565,350)
     p.locator('.rich-box.editing:not(.gx-body) .rich').wait_for()
     p.keyboard.insert_text('位置测试')
     p.keyboard.press('Control+a')
     p.locator('.points').fill('24');p.locator('.points').press('Enter')
     shot('typeface')
     p.keyboard.press('Escape')
     expect(p.locator('.rich-box .rich').first).to_contain_text('位置测试')
     assert p.locator('.rich-box .rich').first.evaluate("el=>Array.from(el.querySelectorAll('*')).some(e=>getComputedStyle(e).fontSize==='32px')"),'Size was not saved'
     act('undo');p.wait_for_timeout(300)
     p.mouse.click(565,350)
     rich=p.locator('.rich-box.editing:not(.gx-body) .rich')
     rich.wait_for()
     p.evaluate("""async()=>navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob(['Alpha plain'],{type:'text/plain'}),'text/html':new Blob(['<b>Alpha</b>'],{type:'text/html'})})])""")
     p.keyboard.press('Control+v')
     expect(rich.locator('b,strong').first).to_have_text('Alpha')
     p.keyboard.press('Control+a');p.keyboard.press('Control+Shift+v')
     expect(rich).to_have_text('Alpha plain')
     expect(rich.locator('b,strong')).to_have_count(0)
     p.keyboard.press('Escape')
     print('Paragraph pagination, text box positioning and undo passed',flush=True)
    if module=='infinite':
     p.locator('#workspace').evaluate('(e)=>e.scrollTo(0,0)');p.wait_for_timeout(300)
     assert p.locator('#workspace').evaluate('(e)=>e.scrollTop>500 && e.scrollLeft>500')
    act('editor-menu');click('[data-page-menu=setup]');gt('pattern-grid')
    click('#gnxt button[type=submit]');p.wait_for_timeout(350);shot(module+'style')
    act('export')
    with p.expect_download() as exported:click('[data-export=portable]')
    ext='.xcanvas' if module=='infinite' else '.xnote'
    assert exported.value.suggested_filename.endswith(ext)
    act('home');p.wait_for_selector('.gx-new')
    p.locator('#file-input').set_input_files({'name':'Roundtrip'+ext,'mimeType':'application/octet-stream','buffer':exported.value.path().read_bytes()})
    p.wait_for_selector('#workspace')
    act('home');p.wait_for_selector('.gx-new')
    p.reload();p.wait_for_selector('.gx-new')
    p.get_by_role('button',name='打开 '+data['name'],exact=True).first.click()
    p.wait_for_selector('#workspace')
    act('editor-menu');click('[data-page-menu=setup]')
    p.wait_for_selector('#modal[open] [data-gnxt=pattern-grid][aria-pressed=true]')
    p.keyboard.press('Escape');act('home');p.wait_for_selector('.gx-new')
  act('discussion-home');p.wait_for_selector('.gx-new')
  assert '分类' not in p.locator('.gx-nav nav').inner_text()
  for folder in ['课程','数学','代数']:
   act('new-folder');p.fill('#answer',folder);click('#modal button[type=submit]')
   p.locator('h1',has_text=folder).wait_for()
  shot('nested')
  click('.gx-new');p.locator('.gx-popover button',has_text='二维模板画布').first.click()
  p.fill('#note-name','矩阵测试');click('#modal button[type=submit]')
  p.wait_for_selector('.mx-root');click('[data-mx=add-layer]');click('[data-mx=add-template]');shot('desktop-matrix')
  act('home');p.wait_for_selector('.gx-new')
  click('.gx-crumbs [data-action=folder-menu]');click('#edit-folder')
  p.fill('#modal [name=name]','代数新');click('#modal button[type=submit]')
  p.locator('h1',has_text='代数新').wait_for()
  click('.gx-crumbs [data-action=folder-menu]');click('#remove-folder');click('#modal button[type=submit]')
  p.locator('h1',has_text='数学').wait_for()
  p.reload();click('[data-value="folder:课程/数学"]')
  p.get_by_role('button',name='打开 矩阵测试',exact=True).wait_for();shot('moved')
  assert not p.locator('[data-value="folder:课程/数学/代数新"]').count()
  p.set_viewport_size({'width':390,'height':740})
  p.add_init_script("""window.StudyHost={load:()=>localStorage.matrix||JSON.stringify({kind:'matrix',preset:{templates:['线稿','配色'],layers:['底稿','草稿 A','草稿 B']}}),commit:s=>{localStorage.matrix=s;return true}}""")
  p.goto(Path('android/app/src/main/assets/matrix.html').resolve().as_uri())
  p.wait_for_selector('#layers button:nth-child(3)')
  p.mouse.move(35,155);p.mouse.down();p.mouse.move(150,240,steps=10);p.mouse.up()
  click('#lock');click('#layers button:nth-child(2)');click('[data-tool=text]');p.mouse.click(45,265)
  p.fill('textarea','试写');click('#ok');shot('mobile-matrix')
  click('#fork');p.reload();p.wait_for_selector('#templates button:nth-child(3)')
  click('#templates button');click('#layers button:nth-child(2)')
  assert p.evaluate('M.visible(page).length')==2
  click('#merge');click('#undo')
  assert p.evaluate('M.visible(page).length')==2
  assert not errors,errors
  # Exercise the actual desktop dialogs, store and IPC boundary with an isolated account.
  cloud=b.new_page(viewport={'width':1270,'height':840})
  cloud.set_default_timeout(12000)
  cloud.on('pageerror',lambda e:errors.append(str(e)))
  cloud.add_init_script("""{
    let account=null,files=new Map();
    window.desktop={onBeforeClose(){},windowAction(){},baidu:async (op,p)=>{
      if(op==='status')return account;
      if(op==='device')return {code:'DEMO',interval:0.1};
      if(op==='poll')return account={name:'模拟账户',account:'offline',root:'/apps/墨页InkNote/InkNote'};
      if(op==='settings')return Object.assign(account,p);
      if(op==='wifi')return false;
      if(op==='list')return [...files.keys()].map(name=>({name,time:1700000000}));
      if(op==='put'){files.set(p.name,p.bytes);return true}
      if(op==='get')return files.get(p.name);
      if(op==='logout')return account=null;
      throw Error(op);
    }};
  }""")
  cloud.goto('http://127.0.0.1:43877')
  cloud.wait_for_selector('.gx-new')
  assert not cloud.locator('[data-action=exchange]').count()
  cloud.click('.gx-new')
  cloud.click('[data-create=quick]')
  cloud.wait_for_selector('#ink-canvas')
  cloud.click('[data-action=home]')
  cloud.click('[data-action=cloud]')
  cloud.fill('#cloud-key','test')
  cloud.fill('#cloud-secret','test')
  cloud.click('#cloud-auth')
  cloud.click('#cloud-sync')
  status=cloud.locator('#cloud-status')
  expect(status).to_contain_text('上传 1 · 下载 0')
  cloud.click('#cloud-sync')
  expect(status).to_contain_text('上传 0 · 下载 0')
  cloud.wait_for_timeout(400)
  cloud.screenshot(path='smoke/cloud-connected-test.png')
  cloud.click('#cloud-history')
  row=cloud.locator('#cloud-versions button').first
  row.click()
  expect(row).to_contain_text('恢复为新副本')
  row.click()
  expect(status).to_contain_text('已恢复副本')
  cloud.click('#cloud-wifi')
  cloud.click('#cloud-sync')
  expect(status).to_contain_text('等待 Wi-Fi')
  cloud.click('#cloud-logout')
  cloud.wait_for_selector('#cloud-auth')
  cloud.close()
  assert not errors,errors
  print('UI PASS')
 finally:
  print(errors);shot('last');b.close()

