const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('web/journey.js','utf8'),app=fs.readFileSync('web/app.js','utf8');
let time=0,id=0;
const jobs=new Map();
function tick(ms){
 const end=time+ms;
 while(true){
  const next=[...jobs.values()].sort((a,b)=>a.at-b.at)[0];
  if(!next||next.at>end)break;
  time=next.at;jobs.delete(next.id);next.cb();
 }
 time=end;
}
function el(tag,textContent='',cls=''){
 return {tag,textContent,cls,children:[],events:{},style:{},offsetWidth:284,offsetHeight:172,
  append(...nodes){this.children.push(...nodes)},replaceChildren(...nodes){this.children=nodes},
  closest(){return this},classList:{add(){},remove(){},toggle(){}},
  getClientRects(){return [1]},getBoundingClientRect(){return {left:700,right:890,top:590}},
  setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},
  addEventListener(k,fn){this.events[k]=fn},contains(x){return this===x}
 };
}
const document=el('document'),window=el('window');document.body=el('body');
const ctx={document,window,innerWidth:900,innerHeight:620,personalElement:el,
 setTimeout(cb,ms){jobs.set(++id,{id,cb,at:time+ms});return id},clearTimeout(n){jobs.delete(n)}};
vm.runInNewContext(src.slice(src.indexOf('function headsetTextHelp('),src.indexOf('function initHeadsetDisplay(')),ctx);
const details=el('p','More information');
const contact=ctx.headsetTextHelp('Estimated contact',[details]);contact.parentElement={id:'contactHelpLink'};
const settings=el('aside'),rows={};
settings.querySelector=selector=>rows[selector]=el('label');
settings.querySelectorAll=selector=>selector==='.settings-help-label'?[contact]:[];
ctx.installHeadsetHints(settings);
const tip=document.body.children[0];
// The legacy navigation sidebar is hidden by body.journey-theme>aside.
assert.equal(tip.tag,'div');
contact.events.pointerenter();tick(1499);assert(tip.hidden);
tick(1);assert(!tip.hidden);assert.match(tip.children[1].textContent,/electrode/);
tick(3999);assert.equal(tip.children.at(-1).tag,'small');tick(1);assert.equal(tip.children.at(-1),details);
assert(parseInt(tip.style.top)+tip.offsetHeight<=620);
contact.events.pointerleave();tick(120);tip.events.pointerenter();tick(500);assert(!tip.hidden);
tip.events.pointerleave();tick(260);assert(tip.hidden);
rows['#showEEG'].events.pointerenter();tick(1400);rows['#showEEG'].events.pointerleave();tick(5000);assert(tip.hidden);
contact.events.click();assert(!tip.hidden);assert.equal(tip.children.at(-1),details);
document.events.keydown({key:'Escape'});assert(tip.hidden);
for(const row of Object.values(rows)){
 row.events.pointerenter();tick(1500);assert(!tip.hidden&&tip.children[1].textContent);
 window.events.resize();tick(4100);assert(tip.hidden);
}
const cards=app.slice(app.indexOf('function renderArtifacts('),app.indexOf('function renderArtifacts(')+1200);
assert.doesNotMatch(cards,/toggleHeadsetChannel|hiddenTraceChannels|onclick|createElement\('button'\)/);
assert.equal((src.match(/=>toggleHeadsetChannel\(ch\)/g)||[]).length,2);
console.log('Headset hints, timing, cancellation, details and read-only contact cards passed');
