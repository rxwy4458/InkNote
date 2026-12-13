function markdownTools(area){
 if(!area||area.previousElementSibling?.classList.contains('md-tools'))return;
 const bar=document.createElement('div');bar.className='md-tools';bar.setAttribute('role','toolbar');bar.setAttribute('aria-label','格式');
 const items=[['bold','<b>B</b>','加粗'],['italic','<i>I</i>','斜体'],['heading','H','标题'],['ul','•','列表'],['ol','1.','编号'],['quote','❝','引用'],['code','&lt;/&gt;','代码'],['math','∑','公式（LaTeX）'],['link','链接','链接']];
 bar.innerHTML=items.map(([k,l,tt])=>`<button type="button" data-md="${k}" title="${tt}" aria-label="${tt}">${l}</button>`).join('')+'<span class="md-hint">支持 Markdown 和 $公式$</span>';
 area.before(bar);bar.onpointerdown=e=>e.preventDefault();
 bar.onclick=e=>{const k=e.target.closest('[data-md]')?.dataset.md;if(!k)return;const s=area.selectionStart,en=area.selectionEnd,v=area.value,sel=v.slice(s,en);
  const lineStart=v.lastIndexOf('\n',s-1)+1;let text,cs,ce;
  const wrap=(l,r,ph)=>{const body=sel||ph;text=v.slice(0,s)+l+body+r+v.slice(en);cs=s+l.length;ce=cs+body.length;};
  const prefix=p=>{const block=v.slice(lineStart,en)||'';const lines=(block||'').split('\n').map((x,i)=>(typeof p==='function'?p(i):p)+x);text=v.slice(0,lineStart)+lines.join('\n')+v.slice(en);cs=ce=lineStart+lines.join('\n').length;};
  if(k==='bold')wrap('**','**','粗体');else if(k==='italic')wrap('*','*','斜体');else if(k==='code')sel.includes('\n')?wrap('```\n','\n```','代码'):wrap('`','`','代码');
  else if(k==='math')sel.includes('\n')?wrap('$$\n','\n$$','x^2'):wrap('$','$','x^2');else if(k==='link')wrap('[',`](https://)`,'链接文字');
  else if(k==='heading')prefix('## ');else if(k==='ul')prefix('- ');else if(k==='ol')prefix(i=>`${i+1}. `);else if(k==='quote')prefix('> ');
  area.value=text;area.focus();area.setSelectionRange(cs,ce);area.dispatchEvent(new Event('input',{bubbles:true}));};
 area.addEventListener('paste',e=>pasteFormatted(e,area));
}
