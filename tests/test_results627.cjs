const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
let now=1000,draws=0;const c={window:{addEventListener(){}},performance:{now:()=>now},journeyStep:'summary'};vm.createContext(c);vm.runInContext(fs.readFileSync('web/artifact-training.js','utf8'),c);
c.drawArtifactResults=()=>draws++;vm.runInContext('artifactSingleTrials=true;artifactResultData={examples:[{},{},{}]};',c);
const wheel=(dx,dy=0)=>({deltaX:dx,deltaY:dy,preventDefault(){},stopPropagation(){}});
c.artifactTrialWheel(wheel(40));assert.equal(vm.runInContext('artifactTrialIndex',c),1);c.artifactTrialWheel(wheel(40));assert.equal(draws,1);now+=400;c.artifactTrialWheel(wheel(-40));assert.equal(vm.runInContext('artifactTrialIndex',c),0);now+=400;c.artifactTrialWheel(wheel(1,80));assert.equal(draws,2);
const target={analysis_stage:'full',examples:[{values:[1],ersp:[2]},{number:2}],by_condition:{}};c.mergeArtifactResult(target,{examples:[{}, {values:[3]}]});assert.deepEqual(JSON.parse(JSON.stringify(target.examples[0])),{values:[1],ersp:[2]});assert.deepEqual(JSON.parse(JSON.stringify(target.examples[1])),{number:2,values:[3]});
const js=fs.readFileSync('web/journey.js','utf8');assert(!js.includes("classList.add('individual-session-open','writing-session-open','artifact-session-open')"));assert(!fs.readFileSync('web/artifact-training.js','utf8').includes('artifactBusyCursor'));
console.log('Horizontal trial gestures, inertial cooldown, vertical scroll, incremental cache merge, and writing-route isolation passed');
