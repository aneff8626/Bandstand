const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('web/journey.js','utf8');
const c={state:{display_trace:{times:[100]},artifact_regions:[{channels:['TP10'],onset:94,offset:95}]},
 boot:{channels:['TP9','AF7','AF8','TP10']},hiddenTraceChannels:new Set()};
vm.createContext(c);
const app=fs.readFileSync('web/app.js','utf8');
vm.runInContext(app.slice(app.indexOf('function blinkRegion('),app.indexOf('function drawArtifactLabels(')),c);
for(const [start,end] of [['function opticalLayout','let opticsBusy'],['function spectrumCauses','function drawLiveSpectrum']]){
 vm.runInContext(src.slice(src.indexOf(start),src.indexOf(end)),c);
}
for(const n of [4,8,16]){
 const layout=c.opticalLayout(n);
 assert.equal(layout.length,n/2);
 assert.deepEqual(Array.from(layout.flatMap(x=>[x.index,x.index+1])).sort((a,b)=>a-b),Array.from({length:n},(_,i)=>i+1));
}
assert.equal(c.opticalLayout(16).map(r=>r.index+r.site+r.light).join(' '),'1IRed 5IAmb 9I730 13I850 3ORed 7OAmb 11O730 15O850');
const data={channels:[null,{segment_seconds:.5,gap:true},{segment_seconds:2},{segment_seconds:2}]};
const result=c.liveSpectrumQuality(data,8);
assert.match(result.warning,/0.5 s/);
assert.equal(result.channels[1].artifact,true);
assert.equal(result.channels[3].artifact,true);
assert.equal(result.channels[2].artifact,false);
assert.equal(c.spectrumOpacity(result.channels[1]),.30);
assert.equal(c.spectrumOpacity(result.channels[3],.8),.30);
assert.equal(c.spectrumOpacity(result.channels[2]),1);
assert.equal(c.spectrumOpacity(result.channels[2],.75),.75);
assert.equal(data.channels[1].artifact,undefined);
assert.equal(c.liveSpectrumQuality(data,2).channels[3].artifact,false);
const startup=c.liveSpectrumQuality({channels:[{segment_seconds:.5,gap:false}]},2);
assert.equal(startup.artifact,false);
assert.match(startup.warning,/lower resolution/);
vm.runInContext(src.slice(src.indexOf('function opticalWaitMessage'),src.indexOf('function refreshOptics')),c);
c.state.athena={eeg_samples:200};
assert.match(c.opticalWaitMessage(),/Waiting/);
c.state.athena.eeg_samples=2000;
assert.match(c.opticalWaitMessage(),/no optical samples/);
c.state.stale=true;
assert.match(c.opticalWaitMessage(),/reconnect/);
c.state.stale=false;
c.state.artifact_regions=[{channels:['AF8'],onset:99.5,offset:100,mains_only:true}];
c.state.quality=[{channel:'AF8',state:'review'}];
c.state.contact=[{channel:'AF8',level:'yellow'}];
assert.equal(c.liveSpectrumQuality(data,8,true).channels[2].artifact,false);
assert.equal(c.liveSpectrumQuality(data,8,false).channels[2].artifact,true);
c.state.contact[0].level='red';
assert.equal(c.liveSpectrumQuality(data,8,true).channels[2].artifact,true);
c.state.contact[0].level='yellow';
c.state.artifact_regions.push({channels:['AF8'],onset:97,offset:97.5,kind:'ocular'});
assert.equal(c.liveSpectrumQuality(data,8,true).channels[2].artifact,true);

