// Pure data contract. The registry is the only dispatch point for portable presets.
import {newPage, uid} from './core.mjs';
import {newInfinitePage, spacingStep} from './infinite.mjs';

export const limit = 65536;
const patterns = new Map([['none','blank'],['lines','ruled'],['grid','grid'],['dots','dot']]);
const color = /^#[\da-f]{8}$/i;
function check(ok, message = '模板字段无效或不属于此模块') {
  if (!ok) throw new Error(message);
}
function exact(data, fields) {
  check(data && typeof data === 'object' && !Array.isArray(data));
  check(Object.keys(data).length === fields.length && fields.every(k => Object.hasOwn(data,k)));
}
const basic = {pattern:'lines', spacingMm:8, paper:'#FFFFFFFF', ink:'#FF9AC6EC'};
function paper(title, defaults, createPage) {
  return {
    title, defaults, editor:'paper',
    validate(s) {
      exact(s, Object.keys(defaults));
      check(patterns.has(s.pattern), '此模块不支持该纸纹');
      check(Number.isInteger(s.spacingMm) && s.spacingMm >= 3 && s.spacingMm <= 32, '间距为 3 到 32 毫米的整数');
      check(typeof s.paper === 'string' && /^#ff[\da-f]{6}$/i.test(s.paper));
      check(typeof s.ink === 'string' && color.test(s.ink));
      for (const k of ['stamp','margin']) if (k in defaults) check(typeof s[k] === 'boolean');
    },
    create(p, folder, now) {
      const page = createPage(p.settings, now);
      applyStyle(page,p,now);
      if (p.module !== 'infinite') page.title=p.name;
      page.comments=[];
      return {id:uid(), title:p.name, kind:'notebook', canvasType:page.timeCanvas?'time':'plain',
        color:'blue', folder, createdAt:now, updatedAt:now, lastPage:0, pages:[page]};
    }
  };
}
export const modules = new Map([
  ['a4', paper('A4 笔记', {...basic}, ()=>newPage('blank'))],
  ['free', paper('自由笔记', {...basic,pattern:'none',margin:false,stamp:true}, ()=>newInfinitePage('blank'))],
  ['infinite', paper('无限画布', {...basic,pattern:'grid',spacingMm:5,margin:false}, ()=>{
    const p=newInfinitePage('blank');
    p.originX=0;
    p.originY=0;
    return p;
  })],
  ['discussion', {
    title:'讨论帖', defaults:{order:'top',starter:''}, editor:'post',
    validate(s) {
      exact(s,['order','starter']);
      check(['top','newest'].includes(s.order) && typeof s.starter==='string' && s.starter.length<=8000);
    },
    create(p) { return {draft:true, title:p.name, ...p.settings}; }
  }]
]);
export function preset(id, name=modules.get(id).title, settings={...modules.get(id).defaults}) {
  return {format:'inknote.template', version:1, module:id, name, settings};
}
export function decode(source) {
  check(new TextEncoder().encode(source).length <= limit, '模板超过 64 KB');
  const p=JSON.parse(source.replace(/^\uFEFF/,''));
  exact(p,['format','version','module','name','settings']);
  check(p.format==='inknote.template' && p.version===1,'无法识别模板版本');
  const m=modules.get(p.module);
  check(m,'此版本尚未安装对应的页面模块');
  check(typeof p.name==='string');
  p.name=p.name.trim();
  check(p.name.length && p.name.length<=64 && !/[\x00-\x1f\x7f-\x9f]/.test(p.name),'请填写 1 到 64 个字符的模板名');
  m.validate(p.settings);
  return p;
}
export function encode(p) { return JSON.stringify(decode(JSON.stringify(p)),null,0); }
export function instantiate(input,folder='',now=Date.now()) {
  const p=decode(JSON.stringify(input));
  return modules.get(p.module).create(p,folder,now);
}
export function applyStyle(page,p,now=Date.now()) {
  const s=p.settings;
  check(modules.get(p.module)?.editor==='paper' && !!page.infinite===(p.module!=='a4'));
  check(page.sourceIndex===null && !page.reading && !page.ext && (!page.portable || page.portable===p.module));
  modules.get(p.module).validate(s);
  page.portable=p.module;
  page.template=patterns.get(s.pattern);
  page.spacingMm=s.spacingMm;
  page.paper=s.paper;
  page.ink=s.ink;
  if ('margin' in s) page.margin=s.margin;
  if ('stamp' in s) {
    page.timeCanvas=s.stamp;
    page.canvasCreatedAt??=now;
  }
}
export function fromPage(page,name) {
  const id=page.portable || (page.infinite?'free':'a4');
  const s={...modules.get(id).defaults};
  s.pattern=[...patterns].find(([,v])=>v===page.template)?.[0] || 'none';
  s.spacingMm=page.spacingMm || Math.max(3,Math.min(32,Math.round(spacingStep(page)*25.4/72)||8));
  s.paper=page.paper || s.paper;
  s.ink=page.ink || s.ink;
  if ('margin' in s) s.margin=!!page.margin;
  if ('stamp' in s) s.stamp=!!page.timeCanvas;
  return preset(id,name.slice(0,64),s);
}
export function restoreStyle(p) {
  const a={};
  if (['top','newest'].includes(p.commentOrder)) a.commentOrder=p.commentOrder;
  if (!p.portable || p.sourceIndex!==null || p.reading || p.ext || !patternsHas(p.template)) return a;
  if (!(p.infinite?['free','infinite']:['a4']).includes(p.portable)) return a;
  const data=fromPage(p,'恢复').settings;
  modules.get(p.portable).validate(data);
  Object.assign(a,{portable:p.portable,paper:data.paper,ink:data.ink,spacingMm:data.spacingMm});
  if (a.portable==='infinite') for (const k of ['originX','originY']) {
    check(Number.isFinite(p[k]) && p[k]>=0 && p[k]<=1e12);
    a[k]=p[k];
  }
  return a;
}
function patternsHas(t) {return [...patterns.values()].includes(t);}
export function sortThreads(page,threads) {
  if (!page.commentOrder) return threads;
  const counts=new Map();
  for (const c of page.comments) counts.set(c.threadId,(counts.get(c.threadId)||0)+1);
  return [...threads].sort((a,b)=>{
    if(a.floorNumber===1) return -1;
    if(b.floorNumber===1) return 1;
    if(page.commentOrder==='top' && counts.get(b.id)!==counts.get(a.id)) return counts.get(b.id)-counts.get(a.id);
    return b.floorNumber-a.floorNumber;
  });
}
