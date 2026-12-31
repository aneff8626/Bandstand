'use strict';
const $=id=>document.getElementById(id), colors=['#198574','#c78e48','#679bb1','#9b83b0'];
let boot,token,protocol,mode='erp',state,active=false,runID=0,offset=0,clockRTT=Infinity,lastClock=0,audioCtx,lastNotice=0,toastTimer,responseHandler=null,sessionStart=0,baselinePower=[],currentPhase='',renderRevision='',lastPanelRender=0;
// Presentation order is independent of the acquisition array order.
function electrodeLabel(ch){return ({AF7:'Left frontal (AF7)',AF8:'Right frontal (AF8)',TP9:'Left temporal (TP9)',TP10:'Right temporal (TP10)'})[ch]||ch}
function electrodeOrder(ch){const i=['AF7','AF8','TP9','TP10'].indexOf(ch);return i<0?99:i}
function electrodeEntries(channels){return Object.entries(channels||{}).sort((a,b)=>electrodeOrder(a[0])-electrodeOrder(b[0]))}
function electrodeNames(channels){return [...channels].sort((a,b)=>electrodeOrder(a)-electrodeOrder(b))}
function electrodeGridPosition(el,ch){el.style.gridColumn=['AF7','TP9'].includes(ch)?'1':'2';el.style.gridRow=['AF7','AF8'].includes(ch)?'1':'2'}
const categoryNames=['faces','cars','birds','dogs','food','plants','musical instruments','aircraft','chess positions','natural scenes'];
function show(id,on=true){$(id).classList.toggle('hidden',!on)}
function toast(text){$('toast').textContent=text;show('toast');clearTimeout(toastTimer);toastTimer=setTimeout(()=>show('toast',false),6500)}
async function api(path,body){if(window.bandstandReloading&&['start','typing/start','personal/start','developer/start'].includes(path))throw Error('Applying development changes. Please try again shortly.');if(typeof journeyCapture==='function'&&['start','typing/start','personal/start'].includes(path))return journeyCapture(path,body);try{return await rawApi(path,body)}catch(e){if(path.startsWith('account/')&&/Online accounts are temporarily unavailable|Account service unavailable|Saved sign-in is temporarily unavailable/.test(e.message))window.dispatchEvent(new Event('bandstand-cloud-unavailable'));throw e}}
async function rawApi(path,body){if(window.museNative)return window.museNative(path,body);const response=await fetch('/api/'+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json','X-Muse-Token':token},body:JSON.stringify(body)});if(response.status===403)throw Error('This page is out of date. Reload the page and try again.');const data=await response.json();if(!response.ok)throw Error(data.error||'Request failed');return data}
function now(){return (performance.timeOrigin+performance.now())/1000+offset}
async function syncClock(){let best={rtt:Infinity};for(let i=0;i<7;i++){const a=performance.timeOrigin+performance.now(),r=await api('clock'),b=performance.timeOrigin+performance.now();if(b-a<best.rtt)best={rtt:b-a,offset:r.time-(a+b)/2000}}offset=best.offset;clockRTT=best.rtt;lastClock=Date.now();$('clockStatus').textContent=`Clock round trip ${clockRTT.toFixed(1)} ms · physical onset uncalibrated`}
function chosenChannels(){return [...document.querySelectorAll('#electrodes input:checked')].map(n=>n.value)}
const collapsedBrainSections=new Set();
function sectionDisclosure(label,style,open=true){
 const section=personalElement('details',undefined,style);
 section.open=open;section.append(personalElement('summary',label));return section;
}
let paradigmGroup='recommended',brainKind='tf';
function buildProtocols(){
 const all=boot.protocols.filter(p=>p.id!=='speller'&&['erp','tf','bio'].includes(p.mode)),supported=['oddball','reward','alpha'];
 $('protocolCount').textContent='';$('protocols').replaceChildren();
 const filter=personalElement('div',undefined,'paradigm-scope');filter.setAttribute('role','group');filter.setAttribute('aria-label','Paradigm availability');
 const supportedLabel=personalElement('span','Muse supported'),allLabel=personalElement('span','All paradigms'),toggle=personalButton('',()=>{paradigmGroup=paradigmGroup==='all'?'recommended':'all';buildProtocols()});
 toggle.className='paradigm-switch';toggle.setAttribute('role','switch');toggle.setAttribute('aria-label','Show all paradigms');toggle.setAttribute('aria-checked',String(paradigmGroup==='all'));toggle.disabled=active;toggle.append(personalElement('span',undefined,'switch-thumb'));supportedLabel.classList.toggle('selected',paradigmGroup!=='all');allLabel.classList.toggle('selected',paradigmGroup==='all');filter.append(supportedLabel,toggle,allLabel);$('protocols').append(filter);
 for(const [kind,title] of [['tf','Steady state'],['erp','Event-related']]){
 const section=sectionDisclosure(title,'brain-subsection',!collapsedBrainSections.has(kind));
 section.firstChild.className='brain-section-label';
 section.ontoggle=()=>{if(section.isConnected)section.open?collapsedBrainSections.delete(kind):collapsedBrainSections.add(kind)};const grid=personalElement('div',undefined,'activity-list');
 const items=all.filter(p=>p.mode===kind&&(paradigmGroup==='all'||supported.includes(p.id)||['custom','custom_erp'].includes(p.id)));
 for(const p of items){const meta=p.id==='custom_erp'?'Ultra-tentative · Images / audio':p.mode==='erp'?`${p.component} · ${p.window.map(x=>Math.round(x*1000)).join('–')} ms`:`${p.band?.join('–')||''} Hz`;
 grid.append(createActivityRow({id:p.id,title:p.title,meta,description:p.description,advanced:p.notes,disabled:active,onProceed:()=>{chosenActivityTitle=p.title;mode=p.mode;labTypeChosen=true;selectProtocol(p);if(typeof showLabStep==='function')showLabStep('settings');renderCustomSetup(p)}}));}
 section.dataset.kind=kind;section.append(grid);$('protocols').append(section);
 }

}
let customParadigmName='';
function setupNavigation(){
 const setup=document.querySelector('.setup'), notes=document.querySelector('.protocol-notes');
 const nav=document.createElement('nav');nav.className='setup-nav';nav.setAttribute('aria-label','Experiment settings');
 const panes={};for(const [id,title] of [['basic','Setup'],['analysis','Analysis'],['cleaning','Artifacts'],['timing','Display & timing'],['notes','Protocol & help']]){const pane=document.createElement('div');pane.className='setup-pane';pane.id='setup-'+id;panes[id]=pane;const b=document.createElement('button');b.textContent=title;b.type='button';b.onclick=()=>{for(const [key,p]of Object.entries(panes))p.classList.toggle('hidden',key!==id);for(const n of nav.children){n.classList.toggle('active',n===b);n.setAttribute('aria-pressed',String(n===b))}};nav.append(b)}
 const fields=setup.querySelector('.form-grid');panes.basic.append($('protocolDescription'));const basicGrid=document.createElement('div');basicGrid.className='form-grid';basicGrid.append($('trialCount').closest('label'));panes.basic.append(basicGrid);panes.analysis.append(fields,$('bandFields'));
 for(const id of ['customFields','expertiseFields','imageFields','bioFields'])panes.basic.append($(id));
 panes.analysis.append(setup.querySelector('.label'),$('electrodes'),$('electrodeWarning'));
 const details=[...setup.querySelectorAll(':scope > details')];for(const [i,key]of ['cleaning','timing'].entries()){const d=details[i];d.querySelector('summary').remove();panes[key].append(...d.childNodes);d.remove()}
 panes.notes.append(...notes.childNodes);notes.remove();setup.querySelector('.panel-heading').after(nav);for(const p of Object.values(panes))setup.insertBefore(p,setup.querySelector('.start-row'));nav.firstChild.click();
}
function monitorRegions(){
 const regions=state.artifact_regions||[];
 return $('spectrumNotch')?.checked===false?regions:regions.filter(r=>!r.mains_only);
}
function liveArtifactWarnings(){
 const active=(state.artifact_regions||[]).filter(r=>r.active);
 if(!active.length)return [...new Set((state.live_artifacts||[]).map(label=>artifactDescription({label:label.replace(/\*$/,'')})).filter(Boolean))];
 return [...new Set(artifactCaptions(active,boot.channels).map(artifactDescription).filter(Boolean))];
}
function renderArtifacts(){
 for(const q of state.contact||[]){let el=$('contactReadout').querySelector(`[data-channel="${q.channel}"]`);if(!el){el=document.createElement('div');el.dataset.channel=q.channel;el.title=electrodeLabel(q.channel)+' estimated electrode contact';el.append(document.createElement('b'),document.createElement('span'),document.createElement('small'));$('contactReadout').append(el)}el.className='contact-card contact-'+q.level;el.children[0].textContent=electrodeLabel(q.channel);const mains=q.level!=='red'&&!['Probable blink','Eye movement','Muscle'].includes(q.state)&&state.artifact_regions?.some(r=>r.active&&r.mains_only&&r.channels.includes(q.channel));
 if(mains)el.classList.add('contact-yellow');
 el.children[1].textContent=mains?($('spectrumNotch')?.checked===false?'60 Hz interference':'60 Hz · filtered'):(q.state==='?'?'':q.state);el.children[2].textContent=q.p2p==null?'—':`${q.p2p.toFixed(0)} µV peak-to-peak`}

 const m=state.motion;$('motionReadout').textContent=m?.available?`Head motion: ${m.moving?'detected':'below threshold'} · rotation ${m.gyro==null?'—':m.gyro.toFixed(1)+' °/s RMS'} · acceleration variation ${m.acc==null?'—':m.acc.toFixed(3)+' g RMS'}`:'Motion sensors unavailable · EEG alone cannot identify head movement';
 const reasons=liveArtifactWarnings(),label=reasons.join(' · ');for(const [panelId,labelId]of [['signalPanel','signalArtifact'],['stageMetrics','stageArtifact']]){const panel=$(panelId);if(!panel)continue;panel.classList.remove('artifact-active');$(labelId).textContent=label;$(labelId).classList.remove('hidden');$(labelId).classList.toggle('artifact-empty',!reasons.length)}$('stageArtifact').classList.add('hidden');$('stageContact').textContent='Keep still · relax your jaw'}

function selectProtocol(p){if(active)return;$('customBuilder')?.remove();$('customTiming')?.remove();$('customConditionLabels')?.remove();if($('advancedSettings'))$('advancedSettings').open=false;protocol=p;$('trialCount').closest('label').hidden=['custom','custom_erp'].includes(p.id);for(const input of document.querySelectorAll('#thresholds input'))input.value=(p.mode==='erp'?(boot.erp_thresholds||boot.thresholds):boot.thresholds)[input.dataset.name];buildProtocols();$('selectedTitle').textContent=p.title;$('protocolDescription').textContent=p.description;$('trialCount').value=p.trials;$('windowStart').value=p.window[0]*(mode==='erp'?1000:1);$('windowEnd').value=p.window[1]*(mode==='erp'?1000:1);$('windowStart').step=$('windowEnd').step=mode==='erp'?'1':'.1';$('metric').disabled=mode!=='erp';$('metric').value='amplitude';$('bandLow').value=p.band?.[0]||8;$('bandHigh').value=p.band?.[1]||13;$('tfBandPreset').value=['8,13','13,20','20,30'].includes([$ ('bandLow').value,$('bandHigh').value].join(','))?[$('bandLow').value,$('bandHigh').value].join(','):'custom';show('bandFields',false);show('customFields',false);show('expertiseFields',p.id==='expertise');show('imageFields',p.id==='faces'||p.id==='expertise');imageStatus();show('bioFields',mode==='bio');$('trialCount').disabled=mode==='bio'||p.id==='disclosure';$('protocolNotes').textContent=p.notes;$('sources').replaceChildren();for(const k of p.source){const a=document.createElement('a');a.href=boot.sources[k].url;a.target='_blank';a.rel='noreferrer';a.textContent=boot.sources[k].title+' ↗';$('sources').append(a)}for(const n of document.querySelectorAll('#electrodes input'))n.checked=p.channels.includes(n.value);updateElectrodeWarning()}
function updateElectrodeWarning(){show('electrodeWarning',JSON.stringify(chosenChannels())!==JSON.stringify(protocol.channels))}
function setMode(m){if(active||state?.typing?.running)return;mode=m;document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===m&&(!cleanLayoutReady||labTypeChosen)));$('modeCrumb').textContent=m==='erp'?'ERP':m==='tf'?'TIME–FREQUENCY':'BIOFEEDBACK';$('pageTitle').textContent=m==='erp'?'Event-related potentials':m==='tf'?'Time–frequency':'Biofeedback';$('pageSubtitle').textContent='';selectProtocol(boot.protocols.find(p=>p.mode===m))}
function canvas(id){const el=$(id),width=el.clientWidth||600,height=Number(el.dataset.logicalHeight||(el.dataset.logicalHeight=el.getAttribute('height')))||240,dpr=devicePixelRatio||1;if(el.width!==Math.round(width*dpr)||el.height!==Math.round(height*dpr)){el.width=Math.round(width*dpr);el.height=Math.round(height*dpr);el.style.height=height+'px'}const ctx=el.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);return {ctx,w:width,h:height}}
function line(ctx,points,color,width=1,alpha=1){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.globalAlpha=alpha;ctx.beginPath();let broken=true;for(const [x,y] of points){if(!Number.isFinite(y)){broken=true;continue}if(broken){ctx.moveTo(x,y);broken=false}else ctx.lineTo(x,y)}ctx.stroke();ctx.globalAlpha=1}
function text(ctx,s,x,y,color='#829080',size=10){ctx.fillStyle=color;ctx.font=`${size}px -apple-system, sans-serif`;ctx.fillText(s,x,y)}
function artifactRows(region,indices,avg){return avg?(indices.some(i=>region.channels?.includes(boot.channels[i]))?[0]:[]):indices.flatMap((i,j)=>region.channels?.includes(boot.channels[i])?[j]:[])}
function blinkRegion(r){return r.label==='probable blink'||r.label==='Blink'}
function visibleArtifact(r){
 return r.kind==='ocular'||r.offset-r.onset>=.15||blinkRegion(r)||r.label==='signal clipping';
}
function drawArtifactRegions(ctx,w,h,end,compact,indices,avg,muted){
 const left=42,right=w-13,toX=t=>left+(t-end+8)*(w-55)/8,rows=indices.length?(avg?1:indices.length):0,rowH=(h-25)/rows;
 ctx.save();ctx.beginPath();ctx.rect(left,0,right-left,h-25);ctx.clip();
 for(const r of monitorRegions()){if(!visibleArtifact(r)||r.offset<end-8||r.onset>end)continue;
  const affected=artifactRows(r,indices,avg).filter(row=>!muted?.has(boot.channels[indices[row]]));if(!affected.length)continue;
  // Separate non-adjacent affected rows so clean rows never receive a box.
  const groups=[];for(const row of affected){const g=groups.at(-1);if(g&&g.at(-1)===row-1)g.push(row);else groups.push([row])}
  for(const g of groups){const x=toX(r.onset),width=Math.max(2,toX(r.offset)-x),top=g[0]*rowH+18,height=g.length*rowH-20;
   ctx.fillStyle=r.kind==='ocular'?'rgba(207,118,36,0.10)':'rgba(210,45,45,0.10)';ctx.fillRect(x,top,width,height);


  }
 }
 ctx.restore();
}
function layoutAnnotationLabels(items,left,right,measure){
 const gap=8,placed=items.map(item=>({...item,width:measure(item.text)+6})).sort((a,b)=>a.x-b.x);
 const total=placed.reduce((n,p)=>n+p.width,0)+Math.max(0,placed.length-1)*gap;
 if(total>right-left)return {placed:[],overflow:true};
 // Forward packing preserves onset order; backward packing shifts crowded labels left.
 let edge=left;for(const p of placed){p.x=Math.max(edge,Math.min(p.x,right-p.width));edge=p.x+p.width+gap}
 edge=right;for(let i=placed.length-1;i>=0;i--){const p=placed[i];p.x=Math.min(p.x,edge-p.width);edge=p.x-gap}
 return {placed,overflow:false};
}
function artifactDescription(r){
 // Keep the cause separate from signal quality. Clipping or a large step
 // alone cannot establish that the electrode lost contact.
 if(blinkRegion(r))return 'Probable blink';
 if(r.mains_only||r.label==='60 Hz interference')return '60 Hz interference';
 if(/muscle|jaw|facial tension/i.test(r.label))return 'Muscle';
 if(/flat signal|poor contact|^electrode contact$/i.test(r.label))return 'Electrode contact';
 if(/horizontal|lateral/i.test(r.label))return 'Horizontal eye movement';
 if(/unresolved/i.test(r.label))return 'Eye movement';
 if(/vertical eye movement/i.test(r.label))return 'Vertical eye movement';
 if(/head|tongue|speech/i.test(r.label))return r.label;
 if(/data loss/i.test(r.label))return 'Data missing';
 return '';
}
function artifactCaption(r){
 switch(artifactDescription(r)){
  case 'Probable blink':return '👁 blink';
  case 'Horizontal eye movement':return '👁 lateral';
  case 'Vertical eye movement':return '👁 vertical';
  case 'Eye movement':return '👁';
  case '60 Hz interference':return '● 60 Hz';
  case 'Electrode contact':return '●';
  case 'Data missing':return 'Data missing';
  case '':return '';
  default:return '💢';
 }
}
function artifactCaptions(regions,channels){
 // Rolling windows can describe one excursion several ways. Resolve labels
 // on each electrode without clearing any raw quality flags or masks.
 const explanations=regions.filter(r=>r.kind==='ocular'||artifactDescription(r)==='Muscle');
 if(!explanations.length)return regions;
 return regions.filter(r=>{
  const generic=['Contact / electrode noise','Channel noise','signal clipping'].includes(r.label);
  const vague=r.kind==='ocular'&&/unresolved/i.test(r.label);
  if(!generic&&!vague)return true;
  const affected=r.channels.filter(ch=>channels.includes(ch));
  return !affected.length||!affected.every(ch=>explanations.some(e=>{
   if(!e.channels.includes(ch)||e.offset<r.onset||e.onset>r.offset)return false;
   if(vague)return blinkRegion(e)||/horizontal|lateral/i.test(e.label);
   if(r.label==='signal clipping')return r.onset>=e.onset-.08&&r.offset<=e.offset+.08;
   return true;
  }));
 });
}
function drawArtifactLabels(ctx,w,h,end,indices,avg,id,muted){
 const left=42,right=w-13,rows=indices.length?(avg?1:indices.length):0,rowH=(h-25)/rows,details=[];
 ctx.save();ctx.font='600 11px -apple-system, sans-serif';
 for(let row=0;row<rows;row++){
  if(muted?.has(boot.channels[indices[row]]))continue;
  const regions=monitorRegions().filter(r=>visibleArtifact(r)&&r.offset>=end-8&&r.onset<=end&&artifactRows(r,indices,avg).includes(row)).sort((a,b)=>a.onset-b.onset);
  const captions=artifactCaptions(regions,(avg?indices:[indices[row]]).map(i=>boot.channels[i])).filter(artifactCaption);
  const items=captions.map(r=>({text:artifactCaption(r),x:left+(r.onset-end+8)*(w-55)/8,kind:r.kind}));
  if(captions.length||!regions.length)details.push((avg?'AVG':boot.channels[indices[row]])+': '+(captions.map(r=>'#'+r.id+' '+artifactDescription(r)).join('; ')||'No artifacts'));
  let layout=layoutAnnotationLabels(items,left,right,t=>ctx.measureText(t).width);
  // Aggregate identical captions only when individual icons cannot fit. Eye direction survives.
  if(layout.overflow){
   const groups=new Map();
   for(const r of captions){const key=artifactCaption(r);groups.set(key,(groups.get(key)||0)+1)}
   const summary=[...groups].map(([key,n])=>({text:n>1?key+' ×'+n:key,x:left,kind:key.startsWith('👁')?'ocular':'noise'}));
   // A narrow plot can overflow even after grouping. Keep the most
   // informative labels visible; the tooltip still lists every event.
   const priority=p=>p.text.startsWith('👁 blink')?0:p.kind==='ocular'?1:2;
   summary.sort((a,b)=>priority(a)-priority(b));
   while(layout.overflow&&summary.length){
    layout=layoutAnnotationLabels(summary,left,right,t=>ctx.measureText(t).width);
    summary.pop();
   }
  }
  ctx.fillStyle='#f5f7f9';ctx.fillRect(left,row*rowH,w-55,17);
  for(const p of layout.placed){ctx.fillStyle=p.text.startsWith('●')?'#92969b':p.kind==='ocular'?'#8a571f':'#a72424';ctx.fillText(p.text,p.x+3,row*rowH+12)}
 }
 const tooltip=details.join('\n');if($(id).title!==tooltip)$(id).title=tooltip;ctx.restore();
}
function overflowRuns(points,top,bottom){
 const runs=[];for(let i=0;i<points.length;i++){
  const p=points[i];if(!Number.isFinite(p[1])||(p[1]>=top&&p[1]<=bottom))continue;
  const start=i,edge=p[1]<top?top:bottom;
  while(i+1<points.length&&Number.isFinite(points[i+1][1])&&(points[i+1][1]<top||points[i+1][1]>bottom))i++;
  const before=points[start-1],after=points[i+1],last=after&&Number.isFinite(after[1])?after:points[i];
  const path=[];if(before&&Number.isFinite(before[1]))path.push(before);
  path.push([p[0],edge],[last[0],edge]);if(after&&Number.isFinite(after[1]))path.push(after);
  runs.push({start,stop:i,points:path});
 }return runs;
}
// Keep playback local to the EEG stream. WebKit's monotonic clock can
// diverge from the acquisition clock after sleep. Never change event times.
let voltageAnchor=null;
function voltagePlaybackEnd(latest,clock,tick){
 // Use the frame clock between packets. Sync gradually, never jump forward
 // by a packet on every poll or run backward as BLE latency fluctuates.
 const prev=voltageAnchor,buffer=.15;
 if(prev&&latest===prev.latest&&tick-prev.arrival>2000)return null;
 if(!prev||latest<prev.latest||latest-prev.latest>.5||tick-prev.tick>500){
  voltageAnchor={latest,arrival:prev?.latest===latest?prev.arrival:tick,tick,end:latest-buffer};
 }else{
  const dt=Math.max(0,(tick-prev.tick)/1000);
  const error=latest-buffer-prev.end;
  const end=Math.min(latest,prev.end+dt*Math.max(.94,Math.min(1.06,1+.5*error)));
  voltageAnchor={latest,arrival:latest===prev.latest?prev.arrival:tick,tick,end};
 }
 return voltageAnchor.end;
}
// Store paths in CSS pixels relative to the newest acquired sample. Between
// packets the pen, clipping and annotation coordinates stay on the same clock.
function voltagePaths(trace,indices,avg,w,h,gapLimit,range){
 const rows=avg?1:indices.length,rowH=(h-25)/rows,latest=trace.times.at(-1);
 const paths=[],sx=(w-55)/8,scale=(rowH-18)/(2*range);
 const regions=monitorRegions().filter(r=>visibleArtifact(r)&&(r.kind==='noise'||r.kind==='ocular'));
 for(let j=0;j<rows;j++){
  const top=j*rowH+18,bottom=(j+1)*rowH-2,cy=top+(rowH-18)/2;
  const selected=avg?indices:[indices[j]],bad=new Uint8Array(trace.times.length);
  for(const r of regions){
   if(!selected.some(i=>r.channels?.includes(boot.channels[i])))continue;
   for(let k=0;k<trace.times.length;k++){
    const t=trace.times[k];if(t>r.offset)break;
    if(t>=r.onset)bad[k]=1;
   }
  }
  const normal=new Path2D(),artifact=new Path2D(),overflow=new Path2D();
  let previous=null,prevT,prevX,prevY,prevBad;
  for(let k=0;k<trace.times.length;k++){
   const t=trace.times[k],values=trace.values[k];
   let v=0;
   for(const index of selected){
    if(!Number.isFinite(values[index])){v=NaN;break}
    v+=values[index];
   }
   if(!Number.isFinite(v)){previous=null;continue}
   const x=(t-latest)*sx,actual=cy-v*scale/selected.length,y=Math.max(top,Math.min(actual,bottom));
   if(previous!==null&&t>prevT&&t-prevT<=gapLimit){
    const path=prevBad||bad[k]?artifact:y!==actual||prevY===top||prevY===bottom?overflow:normal;
    if(path!==previous)path.moveTo(prevX,prevY);
    path.lineTo(x,y);previous=path;
   }else previous=false;
   prevT=t;prevX=x;prevY=y;prevBad=bad[k];
  }
  paths.push({normal,artifact,overflow,color:colors[avg?0:indices[j]]});
 }
 return paths;
}
function drawTrace(id='trace',compact=false){
 const el=$(id);
 if(!el||el.hidden||!el.getClientRects().length)return;
 const {ctx,w,h}=canvas(id),trace=state?.display_trace||state?.trace;
 // On the headset screen retain every voltage row, even without contact cards.
 const muted=id==='trace'&&$('traceMode').value==='all'?hiddenTraceChannels:null;
 let indices=boot.channels.map((_,i)=>i).filter(i=>muted||!hiddenTraceChannels.has(boot.channels[i]));
 if($('traceMode').value!=='all'){
  const selected=chosenChannels();
  indices=indices.filter(i=>selected.includes(boot.channels[i]));
 }
 const avg=$('traceMode').value==='average',rows=indices.length?(avg?1:indices.length):0,rowH=(h-25)/rows;
 const labels=id==='trace'&&$('voltageChannels');
 if(labels&&labels.hidden===Boolean(muted))labels.hidden=!muted;
 for(let j=0;j<rows;j++){const cy=j*rowH+18+(rowH-18)/2;line(ctx,[[40,cy],[w-12,cy]],'#e5e9e0');if(avg)text(ctx,'AVG',0,cy+3,'#80917f',9);else if(!labels||!muted)electrodeLabel(boot.channels[indices[j]]).split(' ').forEach((part,k)=>text(ctx,part,0,cy-9+k*11,'#80917f',9))}
 for(let j=0;j<=8;j++){const x=42+j*(w-55)/8;line(ctx,[[x,0],[x,h-25]],'#eef0e9');if(!compact)text(ctx,String(j-8)+'s',x-6,h-5)}
 if(!rows){text(ctx,'Select an electrode to show its voltage',52,35);return}
 const latest=trace?.times.at(-1);
 const end=Number.isFinite(latest)&&!state.stale?voltagePlaybackEnd(latest,now(),performance.now()):null;
 if(end===null){if(state.stale||!Number.isFinite(latest))voltageAnchor=null;$(id).title='Waiting for EEG';text(ctx,'Waiting for EEG',52,35);return;}
 const gapLimit=1.75/(state.display_trace?256:128);
 const range=Number($('displayScale')?.value||75);
 const key=[w,h,indices.join(','),avg,range,$('displayLow').value,$('displayHigh').value,
  $('displayHighPass').checked,$('displayLowPass').checked,$('spectrumNotch')?.checked].join('/');
 let cache=el._voltagePaths;
 if(!cache||cache.trace!==trace||cache.key!==key||cache.regions!==state.artifact_regions){
  cache=el._voltagePaths={trace,key,regions:state.artifact_regions,paths:voltagePaths(displayTrace(trace),indices,avg,w,h,gapLimit,range)};
 }
 drawArtifactRegions(ctx,w,h,end,compact,indices,avg,muted);
 ctx.save();ctx.beginPath();ctx.rect(42,0,w-55,h-25);ctx.clip();
 ctx.translate(w-13+(latest-end)*(w-55)/8,0);ctx.lineWidth=1;
 for(const [row,{normal,artifact,overflow,color}] of cache.paths.entries()){
  ctx.strokeStyle=color;
  if(muted?.has(boot.channels[indices[row]])){
   ctx.globalAlpha=.10;ctx.stroke(normal);ctx.stroke(overflow);ctx.stroke(artifact);
   continue;
  }
  ctx.globalAlpha=1;ctx.stroke(normal);
  ctx.globalAlpha=.65;ctx.stroke(overflow);
  ctx.setLineDash([]);ctx.strokeStyle='#ce3737';ctx.globalAlpha=.5;ctx.stroke(artifact);
 }
 ctx.restore();
 drawArtifactLabels(ctx,w,h,end,indices,avg,id,muted);
 
}
function axes(id,xmin,xmax,ymin,ymax,xLabel,yLabel,top=22){const o=canvas(id),{ctx,w,h}=o;const box={l:45,r:w-18,t:top,b:h-42};const limits=setupAxisDrag(id,ymin,ymax,box,yLabel);ymin=limits[0];ymax=limits[1];for(let j=0;j<=4;j++){const y=box.b-j*(box.b-box.t)/4;line(ctx,[[box.l,y],[box.r,y]],'#e8ece4');text(ctx,String(Number((ymin+j*(ymax-ymin)/4).toPrecision(4))),2,y+3)}text(ctx,yLabel,2,11);text(ctx,xLabel,box.l+20,h-7);return {...o,box,x:x=>box.l+(x-xmin)/(xmax-xmin)*(box.r-box.l),y:y=>box.b-(y-ymin)/(ymax-ymin)*(box.b-box.t)}}
// Frame the means with a little headroom. Confidence bands and background
// traces are clipped to this viewport, without changing their underlying data.
function voltageMeanLimit(groups,minimum=1){
 let peak=0;
 for(const g of groups){
  const waves=g.erp&&(g.accepted??minimum)>=minimum?[g.erp.mean]:(g.recent||[]).map(t=>t.wave);
  for(const wave of waves)for(const v of wave)if(Number.isFinite(v))peak=Math.max(peak,Math.abs(v));
 }
 return Math.max(10,Math.ceil(peak*1.12));
}
function drawERP(id='erp',a=state?.analysis){$(id)._redraw=()=>drawERP(id,a);if(!a?.groups){axes(id,-.2,.8,-10,10,'Time from onset (ms)','µV');return}const times=a.times;const saved=id.startsWith('erp-')&&journeyStep==='summary';$(id)._timeDomain=saved?null:[times[0]??-.2,times.at(-1)??.8];const minimum=saved?1:state?.session?.minimum||10;const max=voltageMeanLimit(a.groups,minimum);const v=axes(id,times[0]??-.2,times.at(-1)??.8,-max,max,'Time from onset (ms)','µV'),{ctx,x,y,box}=v;const selectedWindow=(previewReviewWindow&&(!$(id)._reviewChannel||$(id)._reviewChannel===reviewChannel)?previewReviewWindow:null)||(a&&Object.hasOwn(a,'window')?a.window:(selectedResult?.session||state?.session)?.window);if(!saved&&selectedWindow){ctx.fillStyle='#426c9820';ctx.fillRect(x(selectedWindow[0]),box.t,Math.max(2,x(selectedWindow[1])-x(selectedWindow[0])),box.b-box.t)}line(ctx,[[x(0),box.t],[x(0),box.b]],'#9faf9d');for(const t of [-.2,0,.2,.4,.6,.8])if(x(t)<=box.r)text(ctx,String(t*1000),x(t)-8,box.b+16);a.groups.forEach((g,j)=>{const n=g.accepted;ctx.save();ctx.beginPath();ctx.rect(box.l,box.t,box.r-box.l,box.b-box.t);ctx.clip();(typeof resultsPlotOptions==='undefined'||journeyStep!=='summary'||resultsPlotOptions.trials?g.recent:[]).forEach((t,i)=>line(ctx,t.wave.map((v,k)=>[x(times[k]),y(v)]),colors[j],.7,.025+.065*(i+1)/g.recent.length));if(n>=minimum&&g.erp){const gmean=g.erp.mean,ci=(typeof resultsPlotOptions==='undefined'||journeyStep!=='summary'||resultsPlotOptions.ci?g.erp.ci95:null)||gmean.map(()=>0);ctx.beginPath();gmean.forEach((value,k)=>{const px=x(times[k]),py=y(value+ci[k]);k?ctx.lineTo(px,py):ctx.moveTo(px,py)});for(let k=gmean.length-1;k>=0;k--)ctx.lineTo(x(times[k]),y(gmean[k]-ci[k]));ctx.closePath();ctx.globalAlpha=.15;ctx.fillStyle=colors[j];ctx.fill();ctx.globalAlpha=1;line(ctx,gmean.map((v,k)=>[x(times[k]),y(v)]),colors[j],2)}ctx.restore();text(ctx,`${g.label}: n=${n}`,55+j*(v.box.r-55)/a.groups.length,12,colors[j],10)});if(saved)bindVoltageSelection($(id),ctx,box,x,times);else if(typeof pointStatsOverlay==='function')pointStatsOverlay(id,v)}
function drawLiveERPs(){
 $('stageTrace').hidden=state?.session?.protocol==='alpha';
 if(state?.session?.mode==='tf'){$('stageERP').hidden=true;$('stageStats').textContent='';drawTFChannels('stageChannelERPs',state.analysis,state.session,true);return}
 const panel=$('stageChannelERPs'),entries=electrodeEntries(state?.analysis?.channels);
 const isERP=state?.session?.mode==='erp';panel.hidden=!isERP;
 $('stageERP').hidden=isERP;
 if(!isERP){drawERP('stageERP');return}
 const signature=state.session.id+'/'+entries.map(([ch])=>ch).join('/');
 if(panel.dataset.channels!==signature){panel.replaceChildren();panel.dataset.channels=signature;
  for(const [ch]of entries){const section=document.createElement('section'),h=document.createElement('h4'),plot=document.createElement('canvas'),note=document.createElement('p');
   h.textContent=electrodeLabel(ch)+' · stimulus-locked response';plot.id='stageERP-'+ch;plot.setAttribute('height','170');note.id='stageERPStatus-'+ch;section.append(h,plot,note);panel.append(section)}
 }
 for(const [ch,a]of entries){drawERP('stageERP-'+ch,a);const minimum=state.session.minimum||10;
  $('stageERPStatus-'+ch).textContent=a.groups.map(g=>g.label+': '+g.accepted+' usable / '+g.rejected+' rejected'+(g.accepted>=minimum?' · average shown':' · individual trials, average at '+minimum)).join(' | ');
 }
 $('stageStats').textContent=entries.length?'Thin lines: recent usable trials. Bold lines: condition averages at the minimum. Scale follows averages; large individual trials may extend beyond the plot.':'Waiting for the first completed trial.';
}
function drawChannelERPs(){
 syncReviewWindow();
 if(typeof renderSpellerSummary==='function')renderSpellerSummary();
 if(state.session?.protocol==='speller')return;
 let panel=$('channelERPs');if(!panel){panel=document.createElement('section');panel.id='channelERPs';panel.className='results-grid';$('recordSection').querySelector('.results-grid').before(panel)}
 panel.hidden=state.session?.protocol==='speller'&&typeof spellerResultView!=='undefined'&&spellerResultView==='pattern';
 if(state.session?.mode==='tf'){$('recordSection').querySelector('.results-grid:not(#channelERPs)').hidden=true;drawTFChannels('channelERPs',state.analysis,state.session);return}
 panel.dataset.tfKey='';panel.querySelectorAll('.info-dot').forEach(b=>b._helpDialog?.remove());panel.replaceChildren();$('recordSection').querySelector('.results-grid:not(#channelERPs)').hidden=state.session?.mode==='erp';const entries=electrodeEntries(state.analysis?.channels);if(state.session?.mode==='tf'){$('recordSection').querySelector('.results-grid:not(#channelERPs)').hidden=true;drawTFChannels('channelERPs',state.analysis,state.session);return}if(state.session?.mode!=='erp')return;
 for(const [channel,a]of entries){const card=document.createElement('section');card.className='panel electrode-result';card.style.setProperty('--electrode-color',colors[boot.channels.indexOf(channel)]||'#9070b5');electrodeGridPosition(card,channel);const h=document.createElement('h2');h.textContent=electrodeLabel(channel)+(state.session?.protocol==='reward'?' · feedback-locked response':' · stimulus-locked response');const plot=document.createElement('canvas');plot.id='erp-'+channel;plot.setAttribute('height','300');card.append(h,plot);panel.append(card);drawERP(plot.id,a)}
 if(entries.length)$('erpTitle').textContent='Pooled response · all selected channels usable';
}
const fmtP=p=>p<.001?'p < .001':'p = '+p.toFixed(3);
// Task behaviour (flanker accuracy/RT, reward choices, biofeedback math) from analysis.behavior.
function renderBehavior(a){let box=$('behaviorSummary');if(!box){box=document.createElement('section');box.id='behaviorSummary';box.className='panel';$('recordSection').prepend(box)}const b=a?.behavior;box.hidden=!b;if(!b)return;const h=document.createElement('h2'),t=document.createElement('table'),note=document.createElement('p');note.className='muted';note.textContent=b.note;const pct=v=>v==null?'–':Math.round(v*100)+'%',ms=v=>v==null?'–':Math.round(v)+' ms';let head,rows;if(b.kind==='flanker'){h.textContent='Task behaviour';head=['Condition','Trials','Correct','Errors','Missed','Median correct RT'];rows=b.conditions.map(c=>[c.label,c.presented,pct(c.accuracy),c.errors,c.missed,ms(c.median_rt_ms)]);if(b.congruency_rt_ms!=null)note.textContent=`Congruency effect: incongruent median RT is ${Math.abs(Math.round(b.congruency_rt_ms))} ms ${b.congruency_rt_ms>=0?'slower':'faster'}. `+b.note}else if(b.kind==='reward'){h.textContent='Choice behaviour';head=['Choice','Times chosen','Wins','Win rate','Median choice time'];rows=b.by_choice.map(r=>[r.choice,r.n,r.wins,pct(r.win_rate),ms(r.median_rt_ms)]);note.textContent=`${b.choices} choices, ${b.skipped} skipped, blue chosen ${pct(b.blue_proportion)}. `+b.note}else{h.textContent='Math performance';head=['Test','Problems','Correct','Accuracy','Median response time'];rows=b.phases.map(r=>[r.label,r.problems,r.correct,pct(r.accuracy),ms(r.median_rt_ms)])}const tr=document.createElement('tr');head.forEach(x=>{const th=document.createElement('th');th.textContent=x;tr.append(th)});t.append(tr);rows.forEach(r=>{const row=document.createElement('tr');r.forEach(x=>{const td=document.createElement('td');td.textContent=x;row.append(td)});t.append(row)});box.replaceChildren(h,t,note)}
function drawStats(id='stats',a=state?.analysis,noteId='statsText'){$(id)._redraw=()=>drawStats(id,a,noteId);if(!a?.groups){axes(id,0,3,-10,10,'Condition','µV');return}const vals=a.groups.flatMap(g=>[...g.features,...(g.segment_features||[])]),db=a.unit==='dB'&&vals.length,low=db?Math.min(...vals):Math.min(0,...vals),high=db?Math.max(...vals):Math.max(1,...vals),pad=Math.max(high-low,1e-6)*.2;const {ctx,x,y,box}=axes(id,0,a.groups.length+1,low-pad,high+pad,'Condition',a.unit);a.groups.forEach((g,j)=>{const px=x(j+1);ctx.save();ctx.beginPath();ctx.rect(box.l,box.t,box.r-box.l,box.b-box.t);ctx.clip();(g.segment_features||g.features).forEach((v,i)=>{ctx.beginPath();ctx.fillStyle=colors[j];ctx.globalAlpha=.55;ctx.arc(px+Math.sin(i*7.1)*22,y(v),3,0,Math.PI*2);ctx.fill()});ctx.globalAlpha=1;if(g.accepted>=10){line(ctx,[[px,y(g.mean-g.se)],[px,y(g.mean+g.se)]],colors[j],2);for(const z of [g.mean-g.se,g.mean+g.se])line(ctx,[[px-8,y(z)],[px+8,y(z)]],colors[j],2);line(ctx,[[px-15,y(g.mean)],[px+15,y(g.mean)]],colors[j],3)}ctx.restore();text(ctx,g.label.length>22?g.label.slice(0,21)+'…':g.label,px-40,box.b+17,colors[j])});const s=a.stats;if(s.ready){const yy=box.t+3;line(ctx,[[x(1),yy+7],[x(1),yy],[x(2),yy],[x(2),yy+7]],'#5d735e');text(ctx,s.label,(x(1)+x(2))/2-7,yy-3);$(noteId).textContent=`Exploratory · ${s.label} · ${fmtP(s.p)} · t(${s.df.toFixed(1)}) = ${s.t.toFixed(3)} · means ± SE · uncorrected`;}else $(noteId).textContent=s.reason;}
function heatmap(id,tf,difference=false){const {ctx,w,h}=canvas(id);if(!tf?.times.length){text(ctx,'Waiting for usable blocks',35,90);return}const rows=tf.power_db,cols=tf.times.length,vals=rows.flat().filter(Number.isFinite),limit=difference?Math.max(1,...vals.map(Math.abs)):null,lo=difference?-limit:Math.min(...vals),hi=difference?limit:Math.max(...vals);const left=30,top=10,cw=(w-45)/cols;
 const [floor,ceil]=chartAxis($(id),'tf-hz',2,40,{l:left,t:top,b:h-35},()=>heatmap(id,tf,difference));
 const ch=(h-45)*38/(ceil-floor)/rows.length,origin=top+(ceil-40)*(h-45)/(ceil-floor);
 ctx.save();ctx.beginPath();ctx.rect(left,top,w-45,h-45);ctx.clip();for(let i=0;i<rows.length;i++)for(let j=0;j<cols;j++){if(rows[i][j]===null)continue;const v=(rows[i][j]-lo)/(hi-lo||1);ctx.fillStyle=difference?`hsl(${v<.5?210:30}, ${Math.abs(v-.5)*170}%, ${93-Math.abs(v-.5)*85}%)`:`hsl(${180-v*145}, ${35+v*35}%, ${94-v*58}%)`;ctx.fillRect(left+j*cw,origin+(rows.length-1-i)*ch,cw+1,ch+1)}if(typeof pointStatsMapOverlay==='function')pointStatsMapOverlay(id,tf,{ctx,left,top:origin,cw,ch});ctx.restore();text(ctx,String(+ceil.toFixed(1)),0,18);text(ctx,+floor.toFixed(1)+' Hz',0,h-37);text(ctx,`${tf.times[0].toFixed(1)} → ${tf.times.at(-1).toFixed(1)} seconds`,left,h-18);text(ctx,`${lo.toFixed(1)} to ${hi.toFixed(1)} dB`,left,h-3);}
