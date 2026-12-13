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
  start();shot('home')
  assert p.locator('.gx-logo img').first.evaluate('async img=>{await img.decode();return img.naturalWidth===256}')
  p.locator('#file-input').set_input_files({'name':'Reader.txt','mimeType':'text/plain','buffer':('文字选择测试 Hello world. '*600).encode()})
  click('#pick-text');p.wait_for_selector('.ink-select span')
  click('#book-aa');p.wait_for_selector('.book-flow')
  p.context.grant_permissions(['clipboard-read','clipboard-write'])
  area=p.locator('.book-flow').bounding_box()
  p.mouse.move(area['x']+38,area['y']+14);p.mouse.down()
  p.mouse.move(area['x']+210,area['y']+84,steps=13);p.mouse.up()
  assert len(p.evaluate('()=>getSelection().toString()'))>10
  shot('reader-selection')
  click('#book-copy')
  assert len(p.evaluate('()=>navigator.clipboard.readText()'))>10
  click('#larger');expect(p.locator('.book-window header output')).to_have_text('22')
  click('#after');expect(p.locator('.book-window footer output')).to_contain_text('2 /')
  p.select_option('.book-window select','scroll')
  shot('reading');click('#back');act('home');p.wait_for_selector('.gx-new')
  pdf=bytes(p.evaluate("""async()=>{const file=await PDFLib.PDFDocument.create();file.addPage().drawText('Select these words',{x:50,y:600});return Array.from(await file.save())}"""))
  p.locator('#file-input').set_input_files({'name':'select.pdf','mimeType':'application/pdf','buffer':pdf})
  click('#pick-text');p.wait_for_selector('.ink-select span')
  box=p.locator('.ink-select span').first.bounding_box()
  p.mouse.move(box['x']+1,box['y']+9);p.mouse.down()
  p.mouse.move(box['x']+box['width']-1,box['y']+9,steps=18);p.mouse.up()
  p.keyboard.press('Control+c')
  assert 'Select these words' in p.evaluate('()=>navigator.clipboard.readText()')
  assert 'Select these words' in p.evaluate('()=>getSelection().toString()')
  shot('select');act('home');p.wait_for_selector('.gx-new')
  print('Selectable PDF, reader type size and page turning passed',flush=True)
  modules=('infinite','free','a4','discussion')
  files=[Path('docs/templates',module+'.gnxt') for module in modules]
  act('settings');click('#gx-manage')
  with p.expect_file_chooser() as choose:click('#gx-pick')
  choose.value.set_files([str(f) for f in files])
  p.wait_for_selector('.gx-checks label:nth-child(4)')
  click('#gx-all');shot('selection');click('#gx-confirm')
  p.get_by_text('已导入 4 个模板').wait_for()
  click('[data-mode=out]')
  for i in (4,5):
   p.locator('.gx-checks input').nth(i).check()
  with p.expect_download() as result:click('#gx-confirm')
  pack=json.loads(result.value.path().read_text(encoding='utf-8'))
  assert pack['templates']==[json.loads(f.read_text(encoding='utf-8')) for f in files[:2]]
  p.locator('.gx-checks input').nth(5).uncheck()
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
     firstPaper=paperPixels()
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
     print('Paragraph pagination, text box positioning and undo passed',flush=True)
    if module=='infinite':
     p.locator('#workspace').evaluate('(e)=>e.scrollTo(0,0)');p.wait_for_timeout(300)
     assert p.locator('#workspace').evaluate('(e)=>e.scrollTop>500 && e.scrollLeft>500')
    act('editor-menu');click('[data-page-menu=setup]');gt('pattern-grid')
    click('#gnxt button[type=submit]');p.wait_for_timeout(350);shot(module+'style')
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
  print('UI PASS')
 finally:
  print(errors);shot('last');b.close()
