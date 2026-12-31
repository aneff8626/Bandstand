const fs=require('fs'),vm=require('vm'),assert=require('assert');const s=fs.readFileSync('web/journey.js','utf8'),c={performance:{now:()=>0}};vm.createContext(c);vm.runInContext(s.slice(s.indexOf("const sensorAnchors="),s.indexOf("function rawChart(")),c);vm.runInContext(s.slice(s.indexOf('const motionDisplayCache='),s.indexOf('// Browser history')),c);
const input=[[0,[0,0,0]],[.1,[10,0,0]],[.2,[10,0,0]]],copy=JSON.stringify(input);const a=c.smoothMotionRows('gyro',input);assert(a[1][1][0]>0&&a[1][1][0]<10);assert(a[2][1][0]>a[1][1][0]);assert.equal(JSON.stringify(input),copy);assert.equal(JSON.stringify(c.smoothMotionRows('gyro',input)),JSON.stringify(a));assert.equal(c.smoothMotionRows('gyro',[[2,[20,0,0]]])[0][1][0],20);assert.equal(c.smoothMotionRows('gyro',[]).length,0);
assert.equal(c.smoothMotionScale('gyro',10,0),10);const peak=c.smoothMotionScale('gyro',100,500);assert(peak>10&&peak<100);assert(c.smoothMotionScale('gyro',10,1000)<peak);console.log('Motion smoothing, cache stability, gap reset, unchanged input and axis easing passed');
// A delayed packet used to bypass smoothing and draw a sharp raw spike.
c.smoothMotionRows('late',[[0,[0,0,0]],[.1,[0,0,0]],[.2,[0,0,0]]]);
const late=c.smoothMotionRows('late',[[0,[0,0,0]],[.1,[0,0,0]],[.2,[0,0,0]],[.15,[999,999,999]],[.22,[0,0,0]]]);
assert(late.every(r=>r[1].every(v=>v===0)));assert(late.every((r,i)=>!i||r[0]>late[i-1][0]));
const disorder=c.smoothMotionRows('new',[[.2,[2,0,0]],[0,[0,0,0]],[.1,[1,0,0]],[.1,[1,0,0]]]);assert.equal(disorder.length,3);assert(disorder.every((r,i)=>!i||r[0]>disorder[i-1][0]));
console.log('Late, duplicate and out-of-order motion rows cannot inject unsmoothed spikes');
for(const hz of [52,104]){
 const rows=Array.from({length:9*hz},(_,i)=>[i/hz,[0,1,2]]);
 const latest=rows.at(-1)[0],end=c.motionWindowEnd(hz,latest,0);
 const visible=c.motionWindow(c.smoothMotionRows(hz,rows),end);
 assert(visible[0][0]<=end-8&&end-visible.at(-1)[0]<.02);
 assert(Math.abs(c.motionWindowEnd(hz,latest,50)-end-.05)<1e-6);
}
let last=-Infinity;
for(let tick=0;tick<2500;tick+=16){
 const latest=23+Math.floor(tick/90)*.09;
 const end=c.motionWindowEnd('jitter',latest,tick);
 assert(end>=last && end<=latest);last=end;
}

const motionEl={id:'motionTrace',dataset:{mode:'spectral',logicalHeight:'260'},getClientRects:()=>[1],setAttribute(){},style:{}};
const lines=[];assert.doesNotMatch(s,/combineMotion|Combine directions/);
vm.runInContext(s.slice(s.indexOf('function spectrumSeconds('),s.indexOf('let opticsSource=')),c);
const vectors={seconds:8,hz:.5,power:Array.from({length:3},()=>Array(53).fill(1))};
Object.assign(c,{state:{motion_spectra:{acc:vectors,gyro:vectors}},
 $:key=>key==='motionTrace'?motionEl:null,
 canvas:()=>({ctx:new Proxy({},{get:()=>()=>{}}),w:480,h:260}),
 text(){},line(ctx,xy){if(xy.length>2)lines.push(xy.length)},
 chartAxis:(el,key,lo,hi)=>{assert(Math.abs(hi/(key.startsWith('acc')?1e6:1)-1.1)<1e-6);return [lo,hi]}});
vm.runInContext(s.slice(s.indexOf('function opticalTicks('),s.indexOf('function bindOpticalFrequency(')),c);
vm.runInContext(s.slice(s.indexOf('let motionRangeHz='),s.indexOf('function initLiveSpectrum(')),c);
c.drawMotionTraces();assert.deepEqual(lines,Array(6).fill(53));assert.equal(motionEl._frequencyAxes.length,2);
c.setMotionRange(8);assert.deepEqual(lines.slice(-6),Array(6).fill(17));
c.state.stale=true;c.drawMotionTraces();assert.equal(lines.length,12);

c.state.stale=false;
const other=c.$;
c.$=key=>key==='spectrumWindow'?{value:'30'}:other(key);
c.drawMotionTraces();assert.equal(lines.length,12);
vectors.seconds=30;c.drawMotionTraces();assert.equal(lines.length,18);
assert.match(motionEl.title,/30 s/);

motionEl.dataset.mode='voltage';motionEl.getAttribute=()=>null;
const strokes=[];
Object.assign(c,{sensorPath:pts=>pts,strokeSensor:(_,path)=>strokes.push(path[0][1]),
 chartAxis:(el,key,lo,hi)=>[lo,hi]});
const raw={gyro:[[1,[1,-2,-3]]],acc:[[1,[0,.6,.8]]]};
c.state.motion_trace=raw;c.state.status={athena:true};
const snapshot=JSON.stringify(raw);
c.drawMotionTraces();
assert.deepEqual(strokes.splice(0),[-1,2,3,0,.6,.8]);
assert.match(motionEl.title,/Y · Nod, Z · Turn/);
c.state.status={model:'Muse 2'};c.drawMotionTraces();
assert.deepEqual(strokes.splice(0),[1,-2,-3,0,.6,.8]);
assert.equal(JSON.stringify(raw),snapshot);
