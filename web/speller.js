let stopSpellerForNavigation=null;
/* Experimental 6×6 row/column speller. Target cues never enter spelling predictions. */
let spellerRunning=false;
let spellerResultView='voltage';
function spellerInferenceAvailability({view,trained,patternReport,patternTraining=false,patternReason='',calibrated,fitError=''}){
 const patternAvailable=calibrated>=8&&patternReport?.quality?.total===calibrated&&!patternTraining;
 if(view==='pattern')return {available:patternAvailable,reason:patternAvailable?'':patternTraining?'Decoder evidence is still fitting. Wait here or switch to Voltage.':patternReason||'Not enough usable EEG to fit decoder evidence. Adjust headset contact and add calibration letters.'};
 const available=Boolean(trained)&&trained.quality?.total===calibrated;
 return {available,reason:available?'':(fitError||'No voltage decoder could be fitted from the usable EEG.')+(patternAvailable?' Decoder evidence is available; select it to try that model.':' Adjust headset contact and add calibration letters.')};
}
function renderSpellerEvidence(host,report){
 const ns='http://www.w3.org/2000/svg',seen=new Set();
 for(const [ch,rows]of electrodeEntries(report?.evidence||{AF7:[],AF8:[],TP9:[],TP10:[]})){
  seen.add(ch);let card=[...host.children].find(n=>n.dataset.channel===ch);
  if(!card){card=document.createElement('div');card.dataset.channel=ch;host.append(card)}
  const title=personalElement('strong',electrodeLabel(ch));const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 300 140');svg.setAttribute('aria-label',ch+' held-out decoder evidence');
  const add=(tag,attrs,text)=>{const node=document.createElementNS(ns,tag);for(const [k,v]of Object.entries(attrs))node.setAttribute(k,v);if(text!==undefined)node.textContent=text;svg.append(node);return node};
  const auto=Math.max(1,...rows.flatMap(r=>[Math.abs(r.attended),Math.abs(r.unattended)]));
  const max=chartAxis(svg,'evidence-'+ch,-auto,auto,{l:35,t:20,b:110},()=>renderSpellerEvidence(host,report),'symmetric')[1],y=v=>65-v/max*45;
  const marks=document.createElementNS(ns,'svg');marks.setAttribute('y','20');marks.setAttribute('height','90');marks.setAttribute('width','300');marks.setAttribute('viewBox','0 20 300 90');svg.append(marks);
  add('line',{x1:35,x2:285,y1:65,y2:65,stroke:'#aab5c0','stroke-dasharray':'3 3'});
  for(const v of [-max,0,max])add('text',{x:1,y:y(v)+3,'font-size':9},v.toFixed(1));
  for(const [i,r]of rows.entries()){const dx=Math.sin(i*7)*10;marks.append(add('line',{x1:95+dx,x2:225+dx,y1:y(r.unattended),y2:y(r.attended),stroke:'#9aa9b5',opacity:.35}));for(const [k,x,c]of [['unattended',95,'#268f86'],['attended',225,'#cd922f']])marks.append(add('circle',{cx:x+dx,cy:y(r[k]),r:3,fill:c}))}
  add('text',{x:60,y:130,'font-size':10,fill:'#268f86'},'Unattended');add('text',{x:197,y:130,'font-size':10,fill:'#b27b20'},'Attended');
  if(!rows.length)add('text',{x:40,y:45,'font-size':10},report?'No usable held-out evidence':'Available after four calibration letters');
  card.replaceChildren(title,svg);
 }
 for(const node of [...host.children])if(!seen.has(node.dataset.channel))node.remove();
}
function prepareSpeller(){
 if(!personalLeave())return;
 personalRoute('bci');
 preparePersonalActivity('P300 speller','Calibrate, then select letters with EEG',()=>startSpeller());
 journeySetStep('setup');
}
function spellerEvidence(p){
 return Number.isFinite(p.row_margin)&&Number.isFinite(p.column_margin)?`Row gap ${p.row_margin.toFixed(2)} · column gap ${p.column_margin.toFixed(2)}`:'Evidence scores unavailable';
}
function spellerLetter(symbol,correct,i,select){
 const status=correct===true?'correct':correct===false?'incorrect':'unrated';
 const glyph=symbol===' '?'␣':symbol,label='Letter '+(i+1)+', '+(symbol===' '?'space':symbol)+', '+status;
 const el=select?personalButton(glyph,select):personalElement('span',glyph);
 el.className='speller-letter';el.dataset.verdict=status;el.title=label;el.setAttribute('aria-label',label);
 return el;
}
function drawFlashMarkers(ctx,box,x,offsets,average=false,map=false,conditions=[]){
 ctx.save();ctx.font='10px system-ui';ctx.textAlign='center';
 const points=[0,...(offsets||[])].map(x).filter(px=>px>=box.l&&px<=box.r);
 points.forEach((px,i)=>{
  const color=i?'#67727e':'#433452';
  if(map)line(ctx,[[px,box.t],[px,box.b]],'#ffffffcc',3.5);
  line(ctx,[[px,box.t],[px,box.b]],color,i?1:1.7);
  const left=i?(points[i-1]+px)/2:box.l,right=i+1<points.length?(points[i+1]+px)/2:box.r;
  const kind=conditions[i],label=i===0?'Flash':i===1?'Next flash':'Flash +'+i;
  const status=kind===1?'attended':kind===0?'unattended':average?'mixed':'';
  const usable=right-left-3,tx=Math.max(left+usable/2,Math.min(px,right-usable/2));
  ctx.fillStyle=color;ctx.fillText(label,tx,box.t-(status?18:7),usable);
  if(status)ctx.fillText('('+status+')',tx,box.t-5,usable);
 });ctx.restore();
}
function renderSpellerCharts(host,data){
   // Retain each electrode container: removing all graphs briefly collapses
   // the page and clamps the user's scroll position on every repetition.
   const seen=new Set();
   for(const [ch,conditions]of electrodeEntries(data.channels)){
    const box=document.createElement('div');const title=document.createElement('strong');title.textContent=electrodeLabel(ch)+' · ';for(const [k,c]of conditions.entries()){const label=document.createElement('span');label.style.color=k?'#b27b20':'#268f86';label.textContent=`${c.n} ${k?'attended':'unattended / '}`;title.append(label)}if(data.windows?.[ch]){const interval=document.createElement('small');interval.textContent=' · '+data.windows[ch].join('–')+' ms';title.append(interval)}box.append(title);
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 300 115');const max=chartAxis(svg,'live-p300-'+ch,-15,15,{l:23,t:8,b:98},()=>renderSpellerCharts(host,data),'symmetric')[1];
    svg.setAttribute('aria-label',`${ch} calibration ERP, −200 to 800 milliseconds, ±${max.toFixed(1)} microvolts`);
    if(!conditions.some(c=>c.mean.length)){const empty=document.createElementNS(ns,'text');empty.setAttribute('x','24');empty.setAttribute('y','53');empty.setAttribute('font-size','10');empty.textContent='No usable calibration EEG';svg.append(empty)}
    if(data.windows?.[ch]){const band=document.createElementNS(ns,'rect');const [lo,hi]=data.windows[ch];band.setAttribute('x',20+270*(lo+200)/1000);band.setAttribute('y','8');band.setAttribute('width',270*(hi-lo)/1000);band.setAttribute('height','90');band.setAttribute('fill','#426c9818');svg.append(band)}
    [0,...(data.flash_offsets||[])].forEach((delay,i)=>{
     const pos=20+270*(delay+.2),marker=document.createElementNS(ns,'line');
     for(const [k,v]of Object.entries({x1:pos,x2:pos,y1:8,y2:98,stroke:i?'#929ba6':'#433452','stroke-width':i?1:1.6}))marker.setAttribute(k,v);
     svg.append(marker);
     if(i<2){const label=document.createElementNS(ns,'text');label.setAttribute('x',pos+3);label.setAttribute('y',7);label.setAttribute('font-size','8');label.setAttribute('fill',i?'#737f8d':'#433452');label.textContent=i?'Next flash':'Flash';svg.append(label)}
    });
    const xy=(v,i,n)=>`${20+270*i/(n-1)},${Math.max(8,Math.min(98,53-v*45/max))}`;
    for(const [k,c]of conditions.entries())if(c.mean.length){
     const color=k?'#cd922f':'#268f86';
     if(c.ci.length){const band=document.createElementNS(ns,'polygon');band.setAttribute('points',c.mean.map((v,i)=>xy(v+c.ci[i],i,c.mean.length)).concat(c.mean.map((v,i)=>xy(v-c.ci[i],i,c.mean.length)).reverse()).join(' '));band.setAttribute('fill',color);band.setAttribute('opacity','.14');svg.append(band)}
     const line=document.createElementNS(ns,'polyline');line.setAttribute('points',c.mean.map((v,i)=>xy(v,i,c.mean.length)).join(' '));line.setAttribute('fill','none');line.setAttribute('stroke',color);line.setAttribute('stroke-width','2');svg.append(line)
    }
    for(const [x,y,text]of [[20,112,'−200'],[74,112,'0'],[144,112,'300 ms'],[236,112,'600 ms'],[0,15,String(+max.toFixed(1))],[0,56,'0'],[0,97,'−'+(+max.toFixed(1))]]){const t=document.createElementNS(ns,'text');t.setAttribute('x',x);t.setAttribute('y',y);t.setAttribute('font-size','8');t.textContent=text;svg.append(t)}box.append(svg);seen.add(ch);
    const existing=[...host.children].find(node=>node.dataset.channel===ch);
    if(existing)existing.replaceChildren(...box.childNodes);
    else{box.dataset.channel=ch;host.append(box)}
   }
   for(const node of [...host.children])if(!seen.has(node.dataset.channel))node.remove();
}

