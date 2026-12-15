const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const ctx={window:{addEventListener(){}},console};vm.createContext(ctx);vm.runInContext(fs.readFileSync('web/artifact-training.js','utf8'),ctx);
const paths=Array.from({length:6},(_,i)=>ctx.artifactBranchPath({x:300,width:120,bottom:20},{x:i*100,width:80,top:85},i,6));
assert.equal(new Set(paths.map(p=>p.split(' ')[1])).size,6);assert.equal(new Set(paths.map(p=>p.split(' ')[4])).size,6);
paths.forEach((p,i)=>{assert.match(p,/^M [\d.]+ 20 V [\d.]+ H [\d.]+ V 85$/);assert.equal(Number(p.split(' ')[6]),i*100+40)});
assert.equal(ctx.artifactERSPColor(0),'rgb(64,180,105)');assert.notEqual(ctx.artifactERSPColor(-6),ctx.artifactERSPColor(6));
console.log('Independent square connectors and fixed baseline color passed');