// One writer for the button. The journey timer and results must not replace
// the current Bluetooth model with a generic streaming label.
function renderMuseButton(button,live,windowsPreview,now=performance.now()){
 const {source,stale,status}=live, sim=source==='simulation';
 const offline=stale||['disconnected','connecting','reconnecting','scanning'].includes(status.state);
 const streaming=!sim&&!offline;
 const blocked=['authorization_unavailable','bluetooth_unavailable','bridge_missing','bluetooth_error','error'].includes(status.state);
 // Discovery can briefly attach to a peripheral and immediately resume
 // scanning. Keep the current prompt through those short-lived attempts.
 const trying=!sim&&offline&&['connecting','subscribing','connected','reconnecting'].includes(status.state);
 if(!trying)button.attachStart=null;
 else if(button.attachStart==null)button.attachStart=now;
 const attaching=trying&&now-button.attachStart>=600;
 const idle=status.state==='disconnected';
 if(sim||streaming||(idle&&!button.requested)){
  button.searchStart=null;button.requested=false;button.offered=false;
 }else if(button.searchStart==null)button.searchStart=now;
 // Offer alternatives without interrupting the scan or hiding a late connection.
 const delayed=button.searchStart!=null&&now-button.searchStart>=3000;
 const busy=!sim&&offline&&!blocked&&(attaching||button.requested);
 const mode=sim?'demo':streaming?'stream':busy?'search':'connect';
 const offer=!sim&&offline&&(blocked||delayed);
 const label=sim?'Synthetic EEG':streaming?'● '+(status.model?status.model+' · ':'')+'Streaming':
  busy?(attaching?'Connecting to headset…':'Searching for headset…'):'Click to connect headset';
 const title=streaming?'Headset options':sim?'Switch to a headset':busy?'Connection options':
  windowsPreview?'Connect Muse · experimental':'';
 if(button.textContent!==label)button.textContent=label;
 if(button.title!==title)button.title=title;
 button.disabled=false;
 button.classList.toggle('connection-loading',busy);
 button.setAttribute('aria-busy',String(busy));
 const changed=mode!==button.mode;
 button.mode=mode;
 return {mode,changed,offer,blocked,attaching};
}
function setSourceMenu(open){
 $('sourceActions').hidden=!open;
 $('connectMuse').setAttribute('aria-expanded',String(open));
}
function sourceLocked(live){
 return Boolean(active||personalBusy||developerPhase||developerBusy||live?.session?.running||live?.developer?.recording||live?.typing?.running);
}
function updateSourceControl(live){
 const button=$('connectMuse'),preview=$('previewSource'),disconnect=$('disconnectMuse'),retry=$('retryMuse');
 const {mode,changed,offer,blocked,attaching}=renderMuseButton(button,live,boot?.capabilities?.windows_preview);
 const locked=sourceLocked(live);
 if(changed)setSourceMenu(false);
 const streaming=mode==='stream',demo=mode==='demo';
 disconnect.hidden=demo||(!streaming&&!attaching&&mode!=='search');
 retry.hidden=demo||streaming;
 $('switchMuse').hidden=!streaming||!window.museNative||boot?.capabilities?.windows_preview===true;
 $('switchMuse').disabled=locked;
 disconnect.disabled=preview.disabled=retry.disabled=locked;
 preview.hidden=streaming;
 const link=demo?'Use headset':'Try synthetic EEG';
 if(preview.textContent!==link)preview.textContent=link;
 const message=locked?'Stop and save before changing the EEG source.':
  live.status.state==='bluetooth_error'?'Couldn’t connect to a headset.':
  blocked?(live.status.state==='authorization_unavailable'?'Allow Bluetooth access for Bandstand.':'Bluetooth is unavailable.'):
  offer?(attaching?'Still connecting to your headset…':'Still searching. Make sure your headset is on and nearby.'):
  mode==='search'?'Looking for a nearby headset…':'';
 const note=$('sourceNote');
 if(note.textContent!==message)note.textContent=message;
 note.hidden=!message;
 if(offer&&!button.offered&&!locked&&(journeyStep==='headset'||button.requested)){
  button.offered=true;setSourceMenu(true);
 }
}
function initSourceControl(){
 const control=$('sourceControl'),button=$('connectMuse'),menu=$('sourceActions');
 const dismiss=()=>setSourceMenu(false);
 document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!control.contains(e.target))dismiss()});
 control.addEventListener('focusout',e=>{if(e.relatedTarget&&!control.contains(e.relatedTarget))dismiss()});
 control.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden){dismiss();button.focus();e.stopPropagation()}});
 let pending=false;
 async function change(action){
  if(pending)return;
  if(action!=='connect'&&sourceLocked(state)){toast('Stop and save before changing the EEG source.');return}
  pending=true;dismiss();
  try{
   if(action==='disconnect'){
    button.requested=false;
    await api('bluetooth_disconnect',{});
   }
   else if(action==='demo')await api('source',{source:'simulation'});
   else{
    if(action==='live')await api('source',{source:'live'});
    // macOS restarts discovery on connect, but an outstanding peripheral
    // attachment or a Windows scan must first be cancelled.
    const windowsRetry=action==='retry'&&boot?.capabilities?.windows_preview;
    if(action==='retry'&&(windowsRetry||['connecting','subscribing','connected','reconnecting'].includes(state.status.state))){
     await api('bluetooth_disconnect',{});
    }
    button.searchStart=performance.now();button.requested=true;button.offered=false;
    for(let attempt=0;;attempt++){
     try{await api('bluetooth_connect',action==='switch'?{switchHeadset:true}:{});break}
     catch(e){
      if(!windowsRetry||attempt>=15||!e.message.includes('Bluetooth is busy'))throw e;
      await new Promise(resolve=>setTimeout(resolve,100));
     }
    }
   }
   state=await api('state');render();
  }catch(e){
   toast(e.message);
   if(['connect','live','retry','switch'].includes(action)){
    button.requested=false;updateSourceControl(state);setSourceMenu(true);
   }
  }finally{pending=false}
 }
 $('previewSource').onclick=()=>change(button.mode==='demo'?'live':'demo');
 $('switchMuse').onclick=()=>change('switch');
 $('retryMuse').onclick=()=>change('retry');
 $('disconnectMuse').onclick=()=>change('disconnect');
 button.onclick=()=>button.mode==='connect'?change('connect'):setSourceMenu(menu.hidden);
}
function render(){if(!state)return;const acquisitionState=state;
 updateSourceControl(acquisitionState);
 if(typeof refreshOptics==='function')refreshOptics();
 const diag=$('signalDiagnostics'),opt=state.athena;
 if(diag&&diag.closest('dialog[open]')){
  const d=opt?.diagnostics;
  diag.textContent=opt?'Muse S Athena · '+opt.eeg_samples+' EEG samples · '+(state.packet_loss||0)+' missing · '+opt.channels+' optical channels · '+opt.optical_samples+' optical samples buffered · '+opt.optical_missing+' missing':'';
  if(d)diag.textContent+='\nFrame counter jumps '+d.frame_jumps+' · malformed '+d.malformed+' · unknown blocks '+d.unknown+(d.last_unknown?' (last '+d.last_unknown+')':'')+
   ' · skipped EEG blocks '+d.skipped+' (clock resync: '+(opt.clock_skips||0)+')'+'\nEEG gaps '+d.gaps+' · within 50 ms after status '+d.near_status+' · after parse issue '+d.near_parse;
  diag.textContent+=(opt?'\n':'')+'Display · '+displayFPS+' frames/s · longest frame '+displayWorst+' ms';
 }
 if(!active&&selectedResult)state={...state,...selectedResult};const sim=state.source==='simulation',noSignal=state.stale||state.status.state==='disconnected';if(document.activeElement!==$('source'))$('source').value=state.source;show('simulationBanner',sim);if(sim){const injected=boot.simulation_effects?.[(state.session||{}).protocol||protocol?.id];$('simulationBanner').textContent='SIMULATION • All signals and effects are synthetic. This is not a headset recording.'+(injected?' Simulated here: '+injected:'')}$('sourcePill').textContent=sim?'SIMULATION':'LIVE SOURCE';$('connectionTitle').textContent=sim?'Simulation is running':state.status.state==='authorization_unavailable'?'Bluetooth access is unavailable':noSignal?'Click to connect Bluetooth':'Device connected, streaming';$('connectionMessage').textContent=!sim&&!noSignal?((state.status.model?state.status.model+' · ':'')+'Receiving live EEG on four channels.'):state.status.message||'';$('connectionDot').classList.toggle('good',!noSignal);document.querySelector('.connection').classList.toggle('needs-connection',noSignal);if(noSignal&&state.status.state==='scanning')$('connectionMessage').textContent='Searching automatically. Turn on your headset nearby and disconnect it from Mind Monitor or other apps. The signal will appear here when connected.';$('contacts').replaceChildren();for(const ch of boot.channels){const q=(state.contact||[]).find(q=>q.channel===ch);const d=document.createElement('div');d.className='contact contact-'+(q?.level||'red');d.innerHTML='<i></i>';d.append(document.createTextNode(electrodeLabel(ch)));d.title=q?.state||'No signal';$('contacts').append(d)}$('readiness').textContent=state.stale?'Waiting for data':state.quality.every(q=>q.state==='good')?'Signal available · review contact':'Adjust fit and inspect signal';show('traceEmpty',state.stale);$('loss').textContent=state.stale?'No recent samples':`256 Hz · ${state.packet_loss} missing samples (packet counter)`;renderArtifacts();renderDeveloper();renderPreflight();if(typeof renderTyping==='function')renderTyping();
 if(state.session){show('recordSection');if(!state.session.running&&typeof mountSessionActions==='function'&&$('experimentResults').dataset.actionSession!==state.session.id)mountSessionActions($('experimentResults'),{...state.session,recordType:'lab',date:state.session.started},()=>{selectedResult=null;showResultsBrowser('library')});$('sessionSummary').textContent=`${state.session.title} · ${state.session.source.toUpperCase()} · ${state.session.running?'Recording':'Saved'} · ${state.session.id}`;show('tfPanel',state.session.mode==='bio');$('erpTitle').textContent=state.session.mode==='erp'?'Stimulus-locked response':'Block-locked filtered EEG';const a=state.analysis;const revision=`${state.session.id}/${a.trial_count}/${a.pending}/${a.statistics_revision||0}/${JSON.stringify(a.behavior||null)}/${state.session.speller_text||''}/${state.session.speller_history?.length||0}`;if(revision!==renderRevision){renderRevision=revision;renderBehavior(a);if(!a.spectral){drawERP();drawStats()}drawChannelERPs();{const erpPanel=$('erp').closest('section');if(erpPanel)erpPanel.hidden=state.session.mode==='bio'}heatmap('tfA',a.groups?.[0]?.tf);heatmap('tfB',a.groups?.[1]?.tf);heatmap('tfDiff',a.tf_difference,true);$('tfLabelA').textContent=a.groups?.[0]?.label||'A';$('tfLabelB').textContent=a.groups?.[1]?.label||'B';$('counts').hidden=state.session.mode!=='bio';$('counts').replaceChildren();a.groups?.forEach((g,i)=>{const d=document.createElement('div');d.style.color=colors[i];d.textContent=`${g.label} · ${g.accepted} accepted / ${g.rejected} rejected`;$('counts').append(d)});$('rejections').replaceChildren();(a.spectral?a.rejections:a.channels?Object.entries(a.channels).flatMap(([channel,v])=>v.rejections.map(r=>({...r,channel}))):a.rejections||[]).forEach(r=>{const d=document.createElement('div');d.textContent=`${r.channel?r.channel+' · ':''}Trial ${r.index+1} · ${r.condition}: ${r.reasons.join('; ')}`;$('rejections').append(d)});$('trialProgress').textContent=`${a.trial_count} processed · ${a.pending} pending`;$('stageTrials').textContent=['oddball','auditory','reward'].includes(state.session.protocol)?'':['erp','tf'].includes(state.session.mode)?Object.entries(a.channels||{}).map(([ch,v])=>ch+': '+v.groups.map(g=>g.label+' '+g.accepted).join(' / ')).join(' · '):a.groups?.map(g=>`${g.label}: ${g.accepted} usable`).join(' · ')||'';}
 }
 if(active){if(state.stale&&Date.now()-sessionStart>3000){endRun('signal lost');toast('Recording stopped because EEG data stopped. Data were saved.')}const a=state.analysis;$('stageStats').textContent=a?.stats?.ready?`Exploratory ${fmtP(a.stats.p)} (${a.stats.label})`:a?.stats?.reason||'Waiting for trials';drawLiveERPs();if(currentPhase==='baseline'&&state.band?.valid)baselinePower.push(state.band.value);if(currentPhase==='training'){const value=state.band?.value,base=baselinePower.length?baselinePower.reduce((a,b)=>a+b)/baselinePower.length:0;const valid=state.band?.valid&&base>0;$('bioValue').textContent=valid?`${value.toFixed(1)} µV² · ${((value/base-1)*100).toFixed(0)}% vs baseline`:'Feedback paused · improve signal';if(valid)$('bioFill').style.width=Math.max(0,Math.min(100,50*value/base))+'%';}}
 state=acquisitionState;
}
let displayFrames=0,displayFrameStart=performance.now(),displayFPS=0;
let displayWorst=0,framePeak=0,framePrevious=0;
function animateSignals(){
 // A transient chart error must not cancel all subsequent frames.
 requestAnimationFrame(animateSignals);
 if(!state||!boot||document.hidden||journeyStep==='summary'){framePrevious=0;return}
 const t=performance.now();
 if(!framePrevious){displayFrameStart=t;framePeak=displayFrames=0}
 else framePeak=Math.max(framePeak,t-framePrevious);
 framePrevious=t;
 const artifactRun=document.body.dataset.area==='trainer'&&journeyStep==='run';
 if(artifactRun){drawDeveloperCue()}else{drawTrace();
  if(typeof drawLiveSpectrum==='function'&&(!$('liveSpectrum')?.hidden||$('spectralSurface')?.hidden===false))drawLiveSpectrum();
  if(typeof drawMotionTraces==='function')drawMotionTraces();
  drawActivityPreview();drawDeveloperCue();
  if(typeof drawTrainingSpectrum==='function')drawTrainingSpectrum();
  if(active)drawTrace('stageTrace',true);
 }
 displayFrames++;
 if(t-displayFrameStart>=1000){
  displayFPS=Math.round(displayFrames*1000/(t-displayFrameStart));
  displayWorst=Math.round(framePeak);framePeak=displayFrames=0;displayFrameStart=t;
  $('renderRate').textContent=`Display: ${displayFPS} frames/s · 150 ms playback buffer · acquisition: 256 samples/s`;
 }
}
let lastDisplayError='';
function headsetPreviewRequest(){
 if(typeof journeyStep==='undefined'||journeyStep!=='headset'||active||!$('showEEG'))return;
 const frequency=$('motionTrace')?.dataset.mode==='spectral';
 const raw=!frequency&&$('showRawSensors').checked,motion=$('showMotion').checked;
 const spectrum=!!$('showEEG').checked&&(!$('liveSpectrum').hidden||$('spectralSurface')?.hidden===false);
 return {preview:{after:state?.display_trace?.times?.at(-1)??null,
  motion:raw||(!frequency&&motion),motion_spectrum:frequency&&motion,spectrum_seconds:frequency?spectrumSeconds():8,spectrum}};
}
function joinDisplaySamples(previous,update){
 if(!Number.isFinite(update?.after))return update;
 if(!previous?.times?.length||Math.abs(previous.times.at(-1)-update.after)>=1e-6)return null;
 if(!update.times.length)return previous;
 const trace={};
 for(const field of ['times','values','notched']){
  trace[field]=previous[field].concat(update[field]).slice(-2176);
 }
 return trace;
}
async function readLiveState(){
 const request=headsetPreviewRequest(),previous=state?.display_trace;
 const next=await api('state',request);
 if(request&&next.display_trace){
  next.display_trace=joinDisplaySamples(previous,next.display_trace);
  if(!next.display_trace)return api('state');
 }
 return next;
}
async function poll(){
 try{
  try{state=await readLiveState()}
  catch(e){
   if(typeof setSourceMenu==='function')setSourceMenu(false);
   $('connectMuse').textContent='Local service unavailable · retrying…';$('connectMuse').disabled=true;
   $('connectMuse').classList.remove('connection-loading');$('connectMuse').setAttribute('aria-busy','false');
   $('connectionTitle').textContent='Local server unavailable';$('connectionMessage').textContent=e.message;
   if(active){active=false;runID++;show('stage',false);toast('Local server disconnected. Presentation stopped.')}
   return;
  }
  if(performance.now()-lastPanelRender>100){
   const acquisitionState=state;
   try{render();lastPanelRender=performance.now();lastDisplayError='';if(typeof finishStartup==='function')finishStartup()}
   catch(e){
    console.error('Bandstand display update failed:',e);
    if(lastDisplayError!==e.message){toast('Display update failed: '+e.message);lastDisplayError=e.message;}
   }finally{state=acquisitionState}
  }
 }finally{setTimeout(poll,50)}
}

