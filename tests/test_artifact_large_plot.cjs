const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');const ctx={window:{addEventListener(){}}};vm.createContext(ctx);vm.runInContext(fs.readFileSync('web/artifact-training.js','utf8'),ctx);
const rows=Array.from({length:60},()=>({values:Array.from({length:1152},(_,i)=>Math.sin(i)*20)}));rows.push({values:[10,-30,NaN],ci:[2,4,null]});
let b=ctx.artifactPlotBounds(rows,false);assert.equal(b.low,-30);assert.ok(b.high>=19.9);assert.equal(b.count,60*1152+2);
b=ctx.artifactPlotBounds([{values:[-800,900],quiet:true},{values:[-5,6],ci:[1000,800]}],false);
assert.equal(b.low,-5);assert.equal(b.high,6);
b=ctx.artifactPlotBounds([{values:[1,10],ci:[2,1]}],true);assert.equal(b.low,0);assert.ok(Math.abs(b.high-10*Math.log10(11))<1e-12);
console.log('Large pooled speech plots use bounded iteration, framing voltage means and preserving power bounds without argument overflow');
