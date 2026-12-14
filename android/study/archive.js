// Read-only view for pre-native files. No tools, saving or creation.
function archive(){
 const finite=n=>Number.isFinite(n)?n:0;
 const blocks=(doc.blocks||[]).map(b=>{
   const content=b.image?'<img style="width:100%" src="'+picture(b.image)+'">':postHtml(String(b.text||''));
   return '<div style="position:absolute;left:'+finite(b.x)+'px;top:'+finite(b.y)+'px;width:'+Math.max(50,finite(b.w))+'px">'+content+'</div>'
 }).join('');
 const ink=(doc.ink||[]).map(s=>{
   const color=/^#[a-f0-9]{6}$/i.test(s.color)?s.color:'#222222';
   const pts=(s.pts||[]).map(p=>finite(p.x)+','+finite(p.y)).join(' ');
   return '<polyline points="'+pts+'" fill="none" stroke="'+color+'" stroke-width="'+(finite(s.size)||2)+'"/>'
 }).join('');
 main.innerHTML='<div style="overflow:auto;position:relative;flex:1;background:white;color:#222"><h3>'+E(doc.title||'旧版笔记')+' · 只读</h3>'+blocks+'<svg style="position:absolute;left:0;top:0;overflow:visible;pointer-events:none">'+ink+'</svg></div>';
 if(blocks)renderMath(main)
}
