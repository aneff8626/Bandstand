const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const ctx={window:{addEventListener(){}}};vm.createContext(ctx);vm.runInContext(fs.readFileSync('web/artifact-training.js','utf8'),ctx);
for(const [ms,hint,timeline,instructions,ready] of [[0,0,.12,0,false],[500,0,.12,0,false],[1000,.5,.12,0,false],[1500,1,.12,0,false],[2000,1,.56,0,false],[2500,1,1,0,false],[3500,1,1,0,false],[4000,1,1,.5,false],[4500,1,1,1,true]]){
 const p=ctx.artifactIntroductionProgress(ms);assert.equal(p.hint,hint);assert.ok(Math.abs(p.timeline-timeline)<1e-9);assert.equal(p.instructions,instructions);assert.equal(p.ready,ready);
}
assert.equal(ctx.artifactIntroductionProgress(0,true).ready,true);
for(const a of ['blink','eyes','jaw_clench','smile','talking','head_rotation','tongue_movement']){
 const c=ctx.artifactPreviewTimeline(a),rows=ctx.artifactTimelineIntervals(c);assert.ok(rows.length>=5);assert.equal(c.action_onset,4);assert.ok(rows.every(r=>r.end>r.onset));
}
const c={started:100,action_onset:104};
assert.equal(ctx.artifactTimelineClock(c,100),100.5);assert.equal(ctx.artifactTimelineClock(c,100.5),100.625);assert.equal(ctx.artifactTimelineClock(c,101),101);
for(const t of [101,102,103,104,105,110])assert.equal(ctx.artifactTimelineClock(c,t),t);
const speed=t=>(ctx.artifactTimelineClock(c,100+t+.00001)-ctx.artifactTimelineClock(c,100+t))/.00001;
assert.ok(speed(0)<.001);assert.ok(Math.abs(speed(.5)-.5)<.001);assert.ok(Math.abs(speed(1)-1)<.001);
assert.equal(ctx.artifactTimelineClock({started:100,action_onset:100},100.2),100.2);
console.log('Staged reveal, all seven previews, reduced motion, one-second acceleration and true cue clock passed');
