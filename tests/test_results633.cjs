const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const c={setTimeout(){},clearTimeout(){},window:{addEventListener(){}},drawChannelERPs(){},boot:{protocols:[{id:'visual',title:'Visual oddball'},{id:'alpha',title:'Eyes open & closed'}]}};vm.createContext(c);vm.runInContext(fs.readFileSync('web/journey.js','utf8'),c);
const items=c.resultsDevActivities(c.groupWritingResults([
 {id:'brief',kind:'enneagram',recordType:'personal',date:3,completion:{recorded_seconds:10}},
 {id:'long',kind:'enneagram',recordType:'personal',date:1,completion:{recorded_seconds:50}},
 {id:'demo',kind:'enneagram',synthetic:true,completion:{recorded_seconds:999}},
 {id:'p',recordType:'lab',kind:'speller',mode:'erp',quality_metrics:{usable:250}},
 {id:'bad',recordType:'lab',kind:'visual',mode:'erp',quality_metrics:{usable:5,total:200}},
 {id:'good',recordType:'lab',kind:'visual',mode:'erp',quality_metrics:{usable:90,total:100}},
 {id:'rest',recordType:'lab',kind:'alpha',mode:'tf',quality_metrics:{usable:4}},
 {id:'s',requested_action:'blink',recordType:'artifact',samples:9999},{id:'b',requested_action:'jaw_clench',recordType:'artifact',samples:400},
 {id:'a1',date:2,recordType:'writing',duration:30},{id:'a2',date:1,recordType:'writing',duration:30},
 {id:'other',recordType:'writing',subject:'b',duration:40}
]));
assert.deepEqual(Array.from(items,i=>i.id),['enneagram','biofeedback','speller','writing','tf','erp','artifact','sustained']);
assert.deepEqual(Array.from(items,i=>i.record?.id),['long',undefined,'p','a1','rest','good','s','b']);
assert.equal(c.sessionCompletion({recordType:'personal',kind:'enneagram',completion:{eeg_percent:95,survey_percent:100}}),95);
console.log('Eight dev categories, most recorded data, missing category, and dual completion passed');
