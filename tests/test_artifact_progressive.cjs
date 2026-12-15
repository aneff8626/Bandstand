const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const classes=new Set(['artifact-session-open']);const host={setAttribute(){}};
const ctx={window:{addEventListener(){}},requestAnimationFrame:fn=>fn(),document:{body:{classList:{contains:x=>classes.has(x),remove:x=>classes.delete(x)}},querySelector:()=>null},$:id=>id==='savedArtifactSession'?host:null,journeyStep:'summary',performance,console};vm.createContext(ctx);vm.runInContext(fs.readFileSync('web/artifact-training.js','utf8'),ctx);
let calls=[],rendered=[],drawn=[];ctx.artifactBusy=()=>{};ctx.scheduleArtifactWarmup=()=>{};ctx.toast=e=>{throw Error(e)};
ctx.renderSavedArtifact=(r,data)=>rendered.push(data.analysis_stage);ctx.drawArtifactResults=()=>drawn.push(true);
ctx.api=async(path,body)=>{calls.push(body.stage);if(body.stage==='power')assert.deepEqual(rendered,['waveform']);return {id:body.id,analysis_stage:body.stage,examples:[]}};
(async()=>{
 await ctx.loadArtifactStages({id:'first'},'condition',undefined,true);
 assert.deepEqual(calls,['waveform','power']);assert.deepEqual(rendered,['waveform']);assert.equal(drawn.length,1);
 calls=[];rendered=[];drawn=[];ctx.api=async(path,body)=>{calls.push(body.stage);classes.delete('artifact-session-open');return {id:body.id,analysis_stage:body.stage}};
 await ctx.loadArtifactStages({id:'closed'},'condition',undefined,true);
 assert.deepEqual(calls,['waveform']);assert.equal(rendered.length,0);assert.equal(drawn.length,0);
 console.log('Voltage paints before spectral requests; enrichment avoids rerender; closed results discard stale work');
})().catch(e=>{console.error(e);process.exitCode=1});
