const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const app=fs.readFileSync('web/app.js','utf8'),speller=fs.readFileSync('web/speller.js','utf8');
const labels=[],caption={},canvas={},limits=[];
let clipped=false,bands=0;
const ctx={save(){},restore(){},beginPath(){},rect(){},clip(){clipped=true},moveTo(){},lineTo(){},closePath(){},
 fill(){assert.ok(clipped);bands++},fillText(s){labels.push(s)}};
const runtime={colors:['green','orange'],line(){},text(){},drawFlashMarkers(){},bindVoltageSelection(){},$:()=>canvas,
 axes(id,start,end,min,max){limits.push(max);return {ctx,box:{l:45,r:410,t:46,b:206},x:x=>x,y:v=>126-80*v/max}}};
vm.createContext(runtime);
vm.runInContext(app.slice(app.indexOf('function voltageMeanLimit('),app.indexOf('function drawERP(')),runtime);
vm.runInContext(speller.slice(speller.indexOf('function drawSpellerReviewVoltage('),speller.indexOf('function drawSpellerTimewise(')),runtime);
const groups=[26,4].map(n=>({paired_letters:1,accepted:n,erp:{n,letters:1,mean:[-8,14],ci95:null},recent:[{wave:[-500,600]}]}));
const render=ci=>runtime.drawSpellerReviewVoltage('plot',{groups,times:[0,.1]},null,{ci,trials:true},caption);
render(true);
assert.deepEqual(labels,['Unattended · 26 flashes','Attended · 4 flashes']);
assert.match(caption.textContent,/1 calibration letter.*needs at least 2/);
assert.equal(bands,0);
for(const g of groups){g.erp.letters=2;g.erp.ci95=[650,420]}
clipped=false;render(true);
assert.match(caption.textContent,/2 calibration letters.*extends beyond plot/);
assert.equal(bands,2);
render(false);
assert.equal(bands,2);
assert.doesNotMatch(caption.textContent,/95%/);
assert.deepEqual(limits,[16,16,16]);

groups[1].erp=null;
render(true);
assert.match(caption.textContent,/2 unattended . 0 attended/);
assert.match(caption.textContent,/unattended only/);
assert.equal(labels.at(-1),'Attended · 0 flashes');

// Test animation timing, trigger conditions and negative vs unavailable states.
const points=fs.readFileSync('web/point-stats.js','utf8');
const words=[],bars=[],jobs=new Map();
let clock=0,reduce=false,id=0;
const bench={performance:{now:()=>clock},window:{matchMedia:()=>({matches:reduce})},
 clearTimeout:key=>jobs.delete(key),setTimeout:(fn,ms)=>{jobs.set(++id,[clock+ms,fn]);return id}};
vm.createContext(bench);
vm.runInContext(points.slice(points.indexOf('function cueVoltageHighlights('),points.indexOf('function bindVoltageSelection(')),bench);
const renderer={...ctx,strokeText(){},fillText:s=>words.push(s),fillRect:(x,y,w,h)=>{if(y!==22)bars.push([clock,x,y,w,h])}};
const v={grid:{isConnected:true},enabled:true,show:true,method:'bh',range:[0,.1],scan:null};
const el={_voltage:v,_channel:'TP9',isConnected:true,_redraw:()=>bench.paintVoltageSelection(el,renderer,{l:10,t:22,b:160,r:410},x=>100+x*200,[0,.1,.2,.3])};
v.plots=[el];bench.savedVoltage=v;
el._redraw();assert.deepEqual(words,[]);
v.scan={TP9:{bh:[],tested:0,none:[1,2]}};
el._redraw();assert.match(words.pop(),/Insufficient/);
v.scan.TP9.tested=4;el._redraw();assert.equal(words.pop(),'No significant windows');
v.method='none';bench.cueVoltageHighlights(v);el._redraw();
while(jobs.size){const [key,[at,fn]]=jobs.entries().next().value;jobs.delete(key);clock=at;fn()}
assert.deepEqual(bars.map(b=>b[0]),[0,65,155,1000,1070,1140,1210]);
assert.ok(bars.every(b=>b[1]===bars[0][1]&&b[3]===bars[0][3]));
assert.equal(bars[3][2],22.5);assert.equal(bars.at(-1)[2],24);
assert.equal(words.length,0);
reduce=true;bench.cueVoltageHighlights(v);assert.equal(jobs.size,0);