async function startSpeller(){
 if(personalBusy)return;
 personalRoute('bci');chosenActivityTitle='P300 speller';selectedResult=null;renderRevision='';
 let session,ended=false,index=0,group=0,busy=false,view='voltage',lastChart=null,patternReport=null,patternTimer=null,patternBusy=false,patternTraining=false,patternReason='',fitError='',phase='calibration',calibrated=0,trained=null,spelled='',decisionReady=false,lastWarningKey='';
 const inferenceAvailability=()=>spellerInferenceAvailability({view,trained,patternReport,patternTraining,patternReason,calibrated,fitError});
 let updateActions=()=>{};
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ123456789 ';
 const dialog=document.createElement('section');dialog.className='speller-run';dialog.id='spellerRun';
 dialog.innerHTML='<header><div class="speller-phases" aria-label="Spelling phases"><span data-phase="calibration" aria-current="step"><b>1</b> Calibration</span><i aria-hidden="true">→</i><span data-phase="inference"><b>2</b> Inference</span></div><span class="speller-source"></span><button class="speller-end">End & save</button></header><div class="speller-layout"><section class="speller-task"><h2 class="speller-cue">Preparing EEG…</h2><p class="speller-cue-detail"></p><progress max="8" value="0"></progress><div class="speller-decision" hidden><p class="speller-warning" role="status"></p><div class="speller-actions"></div></div><div class="speller-inferred" hidden><label class="speller-output-label">Inferred spelling</label><output class="speller-output" aria-label="Inferred spelling" aria-live="polite">—</output><p class="speller-evidence muted"></p><div class="speller-inference-actions"></div></div><div class="speller-grid"></div><p class="speller-status" role="status"></p></section><div class="speller-analysis"><p class="speller-validation"></p><details open><summary>Calibration responses <span title="Unattended: teal. Attended: gold; these labels indicate the instruction, not measured attention. Every usable flash counts equally. Shading shows an approximate 95% interval across calibration letters for each condition (at least two letters). The −200 to 0 ms baseline includes earlier flash responses. Each electrode is screened independently. These are calibration responses, not proof of spelling accuracy.">?</span></summary><div class="speller-erps"></div></details><details><summary>How this works</summary><p>Attend to one letter and silently count its flashes. Eight calibration letters train a local classifier using an interval of 100–400 ms selected for each electrode within 100–800 ms. Inner held-out letters select its duration and position; separate outer held-out letters assess accuracy. Muse spelling accuracy is unvalidated. Flash timing uses software timestamps; physical screen and Bluetooth latency are uncalibrated. Output and EEG stay local. Stop if flashing is uncomfortable.</p><a href="https://pubmed.ncbi.nlm.nih.gov/16792299/" target="_blank" rel="noopener">P300 spelling method</a></details></div></div>';
 const q=s=>dialog.querySelector(s),cells=[];
 const tabs=personalElement('div',undefined,'live-view-tabs');q('.speller-analysis').prepend(tabs);
 const patternNote=personalElement('p',undefined,'muted');tabs.after(patternNote);
 const repaint=()=>{if(view==='pattern')renderSpellerEvidence(q('.speller-erps'),patternReport);else if(lastChart)renderSpellerCharts(q('.speller-erps'),lastChart);for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.mode===view));const quality=view==='pattern'?patternReport?.quality:lastChart?.quality;q('.speller-validation').textContent=quality?`${quality.correct} / ${quality.total} held-out letters correct · AUC ${quality.auc===null?'unavailable':quality.auc.toFixed(2)}`:'';patternNote.textContent=view==='pattern'?(patternReport?patternReport.label+' · held-out letter means · higher = more attended-like':'Collecting calibration for pattern analysis…'):'';patternNote.title=patternReport?.note||'';updateActions();};
 for(const [mode,label]of [['voltage','Voltage'],['pattern','Decoder evidence']]){const b=personalButton(label,async()=>{if(busy)return;try{await api('speller',{action:'analysis_mode',mode});view=mode;repaint()}catch(e){toast(e.message)}});b.dataset.mode=mode;tabs.append(b)}
 tabs.title='Switches both the display and the decoder used for subsequent letters. Previously selected letters and raw EEG are retained. Voltage uses the original selected-window model; Decoder evidence selects among voltage-pattern, spectral-power and combined models using inner held-out letters.';
 const refreshPattern=async()=>{if(!session||ended||patternBusy)return;patternBusy=true;try{const r=await api('speller',{action:'pattern'});if(ended)return;patternTraining=Boolean(r.busy);patternReason=r.reason||'';if(r.report)patternReport=r.report;if(view==='pattern')repaint();if(r.reason&&!r.report&&view==='pattern')patternNote.textContent=r.reason;updateActions();}catch(e){if(view==='pattern')patternNote.textContent=e.message}finally{patternBusy=false}};
 for(const letter of alphabet){const cell=document.createElement('span');cell.textContent=letter===' '?'␣':letter;q('.speller-grid').append(cell);cells.push(cell)}
 const setStatus=text=>q('.speller-status').textContent=text;
 const setPhase=value=>{phase=value;for(const el of q('.speller-phases').querySelectorAll('[data-phase]')){if(el.dataset.phase===value)el.setAttribute('aria-current','step');else el.removeAttribute('aria-current')}q('progress').hidden=value==='inference';q('.speller-inferred').hidden=value!=='inference';q('.speller-decision').hidden=value!=='calibration'||!decisionReady;};
 const inferenceCue=()=>{const n=spelled.length-spelled.lastIndexOf(' ');const word=['first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth'][n-1]||`${n}${n%100>=11&&n%100<=13?'th':({1:'st',2:'nd',3:'rd'}[n%10]||'th')}`;q('.speller-cue').textContent=`Attend to the ${word} letter of your intended word`;q('.speller-cue-detail').textContent='Silently count each flash containing that letter.';};
 const check=()=>{if(ended)throw Error('cancelled');if(state?.stale)throw Error('EEG signal lost. Session saved; reconnect before recalibrating.');if(document.hidden)throw Error('Task paused: display hidden. Restart calibration.');};
 const pause=async ms=>{const t=performance.now();await new Promise(r=>setTimeout(r,ms));check();if(performance.now()-t-ms>100)throw Error('Display timing interrupted. Session saved; restart calibration.');};
 const paint=async()=>{await frame();check();};
 const clear=()=>cells.forEach(c=>c.classList.remove('flash'));
 const stop=async(reason='stopped')=>{
  if(ended)return;ended=true;clearInterval(patternTimer);clear();document.removeEventListener('visibilitychange',hidden);
  if(session)try{await api('stop',{reason});state=await api('state');await refreshResultSessions()}catch(e){ended=false;if(reason==='Left the Run tab')throw e;toast(e.message);return}
  document.removeEventListener('keydown',escape);dialog.remove();document.body.classList.remove('speller-running');spellerRunning=false;personalBusy=false;journeyRun=false;
  if(session){personalRoute('lab');chosenActivityTitle='P300 speller';selectedResult=null;renderRevision='';journeyFreshResult=true;journeySetStep('summary');render()}
  else prepareSpeller();
  $('headsetSetup').open=false;toast(session?'Spelling saved.':'Connect the headset, then try again.');
 };
 stopSpellerForNavigation=async()=>{await stop('Left the Run tab');const snapshot=await api('state');if(snapshot.session?.running)throw Error('Recording was not saved. Please retry.');};
 const hidden=()=>{if(document.hidden)void stop('presentation hidden')};
 const escape=e=>{if(e.key==='Escape'){e.preventDefault();void stop()}};document.addEventListener('keydown',escape);q('.speller-end').onclick=()=>stop();
 document.querySelector('main').append(dialog);document.body.classList.add('speller-running');spellerRunning=true;personalBusy=true;journeyRun=true;journeySetStep('run');
 try{
  await syncClock();session=await api('start',{protocol:'speller',trials:2400,minimum:10,channels:['TP9','AF7','AF8','TP10'],allow_noisy_start:true,calibration:{matrix:'6x6',flash_ms:120,onset_interval_ms:300,repetitions:5,feature_window_ms:[100,800],feature_bin_ms:50,candidate_durations_ms:[100,150,200,250,300,350,400],window_selection:'nested held-out-letter AUC',covariance_shrinkage:.3}});
  if(ended){await api('stop',{reason:'cancelled during startup'});return}
  patternTimer=setInterval(refreshPattern,2000);repaint();
  personalBusy=true;journeyRun=true;journeySetStep('run');q('.speller-source').textContent=session.source==='simulation'?'SIMULATION — not real EEG':'';document.addEventListener('visibilitychange',hidden);
  let ratedGroup=null,letters=[];
  const feedback=personalElement('div',undefined,'speller-rating'),prompt=personalElement('span');
  const rate=async correct=>{
   if(busy||ended||ratedGroup==null)return;
   busy=true;feedback.dataset.saving='true';updateActions();
   try{const result=await api('speller',{action:'rate-letter',session_id:session.id,group:ratedGroup,correct});if(!ended)showOutput(result,ratedGroup)}
   catch(e){toast('Could not save letter feedback. '+e.message)}
   finally{busy=false;delete feedback.dataset.saving;updateActions()}
  };
  const yes=personalButton('✓',()=>rate(true)),no=personalButton('✕',()=>rate(false));
  yes.setAttribute('aria-label','Mark letter correct');no.setAttribute('aria-label','Mark letter incorrect');
  feedback.append(prompt,yes,no);feedback.hidden=true;q('.speller-output').after(feedback);
  const showOutput=(data,group=null)=>{
   spelled=data.text||'';letters=data.history||[];const output=q('.speller-output');output.replaceChildren();
   const current=letters.find(p=>p.group===group)||letters.at(-1);ratedGroup=current?.group??null;
   letters.forEach((p,i)=>{const el=spellerLetter(p.symbol,p.user_correct,i,()=>{if(!busy)showOutput(data,p.group)});el.setAttribute('aria-pressed',String(p===current));el.disabled=busy;output.append(el)});
   if(!letters.length)output.textContent=spelled||'—';
   feedback.hidden=!current;
   if(current){prompt.textContent='Was '+(current.symbol===' '?'space':current.symbol)+' correct?';yes.setAttribute('aria-pressed',String(current.user_correct===true));no.setAttribute('aria-pressed',String(current.user_correct===false))}
   q('.speller-evidence').textContent=current?spellerEvidence(current):'';
  };
  const chart=data=>{lastChart=data;if(data.pattern_report)patternReport=data.pattern_report;repaint()};
  const sequence=async(target,phase)=>{
   if(index+60>2400)throw Error('Session limit reached. Begin a new calibration to continue.');
   const thisGroup=group++;setStatus(`${phase==='calibration'?'Calibration':'Inference'} · repetition 1 / 5`);
   for(let rep=0;rep<5;rep++){
    const lines=Array.from({length:12},(_,i)=>i);for(let i=11;i>0;i--){const j=Math.floor(Math.random()*(i+1));[lines[i],lines[j]]=[lines[j],lines[i]]}
    for(const line of lines){
     await paint();cells.forEach((c,i)=>c.classList.toggle('flash',line<6?Math.floor(i/6)===line:i%6===line-6));
     const onset=now(),start=performance.now();
     // Send without waiting for IPC; flash length is independent of service round-trip.
     const pending=marker({kind:'stimulus',index:index++,condition_index:target===null?0:Number(line===Math.floor(target/6)||line===6+target%6),onset,speller:{group:thisGroup,line,phase,target}}).then(()=>null,e=>e);
     await pause(120);await paint();clear();await pause(Math.max(0,300-(performance.now()-start)));
     const error=await pending;if(error)throw error;
    }
    setStatus(`${phase==='calibration'?'Calibration':'Inference'} · repetition ${rep+1} / 5`);
    if(phase==='calibration')chart(await api('speller',{action:'status'}));
   }
   await pause(1100);check();return thisGroup;
  };
  const targets=[0,7,14,21,28,35,4,31,10,25,16,3,30,19,8,23,34,5,12,27,2,17,32,9];
  const collect=async(count)=>{
   decisionReady=false;fitError='';setPhase('calibration');const limit=Math.min(24,calibrated+count);q('progress').max=limit;
   for(;calibrated<limit;calibrated++){
    const target=targets[calibrated];cells.forEach(c=>c.classList.remove('cue-target'));q('.speller-cue').classList.remove('cue-nudge');void q('.speller-cue').offsetWidth;cells[target].classList.add('cue-target');q('.speller-cue').classList.add('cue-nudge');
    q('.speller-cue').textContent=`Count flashes of ${alphabet[target]===' '?'SPACE':alphabet[target]}`;q('progress').value=calibrated;q('.speller-cue-detail').textContent=`Calibration letter ${calibrated+1} of ${limit}`;
    setStatus(`${calibrated+1} / ${limit} · Blink now; flashes begin in three seconds.`);await pause(3000);
    cells[target].classList.remove('cue-target');await sequence(target,'calibration');chart(await api('speller',{action:'status'}));
   }
   q('progress').value=calibrated;setStatus('Checking held-out calibration letters…');
   try{trained=await api('speller',{action:'fit'});chart(trained);showOutput(trained);
    const quality=trained.quality;repaint();q('.speller-validation').title=quality.rule;
    q('.speller-cue').textContent='Calibration complete';q('.speller-cue-detail').textContent='';setStatus('');
   }catch(e){trained=null;fitError=e.message;q('.speller-validation').textContent=e.message;q('.speller-cue').textContent='More calibration needed';setStatus('');}
   decisionReady=true;setPhase('calibration');updateActions();
  };
  await collect(8);
  const more=personalButton('Add 4 calibration letters',async()=>{
   if(busy||ended||calibrated>=24)return;busy=true;updateActions();
   try{await collect(4)}catch(e){if(!ended){await stop(e.message);toast(e.message)}}finally{busy=false;updateActions()}
  });more.className='speller-add-link';
  const infer=async()=>{
   if(busy||ended||!inferenceAvailability().available)return;busy=true;setPhase('inference');inferenceCue();updateActions();
   try{q('.speller-cue-detail').textContent='Silently count its flashes. Starting in three seconds.';await pause(3000);q('.speller-cue-detail').textContent='Silently count each flash containing that letter.';const g=await sequence(null,'spelling');const r=await api('speller',{action:'predict',group:g});check();const p=r.prediction;if(p.symbol===null)setStatus(p.reason);else{showOutput(r);setStatus(`Inferred ${p.symbol===' '?'SPACE':p.symbol} · experimental EEG prediction`)}inferenceCue()}
   catch(e){if(!ended){await stop(e.message);toast(e.message)}}finally{busy=false;updateActions()}
  };
  const selectButton=personalButton('Begin inference',infer),nextButton=personalButton('Infer next letter',infer);
  const deleteButton=personalButton('Delete last letter',async()=>{if(busy||ended)return;busy=true;updateActions();try{showOutput(await api('speller',{action:'delete'}));inferenceCue()}catch(e){toast(e.message)}finally{busy=false;updateActions()}});
  q('.speller-actions').append(more,selectButton);q('.speller-inference-actions').append(nextButton,deleteButton);
  updateActions=()=>{
   const quality=view==='pattern'?patternReport?.quality:trained?.quality;
   const availability=inferenceAvailability();
   more.disabled=busy||calibrated>=24||index+240>2400;selectButton.disabled=busy||!availability.available;nextButton.disabled=busy||!availability.available;deleteButton.disabled=busy||!spelled;
   for(const b of q('.speller-inferred').querySelectorAll('.speller-letter,.speller-rating button'))b.disabled=busy;
   q('.speller-end').disabled=busy&&feedback.dataset.saving==='true';
   selectButton.textContent=!availability.available?'Inference unavailable':quality?.ready?'Begin inference':'Try spelling anyway';
   q('.speller-decision').hidden=phase!=='calibration'||!decisionReady;
   const warning=q('.speller-warning'),weak=decisionReady&&(!availability.available||!quality?.ready);
   warning.textContent=!availability.available?availability.reason:weak?'Calibration is weak—predictions may be unreliable.':'Calibration complete. Ready to try inference.';
   warning.classList.toggle('is-weak',weak);
   const key=`${view}/${calibrated}/${Boolean(quality?.ready)}/${availability.available}`;
   if(weak&&phase==='calibration'&&key!==lastWarningKey){lastWarningKey=key;warning.classList.remove('warning-nudge');void warning.offsetWidth;warning.classList.add('warning-nudge')}
  };
  updateActions();
 }catch(e){if(!ended){await stop(e.message);toast(e.message)}}
}

