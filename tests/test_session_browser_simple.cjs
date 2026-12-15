const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('web/journey.js','utf8'),ctx={boot:{protocols:[{id:'oddball',title:'Visual oddball'}]}};vm.createContext(ctx);
vm.runInContext(source.slice(source.indexOf('function savedActivityGroup'),source.indexOf('async function buildResultsBrowser')),ctx);
for(const kind of ['artifact:blink','artifact_trainer','artifact-identification'])assert.equal(ctx.savedActivityGroup({kind}).key,'artifact-identification');
assert.equal(ctx.savedActivityGroup({recordType:'artifact',kind:'tongue_left'}).label,'Artifact Identification');assert.equal(ctx.savedActivityGroup({kind:'extraversion'}).key,'big5');assert.equal(ctx.savedActivityGroup({kind:'oddball',title:'old label'}).label,'Visual oddball');
for(const source of ['simulation','synthetic-preview','synthetic-database','example'])assert.equal(ctx.isSavedParticipantSession({source}),false);
for(const source of ['live','imported',undefined])assert.equal(ctx.isSavedParticipantSession({source}),true);
console.log('Canonical activity groups and synthetic/example exclusion passed');
