const fs=require('fs'),vm=require('vm'),assert=require('assert');const ctx={};vm.createContext(ctx);vm.runInContext(fs.readFileSync('web/inference-feed.js','utf8'),ctx);
const p=(text,score,time)=>({generated_at:time,candidates:[{text,similarity:score}],validated:false});
let f=ctx.createInferenceFeed();assert.equal(f.update(p('first phrase',.5,1),0).current.text,'first phrase');
f.update(p('second',.8,2),1000);assert.equal(f.update(null,9999).current.text,'first phrase');
let state=f.update(null,10000);assert.equal(state.current.text,'second');assert.equal(state.previous[0].text,'first phrase');
f.update(p('third',.3,3),11000);assert.equal(f.update(null,24000).current.text,'second');assert.equal(f.update(null,25000).current.text,'third');
f.setMode('all');f.update(p('fourth',.6,4),26000);assert.equal(f.update(null,34999).current.text,'third');assert.equal(f.update(null,35000).current.text,'fourth');
// Repeated identical matches refresh on the hold cadence rather than falsely aging out.
f=ctx.createInferenceFeed();for(let i=0;i<90;i++){state=f.update(p('same phrase',.6,i+1),i*1000);assert.ok(i+1-state.current.time<16)}
assert.equal(state.previous.length,0);
// Match contents must not bypass the minimum hold simply because the top phrase is unchanged.
f=ctx.createInferenceFeed();f.update(p('same',.5,1),0);const changed=p('same',.5,2);changed.candidates.push({text:'new category',similarity:.4});assert.equal(f.update(changed,1000).current.matches.length,1);assert.equal(f.update(null,15000).current.matches.length,2);
f.reset();assert.equal(f.update(null,20000).current,null);
console.log('Ten-second minimum, grace, identical-match freshness, category hold, history and session reset passed');
