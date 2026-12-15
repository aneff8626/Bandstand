/* Saved-results spectral plots; live acquisition is kept separate. */
let resultSpectralMode='voltage',erspRequest=0;
let erpTrialView={id:null,single:false,ordinal:0,trial:null,request:0};
let erspSelection=[8,13],erspSplit=false,erspZoom=false,erspOutlines=true,erspCurrent=null;
const resultsSpectralHeat=v=>`hsl(${230-Math.max(0,Math.min(1,v))*220},65%,${32+Math.max(0,Math.min(1,v))*28}%)`;
// Warm the saved ERP map after the initial voltage plots. Reuse an in-flight
// request if the user opens ERSP while the low-priority worker is computing it.
const resultsSpectralCache=new Map();let resultsSpectralPrefetch=0;
function fetchResultErsp(path){
 if(resultsSpectralCache.has(path))return resultsSpectralCache.get(path);
 const job=api(path).catch(error=>{resultsSpectralCache.delete(path);throw error});
 resultsSpectralCache.set(path,job);
 while(resultsSpectralCache.size>3)resultsSpectralCache.delete(resultsSpectralCache.keys().next().value);
 return job;
}
function warmResultErsp(session){
 clearTimeout(resultsSpectralPrefetch);
 if(session.mode!=='erp'||session.running||session.conditions.length<2)return;
 resultsSpectralPrefetch=setTimeout(()=>{
  if(journeyStep!=='summary'||state?.session?.id!==session.id||active)return;
  fetchResultErsp(`ersp/${session.id}?first=0&second=1&correction=bh`).catch(()=>{});
 },1200);
}
function mountResultSpectralSwitch(panel,session){
 let nav=$('resultSpectralSwitch');if(!nav){nav=personalElement('div',undefined,'live-view-tabs');nav.id='resultSpectralSwitch';panel.before(nav)}
 if(nav.dataset.session!==session.id){nav.dataset.session=session.id;warmResultErsp(session);resultSpectralMode='voltage';erspCurrent=null;erspRequest++;nav.replaceChildren();for(const [value,label]of [['voltage','Voltage'],['spectral','Spectral power']]){const buttonLabel=value==='voltage'?(session.mode==='tf'?'PSD':'Voltage'):(session.mode==='tf'?'Time–frequency':'ERSP');const b=personalButton(buttonLabel,()=>{resultSpectralMode=value;renderRevision='';render()});b.dataset.mode=value;nav.append(b)}}
 nav.hidden=!['erp','tf'].includes(session.mode);for(const b of nav.children)b.setAttribute('aria-pressed',String(b.dataset.mode===resultSpectralMode));
 return resultSpectralMode==='spectral';
}
function renderSpectralResults(panel,session,analysis){
 const key=session.id+':'+(analysis?.trial_count||0)+':'+(erpTrialView.id===session.id&&erpTrialView.single?'trial'+erpTrialView.ordinal:'average');if(panel.dataset.explorer===key)return;panel.dataset.explorer=key;panel.replaceChildren();panel.classList.add('ersp-results');
 const controls=personalElement('div',undefined,'ersp-controls');controls.style.gridColumn='1 / -1';
 const first=document.createElement('select'),second=document.createElement('select'),method=document.createElement('select');first.setAttribute('aria-label','First condition');second.setAttribute('aria-label','Second condition');method.setAttribute('aria-label','Multiple comparisons correction');
 session.conditions.forEach((name,i)=>{first.add(new Option(name,i));second.add(new Option(name,i))});second.value='1';
 for(const [v,name]of [['bh','FDR corrected'],['by','FDR (BY)'],['holm','Holm corrected'],['none','Uncorrected']])method.add(new Option(name,v));
 const outlines=document.createElement('input');outlines.type='checkbox';outlines.checked=erspOutlines;const outlineLabel=personalElement('label','Outline significant regions ');outlineLabel.prepend(outlines);
 const low=document.createElement('input'),high=document.createElement('input');for(const [input,i]of [[low,0],[high,1]]){input.type='number';input.min=2;input.max=40;input.step=.5;input.value=erspSelection[i];input.setAttribute('aria-label',i?'Highest selected frequency':'Lowest selected frequency')}
 const bandLabel=personalElement('label','Band (Hz) ');bandLabel.append(low,document.createTextNode(' – '),high);
 const split=personalButton('Split into bands',()=>{erspSplit=!erspSplit;split.setAttribute('aria-pressed',String(erspSplit));drawErspResults()});split.setAttribute('aria-pressed',String(erspSplit));
 const zoom=personalButton('Zoom to selected band',()=>{erspZoom=!erspZoom;zoom.textContent=erspZoom?'Show all frequencies':'Zoom to selected band';zoom.setAttribute('aria-pressed',String(erspZoom));drawErspResults()});zoom.setAttribute('aria-pressed',String(erspZoom));
 const reset=personalButton('Full frequency range',()=>{erspSelection=[2,40];erspZoom=false;zoom.textContent='Zoom to selected band';zoom.setAttribute('aria-pressed','false');low.value=2;high.value=40;drawErspResults()});
 controls.append(first,second,method,outlineLabel,bandLabel,zoom,split,reset,headsetHelp('Spectral power and selection',[personalElement('p','Drag vertically on a map or its frequency axis to choose a band. Click selects one frequency bin. The selected band is shaded; purple outlines mark condition differences, independently of the selection. The lower line plots show mean log power across selected bins (not integrated band power). Frequency selection never reduces the multiple-comparisons correction family. Blank cells have insufficient data.'),personalElement('p',session.mode==='erp'?'ERSP: per-trial three-cycle Morlet power relative to −1.0 to −0.2 seconds before the event, using the saved continuous EEG. A rapid task can contain previous stimuli in that baseline. Power is averaged after the transform, not calculated from the ERP average. Tests use accepted trials, not participants.':'These blocks show absolute log spectral density, not baseline-normalized ERSP. Outlines use separate blocks as observations; contiguous windows are not independent trials.')]));const options=personalElement('details',undefined,'shared-display-options');options.append(personalElement('summary','Display options'),controls);const optionsRow=personalElement('div',undefined,'results-options-row');optionsRow.append(options);panel.append(optionsRow);
 const status=personalElement('p','Computing recorded spectral power…','muted');status.style.gridColumn='1 / -1';status.setAttribute('role','status');panel.append(status);
 const load=async()=>{const request=++erspRequest;erspCurrent=null;panel.querySelectorAll('.ersp-electrode').forEach(e=>e.remove());status.hidden=false;status.textContent='Computing recorded spectral power…';try{
  const f=Number(first.value),s=Number(second.value);if(f===s)throw Error('Select two different conditions.');
  let result;
  if(session.mode==='erp'){let suffix='';if(erpTrialView.id===session.id&&erpTrialView.single){const trial=await getERPTrial(session);suffix='&trial='+trial.index;}result=await fetchResultErsp(`ersp/${session.id}?first=${f}&second=${s}&correction=${method.value}${suffix}`);}
  else {const stats=await api(`point-statistics/${session.id}?domain=map&first=${f}&second=${s}&correction=${method.value}`);const entry=Object.values(analysis.channels||{})[0]?.groups[f]?.tf;result={kind:'absolute',times:entry?.times||[],frequencies:entry?.frequencies||[],conditions:[session.conditions[f],session.conditions[s]],channels:{},units:'dB / Hz',correction:method.value};for(const [ch,a]of Object.entries(analysis.channels||{})){result.channels[ch]={groups:[f,s].map(i=>({n:a.groups[i].accepted,mean:a.groups[i].tf?.power_db||null})),significant:result.frequencies.map(hz=>result.times.map(t=>stats.channels[ch]?.points.some(p=>Math.abs(p.x-hz)<.001&&Math.abs(p.time-t)<.001&&p.significant)||false))}}}
  if(request!==erspRequest||panel.dataset.explorer!==key||resultSpectralMode!=='spectral')return;erspCurrent=result;status.textContent=Object.values(result.channels).some(c=>c.groups.some(g=>g.n))?(session.mode==='erp'?'ERSP · relative to pre-event baseline':'Absolute spectral power'):'No usable trials with sufficient continuous baseline data.';
  status.hidden=Object.values(result.channels).some(c=>c.groups.some(g=>g.n));
  panel.querySelectorAll('.ersp-electrode').forEach(e=>e.remove());for(const [ch,data]of electrodeEntries(result.channels)){const card=personalElement('section',undefined,'ersp-electrode');electrodeGridPosition(card,ch);card.style.gridRow='auto';card.style.setProperty('--electrode-color',colors[boot.channels.indexOf(ch)]||'#9070b5');card.append(personalElement('h3',electrodeLabel(ch)));data.groups.forEach((g,i)=>{if(erpTrialView.id===session.id&&erpTrialView.single&&i!==Number(erpTrialView.trial?.condition))return;card.append(personalElement('p',`${result.conditions[i]} · ${g.n} usable ${session.mode==='erp'?'trials':'blocks'}`));const map=document.createElement('canvas');map.id=`erspMap-${ch}-${i}`;map.height=230;map.setAttribute('aria-label',`${electrodeLabel(ch)} ${result.conditions[i]} time frequency power; drag vertically to select frequencies`);card.append(map)});const lines=personalElement('div');lines.id='erspLines-'+ch;card.append(lines);panel.append(card)}drawErspResults();
 }catch(e){if(request===erspRequest){status.textContent=e.message;erspCurrent=null;panel.querySelectorAll('.ersp-electrode').forEach(e=>e.remove())}}};
 first.onchange=second.onchange=method.onchange=load;outlines.onchange=()=>{erspOutlines=outlines.checked;drawErspResults()};
 low.oninput=high.oninput=low.onchange=high.onchange=()=>{const lo=Number(low.value),hi=Number(high.value);if(lo>=2&&hi<=40&&lo<=hi){erspSelection=[lo,hi];drawErspResults()}};
 panel._bandChanged=()=>{low.value=erspSelection[0];high.value=erspSelection[1]};load();
}
function drawErspResults(){
 const data=erspCurrent;if(!data)return;for(const [ch,entry]of Object.entries(data.channels)){
  entry.groups.forEach((g,i)=>drawErspMap(`erspMap-${ch}-${i}`,data,g.mean,entry.significant));
  const host=$('erspLines-'+ch);if(!host)continue;host.replaceChildren();const bands=erspSplit?[[2,4],[4,8],[8,13],[13,20],[20,30],[30,40]]:[erspSelection];
  for(const [bi,band]of bands.entries()){const c=document.createElement('canvas');c.id=`erspLine-${ch}-${bi}`;c.height=180;host.append(personalElement('h4',(band[0]===band[1]?band[0]:band.join('–'))+' Hz'),c);const rows=entry.groups.map(g=>data.times.map((_,j)=>{const v=data.frequencies.flatMap((f,k)=>(band[0]===band[1]?k===data.frequencies.reduce((best,f,k)=>Math.abs(f-band[0])<Math.abs(data.frequencies[best]-band[0])?k:best,0):f>=band[0]&&(f<band[1]||(!erspSplit||bi===bands.length-1)&&f===band[1]))&&g.mean?.[k]?.[j]!=null?[g.mean[k][j]]:[]);return v.length?v.reduce((a,b)=>a+b,0)/v.length:null})),v=rows.flat().filter(x=>x!=null),lo=Math.min(-3,...v),hi=Math.max(3,...v);const paint=()=>{const {ctx,x,y,box}=axes(c.id,data.times[0]??0,data.times.at(-1)??1,lo,hi,'Time from onset (s)',data.kind==='ersp'?'Δ dB':'dB');ctx.save();ctx.beginPath();ctx.rect(box.l,box.t,box.r-box.l,box.b-box.t);ctx.clip();rows.forEach((row,i)=>{let segment=[];for(let j=0;j<row.length;j++){if(row[j]===null){if(segment.length)line(ctx,segment,colors[i],2);segment=[]}else segment.push([x(data.times[j]),y(row[j])])}if(segment.length)line(ctx,segment,colors[i],2);});ctx.restore();rows.forEach((_,i)=>text(ctx,data.conditions[i],box.l+i*150,14,colors[i],11));drawSpectralOnset(ctx,data,box,x,false)};c._redraw=paint;paint()}
 }
}
function drawSpectralOnset(ctx,data,box,x,onMap){
 if(!data.times?.length||data.times[0]>0||data.times.at(-1)<0)return;
 const at=x(0);ctx.save();ctx.setLineDash([]);
 if(onMap)line(ctx,[[at,box.t],[at,box.b]],'#ffffff',4);
 line(ctx,[[at,box.t],[at,box.b]],'#49365e',1.8);
 const label=data.kind==='ersp'?'Stimulus onset · 0 s':'Block onset · 0 s';
 const width=125,left=Math.max(box.l,Math.min(box.r-width,at+5)),top=onMap?box.t-10:box.t+13;
 if(!onMap){ctx.fillStyle='#ffffffdc';ctx.fillRect(left-3,top-11,width+6,15)}
 text(ctx,label,left,top,'#49365e',10);ctx.restore();
}
function drawErspMap(id,data,rows,mask,flashes=null){
 if(!$(id))return;const {ctx,w,h}=canvas(id),left=45,top=29,right=w-61,bottom=h-40,n=data.times.length;let indices=data.frequencies.map((_,k)=>k).filter(k=>!erspZoom||(data.frequencies[k]>=erspSelection[0]&&data.frequencies[k]<=erspSelection[1]));if(!indices.length)indices=[data.frequencies.reduce((best,f,k)=>Math.abs(f-erspSelection[0])<Math.abs(data.frequencies[best]-erspSelection[0])?k:best,0)];const originalRows=rows,originalMask=mask,m=indices.length,frequencies=indices.map(k=>data.frequencies[k]);rows=rows&&indices.map(k=>rows[k]);mask=mask&&indices.map(k=>mask[k]);if(!n||!m||!rows){text(ctx,'Insufficient usable data',left,90);return}
 const [fmin,fmax]=chartAxis($(id),'frequency-'+frequencies[0]+'-'+frequencies.at(-1),frequencies[0]-.5,frequencies.at(-1)+.5,{l:left,t:top,b:bottom},()=>drawErspMap(id,data,originalRows,originalMask,flashes));
 const cw=(right-left)/n,ch=(bottom-top)/(fmax-fmin),y=f=>bottom-(f-fmin)/(fmax-fmin)*(bottom-top);
 const lo=-10,hi=data.kind==='ersp'?10:35;
 ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
 for(let k=0;k<m;k++)for(let j=0;j<n;j++){const v=rows[k]?.[j];if(v==null)continue;ctx.fillStyle=resultsSpectralHeat((v-lo)/(hi-lo));ctx.fillRect(left+j*cw,y(frequencies[k]+.5),cw+.5,ch+.5)}
 if(erspOutlines){ctx.strokeStyle='#6e2b99';ctx.lineWidth=1.8;ctx.beginPath();for(let k=0;k<m;k++)for(let j=0;j<n;j++){if(!mask?.[k]?.[j]||rows[k]?.[j]==null)continue;const x=left+j*cw,yy=y(frequencies[k]+.5);if(!mask[k]?.[j-1]){ctx.moveTo(x,yy);ctx.lineTo(x,yy+ch)}if(!mask[k]?.[j+1]){ctx.moveTo(x+cw,yy);ctx.lineTo(x+cw,yy+ch)}if(!mask[k+1]?.[j]){ctx.moveTo(x,yy);ctx.lineTo(x+cw,yy)}if(!mask[k-1]?.[j]){ctx.moveTo(x,yy+ch);ctx.lineTo(x+cw,yy+ch)}}ctx.stroke()}
 ctx.fillStyle='#ffffff25';ctx.fillRect(left,y(erspSelection[1]),right-left,Math.max(2,y(erspSelection[0])-y(erspSelection[1])));ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.strokeRect(left,y(erspSelection[1]),right-left,Math.max(2,y(erspSelection[0])-y(erspSelection[1])));
 ctx.restore();
 for(const hz of axisTicks(fmin,fmax))text(ctx,String(hz),8,y(hz)+3,'#536a80',10);text(ctx,'Hz',8,10);for(let j=0;j<=4;j++){const t=data.times[0]+(data.times.at(-1)-data.times[0])*j/4;text(ctx,t.toFixed(2),left+(right-left)*j/4-10,bottom+15,'#536a80',10)}text(ctx,`Time (s) · color ${lo} to ${hi} ${data.kind==='ersp'?'Δ dB':'dB/Hz'}`,left,h-5,'#536a80',10);
 const mapX=t=>left+(t-data.times[0])/(data.times.at(-1)-data.times[0])*(right-left),box={l:left,r:right,t:top,b:bottom};
 if(flashes)drawFlashMarkers(ctx,box,mapX,flashes.offsets,flashes.average,true,flashes.conditions);
 else drawSpectralOnset(ctx,data,box,mapX,true);
 for(let k=0;k<100;k++){ctx.fillStyle=resultsSpectralHeat(1-k/99);ctx.fillRect(right+9,top+k*(bottom-top)/100,9,(bottom-top)/100+1)}
 for(const value of [lo,(lo+hi)/2,hi])text(ctx,String(value),right+21,bottom-(value-lo)/(hi-lo)*(bottom-top)+3,'#536a80',9);text(ctx,data.kind==='ersp'?'Δ dB':'dB/Hz',right+4,top-12,'#536a80',9);
 const el=$(id);el.style.touchAction='none';el.style.cursor='crosshair';el.onpointerdown=e=>{const rect=el.getBoundingClientRect(),freq=ev=>{const target=Math.max(2,Math.min(40,fmin+(bottom-(ev.clientY-rect.top))/(bottom-top)*(fmax-fmin)));return data.frequencies.reduce((best,f)=>Math.abs(f-target)<Math.abs(best-target)?f:best,data.frequencies[0])};const anchor=freq(e);if(e.clientX-rect.left<left||e.clientX-rect.left>right||e.clientY-rect.top<top||e.clientY-rect.top>bottom)return;e.preventDefault();el.setPointerCapture(e.pointerId);const change=ev=>{erspSelection=[Math.min(anchor,freq(ev)),Math.max(anchor,freq(ev))];$('channelERPs')._bandChanged?.();drawErspResults()};change(e);el.onpointermove=change;el.onpointerup=el.onpointercancel=()=>{el.onpointermove=null;el.onpointerup=null;el.onpointercancel=null;if(el.hasPointerCapture(e.pointerId))el.releasePointerCapture(e.pointerId)}};
}
const baseDrawChannelERPs=drawChannelERPs;
drawChannelERPs=function(){
 if(journeyStep!=='summary'){if($('resultSpectralSwitch'))$('resultSpectralSwitch').hidden=true;baseDrawChannelERPs();return}
 if(state?.session?.protocol==='speller'){if($('resultSpectralSwitch'))$('resultSpectralSwitch').hidden=true;baseDrawChannelERPs();return}
 const session=state?.session;if(!session||!['erp','tf'].includes(session.mode)){if($('resultSpectralSwitch'))$('resultSpectralSwitch').hidden=true;baseDrawChannelERPs();return}
 let panel=$('channelERPs');if(!panel){panel=personalElement('section',undefined,'results-grid');panel.id='channelERPs';$('recordSection').querySelector('.results-grid').before(panel)}
 if(session.mode==='tf'&&session.protocol==='alpha'){if($('resultSpectralSwitch'))$('resultSpectralSwitch').hidden=true;resultSpectralMode='voltage';erspRequest++;panel.dataset.explorer='';panel.classList.remove('ersp-results');baseDrawChannelERPs();return}
 panel.classList.remove('saved-condition-spectra');
 if(erpTrialView.id!==session.id)erpTrialView={id:session.id,single:false,ordinal:0,trial:null,request:erpTrialView.request+1};
 if(mountResultSpectralSwitch(panel,session)){if($('reviewWindow'))$('reviewWindow').hidden=true;const pooled=$('recordSection').querySelector('.results-grid:not(#channelERPs)');if(pooled)pooled.hidden=true;renderSpectralResults(panel,session,state.analysis);return}
 erspRequest++;panel.dataset.explorer='';panel.classList.remove('ersp-results');if(erpTrialView.single){renderERPSingleTrial(panel,session);return}baseDrawChannelERPs();
};
window.addEventListener('resize',drawErspResults);

