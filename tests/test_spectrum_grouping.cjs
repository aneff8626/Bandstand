const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('web/journey.js','utf8');
const boot={channels:['TP9','AF7','AF8','TP10']};
const elements={},$=id=>elements[id]??={style:{},children:[],parentElement:{},addEventListener(){}};
const grid={};
$('liveSpectrum').querySelector=()=>grid;
$('spectrumWindow').value='8';
$('spectrumGrouping').querySelector=()=>selection;
const selection={};
let charts=[],bars=0;
const ctx=new Proxy({fillRect(){if(c.colors.includes(this.fillStyle))bars++}},{get:(o,k)=>o[k]||(()=>{})});
const data={duration:8,frequencies:[1,5,10,20,30],channels:boot.channels.map(()=>({psd:[3,4,5,4,3],bands:[1,2,3,4,5,6],segment_seconds:2}))};
const c=vm.createContext({$,boot,state:{live_spectra:{8:data},display_trace:{times:[8]}},hiddenTraceChannels:new Set(),
 colors:['red','blue','green','yellow'],performance:{now:()=>0},canvas:id=>{charts.push(id);return {ctx,w:415,h:255}},
 niceAxisBound:v=>v,chartAxis:(el,key,lo,hi)=>[lo,hi],text(){},line(){},electrodeLabel:s=>s});
vm.runInContext(src.slice(src.indexOf('function updateSpectrumLegend('),src.indexOf('function finishStartup('))+src.slice(src.indexOf('function spectrumGroups('),src.indexOf('// Browser history')),c);
assert.match(src,/id="bandGrouping" type="checkbox"/);
assert.match(src,/id="spectrumGrouping" class="sensor-children" role="radiogroup"/);
assert.deepEqual(Array.from(c.spectrumGroups('ft'),g=>g.channels.join()),['AF7,AF8','TP9,TP10']);
assert.deepEqual(Array.from(c.spectrumGroups('lr'),g=>g.channels.join()),['AF7,TP9','AF8,TP10']);
const choices=[...src.matchAll(/name="spectrumLayout" value="(\w+)"/g)].map(m=>m[1]);
assert.deepEqual(choices,['all','lr','ft','separate']);
for(const mode of choices)for(const band of [false,true]){
 charts=[];bars=0;selection.value=mode;$('bandGrouping').checked=band;
 c.drawLiveSpectrum();
 assert.equal(charts.length,mode==='separate'?4:mode==='all'?1:2);
 assert.equal(grid.hidden,mode!=='separate');
 assert.equal(bars,band?24:0);
}
// The plotted power of a sine must match the steady-state time series filter.
vm.runInContext(fs.readFileSync('web/workspace.js','utf8'),c);
$('displayLow').value=1;$('displayHigh').value=30;
const freqs=Array.from({length:255},(_,i)=>1+i*.5);
const white={frequencies:freqs,channels:[{psd:freqs.map(()=>1)},null]};
for(const hp of [false,true])for(const lp of [false,true]){
 $('displayHighPass').checked=hp;$('displayLowPass').checked=lp;
 const filtered=c.spectrumDisplayData(white);
 assert.equal(filtered.channels[1],null);
 const {psd,bands}=filtered.channels[0];
 for(const f of [1,10,30,80]){
  vm.runInContext("displayFilterKey=null",c);
  const times=Array.from({length:2048},(_,i)=>i/256);
  const trace={times,values:times.map(t=>[Math.sin(2*Math.PI*f*t)])};
  const power=c.displayTrace(trace).values.slice(-1024).reduce((sum,[x])=>sum+x*x,0)/512;
  assert.ok(Math.abs(power-psd[2*f-2])<1e-7,[hp,lp,f,power,psd[2*f-2]].join());
 }
 if(hp||lp)assert.equal(bands[2],psd.slice(14,24).reduce((a,b)=>a+b)*.5);
}
assert.ok(white.channels[0].psd.every(p=>p===1));
