const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('web/app.js','utf8');
class Path {
 constructor(){this.lines=[]}
 moveTo(x,y){this.lines.push(['move',x,y])}
 lineTo(x,y){this.lines.push(['line',x,y])}
}
let regions=[];
const c=vm.createContext({Path2D:Path,monitorRegions:()=>regions,visibleArtifact:()=>true,boot:{channels:['TP9']},colors:['blue']});
for(const [a,b] of [['let voltageAnchor','function drawTrace('],['function joinDisplaySamples','async function readLiveState']]){
 vm.runInContext(src.slice(src.indexOf(a),src.indexOf(b)),c);
}
const samples=(a,n)=>({times:Array.from({length:n},(_,i)=>a+i/256),values:Array.from({length:n},(_,i)=>[Math.sin(i)]),notched:Array.from({length:n},(_,i)=>[Math.cos(i)])});
const data=samples(10,2176),last=data.times.at(-1),packet=samples(last+1/256,15);
packet.after=last;
const joined=c.joinDisplaySamples(data,packet);
assert.equal(joined.times.length,data.times.length);
assert.deepEqual(joined.values.slice(-15),packet.values);
assert.deepEqual(joined.notched.slice(-15),packet.notched);
assert.equal(c.joinDisplaySamples(data,{...packet,after:42}),null);
assert.equal(c.joinDisplaySamples(data,data),data);
assert.equal(c.joinDisplaySamples(data,{after:last,times:[]}),data);
let prev=0,latest=10;
for(let frame=0;frame<600;frame++){
 const tick=frame*1000/60;
 if(frame%5===0)latest=10+Math.floor(tick*.256)/256;
 const end=c.voltagePlaybackEnd(latest,10+tick/1000,tick);
 if(prev)assert(Math.abs((end-prev)*60-1)<.07);
 assert(end<=latest);
 prev=end;
}
regions=[{onset:12,offset:13,kind:'noise',channels:['TP9']}];
const paths=c.voltagePaths(data,[0],false,855,200,1.75/256,75)[0];
assert(paths.normal.lines[0][1]+15<=-800,'uncovered left edge at 150 ms buffer');
assert(paths.artifact.lines.length>250);
assert.equal(paths.normal.lines.at(-1)[1],0);
const gap={times:[0,.004,.1,.104],values:[[1],[2],[3],[4]]};
const broken=c.voltagePaths(gap,[0],false,855,200,1.75/256,75)[0].normal;
assert.deepEqual(broken.lines.map(r=>r[0]),['move','line','move','line']);
console.log('8-second scroll, replay cadence, artifact boundaries and dropped packet gaps passed.');
const large={times:[0,.004,.008,.012],values:[[0],[500],[999],[0]]};
const overflow=c.voltagePaths(large,[0],false,855,200,1.75/256,75)[0].overflow;
assert.deepEqual(overflow.lines.map(p=>p[2]),[96.5,18,18,96.5]);
const fields={traceMode:{value:'all'},trace:{getClientRects:()=>[1]},displayScale:{value:75}};
const ink=[],offsets=[];
const brush={save(){},restore(){},clip(){},setLineDash(){},beginPath(){},rect(){},translate(x){offsets.push(x)},stroke(path){ink.push(path)}};
let tick=10000,filters=0;
Object.assign(c,{state:{display_trace:data,artifact_regions:regions},hiddenTraceChannels:new Set(),$:key=>fields[key]||{},
 line(){},text(){},electrodeLabel:n=>n,canvas:()=>({ctx:brush,w:855,h:220}),drawArtifactLabels(){},drawArtifactRegions(){},
 now:()=>20,performance:{now:()=>tick},displayTrace:t=>{filters++;return t}});
vm.runInContext(src.slice(src.indexOf('function drawTrace('),src.indexOf('function axes(')),c);
c.drawTrace();tick+=16;c.drawTrace();
assert.equal(filters,1);
assert.equal(ink[0],ink[3]);assert(offsets[1]<offsets[0]);
fields.displayScale.value=50;c.drawTrace();assert.equal(filters,2);
fields.trace.hidden=true;c.drawTrace();assert.equal(ink.length,9);
// Muting must keep the waveform in its row without warning colors, fills or labels.
fields.trace.hidden=false;
c.hiddenTraceChannels.add('TP9');
const mutedStrokes=[],shading=[],labels=[];
Object.assign(brush,{stroke(){mutedStrokes.push([this.strokeStyle,this.globalAlpha])},fillRect(...args){shading.push(args)},fillText(t){labels.push(t)},measureText(t){return {width:t.length*5}}});
vm.runInContext(src.slice(src.indexOf('function artifactRows('),src.indexOf('function overflowRuns(')),c);
regions[0].label='Muscle tension';
c.drawTrace();
assert.deepEqual(mutedStrokes,Array(3).fill(['blue',.10]));
assert.equal(shading.length,0);
assert.equal(labels.length,0);
assert.equal(fields.trace.title,'');
c.hiddenTraceChannels.clear();c.drawTrace();
assert(shading.length>0);
assert(labels.includes('💢'));
assert.match(fields.trace.title,/Muscle/);