async function getERPTrial(session){
 const ui=erpTrialView;if(ui.trial?.ordinal===ui.ordinal)return ui.trial;
 const ordinal=ui.ordinal,trial=await api('speller',{action:'review-trial',session_id:session.id,ordinal});
 if(ui===erpTrialView&&ordinal===ui.ordinal){ui.trial=trial;ui.ordinal=trial.ordinal||0;updateERPTrialPosition();}return trial;
}
function updateERPTrialPosition(){
 const ui=erpTrialView,nav=document.querySelector('.erp-trial-controls .artifact-single-trial-nav');if(!nav)return;
 nav.hidden=!ui.single;nav.querySelector('span').textContent=ui.trial?.total?`Trial ${ui.ordinal+1} of ${ui.trial.total}`:'Loading trial…';
 const buttons=nav.querySelectorAll('button');buttons[0].disabled=ui.ordinal<=0;buttons[1].disabled=!ui.trial?.total||ui.ordinal>=ui.trial.total-1;
}
function mountERPTrialControls(row,panel,session){
 row.querySelector('.erp-trial-controls')?.remove();
 const host=personalElement('div',undefined,'erp-trial-controls'),toggle=personalElement('div',undefined,'artifact-view-toggle');
 const change=value=>{erpTrialView.single=value;renderRevision='';render()},move=delta=>{erpTrialView.ordinal=Math.max(0,Math.min((erpTrialView.trial?.total||1)-1,erpTrialView.ordinal+delta));erpTrialView.trial=null;renderRevision='';render()};
 const avg=personalButton('Averages',()=>change(false)),single=personalButton('Single trials',()=>change(true)),switcher=personalButton('',()=>change(!erpTrialView.single));avg.className=single.className='artifact-view-label';avg.setAttribute('aria-pressed',String(!erpTrialView.single));single.setAttribute('aria-pressed',String(erpTrialView.single));switcher.className='artifact-view-switch';switcher.setAttribute('role','switch');switcher.setAttribute('aria-label','Show single trials');switcher.setAttribute('aria-checked',String(erpTrialView.single));switcher.append(personalElement('span'));toggle.append(avg,switcher,single);host.append(toggle);
 const nav=personalElement('div',undefined,'artifact-single-trial-nav');nav.append(personalButton('←',()=>move(-1)),personalElement('span'),personalButton('→',()=>move(1)));host.append(nav);row.prepend(host);updateERPTrialPosition();
 if(!panel.dataset.trialWheel){
  panel.dataset.trialWheel='true';
  listenTrialScroll(panel,()=>erpTrialView.single,delta=>{
   const ui=erpTrialView;
   if(!ui.trial||ui.ordinal+delta<0||ui.ordinal+delta>=ui.trial.total)return;
   ui.ordinal+=delta;renderRevision='';render()
  })
 }
}
async function renderERPSingleTrial(panel,session){
 const ui=erpTrialView,token=++ui.request;panel.hidden=false;
 if(panel.dataset.trialSession!==session.id||!panel.querySelector('canvas[id^="singleERP-"]'))panel.replaceChildren(personalElement('p','Loading trial…','muted'));
 panel.dataset.trialSession=session.id;if($('reviewWindow'))$('reviewWindow').hidden=true;
 const pooled=$('recordSection').querySelector('.results-grid:not(#channelERPs)');if(pooled)pooled.hidden=true;
 try{const trial=await getERPTrial(session);if(ui!==erpTrialView||token!==ui.request||!ui.single||resultSpectralMode!=='voltage')return;panel.replaceChildren();
 for(const [ch,value]of electrodeEntries(trial.channels)){const card=personalElement('section',undefined,'electrode-result ersp-electrode');electrodeGridPosition(card,ch);card.style.setProperty('--electrode-color',colors[boot.channels.indexOf(ch)]);card.append(personalElement('h3',electrodeLabel(ch)),personalElement('p',session.conditions[trial.condition]||trial.label));const plot=document.createElement('canvas');plot.id='singleERP-'+ch;plot.height=260;card.append(plot);panel.append(card);
 const draw=()=>{if(!plot.isConnected)return;const wave=value.wave;if(!wave){const {ctx}=canvas(plot.id);text(ctx,'Trial rejected for this electrode',45,70);return}const range=Math.max(10,...wave.map(Math.abs)),view=axes(plot.id,trial.times[0],trial.times.at(-1),-range,range,'Time from onset (s)','µV');view.ctx.save();view.ctx.beginPath();view.ctx.rect(view.box.l,view.box.t,view.box.r-view.box.l,view.box.b-view.box.t);view.ctx.clip();line(view.ctx,wave.map((v,i)=>[view.x(trial.times[i]),view.y(v)]),colors[Number(trial.condition)],2);view.ctx.restore();drawSpectralOnset(view.ctx,{times:trial.times,kind:'ersp'},view.box,view.x,false)};plot._redraw=draw;draw();
 }if(!trial.total)panel.append(personalElement('p','No saved trials in this recording.'));
 }catch(error){if(ui===erpTrialView&&token===ui.request)panel.replaceChildren(personalElement('p',error.message,'muted'))}
}

// Ignore trackpad jitter and inertial tails. Never capture vertical scrolling.
function listenTrialScroll(host,enabled,move){
 let wheelAt=-Infinity,horizontal=0,lastWheel=0;
 host.addEventListener('wheel',event=>{
  if(event.ctrlKey||!enabled()||!event.target.closest('canvas')||!event.deltaX||Math.abs(event.deltaX)<2*Math.abs(event.deltaY)){horizontal=0;return}
  const now=performance.now();if(now-lastWheel>180)horizontal=0;lastWheel=now;
  event.preventDefault();
  if(now-wheelAt<320)return;
  horizontal+=event.deltaX*(event.deltaMode?18:1);
  if(Math.abs(horizontal)<26)return;
  const dir=Math.sign(horizontal);horizontal=0;wheelAt=now;move(dir);
 },{passive:false});
}