function config(){const scale=mode==='erp'?1000:1,thresholds={};document.querySelectorAll('#thresholds input').forEach(n=>thresholds[n.dataset.name]=Number(n.value));return {...customConfig(),custom_title:paradigmGroup==='custom'?customParadigmName:'',protocol:protocol.id,channels:chosenChannels(),trials:Number($('trialCount').value),minimum:Number($('minimum').value),metric:$('metric').value,window:[Number($('windowStart').value)/scale,Number($('windowEnd').value)/scale],band:[Number($('bandLow').value),Number($('bandHigh').value)],conditions:[$('conditionA').value,$('conditionB').value],expertise:[$('expertHigh').value,$('expertLow').value],thresholds,training_seconds:Number($('trainingSeconds').value),calibration:{distance_cm:Number($('distance').value),screen_width_cm:Number($('screenWidth').value),visual_angle_deg:Number($('angle').value),screen_css_pixels:screen.width,device_pixel_ratio:devicePixelRatio,audio_gain:['auditory','alpha'].includes(protocol?.id)?audioGain():Number($('audioGain').value),clock_roundtrip_ms:clockRTT,physical_calibration:false}}}
const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
async function delay(ms,id){const start=performance.now();await new Promise(r=>setTimeout(r,ms));if(!active||id!==runID)throw Error('cancelled');if(performance.now()-start-ms>100)await marker({kind:'timing_issue',reason:'browser timer delayed',delay_ms:performance.now()-start-ms});}
async function marker(e){return api('event',{...e,onset:e.onset??now(),clock_rtt_ms:clockRTT})}
function clearStimulus(){const s=$('stimulus');s.replaceChildren();s.style.width='';s.style.height='';s.style.borderRadius='';s.style.background='';s.style.fontSize='70px';s.style.color='black';s.textContent='+'}
function sizePx(){const c=config().calibration;return Math.max(30,Math.min(innerHeight*.65,innerWidth*.42,2*c.distance_cm*Math.tan(c.visual_angle_deg*Math.PI/360)*c.screen_css_pixels/c.screen_width_cm))}
async function present(item,session,content){await frame();clearStimulus();const el=$('stimulus');if(typeof content==='function')content(el);else el.textContent=content;const onset=now();await marker({kind:'stimulus',index:item.index,condition_index:item.condition_index,onset,asset:item.asset||null,planned_duration_ms:item.duration});return onset}
async function fixation(ms,id){await frame();clearStimulus();await delay(ms,id)}
// Linear Web Audio gain. 0.2 is the documented ceiling; larger values risk uncomfortable or unsafe volume.
const MAX_AUDIO_GAIN=.2;
function audioGain(){const v=Number($('audioGain').value);if($('audioGain').value===''||!Number.isFinite(v)||v<=0||v>MAX_AUDIO_GAIN)throw Error(`Audio gain must be above 0 and at most ${MAX_AUDIO_GAIN}.`);return v}
function tone(freq,duration,gain,at){gain=Math.min(Math.max(Number(gain)||0,0),MAX_AUDIO_GAIN);const osc=audioCtx.createOscillator(),vol=audioCtx.createGain();osc.frequency.value=freq;osc.connect(vol);vol.connect(audioCtx.destination);vol.gain.setValueAtTime(0,at);vol.gain.linearRampToValueAtTime(gain,at+.005);vol.gain.setValueAtTime(gain,at+duration-.005);vol.gain.linearRampToValueAtTime(0,at+duration);osc.start(at);osc.stop(at+duration)}
function audioOnset(at){if(audioCtx.getOutputTimestamp){const t=audioCtx.getOutputTimestamp();if(t.performanceTime>0)return(performance.timeOrigin+t.performanceTime+(at-t.contextTime)*1000)/1000+offset}return now()+(at-audioCtx.currentTime)+(audioCtx.baseLatency||0)+(audioCtx.outputLatency||0)}
let cancelResponse=null;
async function keyResponse(timeout,id){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{responseHandler=null;cancelResponse=null;active&&id===runID?resolve(null):reject(Error('cancelled'))},timeout);cancelResponse=()=>{clearTimeout(timer);responseHandler=null;cancelResponse=null;reject(Error('cancelled'))};responseHandler=key=>{if(!['ArrowLeft','ArrowRight'].includes(key))return;clearTimeout(timer);responseHandler=null;cancelResponse=null;resolve({key,onset:now()})}})}
// Reproducible draws for the reward task (mulberry32 seeded with the session seed).
let rewardRandom=null;
function seededRandom(seed){let a=seed>>>0;return()=>{a=a+0x6D2B79F5>>>0;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}}
function participantInstruction(id){return {
 oddball:'Silently count blue circles.',
 auditory:'Silently count the higher-pitched tones.',
 faces:'Look at each picture.',
 expertise:'Look at each picture.',
 flanker:'Press ← or → to match the middle arrow.',
 reward:'Choose a square with ← or →. Try to win.',
 disclosure:'Your answers appear LIVE to the audience as you type. Enter: next question. Skip: no explanation needed. Participation and skipping do not affect grades. Avoid names or identifying details. Four 30-second blocks; keep your head still and gaze on the keyboard or screen.',
 alpha:'Low tone: close your eyes. High tone: open your eyes.',
 theta:'Rest, or silently subtract 7 repeatedly, as shown. Keep your eyes open.',
 custom:'Follow the condition shown on screen.',
 biofeedback:'Answer the sums, then follow the on-screen cues.'
}[id]||'Follow the on-screen cues.'}
async function erpRun(session,id){const images={};for(const t of session.plan)if(t.asset&&!images[t.asset]){const im=new Image();im.src='/stimuli/'+t.asset;await im.decode();images[t.asset]=im}let responseForTrial=null;for(const item of session.plan){if(!active||id!==runID)throw Error('cancelled');$('stageProgress').textContent=`Trial ${item.index+1} / ${session.plan.length}`;if(item.index>0&&item.index%40===0){$('stimulus').textContent='Blink & relax';$('stageInstruction').textContent='Ten-second break';await delay(10000,id)}$('stageInstruction').textContent='';await fixation(item.isi,id);let onset,markItem=item;
 if(session.protocol==='reward'){if(rewardRandom?.id!==session.id)rewardRandom={id:session.id,next:seededRandom(session.seed)};const blueLeft=rewardRandom.next()<.5;await frame();$('stimulus').textContent=blueLeft?'🟦     🟩':'🟩     🟦';$('stageInstruction').textContent='Choose a square with ← or →.';await frame();const choiceShown=now();const response=await keyResponse(10000,id);if(!response){await marker({kind:'note',index:item.index,note:'No choice; trial skipped'});continue}const blue=(response.key==='ArrowLeft')===blueLeft;const pWin=blue?.6:.1,win=rewardRandom.next()<pWin;await marker({kind:'response',index:item.index,...response,choice:blue?'blue':'green',rt_ms:(response.onset-choiceShown)*1000,p_win:pWin,outcome:win?'win':'loss'});await fixation(300+rewardRandom.next()*200,id);markItem={...item,condition_index:win?1:0};$('stageInstruction').textContent='Feedback';onset=await present(markItem,session,win?'$':'0');
 }else if(session.protocol==='auditory'){clearStimulus();const at=audioCtx.currentTime+.08;tone(item.condition_index?1500:1000,.1,audioGain(),at);onset=audioOnset(at);await marker({kind:'stimulus',index:item.index,condition_index:item.condition_index,onset,audio_scheduled_time:at,planned_duration_ms:100});await delay(Math.max(0,(onset-now())*1000),id);
 }else if(session.protocol==='oddball'){onset=await present(item,session,el=>{const n=sizePx();el.textContent='';el.style.width=n+'px';el.style.height=n+'px';el.style.minHeight='0';el.style.borderRadius='50%';el.style.background=item.condition_index?'rgb(0,0,255)':'rgb(0,255,0)'});
 }else if(session.protocol==='flanker'){const center=item.direction==='left'?'←':'→',other=item.condition_index?(center==='←'?'→':'←'):center;onset=await present(item,session,other+other+center+other+other);responseForTrial=keyResponse(item.duration+item.isi-60,id).then(async r=>{if(r)await marker({kind:'response',index:item.index,...r,rt_ms:(r.onset-onset)*1000,correct:r.key===(item.direction==='left'?'ArrowLeft':'ArrowRight')})});
 }else{onset=await present(item,session,el=>{const im=images[item.asset].cloneNode();im.style.width=sizePx()+'px';im.style.height=sizePx()+'px';el.textContent='';el.append(im)})}
 await delay(Math.max(0,item.duration-(now()-onset)*1000),id);await frame();clearStimulus();await marker({kind:'offset',index:item.index,onset:now()});if(responseForTrial){await responseForTrial;responseForTrial=null}
 }await delay(1100,id)}
