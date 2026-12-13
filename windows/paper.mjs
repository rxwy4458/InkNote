import {background as paint} from './base-paper.mjs';
export {setPageDecorator} from './base-paper.mjs';
// Keep titles as navigation metadata. Only free notes have an editable on-paper heading.
export function background(ctx,page,scale=1){
 if(page.infinite||page.template==='guide')return paint(ctx,page,scale);
 const paper={...page,title:undefined,timeCanvas:false};
 if(page.template!=='ruled')return paint(ctx,paper,scale);
 // Align the first rule with the same line spacing as the rest of the sheet.
 paint(ctx,{...paper,template:'blank'},scale);
 ctx.save();ctx.scale(scale,scale);
 ctx.lineWidth=.45;ctx.strokeStyle=page.ink?cssInk(page.ink):'#ddd8e1';
 const step=spacingStep(page)||22;
 ctx.beginPath();
 for(let y=step;y<page.height-10;y+=step){ctx.moveTo(38,y);ctx.lineTo(page.width-38,y);}
 ctx.stroke();ctx.restore();
}
import {cssInk,spacingStep} from './infinite.mjs';