// Keep every label available, including when a trace is hidden or has no signal.
vm.runInContext(src.slice(src.indexOf('function syncVoltageLabels'),src.indexOf('function liveSpectrumQuality')),c);
let refreshes=0,draws=0;
const children=c.boot.channels.map(channel=>({dataset:{channel},firstElementChild:{textContent:''},style:{setProperty(k,v,priority){assert.equal(priority,'important');this[k]=v}},getAttribute(k){return this[k]},setAttribute(k,v){this[k]=v}}));
const buttons=children.map(({dataset})=>({dataset,setAttribute(k,v){this[k]=v}}));
assert.doesNotMatch(src,/voltageRestores/);
Object.assign(c,{colors:['purple','orange','blue','green'],electrodeLabel:ch=>ch,$:id=>({children:id==='voltageChannels'?buttons:children}),renderArtifacts:()=>refreshes++,drawLiveSpectrum:()=>{draws++;c.updateSpectrumLegend(result)}});
c.updateSpectrumLegend(result);
assert.deepEqual(children.map(b=>b.style.color),['purple','#d33441','blue','#d33441']);
c.toggleHeadsetChannel('AF7');
assert.equal(children[1]['aria-pressed'],'false');
assert.equal(children[1].title,'Show AF7');
assert.equal(buttons[1]['aria-pressed'],'false');assert.equal(buttons[1].title,'Restore AF7');
assert.equal(children[1].firstElementChild.textContent,'');
assert.equal(children[2]['aria-pressed'],'true');
assert.equal(c.hiddenTraceChannels.has('AF7'),true);
c.toggleHeadsetChannel('AF7');
assert.equal(children[1]['aria-pressed'],'true');
assert.equal(children[1].style.color,'#d33441');
assert.equal(c.hiddenTraceChannels.size,0);
assert.equal(buttons[1]['aria-pressed'],'true');assert.equal(buttons[1].title,'Dim AF7');
assert.equal(refreshes,2);assert.equal(draws,2);
assert.doesNotMatch(src,/shadeSpectrum\(/);

assert.equal(children[1].firstElementChild.textContent,'Data missing');
c.state.contact=[];c.state.quality=[];
c.state.artifact_regions=[
 {channels:['AF7'],kind:'ocular',label:'probable blink',onset:97,offset:97.5},
 {channels:['AF7'],kind:'noise',label:'Muscle tension',onset:94,offset:94.5},
 {channels:['TP9'],kind:'noise',label:'flat signal',onset:96,offset:96.3},
 {channels:['TP10'],kind:'noise',label:'Muscle tension',onset:88,offset:88.2}];
const annotated=c.liveSpectrumQuality({channels:Array(4).fill({segment_seconds:2})},8);
assert.deepEqual(Array.from(annotated.channels[1].causes),['👁 Blink','💢 Muscle']);
assert.deepEqual(Array.from(annotated.channels[0].causes),['● Electrode contact']);
assert.equal(annotated.channels[3].artifact,false);
c.updateSpectrumLegend(annotated);
assert.equal(children[1].firstElementChild.textContent,'👁 Blink');
assert.match(children[1].title,/Muscle/);
// Keep clean estimates in the normal electrode color, even with a blink
// still on the contact card. Show a warning until a masked estimate arrives.
c.state.artifact_regions=[{channels:['AF7'],kind:'ocular',label:'probable blink',onset:99.3,offset:99.7}];
c.state.contact=[{channel:'AF7',level:'red',state:'Probable blink'}];
c.state.quality=[{channel:'AF7',state:'review'}];
const fresh=entry=>c.liveSpectrumQuality({duration:8,channels:[null,{segment_seconds:2,...entry}]},8).channels[1];
assert.equal(fresh({}).artifact,true);
const clean=fresh({mask_end:99.7,excluded_seconds:.4});
assert.equal(clean.artifact,false);
assert.deepEqual(Array.from(clean.causes),['👁 Blink excluded']);
assert.equal(fresh({mask_end:99.7,excluded_seconds:.4,preview_only:true}).artifact,true);
assert.equal(fresh({mask_end:99.7,excluded_seconds:6}).artifact,true);
assert.equal(fresh({mask_end:99.7,excluded_seconds:.4,gap:true}).artifact,true);
c.state.contact[0].state='Electrode contact';
assert.equal(fresh({mask_end:99.7,excluded_seconds:.4}).artifact,true);

// Polls arrive more often than Welch frames. A moving event can start and
// extend without turning the still-clean spectrum red between updates.
c.state.spectrum_quality={end:99.75,contact:[],quality:[],artifact_regions:[]};
const move={channels:['AF7'],kind:'noise',label:'Head movement',onset:99.8,offset:100};
c.state.artifact_regions=[move];
c.state.contact=[{channel:'AF7',level:'red',state:'?',clip_masked:true}];
assert.equal(fresh({excluded_seconds:0}).artifact,false);
for(const end of [100,100.25,100.5]){
 c.state.spectrum_quality={end,contact:c.state.contact,quality:c.state.quality,artifact_regions:[{...move,offset:end}]};
 const frame={mask_end:end,excluded_seconds:end-99.8};
 for(const delay of [0,.04,.08,.12,.16,.2]){
  move.offset=end+delay;c.state.display_trace.times=[move.offset];
  const trace=fresh(frame);
  assert.equal(c.spectrumInk(trace,1),'orange');
  assert.equal(c.spectrumOpacity(trace),1);
  assert.deepEqual([...trace.causes],['💢 Head movement excluded']);
 }
 assert.equal(fresh({...frame,preview_only:true}).artifact,true);
 assert.equal(fresh({...frame,gap:true}).artifact,true);
}
c.state.spectrum_quality.contact=[{channel:'AF7',level:'red',state:'?',clip_masked:false}];
assert.equal(fresh({mask_end:100.5,excluded_seconds:.7}).artifact,true);
delete c.state.spectrum_quality;

// No impedance cards in this fixture. Exercise the exact voltage controls
// and their shared state with the spectrum instead of calling the toggle directly.
const temp={},makeControl=(tag,text)=>({tag,text,children:[],dataset:{},setAttribute(k,v){this[k]=v},append(...nodes){this.children.push(...nodes)}});
temp.trace={hidden:false,before(plot){temp.plot=plot}};
let traces=0;
Object.assign(c,{personalElement:makeControl,personalButton:(name,fn)=>({...makeControl('button',name),click:fn}),
 $:id=>id==='voltageChannels'?temp.plot.children[2]:id==='spectrumLegend'?{children}:temp[id],
 drawTrace:()=>traces++});
vm.runInContext(app.split('\n').find(l=>l.startsWith('function electrodeLabel(')),c);
vm.runInContext('{'+src.slice(src.indexOf(" const plot=personalElement('div',undefined,'voltage-plot')"),src.indexOf('// Additional view, independent')),c);
const controls=temp.plot.children[2].children;
assert.equal(controls.length,4);
for(const [i,button] of controls.entries()){
 const ch=c.boot.channels[i];
 assert.equal(button.children[0].text,c.electrodeLabel(ch));
 button.click();assert.equal(button['aria-pressed'],'false');assert.equal(children[i]['aria-pressed'],'false');
 assert.deepEqual(Array.from(c.hiddenTraceChannels),[ch]);
 button.click();assert.equal(button['aria-pressed'],'true');assert.equal(children[i]['aria-pressed'],'true');
 assert.equal(c.hiddenTraceChannels.size,0);
}
assert.equal(traces,8);
assert.match(fs.readFileSync('web/style.css','utf8'),/#voltageChannels button\[aria-pressed=false\]\{\s*width:100%;height:100%/);
