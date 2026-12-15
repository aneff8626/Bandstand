const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('web/personal.js','utf8');
function element(tag,text,cls){return {tag,textContent:text||'',className:cls||'',children:[],attributes:{},hidden:false,append(...items){this.children.push(...items)},setAttribute(k,v){this.attributes[k]=v}}}
const ctx={personalElement:element,personalButton:(text,fn)=>Object.assign(element('button',text),{click:fn}),document:{createElement:element}};vm.createContext(ctx);
vm.runInContext(src.slice(src.indexOf('function createPersonalFeedback('),src.indexOf('function drawPersonalFeedback(')),ctx);
for(const kind of ['meditation','biofeedback']){const panel=ctx.createPersonalFeedback(kind),[toggle,plot]=panel.children;assert.equal(toggle.textContent,'‹ Hide live EEG');assert.equal(toggle.attributes['aria-expanded'],'true');toggle.click();assert.equal(plot.hidden,true);assert.equal(toggle.attributes['aria-expanded'],'false');assert.equal(toggle.textContent,'› Show live EEG');toggle.click();assert.equal(plot.hidden,false)}
assert(!src.includes('Survey estimate: answer a question to begin.'));assert(!src.includes('How helpful did this feel?'));
assert(src.includes("const personalityKind=r.kind;"),'Legacy Extraversion must not be turned into five new inferred dimensions');
console.log('Meditation and biofeedback collapse/reopen controls passed; legacy personality scope preserved');
