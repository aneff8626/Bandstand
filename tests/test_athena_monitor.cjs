const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('web/journey.js','utf8');
const elements={},$=id=>elements[id]??={dataset:{},setAttribute(k,v){this[k]=v},classList:{toggle(){}},getClientRects(){return [1]},querySelector(){return null}};
const state={source:'live',status:{athena:true},athena:{channels:16,optical_live:false}};
const ctx=new Proxy({},{get:(_,name)=>name==='createLinearGradient'?()=>({addColorStop(){}}):()=>{}});
const c=vm.createContext({state,$,canvas:id=>({ctx,w:400,h:Number($(id).dataset.logicalHeight)||108}),chartAxis:(el,l,lo,hi)=>[lo,hi],line(){},text(){},cancelAnimationFrame(){},Path2D:class {moveTo(){}lineTo(){}bezierCurveTo(){}addPath(){}}});
const run=code=>vm.runInContext(code,c);
run(src.slice(src.indexOf('function opticalLayout'),src.indexOf('function drawMotionTraces')));
const active={dataset:{view:'voltage'}},time={};
$('headsetViews').querySelector=sel=>sel.includes('pressed')?active:sel.includes('voltage')?time:null;
$('showEEG').checked=true;
c.refreshOptics();
assert.equal($('spectrumAdvanced').hidden,true);
assert.equal($('trace').hidden,false);
assert.equal($('spectrumSettings').hidden,true);
assert.ok(src.indexOf('id="spectrumSettings"')<src.indexOf('id="showEEG"'));
assert.match(src,/headsetTextHelp\('Spectrum settings'/);
assert.match(src,/<option value="8" selected>8 seconds/);
assert.equal(c.spectrumSeconds(),8);
$('showOptics').checked=true;
$('showEEG').checked=false;
$('showPhysiology').checked=$('showHeart').checked=true;
assert.match(src,/disabled-sensor"[^>]*><input id="showRespiration"/);
assert.match(src,/disabled-sensor"><input disabled aria-label="SpO₂ unavailable"/);
assert.match(src,/showRespiration" type="checkbox" disabled/);
assert.doesNotMatch(src,/id="nirsChoices"|id="breathTrace"/);
c.selectNirs('tissue');
assert.equal(time.textContent,'Time series');
c.selectNirs('activation');
assert.equal($('nirsStep-activation')['aria-pressed'],'true');
assert.equal($('opticsLabel').textContent,'fNIRS');
c.selectNirs('density');
$('showPhysiology').checked=false;
c.refreshOptics();
assert.equal($('physiologyPanel').hidden,true);
assert.equal($('showHeart').checked,true);
$('showPhysiology').checked=true;
active.dataset.view='spectral';
c.refreshOptics();
assert.equal(time.textContent,'Time series');
assert.equal($('spectrumAdvanced').hidden,true);
assert.doesNotMatch(src,/id="opticalRange/);
assert.equal($('spectrumSettings').hidden,false);
for(const id of ['eegFilterSection','liveSpectrum','trace'])assert.equal($(id).hidden,true,id);
assert.equal($('opticsPanel').hidden,false);
for(const id of ['heartMetric','physiologyPanel','physiologySetting','rawSensors','rawSensorSetting'])assert.equal($(id).hidden,true,id);
$('showOptics').checked=false;
$('showRawSensors').checked=true;
c.refreshOptics();
assert.equal($('headsetViews').hidden,false);
assert.equal($('rawSensors').hidden,true);
active.dataset.view='voltage';
c.refreshOptics();
assert.equal($('physiologyPanel').hidden,false);
assert.equal($('rawSensors').hidden,false);
$('showRawSensors').checked=false;
$('showOptics').checked=true;
active.dataset.view='spectral';
$('showEEG').checked=true;
c.refreshOptics();
assert.equal($('liveSpectrum').hidden,false);
assert.equal($('spectrumAdvanced').hidden,false);
assert.equal(time.textContent,'Time series');
state.status.athena=false;
c.refreshOptics();
assert.equal($('opticsSetting').hidden,true);
assert.equal($('physiologyPanel').hidden,true);
const samples=Array.from({length:640},(_,i)=>[i/64,...Array(16).fill(1000+(i%10))]);
samples[30][1]=0;
c.samples=samples;
run('opticalRows=samples;opticalWidth=16;appendPulse(samples)');
assert.equal(run('pulseSamples.length'),640);
assert.equal(run('pulseSamples[30].bad'),true);
assert.equal(run('pulseSamples[31].split'),true);
assert.ok(c.opticalPath(samples,1).flags.length);
assert.equal(c.opticalPath(samples,3).flags.length,0);

const makeNode=()=>({append(){},addEventListener(){},setAttribute(k,v){this[k]=v}});
Object.assign(c,{headsetHelp:makeNode,personalElement:makeNode,personalButton:(text,fn)=>({...makeNode(),onclick:fn}),
 document:{createTextNode:v=>v},window:makeNode()});
$('nirsSteps').append=button=>{if(button.id)elements[button.id]=button};
$('showMotion').addEventListener=()=>{};
c.initOptics(makeNode());
assert.equal($('showEEG').checked,true);
for(const id of ['showOptics','showPhysiology','showMotion','showRawSensors'])assert.equal($(id).checked,false);
assert.match(src,/headsetTextHelp\('Frequency filters'/);
assert.match(src,/id="showEEG"[^]*id="eegFilterSection"[^]*id="showContactCards"[^]*id="frequencyFiltersHeading"[^]*id="showOptics"/);
$('showContactCards').checked=true;
c.refreshOptics();
assert.equal($('contactReadout').hidden,false);
$('showEEG').checked=false;
$('showEEG').onchange();
assert.equal($('contactReadout').hidden,true);
assert.equal($('eegFilterSection').hidden,true);
$('showEEG').checked=true;
$('showContactCards').checked=false;
$('showContactCards').onchange();
assert.equal($('contactReadout').hidden,true);
assert.equal($('eegFilterSection').hidden,false);
state.status.athena=true;
active.dataset.view='voltage';
$('showOptics').checked=true;
$('showOptics').onchange();
for(const key of ['density','tissue','cortical','activation']){
 const btn=$('nirsStep-'+key);
 assert.notEqual(btn.hidden,true);
 btn.onclick();assert.equal(btn['aria-pressed'],'true');
 assert.doesNotMatch($('opticsLabel').textContent,/experimental|hemoglobin|activation/i);
}
$('showEEG').checked=false;
c.refreshOptics();
assert.equal($('headsetViews').hidden,false);
active.dataset.view='spectral';
c.refreshOptics();
assert.equal($('nirsStep-activation').hidden,true);
assert.equal($('nirsStep-cortical')['aria-pressed'],'true');
$('nirsStep-activation').onclick();
assert.equal(run('nirsStage'),'cortical');
active.dataset.view='voltage';
$('showEEG').checked=true;
c.refreshOptics();
assert.equal(run('nirsStage'),'activation');
$('showOptics').checked=false;
$('showOptics').onchange();
assert.equal($('opticsPanel').hidden,true);
$('showOptics').checked=true;
$('showOptics').onchange();
assert.equal($('nirsStep-activation')['aria-pressed'],'true');
$('showPhysiology').checked=false;
$('showPhysiology').onchange();
assert.equal($('physChoices').hidden,true);
$('showPhysiology').checked=true;
$('showPhysiology').onchange();
assert.equal($('heartMetric').hidden,false);
for(const status of ['Collecting 12 s of continuous PPG…','Motion detected · hold still','No consistent pulse · check fit and hold still']){
 c.showPulse({status,bad:true});assert.equal($('pulseRate').textContent,status);
}
c.showPulse({});assert.match($('pulseRate').textContent,/Waiting/);
c.showPulse({pulse:71});
assert.equal($('pulseRate').textContent,'71 beats/min');
c.recordPulseQuality({time:8,bad:true});
c.recordPulseQuality({time:9,bad:false});
assert.equal(run('JSON.stringify(pulseFailures)'),'[[7.5,8.1]]');
const id=x=>x;
const curve=c.opticalCurve([[0,true,2],[.25,true,4],[.5,true,3],[.75,true,null],[1,true,2],[2,true,1]],2,id,id);
assert.equal(curve.filter(p=>!Number.isFinite(p[1])).length,2);
assert.equal(curve.filter(p=>p[0]>.5&&p[0]<1).length,0);
assert.equal(curve.filter(p=>p[0]>1&&p[0]<2).length,0);
assert.ok(curve.length>15&&curve.filter(p=>Number.isFinite(p[1])).every(p=>p[1]>=1&&p[1]<=4));
// Start a fresh optical stream after switching views at startup.
run('opticalRows=samples;opticalWidth=16;appendPulse(samples)');
const before=run('JSON.stringify(pulseSamples)');
run('pulseData={channel:2};appendPulse([[10,...Array(16).fill(1050)]],9.99)');
assert.equal(run('JSON.stringify(pulseSamples.slice(0,-1))'),before);
assert.ok(run('pulseSamples.at(-1).split'));
assert.equal(run('shownOptics().map(r=>r.light).sort().join(",")'),'730,850');
Object.assign(c,{boot:{channels:['TP9','AF7','AF8','TP10']},performance:{now:()=>500}});
state.display_trace={times:[2],values:[[1,2,3,4]]};
state.motion_trace={gyro:[[2,[1,2,3]]],acc:[[2,[0,1,0]]]};
$('showRawSensors').checked=true;
$('showRawSensors').onchange();
c.drawRawSensors();
for(const id of ['rawEEG','rawMotion','rawLeft','rawRight'])assert.ok(Number($(id).dataset.logicalHeight)>0,id);
assert.match($('rawOpticsKey').textContent,/ambient/);
assert.equal(c.opticalWarning({sides:[{samples:[[0,true,1]]}]}),'');
assert.equal(c.opticalWarning({sides:[{samples:[[0,false,1]]}]}),'Red · unusable signal');
assert.match(c.opticalWarning({sides:[{samples:[[0,true,null]]}]}),/unusable/);
assert.match(c.opticalWarning({sides:[{poor:true}]}),/unusable/);
class Path {
 constructor(){this.commands=[]}
 moveTo(...args){this.commands.push(['move',...args])}
 bezierCurveTo(...args){this.commands.push(['curve',...args])}
}
c.Path2D=Path;
const readings=[[10,0],[10.01,2],[10.02,1],[10.03,4],[10.04,null],[10.05,9],[10.10,10],[10.11,12]];
const drawing=c.sensorPath(readings,10,.016).commands;
assert.deepEqual(drawing.map(r=>r[0]),['move','curve','curve','curve','move','move','curve']);
assert.deepEqual(drawing.map(r=>r.at(-1)),[0,2,1,4,9,10,12]);
for(const [i,row] of drawing.entries()){
 if(row[0]==='move')continue;
 const ends=[drawing[i-1].at(-1),row.at(-1)];
 for(const y of [row[2],row[4]])assert(y>=Math.min(...ends)&&y<=Math.max(...ends));
}
const labels=[],fills=[];
c.text=(_ctx,t,x)=>labels.push([t,x]);
const fades=[];
const gradientContext={save(){},restore(){},createLinearGradient(...coords){
 const stops=[];fades.push({coords,stops});return {stops,addColorStop(pos,ink){stops.push([pos,ink])}};
},fillRect(...args){fills.push(args)},set globalCompositeOperation(op){assert.notEqual(op,'destination-out')}};
const boundary=c.activationDelay(gradientContext,40,320,30,150,170);
assert.equal(boundary,200);
assert.deepEqual(fills,[[40,29.5,280,121]]); // Match the outside of both 1px grid strokes.
assert.deepEqual(fades[0].coords,[40,0,320,0]);
assert.deepEqual(fades[0].stops,[[150/280,'rgba(107,78,181,0)'],[170/280,'rgba(107,78,181,.10)']]);
assert.deepEqual(labels,[['−6 s',200],['0 s',320]]);
c.activationDelay(gradientContext,40,320,30,150,170,[[80,120],[165,215]]);
assert.deepEqual(fades[1].stops.slice(-2),[[150/280,'rgba(205,44,65,.14)'],[170/280,'rgba(107,78,181,.10)']]);
assert.equal(fills.length,2);
assert.doesNotMatch(src.slice(src.indexOf('function rawChart'),src.indexOf('function drawRawSensors')),/toFixed|text\(ctx,value/);
// Both optical panes zoom on their common frequency axis without requesting
// analysis from the desktop service. Time mode ignores the same gesture.
active.dataset.view='spectral';c.refreshOptics();
$('nirsStep-tissue').onclick();
const range=()=>String(run('opticalRangeHz'));
const listeners={},pane=$('opticsLeft');
Object.assign(pane,{clientWidth:400,style:{},getBoundingClientRect:()=>({left:0,top:0,width:400,height:172}),
 setPointerCapture(){},addEventListener(key,fn){listeners[key]=fn}});
c.bindOpticalFrequency(pane);
const marks=[];
c.line=(_ctx,pts,color)=>{if(color==='#821537')marks.push(pts.length)};
run('opticalPSDMode=true;monitorData={sides:Array(2).fill({power:{hz:0.25,values:Array(3).fill(Array(129).fill(1))}})};drawHemoglobin()');
assert.deepEqual(marks,[13,13]);
const point=(clientX,clientY=165)=>({pointerId:1,clientX,clientY,button:0,preventDefault(){}});
listeners.pointerdown(point(350,80));listeners.pointermove(point(250));assert.equal(range(),'3');
listeners.pointermove(point(350));assert.equal(pane.style.cursor,'var(--axis-x-grab)');
listeners.pointerdown(point(350));assert.equal(pane.style.cursor,'var(--axis-x-grabbing)');
listeners.pointermove(point(250));assert.equal(range(),'7.5');
assert.deepEqual(marks.slice(-2),[31,31]);
listeners.pointermove(point(0));assert.equal(range(),'32');
assert.deepEqual(marks.slice(-2),[129,129]);
listeners.pointermove(point(800));assert.equal(range(),'0.25');
listeners.pointerup(point(800));listeners.dblclick(point(300));
assert.equal(range(),'3');
run('nirsStage="density";opticalPSD={power:Array(16).fill(Array(129).fill(1)),hz:.25,count:Array(16).fill(1),segments:1,end:1};drawOpticalSpectrum()');
listeners.pointerdown(point(240));listeners.pointermove(point(90));listeners.pointerup(point(90));assert.ok(Number(range())>10);
run('opticalPSDMode=false');listeners.dblclick(point(170));assert.ok(Number(range())>10);
// A full eight measured seconds on each hemoglobin signal. Activation
// additionally reserves a six-second tinted interval at the right.
labels.length=0;
run('opticalEnd=20;nirsStage="tissue";monitorData={sides:Array(2).fill({samples:[[15,true,1,2,3],[15.25,true,1,2,3]]})};drawHemoglobin()');
assert.deepEqual(labels.filter(([s])=>/^−.* s$|^Now$/.test(s)).slice(0,5).map(a=>a[0]),['−8 s','−6 s','−4 s','−2 s','Now']);
labels.length=0;
c.activationDelay=()=>{};
run('nirsStage="activation";monitorData={sides:Array(2).fill({samples:[[12,true,1],[12.25,true,1]]})};drawHemoglobin()');
assert.deepEqual(labels.filter(([s])=>/^−.* s$/.test(s)).slice(0,4).map(a=>a[0]),['−14 s','−12 s','−10 s','−8 s']);

assert.equal(c.opticalWarning({end:20,sides:[{samples:[[2,false,null],[12,true,1]]}]}),'');
assert.match(c.opticalWarning({end:20,sides:[{samples:[[6,false,1],[12,true,1]]}]}),/unusable/);

state.source='simulation';state.status={state:'simulation'};state.athena=null;
$('showOptics').checked=false;$('showRawSensors').checked=false;
c.refreshOptics();
assert.equal($('opticsSetting').hidden,false);
assert.equal($('physiologySetting').hidden,true);
assert.match($('opticsLabel').textContent,/Synthetic fNIRS/);
assert.equal(run('opticalRows.length'),0);

// Soften only the recorded tail. Never extend a path past a real sample.
const pens=[];
c.line=(_,path,gradient,width)=>pens.push({path,gradient,width});
const pts=[[175,40],[184,60],[190,80],[196,85],[200,86],[204,86]];
c.activationTrace(gradientContext,pts,200,20,1);
assert.equal(pens.length,5);
assert.equal(pens.at(-1).path,pts);
assert(pens.every(p=>p.path.at(-1)[0]===204));
assert.deepEqual(fades.at(-1).coords,[190,0,205,0]);
assert.match(fades.at(-1).stops[1][1],/0.28/);
assert.match(fades.at(-1).stops.at(-1)[1],/,0\)$/);
// Exercise the complete time-series path at the transition, including a
// sample beyond the nominal boundary that is already in the display buffer.
const transition=[];
$("opticsPanel").hidden=false;
c.line=(_,points,pen,width)=>{if(pen?.addColorStop)transition.push({points,pen,width})};
c.canvas=()=>({ctx:new Proxy(gradientContext,{get:(obj,key)=>obj[key]||(()=>{})}),w:625,h:172});
run(`opticalEnd=20.35;nirsStage="activation";opticalPSDMode=false;
monitorData={sides:Array(2).fill({samples:[[13.25,true,.4],[13.5,true,.5],[13.75,true,.6],[14,true,.65],[14.25,true,.7]]})};drawHemoglobin()`);
assert.equal(transition.length,10);
for(const trace of [transition[4],transition[9]]){
 // Plot spans x=44…604, at 40 pixels per second. Boundary is at x=364.
 assert(trace.points.some(([x])=>x===364));
 assert.equal(trace.points.at(-1)[0],374);
 assert.equal(trace.pen.stops[0][1],'rgba(113,69,180,1)');
 assert.equal(trace.pen.stops[1][1],'rgba(113,69,180,0.28)');
 assert.equal(trace.pen.stops[2][1],'rgba(113,69,180,0)');
}
assert.equal(c.opticalWarning({sides:[{corrected:[13.5],samples:[[13.5,true,1]]}]}),'Amber · corrected');
assert.equal(c.opticalWarning({sides:[{corrected:[1],samples:[[13.5,true,1]]}]}),'');
assert.match(src,/20 usable seconds, pausing/);
