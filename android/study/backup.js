// InkNote Desktop 0.7 uses the version 1 JSON envelope for standalone discussion posts.
function exportDiscussion(d){
 if(!d.pages[0].postId)throw Error('请先发表主楼');
 const {draft,shelved,...post}=d;
 return JSON.stringify({format:'inknote',version:1,document:{...post,id:d.id||uid(),canvasType:'discussion',color:'blue',lastPage:0,updatedAt:Date.now()},pdf:null,source:null})
}
function readDiscussion(s){
 const bag=JSON.parse(s),raw=bag?.document;
 if(bag?.format!=='inknote'||bag.version!==1||raw?.kind!=='discussion'||!Array.isArray(raw.pages)||raw.pages.length!==1||typeof raw.title!=='string')throw Error('请选择 InkNote 的单帖备份文件');
 const src=raw.pages[0],d=fresh('discussion',raw.title.slice(0,160)),page=d.pages[0];
 page.comments=modules.comments.validateComments(src.comments);
 page.nextFloorNumber=src.nextFloorNumber;
 ensureDiscussionFloors(page);
 const root=roots(page).sort((a,b)=>a.floorNumber-b.floorNumber)[0];
 if(!root)throw Error('备份中没有主楼');
 page.postId=root.id;
 d.createdAt=Number.isFinite(raw.createdAt)&&raw.createdAt>0&&raw.createdAt<8e15?raw.createdAt:root.createdAt;
 page.timeCanvas=true;page.canvasCreatedAt=d.createdAt;
 if(native&&JSON.stringify(d).length>20*1024*1024)throw Error('该帖子超出本机保存上限');
 return d
}
function downloadPost(){
 const data=exportDiscussion(doc),name=(doc.title||'讨论帖').replace(/[\\/:*?"<>|]/g,'_').slice(0,65)+'.inknote';
 if(native){native.backup(name,data);return}
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));link.download=name;
 link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
