const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
let animations=[];const preview={children:[],textContent:'',replaceChildren(...x){this.children=x},append(...x){this.children.push(...x)},querySelector(){return this.children.find(x=>x.className==='writing-captured-text')}};
const context=vm.createContext({document:{createElement:()=>({animate:(frames,options)=>animations.push({frames,options})}),createTextNode:text=>({textContent:text})},matchMedia:()=>({matches:false}),redactPhrase:s=>s});
vm.runInContext(fs.readFileSync('web/writing-semantics.js','utf8'),context);
context.renderWritingCapture(preview,{text:'First example',app:'Fixture'},{id:'one'});assert.equal(animations.length,1);assert.equal(animations[0].options.duration,5000);assert.equal(preview.querySelector().textContent,'“First example”');
context.renderWritingCapture(preview,{text:'First example',app:'Fixture'},{id:'one'});assert.equal(animations.length,1);
context.renderWritingCapture(preview,{text:'A new example',app:'Fixture'},{id:'one'});assert.equal(animations.length,2);
vm.runInContext('writingPrivate=true',context);context.renderWritingCapture(preview,{text:'Private example',app:'Fixture'},{id:'one'});assert.equal(animations.length,2);
console.log('Captured-text glow: five seconds, only on changes, disabled in private display passed.');
