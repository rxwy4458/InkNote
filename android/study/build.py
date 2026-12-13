"""Assemble an offline document editor from the bundled InkNote modules. No npm or network."""
import re,base64,hashlib
from pathlib import Path
root=Path(__file__).resolve().parent
def read(n):return (root/n).read_text(encoding='utf8')
def enc(b):return base64.b64encode(b).decode()
js=['"use strict"; const modules={};']
vendor=read('ink/vendor/richtext-libs.mjs')
vendor=re.sub(r'export\{(\w+) as MarkdownIt,(\w+) as katex\};',r'return {MarkdownIt:\1,katex:\2};',vendor)
js+=['modules["vendor/richtext-libs"]=(()=>{'+vendor+'})();']
for name in ['core','comments','comment-images','comment-tree-view','discussion','richtext']:
 s=read('ink/'+name+'.mjs')
 s=s.replace("import.meta.url","document.baseURI")
 s=re.sub(r"import \{(.+?)\} from './(.+?).mjs';",r'const {\1}=modules["\2"];',s)
 exported=re.findall(r'export (?:async )?(?:const|function) (\w+)',s)
 js.append('modules["'+name+'"]=(()=>{'+re.sub('(?m)^export ','',s)+'\nreturn {'+','.join(exported)+'};})();')
for file in ['markdown-tools','shell','backup','forum','board']:
 js.append(read(file+'.js'))
js='\n'.join(js)+'''\nboot().catch(error=>{
 const notice=document.getElementById('error');notice.hidden=false;
 notice.textContent='无法载入笔记。请检查文件或更新 Android System WebView。'+error.message;
 throw error
});'''
assert '</script' not in js.lower()
style=read('ink/vendor/katex/katex.min.css')
style=re.sub(r'url\(fonts/(.*?)\)',lambda m:'url(data:font/woff2;base64,'+enc((root/'ink/vendor/katex/fonts'/m[1]).read_bytes())+')',style)
style+='\n'+read('style.css')
csp="default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'; script-src 'sha256-"+enc(hashlib.sha256(js.encode()).digest())+"'"
doc='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1"><meta http-equiv="Content-Security-Policy" content="'+csp+'"><title>GoodNotesX · 讨论与自由笔记</title><style>'+style+'</style></head><body><header id="tabs"></header><div id="error" hidden></div><main></main><div id="toast" role="status"></div><dialog id="pop"></dialog><script>'+js+'</script></body></html>'
notices=read('ink/LICENSE')+'\n'+read('ink/vendor/RICHTEXT-LICENSES.txt')
doc+='<!--'+notices.replace('--','- -')+'-->'
out=root.parent/'app/src/main/assets/study.html'
out.write_bytes(doc.encode())
(root.parent/'app/src/main/assets/licenses/InkNote.txt').write_text(read('ink/LICENSE')+'\n'+read('ink/vendor/RICHTEXT-LICENSES.txt'), encoding='utf8')
print(out,len(doc))
