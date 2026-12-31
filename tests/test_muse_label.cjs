const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const read = file => fs.readFileSync(require('node:path').join(__dirname,'../web',file),'utf8');
const app = read('app.js'), journey = read('journey.js');
const context = {performance:{now:()=>0}};
vm.runInNewContext(app.slice(app.indexOf('function renderMuseButton('),app.indexOf('function render(){')), context);
let label, writes=0;
const button = {
 get textContent(){return label}, set textContent(value){writes++;label=value},
 classList:{toggle(){}}, setAttribute(key,val){this[key]=val}
};
function render(model, state='streaming', source='live', windows=false){
 context.renderMuseButton(button,{source,stale:state!=='streaming',status:{model,state}},windows);
}
for(let i=0;i<20;i++)render('Muse 2');
assert.equal(label,'● Muse 2 · Streaming');
assert.equal(writes,1);
assert.equal(button.disabled,false);
assert.doesNotMatch(journey.slice(journey.indexOf('function journeyTick('),journey.indexOf('async function journeyCapture(')),/['"]connectMuse['"]/);
render('Muse 2','scanning');
assert.equal(label,'Click to connect headset');
const phase=(state,now)=>context.renderMuseButton(button,{source:'live',stale:true,status:{state}},false,now);
const idleWrites=writes;
for(let t=0;t<2000;t+=500){
 phase('connecting',t);phase('connected',t+200);phase('scanning',t+400);
 assert.equal(button['aria-busy'],'false');
}
assert.equal(writes,idleWrites);
button.requested=true;
render('Muse 2','scanning');
assert.equal(label,'Searching for headset…');
assert.equal(button['aria-busy'],'true');
const busyWrites=writes;
phase('connecting',10);phase('scanning',240);
assert.equal(writes,busyWrites);
phase('connecting',300);phase('subscribing',900);
assert.equal(label,'Connecting to headset…');
render('Muse S Athena');
assert.equal(label,'● Muse S Athena · Streaming');
assert.equal(button['aria-busy'],'false');
render(undefined);
assert.equal(label,'● Streaming');
render('Muse S Athena','streaming','simulation');
assert.equal(label,'Synthetic EEG');
render(undefined,'streaming','simulation',true);
assert.equal(label,'Synthetic EEG');
assert.equal(button.disabled,false);
render('Muse S Athena','disconnected');
assert.equal(label,'Click to connect headset');
assert.equal(button.title,'');

const nodes={connectMuse:button,sourceActions:{hidden:true},sourceNote:{},disconnectMuse:{},retryMuse:{},switchMuse:{},previewSource:{},sourceControl:{addEventListener(){}}};
assert.match(read('index.html'),/id="retryMuse" hidden>Try again<\/button>/);
const calls=[];
let now=0;
Object.assign(context,{active:false,personalBusy:false,developerPhase:null,developerBusy:false,
 window:{museNative:true},journeyStep:'headset',boot:{},$:id=>nodes[id],document:{addEventListener(){}},performance:{now:()=>now},
 api:async(path,value)=>{calls.push([path,value?.source??value?.switchHeadset]);return context.state},render(){},toast(){}});
context.initSourceControl();
function show(source,state,recording=false){
 context.state={source,status:{model:'Muse S Athena',state},stale:state!=='streaming',typing:{running:recording}};
 context.updateSourceControl(context.state);
}
(async()=>{
 show('live','disconnected');
 assert.equal(nodes.sourceActions.hidden,true);
 await button.onclick();
 assert.equal(calls[0][0],'bluetooth_connect');
 show('live','scanning');assert.equal(nodes.sourceActions.hidden,true);
 now=2999;show('live','scanning');assert.equal(nodes.sourceActions.hidden,true);
 now=3000;show('live','scanning');
 assert.equal(nodes.sourceActions.hidden,false);assert.equal(nodes.previewSource.hidden,false);
 assert.match(nodes.sourceNote.textContent,/Still searching/);
 assert.equal(nodes.retryMuse.hidden,false);
 await nodes.retryMuse.onclick();assert.equal(calls.at(-2)[0],'bluetooth_connect');
 now=5999;show('live','scanning');assert.equal(nodes.sourceActions.hidden,true);
 now=6000;show('live','scanning');assert.equal(nodes.sourceActions.hidden,false);
 now=12000;show('live','scanning');assert.equal(nodes.sourceActions.hidden,false);
 context.setSourceMenu(false);show('live','scanning');assert.equal(nodes.sourceActions.hidden,true);
 button.onclick();assert.equal(nodes.sourceActions.hidden,false);
 show('live','connecting');await nodes.retryMuse.onclick();
 assert.deepEqual(calls.slice(-3).map(x=>x[0]),['bluetooth_disconnect','bluetooth_connect','state']);
 now+=3000;show('live','connecting');assert.equal(nodes.sourceActions.hidden,false);
 show('live','streaming');assert.equal(nodes.sourceActions.hidden,true);
 assert.equal(nodes.retryMuse.hidden,true);
 show('live','streaming');button.onclick();
 assert.equal(nodes.sourceActions.hidden,false);
 assert.equal(nodes.previewSource.hidden,true);assert.equal(nodes.disconnectMuse.hidden,false);
 assert.equal(nodes.switchMuse.hidden,false);
 await nodes.switchMuse.onclick();assert.deepEqual(calls.at(-2),['bluetooth_connect',true]);
 show('live','streaming',true);assert.equal(nodes.switchMuse.disabled,true);assert.equal(nodes.disconnectMuse.disabled,true);
 const count=calls.length;
 await nodes.switchMuse.onclick();await nodes.disconnectMuse.onclick();assert.equal(calls.length,count);
 show('live','streaming');await nodes.disconnectMuse.onclick();assert.equal(calls.at(-2)[0],'bluetooth_disconnect');
 show('live','bluetooth_unavailable');assert.equal(nodes.sourceActions.hidden,false);
 await nodes.previewSource.onclick();assert.deepEqual(calls.at(-2),['source','simulation']);
 show('simulation','simulation');assert.equal(nodes.sourceActions.hidden,true);
 assert.equal(nodes.retryMuse.hidden,true);
 button.onclick();assert.equal(nodes.previewSource.textContent,'Use headset');
 await nodes.previewSource.onclick();assert.deepEqual(calls.at(-3),['source','live']);assert.equal(calls.at(-2)[0],'bluetooth_connect');
 show('live','streaming');assert.equal(nodes.sourceActions.hidden,true);
})().catch(e=>{console.error(e);process.exitCode=1});