let spellerSavedReview=null;
function renderSpellerSummary(){
 let panel=$('spellerSummary');if(!panel){panel=personalElement('section');panel.id='spellerSummary';$('recordSection').prepend(panel)}
 const s=state?.session;panel.hidden=s?.protocol!=='speller';if(panel.hidden)return;
 if($('channelERPs'))$('channelERPs').hidden=true;
 const pooled=$('recordSection').querySelector('.results-grid:not(#channelERPs)');if(pooled)pooled.hidden=true;
 if($('resultSpectralSwitch'))$('resultSpectralSwitch').hidden=true;
 if($('sharedResultsControls'))$('sharedResultsControls').hidden=true;
 if($('reviewWindow'))$('reviewWindow').hidden=true;
 const key=s.id+':'+(state.analysis?.trial_count||0)+':'+(s.speller_text||'')+':'+(s.speller_history||[]).map(p=>p.user_correct==null?'?':Number(p.user_correct)).join('');
 if(spellerSavedReview?.key===key&&panel.firstChild&&spellerSavedReview.voltage===savedVoltage)return;
 const prior=spellerSavedReview?.session.id===s.id?spellerSavedReview:null;
 spellerSavedReview?.resize?.disconnect();panel.querySelectorAll('button').forEach(b=>b._helpDialog?.remove());panel.replaceChildren();
 const ui={key,voltage:voltageContext(s),session:s,analysis:state.analysis,mode:prior?.mode||'voltage',single:prior?.single||false,ordinal:prior?.ordinal||0,trial:prior?.trial,report:prior?.report,ci:true,trials:true,metric:'accuracy',request:0};spellerSavedReview=ui;
 const calibration=sectionDisclosure('Calibration phase','result-category'),stats=personalElement('p',undefined,'speller-calibration-stats');calibration.append(stats);panel.append(calibration);
 const v=s.speller_validation||[],correct=v.filter(x=>x.expected===x.predicted).length;
 stats.textContent=v.length?`${correct} / ${v.length} held-out letters correct · ${Math.round(100*correct/v.length)}% · chance 2.8%`:'No completed held-out spelling test in this recording.';
 if(s.speller_quality?.auc!=null)stats.textContent+=` · Attended/unattended AUC ${s.speller_quality.auc.toFixed(2)}`;
 const workspace=personalElement('div',undefined,'speller-review-workspace'),row=personalElement('div',undefined,'artifact-controls-row'),toggle=personalElement('div',undefined,'artifact-view-toggle');
 const averages=personalButton('Averages',()=>setSingle(false)),single=personalButton('Single trials',()=>setSingle(true)),switcher=personalButton('',()=>setSingle(!ui.single));averages.className=single.className='artifact-view-label';switcher.className='artifact-view-switch';switcher.setAttribute('role','switch');switcher.setAttribute('aria-label','Show single trials');switcher.append(personalElement('span'));toggle.append(averages,switcher,single);
 const nav=personalElement('div',undefined,'artifact-single-trial-nav'),position=personalElement('span'),prev=personalButton('←',()=>move(-1)),next=personalButton('→',()=>move(1));prev.setAttribute('aria-label','Previous trial');next.setAttribute('aria-label','Next trial');nav.append(prev,position,next);
 const modes=personalElement('div',undefined,'artifact-modes-cluster'),buttons={};for(const [mode,label]of [['voltage','Voltage'],['timewise','Time-wise decoder'],['spectral','ERSP']]){const b=personalButton(label,()=>{ui.mode=mode;draw()});b.dataset.mode=mode;modes.append(b);buttons[mode]=b}
 const options=personalElement('details',undefined,'shared-display-options'),optionBody=personalElement('div',undefined,'shared-display-body');options.append(personalElement('summary','Display options'),optionBody);
 for(const [key,label]of [['trials','Individual flash traces'],['ci','95% voltage confidence interval']]){const wrap=personalElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=ui[key];check.onchange=()=>{ui[key]=check.checked;draw()};wrap.dataset.voltageOption=key;wrap.append(check,document.createTextNode(label));optionBody.append(wrap)}
 const metricLabel=personalElement('label','Decoder measure '),metric=document.createElement('select');metric.setAttribute('aria-label','Time-wise decoder measure');metric.add(new Option('Letter accuracy','accuracy'));metric.add(new Option('Attended/unattended AUC','auc'));metric.onchange=()=>{ui.metric=metric.value;draw()};metricLabel.append(metric);optionBody.append(metricLabel);
 const filters=personalElement('p','Additional filters · not yet implemented','muted');optionBody.append(filters);configureResultsOptions(options);
 row.append(toggle,nav,modes);const plots=personalElement('div',undefined,'speller-review-grid'),note=personalElement('p',undefined,'muted speller-review-note');note.setAttribute('role','status');workspace.append(row,options,note,plots);calibration.append(workspace);
 const inference=sectionDisclosure('Inference','result-category speller-inference-results');
 const output=personalElement('p','Inferred spelling: ','speller-inferred-result'),historyRows=s.speller_history||[];
 if(historyRows.length&&historyRows.map(p=>p.symbol).join('')===s.speller_text){
  historyRows.forEach((p,i)=>output.append(spellerLetter(p.symbol,p.user_correct,i)));
 }else output.append(document.createTextNode(s.speller_text||'No letters selected.'));
 inference.append(output);panel.append(inference);
 const rated=historyRows.filter(p=>typeof p.user_correct==='boolean');
 if(rated.length)inference.append(personalElement('p',rated.filter(p=>p.user_correct).length+' / '+rated.length+' rated letters marked correct'+(rated.length<historyRows.length?' · '+(historyRows.length-rated.length)+' unrated':'')));
 if(s.speller_history?.length){const history=personalElement('details');history.append(personalElement('summary','Letter evidence'));for(const [i,p]of s.speller_history.entries())history.append(personalElement('p',`${i+1}. ${p.symbol===' '?'SPACE':p.symbol} · ${spellerEvidence(p)}`));inference.append(history)}
 const explanation=sectionDisclosure('Supplementary results','results-supplementary',false);explanation.append(personalElement('p','Gray lines show later flashes inside the epoch. Attended means the cued row or column, regardless of actual attention. Mixed marks an average across flash types. Single trials use software timestamps. Averages show median offsets for overlapping flashes. Thick lines average every usable calibration flash, including those from letters with only one condition. Faint lines show up to 20 flashes per condition. The approximate pointwise 95% interval leaves out one letter at a time and can be unstable with few letters. The main test compares all usable flashes with shuffled target schedules. Supplementary results also compare paired letter means. Shading can extend beyond the plot. Drag the voltage axis to zoom out. Time-wise decoder uses fixed 50 ms voltage windows and holds out entire letters: it is a diagnostic of this calibration, not a replacement for the installed decoder or proof of accuracy on future letters. ERSP uses each flash’s pre-event baseline, which can contain earlier flashes. Classifier gaps are evidence scores, not probabilities.'));panel.append(explanation);
 function setSingle(value){ui.single=value;draw()}
 function move(delta){ui.ordinal=Math.max(0,Math.min((ui.trial?.total||1)-1,ui.ordinal+delta));draw()}
 listenTrialScroll(plots,()=>ui.single&&ui.mode!=='timewise',dir=>{
  if(ui.ordinal+dir>=0&&ui.ordinal+dir<ui.trial?.total)move(dir);
 });
 const valid=token=>spellerSavedReview===ui&&panel.isConnected&&token===ui.request;
 async function getTrial(){
  const ordinal=ui.ordinal;if(ui.trial?.ordinal===ordinal)return ui.trial;
  const trial=await api('speller',{action:'review-trial',session_id:s.id,ordinal});
  if(ui.ordinal===ordinal)ui.trial=trial;return trial
 }
 async function draw(){
  const token=++ui.request;
  // Keep existing plot height during asynchronous trial and time-frequency requests.
  const height=plots.getBoundingClientRect().height;
  if(height)plots.style.minHeight=height+'px';
  const v=voltageContext(s);if(ui.single||ui.mode!=='voltage')v.enabled=false;
  $('experimentResults').querySelector('.voltage-stats-toggle')?.setAttribute('aria-pressed',String(v.enabled));
  const help=$('supplementalResults')?.querySelector('.voltage-test-notes');if(help)help.hidden=!v.enabled;
  averages.setAttribute('aria-pressed',String(!ui.single));single.setAttribute('aria-pressed',String(ui.single));switcher.setAttribute('aria-checked',String(ui.single));
  nav.hidden=!ui.single||ui.mode==='timewise';for(const [mode,b]of Object.entries(buttons))b.setAttribute('aria-pressed',String(ui.mode===mode));
  metricLabel.hidden=ui.mode!=='timewise';optionBody.querySelectorAll('[data-voltage-option]').forEach(e=>e.hidden=ui.mode!=='voltage'||ui.single);filters.hidden=ui.mode==='timewise';note.textContent='';
  try{
   let trial=null;if(ui.single&&ui.mode!=='timewise'){if(!plots.firstChild)note.textContent='Loading trial…';trial=await getTrial();if(!valid(token))return;if(!trial.total){plots.replaceChildren();note.textContent='No saved calibration trials in this recording.';prev.disabled=next.disabled=true;position.textContent='No trials';return}position.textContent=trial.total?`Trial ${trial.ordinal+1} / ${trial.total}`:'No trials';prev.disabled=trial.ordinal<=0;next.disabled=trial.ordinal>=trial.total-1}
   let spectral=null;if(ui.mode==='spectral'){
    note.textContent='Computing recorded spectral power…';spectral=await fetchResultErsp(`ersp/${s.id}?first=0&second=1&correction=bh${trial?.index!=null?'&trial='+trial.index:''}`);if(!valid(token))return;
    note.textContent='';
   }else if(ui.mode==='timewise'){
    note.textContent='Checking held-out letters across time…';
    while(!ui.report){const result=await api('speller',{action:'timewise',session_id:s.id});if(!valid(token))return;if(result.busy){await new Promise(r=>setTimeout(r,500));continue}if(!result.report)throw Error(result.reason||'Time-wise analysis unavailable');ui.report=result.report}
    if(!ui.report.available){plots.replaceChildren();note.textContent=ui.report.reason;return}
    note.textContent=`${ui.report.letters} held-out calibration letters · fixed 50 ms windows · ${ui.metric==='accuracy'?'correct / all attempted; abstentions count as incorrect':'mean within-letter AUC; chance 0.5'}${ui.single?' · accuracy is evaluated across letters, not a single flash':''}`;note.title=ui.report.note;
   }else note.textContent='';
   plots.replaceChildren();
   for(const ch of electrodeNames(new Set(s.channels||boot.channels))){
    const card=personalElement('section',undefined,'saved-condition-electrode');electrodeGridPosition(card,ch);card.style.setProperty('--electrode-color',colors[boot.channels.indexOf(ch)]||'#9070b5');card.append(personalElement('h3',electrodeLabel(ch)));plots.append(card);
    const addPlot=(suffix,height=245)=>{const c=document.createElement('canvas');c.id='speller-review-'+ch+suffix;c.height=height;card.append(c);return c};
    if(ui.mode==='spectral'){
     for(const [i,g]of(spectral.channels[ch]?.groups||[]).entries()){if(trial&&i!==trial.condition)continue;const c=addPlot('-'+i,210);const redraw=()=>{const old=erspOutlines;erspOutlines=false;drawErspMap(c.id,spectral,g.mean,null,{offsets:(trial||ui.analysis)?.flash_offsets||[],average:!trial,conditions:trial?[trial.condition,...(trial.flash_conditions||[])]:[i]});erspOutlines=old};c._redraw=redraw;redraw()}
    }else if(ui.mode==='timewise'){const c=addPlot('');c._redraw=()=>drawSpellerTimewise(c.id,ui.report.channels[ch]||[],ui.metric,ui.analysis?.flash_offsets);c._redraw()}
    else {
     const c=addPlot(''),caption=trial?null:personalElement('small',undefined,'muted');
     if(caption)card.append(caption);
     c._redraw=()=>drawSpellerReviewVoltage(c.id,ui.analysis?.channels?.[ch],trial?{...trial,...trial.channels[ch]}:null,ui,caption);
     c._redraw();
    }
   }
   if(!trial&&ui.mode==='voltage'){
    const connect=()=>{if(valid(token)&&plots.isConnected)setupVoltageStats(s,plots,[...plots.querySelectorAll('canvas')],$('supplementalResults')?.querySelector('.supplemental-body'))};
    if($('supplementalResults'))connect();else requestAnimationFrame(connect);
   }
  }catch(error){if(valid(token)){plots.replaceChildren();note.textContent='Could not load this analysis: '+error.message}}
  finally{if(valid(token))plots.style.minHeight=''}
 }
 ui.draw=draw;ui.openCalibration=()=>{calibration.open=true};let frame,lastWidth=-1;ui.resize=new ResizeObserver(()=>{const width=plots.getBoundingClientRect().width;if(width<=0){lastWidth=-1;return}if(Math.abs(width-lastWidth)<1)return;lastWidth=width;cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{if(spellerSavedReview===ui)plots.querySelectorAll('canvas').forEach(c=>c._redraw?.())})});ui.resize.observe(plots);draw();if((ui.analysis?.trial_count||0)>0)setTimeout(()=>{if(spellerSavedReview===ui&&journeyStep==='summary')fetchResultErsp(`ersp/${s.id}?first=0&second=1&correction=bh`).catch(()=>{})},1800);
}
function drawSpellerReviewVoltage(id,a,trial,options,caption){
 const times=trial?.times||a?.times||[],groups=a?.groups||[];
 const max=trial?Math.max(10,...(trial.wave||[]).map(Math.abs)):voltageMeanLimit(groups);
 const {ctx,x,y,box}=axes(id,-.2,.8,-max,max,'Time from onset (ms)','µV',trial?30:46);
 for(const t of [-.2,0,.2,.4,.6,.8])text(ctx,String(Math.round(t*1000)),x(t)-8,box.b+16,'#6a7c8c',10);$(id).title='Drag either end of the voltage axis to scale; double-click to reset.';
 drawFlashMarkers(ctx,box,x,(trial||options.analysis)?.flash_offsets,!trial,false,trial?[trial.condition,...(trial.flash_conditions||[])]:[]);
 // Keep the nominal 300 ms reference distinct from the recorded next onset.
 line(ctx,[[x(.3),box.b-6],[x(.3),box.b+3]],'#975fa6',1.5);
 if(box.r-box.l>255)text(ctx,'300',x(.3)-8,box.b+16,'#975fa6',10);
 if(!times.length||trial&&!trial.wave){text(ctx,trial?'Excluded for this electrode':'No usable calibration EEG',box.l,box.t+45);return}
 ctx.save();ctx.beginPath();ctx.rect(box.l,box.t,box.r-box.l,box.b-box.t);ctx.clip();
 if(trial)line(ctx,trial.wave.map((v,i)=>[x(times[i]),y(v)]),colors[trial.condition||0],1.7);
 else groups.forEach((g,j)=>{if(options.trials)for(const t of g.recent||[])line(ctx,t.wave.map((v,i)=>[x(times[i]),y(v)]),colors[j],.7,.065);if(!g.erp)return;const mean=g.erp.mean,ci=options.ci?g.erp.ci95:null;if(ci){ctx.beginPath();mean.forEach((v,i)=>i?ctx.lineTo(x(times[i]),y(v+ci[i])):ctx.moveTo(x(times[i]),y(v+ci[i])));for(let i=mean.length-1;i>=0;i--)ctx.lineTo(x(times[i]),y(mean[i]-ci[i]));ctx.closePath();ctx.globalAlpha=.15;ctx.fillStyle=colors[j];ctx.fill();ctx.globalAlpha=1}line(ctx,mean.map((v,i)=>[x(times[i]),y(v)]),colors[j],2)});
 ctx.restore();
 if(trial)return;
 bindVoltageSelection($(id),ctx,box,x,times);
 groups.forEach((g,j)=>{
  const count=g.erp?.n??0, label=j?'Attended':'Unattended';
  const legend=`${label} · ${count} ${count===1?'flash':'flashes'}`;
  ctx.save();ctx.font='10px -apple-system, sans-serif';ctx.fillStyle=colors[j];
  ctx.fillText(legend,box.l+j*(box.r-box.l)/2,12,(box.r-box.l)/2-3);ctx.restore();
 });
 const counts=groups.map(g=>g.erp?g.erp.letters:0);
 const any=groups.some(g=>g.erp?.n);
 const parts=[!any?'No usable calibration flashes':counts.includes(null)?'Letter count unavailable':
  counts[0]===counts[1]?`${counts[0]} calibration ${counts[0]===1?'letter':'letters'}`:
  `Letters by condition · ${counts[0]} unattended / ${counts[1]} attended`];
 if(options.trials&&any)parts.push(groups.some(g=>g.erp?.n>g.recent?.length)?'Faint lines show up to 20 flashes per condition':'Faint lines show individual flashes');
 if(options.ci&&any){
  const available=groups.map(g=>!!g.erp?.ci95);
  const clipped=groups.some(g=>g.erp?.ci95?.some((d,i)=>y(g.erp.mean[i]+d)<box.t||y(g.erp.mean[i]-d)>box.b));
  if(!available.some(Boolean))parts.push('95% CI needs at least 2 identified letters per condition');
  else{
   const which=available.every(Boolean)?'':available[0]?' (unattended only)':' (attended only)';
   parts.push('95% CI'+which+(clipped?' extends beyond plot':' across letters'));
  }
 }
 if(caption)caption.textContent=parts.join(' · ');
}
function drawSpellerTimewise(id,points,metric,offsets){
 const {ctx,x,y,box}=axes(id,-.2,.8,0,1,'Window center (ms)',metric==='auc'?'AUC':'Accuracy',28),chance=metric==='auc'?.5:1/36;
 for(const t of [-.2,0,.2,.4,.6,.8])text(ctx,String(Math.round(t*1000)),x(t)-8,box.b+16,'#6a7c8c',10);
 ctx.save();ctx.beginPath();ctx.rect(box.l,box.t,box.r-box.l,box.b-box.t);ctx.clip();ctx.save();ctx.setLineDash([4,4]);line(ctx,[[box.l,y(chance)],[box.r,y(chance)]],'#9b8452',1);ctx.restore();text(ctx,metric==='auc'?'Chance 0.5':'Chance 2.8%',box.l+4,y(chance)-5,'#9b8452',10);

 let segment=[];for(const p of points){const value=p[metric];if(value==null){if(segment.length)line(ctx,segment,'#795897',2);segment=[];continue}segment.push([x(p.time_ms/1000),y(value)])}if(segment.length)line(ctx,segment,'#795897',2);
 ctx.restore();drawFlashMarkers(ctx,box,x,offsets,true);
 const c=$(id);c.setAttribute('aria-label',metric==='auc'?'Held-out attended versus unattended AUC by fixed 50 millisecond window':'Held-out letter accuracy by fixed 50 millisecond window');c.onpointermove=e=>{const rect=c.getBoundingClientRect(),px=(e.clientX-rect.left)*c.clientWidth/rect.width,p=points.reduce((a,b)=>Math.abs(x(a.time_ms/1000)-px)<Math.abs(x(b.time_ms/1000)-px)?a:b,points[0]);if(p)c.title=`${p.start_ms}–${p.end_ms} ms · ${p.correct}/${p.total} letters correct · ${p.decoded} decoded · AUC ${p.auc?.toFixed(2)??'unavailable'}`};
}
