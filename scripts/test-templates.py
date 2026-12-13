from playwright.sync_api import sync_playwright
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
  for module in ('infinite','free','a4','discussion'):
   print(module)
   act('templates')
   source=Path('docs/templates',module+'.gnxt');data=json.loads(source.read_text(encoding='utf-8'))
   p.wait_for_selector('#modal[open] #gnxt [data-gnxt=import]')
   with p.expect_file_chooser() as select:
    gt('import')
   select.value.set_files(str(source))
   p.wait_for_function("name=>document.querySelector('[name=presetName]')?.value===name",arg=data['name'])
   p.wait_for_timeout(320);shot(module)
   with p.expect_download() as d:gt('export')
   assert json.loads(d.value.path().read_text(encoding='utf-8'))==data
   click('#gnxt button[type=submit]');p.wait_for_timeout(350);shot(module+'doc')
   if module=='discussion':
    assert p.locator('#post-body').input_value()==data['settings']['starter']
    click('#modal button[type=submit]');p.wait_for_selector('#comments-panel');shot('posted')
   else:
    p.wait_for_selector('#workspace')
    print(p.locator('#workspace').evaluate('(e)=>[e.scrollLeft,e.scrollTop,e.scrollWidth,e.scrollHeight]'))
    if module=='infinite':
     p.locator('#workspace').evaluate('(e)=>e.scrollTo(0,0)');p.wait_for_timeout(300)
     assert p.locator('#workspace').evaluate('(e)=>e.scrollTop>500 && e.scrollLeft>500')
    act('editor-menu');click('[data-page-menu=setup]');gt('pattern-grid')
    click('#gnxt button[type=submit]');p.wait_for_timeout(350);shot(module+'style')
    act('home');p.wait_for_selector('[data-action=templates]')
    p.reload();p.wait_for_selector('[data-action=templates]')
    p.get_by_text(data['name'],exact=True).first.click()
    p.wait_for_selector('#workspace')
    act('editor-menu');click('[data-page-menu=setup]')
    p.wait_for_selector('#modal[open] [data-gnxt=pattern-grid][aria-pressed=true]')
    p.keyboard.press('Escape');act('home');p.wait_for_selector('[data-action=templates]')
  assert not errors,errors
  print('UI PASS')
 finally:
  print(errors);shot('last');b.close()