async function tfRun(session,id){if(session.protocol==='disclosure')return disclosureRun(session,id);for(const item of session.plan){$('stageProgress').textContent=`Block ${item.index+1} / ${session.plan.length}`;await fixation(item.isi,id);const label=session.conditions[item.condition_index];$('stageInstruction').textContent=session.protocol==='theta'?(item.condition_index?'Silently subtract 7 repeatedly. Keep your eyes open.':'Rest with your eyes open.'):'Follow the condition shown.';let message=label;if(session.protocol==='theta'&&item.condition_index)message=`${item.number} − 7 − 7 …`;if(session.protocol==='alpha'){tone(item.condition_index?500:1000,.25,audioGain(),audioCtx.currentTime+.02);$('stageInstruction').textContent=item.condition_index?'Close your eyes until the high tone.':'Keep your eyes open until the low tone.'}const onset=await present(item,session,message);await delay(Math.max(0,item.duration-(now()-onset)*1000),id);await marker({kind:'offset',index:item.index});}if(session.protocol==='alpha')tone(1000,.3,audioGain(),audioCtx.currentTime+.02);await delay(100,id)}
async function mathTest(phase,id){currentPhase=phase;await marker({kind:'phase',phase});show('behaviorBox');$('stageInstruction').textContent='Answer as accurately and quickly as you can.';for(let i=0;i<5;i++){if(!active||id!==runID)throw Error('cancelled');const a=10+Math.floor(Math.random()*80),b=10+Math.floor(Math.random()*80);$('stimulus').textContent=`${a} + ${b}`;$('mathAnswer').value='';$('mathAnswer').focus();const start=now();const answer=await new Promise(resolve=>{$('mathSubmit').onclick=()=>resolve($('mathAnswer').value);$('mathAnswer').onkeydown=e=>{if(e.key==='Enter')resolve($('mathAnswer').value)}});if(!active||id!==runID)throw Error('cancelled');await marker({kind:'behavior',phase,problem:`${a}+${b}`,answer,correct:Number(answer)===a+b&&answer!=='',rt_ms:(now()-start)*1000})}show('behaviorBox',false)}
async function bioRun(session,id){baselinePower=[];await mathTest('pre',id);let index=0;for(const phase of ['baseline','training','postbaseline']){currentPhase=phase;await marker({kind:'phase',phase});$('stageInstruction').textContent=phase==='training'?'Try to raise the bar. Keep still with eyes open.':'Rest with your eyes open.';$('stimulus').textContent=phase==='training'?'Alpha feedback':'Quiet rest';show('bioMeter',phase==='training');if(phase==='training'){for(let sec=session.training_seconds;sec>0;sec--){$('stageProgress').textContent=`Training · ${sec}s remaining`;await delay(1000,id)}$('stageProgress').textContent=''}else{for(let block=0;block<6;block++){await delay(2000,id);const item={index:index++,condition_index:phase==='baseline'?0:1,duration:8000};await present(item,session,'Quiet rest');await delay(8000,id)}}}show('bioMeter',false);await mathTest('post',id);currentPhase='';}
function setPreflightText(id,value){const el=$(id);if(el.textContent!==value)el.textContent=value}
function renderPreflight(){
 if(!$('preflight').open||!state)return;
 const contacts=boot.channels.map(channel=>(state.contact||[]).find(q=>q.channel===channel)||{channel,level:'red',state:'No signal'});
 const warnings=liveArtifactWarnings(),noisy=state.stale||contacts.some(q=>q.level!=='green')||warnings.length>0;
 for(const q of contacts){let el=$('preflightChannels').querySelector(`[data-channel="${q.channel}"]`);if(!el){el=document.createElement('span');el.dataset.channel=q.channel;$('preflightChannels').append(el)}const status=state.stale?'No signal':q.level==='green'?'Ready':q.state;el.className='preflight-channel '+(state.stale?'red':q.level);const label=q.channel+' · '+status;if(el.textContent!==label)el.textContent=label;}
 setPreflightText('preflightWarning',state.stale?'No EEG signal — click here to troubleshoot':noisy?'Signal quality alert — click for details':'Channels ready — details');
 setPreflightText('preflightDetails',[...contacts.map(q=>q.channel+': '+(state.stale?'No signal':q.state)),...warnings].join(' · '));
 if(!preflightStarting){preflightOverride=preflightOverride||Boolean(noisy&&!state.stale)||preflightContactRejected;setPreflightText('confirmStart',preflightOverride?'Continue anyway':'Start recording');if($('confirmStart').disabled!==Boolean(state.stale))$('confirmStart').disabled=Boolean(state.stale)}
}
let preflightOverride=false,preflightStarting=false,preflightContactRejected=false;
async function beginRun(){if(preflightStarting)return;const approvedNoisyStart=preflightOverride;preflightStarting=true;$('confirmStart').disabled=true;$('confirmStart').textContent='Starting recording…';try{if(!audioCtx)audioCtx=new AudioContext();await audioCtx.resume();await syncClock();const c=config();c.allow_noisy_start=approvedNoisyStart;if(!c.channels.length)throw Error('Select an electrode');if(!Number.isFinite(c.calibration.distance_cm)||c.calibration.distance_cm<=0||c.calibration.screen_width_cm<=0||c.calibration.visual_angle_deg<=0)throw Error('Enter valid display measurements');const session=await api('start',c);$('preflight').close();active=true;const id=++runID;sessionStart=Date.now();selectedResult=null;if($('resultExperiment'))$('resultExperiment').value='';updateResultExports();if(typeof journeySetStep==='function'){journeyRun=true;journeySetStep('run')};show('stage');show('stop');$('start').disabled=true;$('source').disabled=true;buildProtocols();$('stageSource').textContent=session.source==='simulation'?'SIMULATION · SYNTHETIC EEG':'LIVE MUSE RECORDING';await showRunTaskIntro(participantInstruction(protocol.id),id);await fixation(2000,id);if(session.custom_design)await customRun(session,id);else if(mode==='erp')await erpRun(session,id);else if(mode==='tf')await tfRun(session,id);else await bioRun(session,id);if(active&&id===runID)await endRun('completed');}catch(e){if(e.message!=='cancelled'){if(!active&&$('preflight').open){$('preflightQuality').textContent=e.message;$('preflightQuality').hidden=false;if(e.message.startsWith('Improve contact before recording:')){preflightContactRejected=true;preflightOverride=true;$('confirmStart').textContent='Continue anyway'}}else toast(e.message);if(active)await endRun('error: '+e.message)}}finally{preflightStarting=false;renderPreflight()}}
async function endRun(reason='stopped by participant',strict=false){cancelResponse?.();if($('headsetSetup'))$('headsetSetup').open=false;active=false;runID++;responseHandler=null;show('stage',false);show('bioMeter',false);show('behaviorBox',false);show('stop',false);$('start').disabled=false;$('source').disabled=false;buildProtocols();if(document.fullscreenElement)await document.exitFullscreen().catch(()=>{});try{await api('stop',{reason});state=await api('state');if(typeof shareCompletedERP==='function')void shareCompletedERP(state.session);await refreshResultSessions();render();if(typeof journeySetStep==='function')journeySetStep('summary');$('recordSection').scrollIntoView({behavior:'smooth'});toast(reason==='completed'?'Session complete. Data saved locally.':'Session ended. Available data saved locally.')}catch(e){if(strict){active=true;throw e}toast(e.message)}}
// Photographic tasks show their image counts in Setup and open the library from there.
function imageStatus(){const status=$('imageStatus');if(!status||!protocol||!['faces','expertise'].includes(protocol.id))return;const counts={};(boot.assets||[]).forEach(a=>counts[a.category]=(counts[a.category]||0)+1);const cats=protocol.id==='faces'?['faces','cars']:[$('expertHigh').value,$('expertLow').value];status.textContent=cats.map(c=>`${c}: ${counts[c]||0} of 20 images`).join(' · ')+(cats.every(c=>(counts[c]||0)>=20)?' — ready.':' — import at least 20 distinct images per category before starting.')}
async function openLibrary(){$('library').showModal();const c=await api('bootstrap');boot.assets=c.assets;const counts={};c.assets.forEach(a=>counts[a.category]=(counts[a.category]||0)+1);$('libraryAssets').textContent=Object.entries(counts).map(([k,v])=>`${k}: ${v} images`).join(' · ')||'No photographic sets imported yet.';imageStatus()}
async function importImages(){const files=[...$('importFiles').files];if(!files.length)return toast('Select image files first');$('importButton').disabled=true;let n=0;try{for(const file of files){const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file)});await api('import',{category:$('importCategory').value,source:$('importSource').value,license:$('importLicense').value,name:file.name,data});n++;$('importStatus').textContent=`Imported ${n} / ${files.length}`;}await openLibrary()}catch(e){$('importStatus').textContent=`Imported ${n}. ${e.message}`}finally{$('importButton').disabled=false}}
let developerLast='',developerQueue=[],developerBusy=false,developerCueKey='',developerPhase=null,developerTimer=null,developerAudio=[];
const developerInstructions={
 look_up_down:'Alternate your gaze UP and DOWN on each short tick, starting UP. Keep your head still. Continue until the long beep, then look at the center +.',
 saccade:'Alternate your gaze LEFT and RIGHT on each short tick, starting LEFT. Keep your head still. Continue until the long beep, then look at the center +.',
 blink:'Look at the center +. Blink once on each short tick: 10 blinks, two seconds apart. Stop at the long beep.',
 jaw_clench:'Gently CLENCH on the first tick, RELAX on the next, and repeat every second. Keep your eyes centered and head still. Stop at the long beep.',
 tongue_movement:'Move your tongue LEFT then RIGHT inside your closed mouth on alternating ticks. Start LEFT. Keep your jaw and head still. Stop at the long beep.',
 head_rotation:'Turn your head gently LEFT then RIGHT on alternating ticks. Start LEFT and use a small comfortable range. Stop at the long beep and face the center.'
};
function developerBeep(freq,duration,at){
 const osc=audioCtx.createOscillator(),gain=audioCtx.createGain();osc.frequency.value=freq;osc.connect(gain);gain.connect(audioCtx.destination);
 gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(.04,at+.005);gain.gain.setValueAtTime(.04,at+duration-.01);gain.gain.linearRampToValueAtTime(0,at+duration);osc.start(at);osc.stop(at+duration);developerAudio.push(osc);
}
function cancelDeveloperGuidance(){clearTimeout(developerTimer);developerTimer=null;developerPhase=null;developerQueue=[];for(const osc of developerAudio)try{osc.stop()}catch{}developerAudio=[];}
function scheduleDeveloperAudio(c){
 developerAudio=[];const at=t=>audioCtx.currentTime+t-now();
 for(let i=3;i>0;i--)developerBeep(440,.07,Math.max(audioCtx.currentTime,at(c.action_onset-i)));
 for(let i=0;i<20;i++)if(c.action!=='blink'||i%2===0)developerBeep(850,.045,Math.max(audioCtx.currentTime,at(c.action_onset+i)));
 developerBeep(500,.7,Math.max(audioCtx.currentTime,at(c.ends)));
}
function drawDeveloperCue(){drawArtifactTrainerCue();}
async function startNextDeveloper(){
 if(developerBusy||!developerQueue.length)return;
 const action=developerQueue.shift();developerPhase={kind:'read',action,until:now()+8};
 $('developerInstruction').textContent=developerInstructions[action];
 developerTimer=setTimeout(async()=>{
  developerPhase=null;developerBusy=true;
  try{state.developer=await api('developer/start',{action});developerCueKey='';scheduleDeveloperAudio(state.developer.capture)}catch(e){cancelDeveloperGuidance();toast(e.message)}finally{developerBusy=false}
 },8000);
}
function renderDeveloper(){renderArtifactTrainer();}
function initDeveloper(){initArtifactTrainer();}
async function init(){boot=await api('bootstrap');token=boot.token;const requestedSource=new URLSearchParams(location.search);if(requestedSource.has('preview'))await api('source',{source:'simulation'});else if(requestedSource.has('live'))await api('source',{source:'live'});for(const ch of boot.channels){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=ch;input.onchange=updateElectrodeWarning;label.append(input,document.createTextNode(electrodeLabel(ch)));$('electrodes').append(label)}const thresholdLabels={peak_to_peak:'Peak-to-peak (µV)',step:'Max step / sample (µV)',blink:'Frontal blink range (µV)',flat_std:'Flat signal SD (µV)',clip:'Clipping magnitude (µV)',muscle_rms:'High-frequency RMS (µV)',muscle_ratio:'25–45 / 1–45 Hz power ratio'};for(const [name,value]of Object.entries(boot.thresholds)){const label=document.createElement('label');label.textContent=thresholdLabels[name];const input=document.createElement('input');input.type='number';input.step='.1';input.min='.01';input.value=value;input.dataset.name=name;label.append(input);$('thresholds').append(label)}for(const id of ['expertHigh','expertLow','importCategory'])for(const c of categoryNames){const o=document.createElement('option');o.value=c;o.textContent=c;$(id).append(o)}$('expertHigh').value='birds';$('expertLow').value='cars';document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));initSourceControl();$('source').onchange=async()=>{try{await api('source',{source:$('source').value});}catch(e){toast(e.message);$('source').value=state.source}};$('start').onclick=()=>{preflightOverride=false;preflightContactRejected=false;$('preflightInstruction').textContent=participantInstruction(protocol.id);$('preflightQuality').hidden=true;$('preflightTroubleshoot').open=false;$('preflight').showModal();$('cancelPreflight').focus({preventScroll:true});renderPreflight()};$('confirmStart').onclick=beginRun;$('cancelPreflight').onclick=()=>$('preflight').close();$('stop').onclick=()=>endRun();$('stageStop').onclick=()=>endRun();$('libraryNav').onclick=openLibrary;$('closeLibrary').onclick=async()=>{$('library').close();try{boot.assets=(await api('bootstrap')).assets}catch{}imageStatus()};$('openImageLibrary').onclick=openLibrary;$('expertHigh').onchange=imageStatus;$('expertLow').onchange=imageStatus;$('importButton').onclick=importImages;$('testTone').onclick=async()=>{try{if(!audioCtx)audioCtx=new AudioContext();await audioCtx.resume();tone(1000,.3,audioGain(),audioCtx.currentTime+.05);toast('Test tone played at this gain. Lower it if it was uncomfortable.')}catch(e){toast(e.message)}};$('sessionsNav').onclick=async()=>{try{const sessions=await api('sessions');$('historyList').replaceChildren();for(const s of sessions){const p=document.createElement('p'),a=document.createElement('a');a.href='/api/archive/'+s.id;a.textContent=`${s.title} · ${s.source} · ${new Date(s.started*1000).toLocaleString()} · Download ZIP`;p.append(a);$('historyList').append(p)}if(!sessions.length)$('historyList').textContent='Your recordings will appear here.';$('history').showModal()}catch(e){toast(e.message)}};$('closeHistory').onclick=()=>$('history').close();document.addEventListener('keydown',e=>{if(active&&e.key==='Escape'){e.preventDefault();endRun()}else if(active&&responseHandler){e.preventDefault();responseHandler(e.key)}});document.addEventListener('visibilitychange',()=>{if(active&&document.hidden)marker({kind:'timing_issue',reason:'tab hidden'}).finally(()=>endRun('presentation tab hidden'))});window.addEventListener('beforeunload',e=>{if(active){e.preventDefault();e.returnValue=''}});window.addEventListener('resize',()=>{renderRevision='';render()});
 const metrics=document.createElement('div');metrics.id='stageMetrics';metrics.innerHTML='<h3>Live EEG</h3><canvas id="stageTrace" height="240"></canvas><div id="stageChannelERPs"></div><canvas id="stageERP" height="170"></canvas><p id="stageStats"></p><small>* Signal was unclear. Labels are provisional.</small><div id="stageArtifact" class="artifact-label hidden" role="status"></div>';$('stage').append(metrics);setupNavigation();initWorkspace();initDeveloper();setMode('erp');if(typeof selectTypingView==='function')selectTypingView(true);await initEnrollment();await initPersonal();initCleanLayout();await syncClock();poll();requestAnimationFrame(animateSignals);setInterval(()=>{if(!active)syncClock().catch(()=>{})},60000)}
document.addEventListener('click',async e=>{const a=e.target.closest('a');if(window.museNative&&a?.getAttribute('href')?.startsWith('/api/')){e.preventDefault();try{const r=await window.museNative(a.getAttribute('href').slice(5));toast(r.message||'Export saved.')}catch(err){toast(err.message)}}});
function startupFailed(e){if(typeof startupProblem==='function')startupProblem(e.message);$('connectMuse').textContent='Startup failed · reopen Bandstand';$('connectMuse').disabled=true;$('connectMuse').classList.remove('connection-loading');$('connectMuse').setAttribute('aria-busy','false');$('connectionTitle').textContent='Bandstand could not finish starting';$('connectionMessage').textContent=e.message;toast(e.message)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>init().catch(startupFailed),{once:true});else init().catch(startupFailed);

$('tfBandPreset').onchange=()=>{if($('tfBandPreset').value!=='custom')[$('bandLow').value,$('bandHigh').value]=$('tfBandPreset').value.split(',')};
for(const id of ['bandLow','bandHigh'])$(id).addEventListener('input',()=>{$('tfBandPreset').value='custom'});
