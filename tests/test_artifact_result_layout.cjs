const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const ctx={window:{addEventListener(){}}};vm.createContext(ctx);vm.runInContext(fs.readFileSync('web/artifact-training.js','utf8'),ctx);
assert.equal(ctx.artifactLabel('head_rotation'),'Head movement');
const data={action:'head_right',has_return:true,examples:[{return_offset:2,cue_verified:true,return_verified:true},{return_offset:2.01,cue_verified:true,return_verified:true}]};
let m=ctx.artifactSummaryMarkers(data,'action');assert.equal(m.length,2);assert.equal(m[0].label,'Center → right');assert.equal(m[1].label,'Right → center');assert.equal(m[1].time,2.005);
m=ctx.artifactSummaryMarkers(data,'return');assert.equal(m[0].label,'Right → center');assert.equal(m[1].time,-2.005);
assert.equal(ctx.artifactSummaryMarkers({action:'blink',has_return:false},'action').length,1);
const trial={return_offset:2,markers:[{time:0,label:'Go · Turn left',observed:true},{time:2,label:'Return · Center',observed:true}]};
m=ctx.artifactTrialMarkers({action:'head_rotation'},trial);assert.equal(m[0].label,'Center → left');assert.equal(m[1].label,'Left → center');assert.equal(m[1].time,2);
data.examples.push({return_offset:3,cue_verified:true,return_verified:true});m=ctx.artifactSummaryMarkers(data,'action');assert.match(m[1].label,/median cue/);assert.equal(m[1].observed,false);
data.examples=[{return_offset:2,cue_verified:false,return_verified:false}];assert.equal(ctx.artifactSummaryMarkers(data,'action').length,1);
// For left and right branches, inner horizontal segments sit below outer ones.
const paths=Array.from({length:6},(_,i)=>ctx.artifactBranchPath({x:240,width:120,bottom:20},{x:i*100,width:80,top:55},i,6));
const levels=paths.map(p=>Number(p.split(' ')[4]));assert.ok(levels[0]<levels[1]&&levels[1]<levels[2]);assert.ok(levels[3]>levels[4]&&levels[4]>levels[5]);assert.equal(new Set(levels).size,6);
console.log('Specific ERSP action/return labels, truthful summary timing, blink omission and separated connector routes passed');
