const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx={setTimeout(){},clearTimeout(){},window:{addEventListener(){}},drawChannelERPs(){}};vm.createContext(ctx);vm.runInContext(fs.readFileSync('web/journey.js','utf8'),ctx);
const rows=[{id:'a',recordType:'writing',subject:'',date:1},{id:'b',recordType:'writing',subject:'',date:3},{id:'c',recordType:'writing',subject:'Pat',date:2},{id:'d',recordType:'writing',subject:'Pat',date:4},{id:'e',recordType:'writing',subject:'Lee',date:5},{id:'f',recordType:'lab',date:6}];
const result=ctx.groupWritingResults(rows);assert.equal(result.length,4);assert.equal(result[0].id,'f');
const anonymous=result.find(r=>r.writingParticipant&&!r.subject);assert.equal(anonymous.id,'b');assert.equal(anonymous.writingSessionIds.length,2);assert.equal(anonymous.title,'Writing decoder');
assert.equal(result.find(r=>r.subject==='Pat').writingSessionIds.length,2);assert.equal(rows.length,6);
const source=fs.readFileSync('web/journey.js','utf8');assert(!source.includes("shortcut.append(personalElement('span'"));console.log('Participant grouping, latest ordering, source preservation and pencil-only shortcut passed');
