const fs=require('fs'),vm=require('vm'),assert=require('assert');
const s=fs.readFileSync('web/journey.js','utf8');let draws=0;
const c={performance:{now:()=>0},$:()=>({getAttribute:()=> 'false'}),boot:{channels:['TP9']},hiddenTraceChannels:new Set(),drawLiveSpectrum:()=>{draws++}};
vm.createContext(c);vm.runInContext(s.slice(s.indexOf('const fixedSpectrumAxes='),s.indexOf('// Browser history')),c);
const listeners={},el={style:{},getBoundingClientRect:()=>({left:10,top:20}),addEventListener:(k,f)=>listeners[k]=f,setPointerCapture:()=>{},hasPointerCapture:()=>true,releasePointerCapture:()=>{}};
c.bindLiveSpectrumScale(el,{l:48,r:500,t:38,b:264,max:100});
const e=(x,y)=>({clientX:x+10,clientY:y+20,button:0,pointerId:1,preventDefault:()=>{}});
for(const [point,hover,active] of [[e(20,150),'grab','grabbing'],[e(400,280),'var(--axis-x-grab)','var(--axis-x-grabbing)']]){
 listeners.pointermove(point);assert.equal(el.style.cursor,hover);
 listeners.pointerdown(point);assert.equal(el.style.cursor,active);
 listeners.pointerup(point);assert.equal(el.style.cursor,hover);
 listeners.pointermove(e(200,150));assert.equal(el.style.cursor,'');
}
listeners.pointerdown(e(400,280));listeners.pointermove(e(180,280));listeners.pointerup(e(180,280));
assert.equal(vm.runInContext('liveSpectrumScale.high',c),128);assert(c.frequencyVisible(90));assert.equal(c.frequencyX(128,0,1270),1270);
listeners.pointerdown(e(20,150));listeners.pointermove(e(20,50));listeners.pointerup(e(20,50));
const power=c.psdMaximum({frequencies:[10],channels:[{psd:[99999]}]});assert(Math.abs(power-100/Math.E)<1e-9);
assert.equal(c.psdMaximum({frequencies:[10],channels:[{psd:[1]}]}),power);
listeners.dblclick(e(400,280));assert.equal(vm.runInContext('liveSpectrumScale.high',c),40);assert(!c.frequencyVisible(90));
listeners.dblclick(e(20,150));assert.equal(vm.runInContext('liveSpectrumScale.power',c),null);
vm.runInContext('liveSpectrumScale.high=100;hiddenSpectrumBands.add(5)',c);assert(!c.frequencyVisible(90));assert.equal(c.frequencyX(30,0,290),290);
assert.equal(c.spectrumDraggedScale(40,1e6,'x'),8);assert.equal(c.spectrumDraggedScale(40,-1e6,'x'),128);
el._spectrumGeometry=null;listeners.pointerdown(e(20,150));listeners.pointermove(e(20,50));assert.equal(vm.runInContext('liveSpectrumScale.power',c),null);
assert(draws>=4);console.log('Pointer drags, fixed manual scale, reset, hidden bands, bounds and grouped-view disable passed');

const sample={channels:[{psd:[1]}],raw_channels:[{psd:[8]}]};assert.equal(c.spectrumDisplayData(sample).channels[0].psd[0],1);assert.equal(c.spectrumDisplayData(sample,false).channels[0].psd[0],8);assert.equal(sample.channels[0].psd[0],1);assert.equal(c.frequencyVisible(129),false);console.log('Raw/notched display selection does not mutate analysis data');
