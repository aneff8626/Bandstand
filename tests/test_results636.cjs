const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const lines=[],labels=[];
function element(tag,glyph) {return {tag,glyph,dataset:{},setAttribute(k,v){this[k]=v}}}
const c={personalButton:g=>element('button',g),personalElement:element,line:(_,pts,color)=>lines.push([pts[0][0],color])};
vm.createContext(c);vm.runInContext(fs.readFileSync('web/speller.js','utf8'),c);
for(const [i,value,name] of [[0,true,'correct'],[1,false,'incorrect'],[2,undefined,'unrated']]){
 const letter=c.spellerLetter('A',value,i);
 assert.equal(letter.dataset.verdict,name);
 assert.equal(letter['aria-label'],'Letter '+(i+1)+', A, '+name);
}
assert.equal(c.spellerLetter(' ',true,0,()=>{}).tag,'button');
const ctx={save(){},restore(){},measureText:l=>({width:l.length*5}),fillText:(s,x,y)=>labels.push([s,x,y])};
c.drawFlashMarkers(ctx,{l:0,r:400,t:36,b:200},t=>80+400*t,[.317,.634,.951],false,false,[0,1,0]);
assert.deepEqual(lines.map(l=>Math.round(l[0])),[80,207,334]);
assert.notEqual(lines[0][1],lines[1][1]);
assert.deepEqual(labels.map(r=>r[0]),['Flash','(unattended)','Next flash','(attended)','Flash +2','(unattended)']);
assert(labels.every(([s,x,y])=>y<36 && x+s.length*5<=400));
console.log('Verdicts, space selection, flash positions, clipping, and label placement passed.');
