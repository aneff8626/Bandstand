const fs=require('fs'),vm=require('vm'),assert=require('assert');
const s=fs.readFileSync('web/workspace.js','utf8'),events={},capture={},capturing={};
const el={style:{},getBoundingClientRect:()=>({left:0,top:0,width:560,height:245}),_redraw(){},
 addEventListener:(k,f)=>capture[k]=f};
const nodes={reviewStart:{},reviewEnd:{}};let updates=0;
const box={$:id=>nodes[id]||el,selectedResult:null,state:{session:{id:'test'}},active:false,performance:{now:()=>1000},updateReviewWindow:()=>updates++,document:{body:{style:{}},querySelectorAll:()=>[]},window:{addEventListener:(k,f,c=false)=>{events[k]=f;capturing[k]=c},removeEventListener:(k,f,c=false)=>{if(capturing[k]===c)delete events[k]}}};
vm.createContext(box);vm.runInContext(s.slice(s.indexOf('const axisLimits='),s.indexOf('let reviewRequest=')),box);
const bounds={l:45,r:545,t:20,b:220},scale=()=>Array.from(box.setupAxisDrag('a',-10,10,bounds));
const ev=(y,x=10)=>({clientX:x,clientY:y,preventDefault(){},stopImmediatePropagation(){}});
scale();capture.pointermove(ev(20));assert.equal(el.style.cursor,'grab');
for(const [start,stop,larger] of [[20,40,true],[20,0,false],[220,200,true],[220,240,false]]){
 capture.pointerdown(ev(start));// Model DOM capture before the gutter stops propagation to prevent selection.
 assert.equal(el.style.cursor,'grabbing');
 const e=ev(stop);let stopped=false;e.stopImmediatePropagation=()=>{stopped=true};
 if(capturing.pointermove)events.pointermove(e);
 capture.pointermove(e);
 if(!stopped&&!capturing.pointermove)events.pointermove(e);
 events.pointerup();assert(!events.pointermove);
 const [lo,hi]=scale();assert.equal(hi-lo>20,larger);assert.equal(start===20?lo:hi,start===20?-10:10);
 capture.dblclick(ev(start));assert.deepEqual(scale(),[-10,10]);
}
el._timeDomain=[-.2,.8];capture.pointerdown(ev(100,295));assert(!events.pointermove);
el.onpointerdown(ev(100,295));events.pointermove(ev(100,395));assert.equal(nodes.reviewStart.value,300);assert.equal(nodes.reviewEnd.value,500);assert.equal(updates,1);events.pointerup();assert.equal(updates,2);
box.active=true;capture.pointerdown(ev(20));events.pointermove(ev(85));events.pointerup();assert(scale()[1]>10);
assert.deepEqual(Array.from(box.chartAxis(el,'dB',1,2,bounds,()=>{})),[1,2]);
console.log('Both ends of the scale, reset, separate units and time selection passed');

assert.equal(box.niceAxisBound(-8.1),-10);
assert.equal(box.niceAxisBound(.0081),.01);
assert.deepEqual(Array.from(box.chartAxis(el,'asymmetric',-8.1,6.3,bounds,()=>{})),[-10,8]);
assert.deepEqual(Array.from(box.chartAxis(el,'frequency-band',0,8.1,bounds,()=>{})),[0,8.1]);
