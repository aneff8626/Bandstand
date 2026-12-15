const fs=require('fs'),vm=require('vm'),assert=require('assert');const s=fs.readFileSync('web/journey.js','utf8'),c={performance:{now:()=>0}};vm.createContext(c);vm.runInContext(s.slice(s.indexOf('const motionDisplayCache='),s.indexOf('// Browser history')),c);
const input=[[0,[0,0,0]],[.1,[10,0,0]],[.2,[10,0,0]]],copy=JSON.stringify(input);const a=c.smoothMotionRows('gyro',input);assert(a[1][1][0]>0&&a[1][1][0]<10);assert(a[2][1][0]>a[1][1][0]);assert.equal(JSON.stringify(input),copy);assert.equal(JSON.stringify(c.smoothMotionRows('gyro',input)),JSON.stringify(a));assert.equal(c.smoothMotionRows('gyro',[[2,[20,0,0]]])[0][1][0],20);assert.equal(c.smoothMotionRows('gyro',[]).length,0);
assert.equal(c.smoothMotionScale('gyro',10,0),10);const peak=c.smoothMotionScale('gyro',100,500);assert(peak>10&&peak<100);assert(c.smoothMotionScale('gyro',10,1000)<peak);console.log('Motion smoothing, cache stability, gap reset, unchanged input and axis easing passed');
// A delayed packet used to bypass smoothing and draw a sharp raw spike.
c.smoothMotionRows('late',[[0,[0,0,0]],[.1,[0,0,0]],[.2,[0,0,0]]]);
const late=c.smoothMotionRows('late',[[0,[0,0,0]],[.1,[0,0,0]],[.2,[0,0,0]],[.15,[999,999,999]],[.22,[0,0,0]]]);
assert(late.every(r=>r[1].every(v=>v===0)));assert(late.every((r,i)=>!i||r[0]>late[i-1][0]));
const disorder=c.smoothMotionRows('new',[[.2,[2,0,0]],[0,[0,0,0]],[.1,[1,0,0]],[.1,[1,0,0]]]);assert.equal(disorder.length,3);assert(disorder.every((r,i)=>!i||r[0]>disorder[i-1][0]));
console.log('Late, duplicate and out-of-order motion rows cannot inject unsmoothed spikes');
