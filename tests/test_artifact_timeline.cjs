const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const ctx={window:{addEventListener:()=>{}}};vm.createContext(ctx);vm.runInContext(fs.readFileSync('web/artifact-training.js','utf8'),ctx);
const capture={started:0,action_onset:8,ends:13,cues:[{onset:8,label:'Turn left',active:true},{onset:9,label:'Turn left',active:true},{onset:10,label:'Center',active:false},{onset:11,label:'Ready',active:false},{onset:12,label:'Set',active:false}]};
const rows=ctx.artifactTimelineIntervals(capture);
assert.deepEqual(Array.from(rows,r=>[r.onset,r.end,r.label]),[[0,6,'Rest'],[6,7,'Ready'],[7,8,'Set'],[8,10,'Turn left'],[10,11,'Center'],[11,12,'Ready'],[12,13,'Set']]);
for(const a of ['blink','look_left','head_left','head_rotation','tongue_movement','tongue_out_open'])assert.equal(ctx.artifactUsesWaveform(a),true);
for(const a of ['jaw_clench','smile','talking'])assert.equal(ctx.artifactUsesWaveform(a),false);
console.log('Timeline boundaries, merged holds, and movement defaults passed');

const timed={action_onset:4,ends:6,cues:[{index:0,onset:4,duration:.15,label:'Blink'},{index:1,onset:4.15,duration:1.85,label:'Rest'}]};
assert.equal(ctx.artifactCueAt(timed,4.1).label,'Blink');assert.equal(ctx.artifactCueAt(timed,4.2).label,'Rest');assert.equal(ctx.artifactCueAt(timed,6),null);
assert.equal(ctx.artifactDirectionArrow('head_left'),'←');assert.equal(ctx.artifactDirectionArrow('tongue_down'),'↓');
