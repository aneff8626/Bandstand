const fs=require('fs'),vm=require('vm'),assert=require('assert');
const source=fs.readFileSync(require('path').join(__dirname,'../web/app.js'),'utf8');
const code=source.slice(source.indexOf('function overflowRuns('),source.indexOf("function drawTrace("));
const box={};vm.createContext(box);vm.runInContext(code,box);
const runs=box.overflowRuns([[0,5],[1,-3],[2,-6],[3,6]],0,10);
assert.equal(runs.length,1);assert.deepEqual(JSON.parse(JSON.stringify(runs[0].points)),[[0,5],[1,0],[3,0],[3,6]]);
assert.equal(box.overflowRuns([[0,5],[1,NaN],[2,6]],0,10).length,0);
assert.equal(box.overflowRuns([[0,11],[1,15]],0,10)[0].points[0][1],10);
console.log('3 overflow connector checks passed');
const layoutCode=source.slice(source.indexOf('function layoutAnnotationLabels('),source.indexOf('function drawArtifactLabels('));
vm.runInContext(layoutCode,box);
const items=[{text:'Blink*',x:170},{text:'Jaw clench*',x:175},{text:'Noise',x:460}];
const layout=box.layoutAnnotationLabels(items,42,500,t=>t.length*6);
assert.equal(layout.placed.length,3);
assert.equal(layout.overflow,false);
for(let i=0;i<layout.placed.length;i++){
 const p=layout.placed[i];assert.ok(p.x>=42&&p.x+p.width<=500);
 assert.equal(p.lane,undefined);
 if(i)assert.ok(layout.placed[i-1].x+layout.placed[i-1].width+8<=p.x);
}
assert.ok(layout.placed[1].x>175);
const edge=box.layoutAnnotationLabels([{text:'First',x:470},{text:'Second',x:480}],42,500,t=>t.length*6);
assert.ok(edge.placed[0].x<470);
assert.equal(box.layoutAnnotationLabels([{text:'Long'.repeat(50),x:42}],42,500,t=>t.length*6).overflow,true);
assert.equal(box.layoutAnnotationLabels([],42,500,t=>t.length*6).placed.length,0);
console.log('Single-row annotations: left/right packing, bounds, empty and overflow checks passed');
const dense=box.layoutAnnotationLabels(Array.from({length:8},(_,i)=>({text:'👁 #'+(100+i),x:499})),42,500,t=>t.length*5);
assert.equal(dense.overflow,false);
for(let i=1;i<dense.placed.length;i++)assert.ok(dense.placed[i-1].x+dense.placed[i-1].width+8<=dense.placed[i].x);
assert.ok(!source.slice(source.indexOf('function drawArtifactRegions('),source.indexOf('function layoutAnnotationLabels(')).includes("fillText('#'"));
console.log('Dense right-edge IDs stay packed; duplicate box IDs removed');
{
 const marks=[],canvas={},channels=['TP9'];
 const ctx={save(){},restore(){},measureText(text){return {width:7*text.length}},fillRect(){},fillText(text){marks.push(text)}};
 const labels=['signal clipping','Horizontal eye movement','probable blink','60 Hz interference','probable blink'];
 const regions=labels.map((label,id)=>({label,channels,id,onset:id,offset:id+.3,kind:id%2===0&&id!==0?'ocular':'noise'}));
 const env={monitorRegions:()=>regions,boot:{channels},$:()=>canvas};
 vm.createContext(env);
 vm.runInContext(source.slice(source.indexOf('function artifactRows('),source.indexOf('function overflowRuns(')),env);
 env.drawArtifactLabels(ctx,170,250,7,[0],false,'trace');
 assert.ok(marks.includes('👁 blink ×2'));
 assert.ok(canvas.title.includes('60 Hz interference'));
}
// Playback must remain visible with both BLE timestamps ahead of the host
// and webview time jumps. A frozen snapshot must not keep replaying.
for(const [latest,clock,tick] of [[100,100,10],[103,100.3,20],[110,95,30],[111,129,40],[112,112,60]]){
 const end=box.voltagePlaybackEnd(latest,clock,tick);
 assert(end<=latest&&end>=latest-.15);
}
assert.strictEqual(box.voltagePlaybackEnd(112,115,2300),null);
assert.strictEqual(box.voltagePlaybackEnd(112,115,2400),null);
assert.ok(box.voltagePlaybackEnd(115,115,2500)>114);
