const fs=require('fs'),vm=require('vm'),assert=require('assert');
const source=fs.readFileSync(__dirname+'/../web/journey.js','utf8');
const calls=[];const c={state:null,active:false,personalBusy:false,developerBusy:false,chosenActivityTitle:'P300 speller',spellerRunning:false,prepareSpeller:()=>calls.push('setup'),startSpeller:async()=>calls.push('speller'),beginRun:async()=>{throw Error('Wrong oddball route')},toast:t=>calls.push(t)};
vm.createContext(c);vm.runInContext(source.slice(source.indexOf('let journeySaving='),source.indexOf('// Step buttons')),c);
(async()=>{await c.journeyGo('run');assert.deepEqual(calls,['setup','speller']);calls.length=0;await c.journeyGo('setup');assert.deepEqual(calls,['setup']);console.log('Speller Results → Run and Setup keep the selected task; save-on-navigation lifecycle tested separately.');})().catch(e=>{console.error(e);process.exitCode=1});
