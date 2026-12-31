/* Writing acquisition is scoped to Run; headset display controls do not stop EEG. */
let journeyReady=false,journeyStarting=false,journeyLastBrief='',journeyRun=false;
function journeySetup(){return $(document.body.classList.contains('personal-view')?'personalSetup':typingView?'writingParadigm':'experimentParadigm')}
function journeyResults(){return $(document.body.classList.contains('personal-view')?'personalResults':typingView?'writingResults':'experimentResults')}
let journeyStep='headset',journeyFreshResult=false,journeyLeavingTyping=false;
function journeySetStep(step){
 if(!journeyReady)return;
 if(step!=='run'&&state?.typing?.running){void leaveTypingRun(step);return}
 if(step!=='summary')document.body.classList.remove('artifact-session-open');
 journeyStep=step;document.body.dataset.journeyStep=step;document.body.classList.remove('results-browser');
 $('headsetSetup').open=true;journeySetup().open=true;
 if(step==='summary'||step==='run'&&typingView)journeyResults().open=true;
 arrangeWritingWorkspace(step);if(step==='summary')ensureResultsNavigation();
 for(const b of document.querySelectorAll('#journeySteps button'))b.setAttribute('aria-current',b.dataset.step===step?'step':'false');
}
let journeySaving=false;
async function saveRunForNavigation(){
 if(typeof spellerRunning!=='undefined'&&spellerRunning){await stopSpellerForNavigation();}
 else if(state?.developer?.recording||developerBusy){cancelDeveloperGuidance();if(typeof speechSynthesis!=='undefined')speechSynthesis.cancel();await api('developer/stop',{cancel:true});state=await api('state');developerBusy=false;}
 else if(active){await endRun('Left the Run tab',true);}
 else if(personalBusy){
  if(typeof personalNavigationStop==='function')await personalNavigationStop();
  else {await api('personal/stop',{});clearInterval(personalTimer);personalBusy=false;closePersonalExercise();document.body.classList.remove('questionnaire-recording');}
  if(personalBusy)throw Error('An answer is still being saved. Please try again.');
 }
 journeyRun=false;
}
async function journeyGo(step){
 if(journeySaving)return;
 const leaving=step!=='run'&&(active||personalBusy||state?.developer?.recording||developerBusy||(typeof spellerRunning!=='undefined'&&spellerRunning));
 if(leaving){journeySaving=true;try{await saveRunForNavigation()}catch(error){toast('Could not save recording: '+error.message);return}finally{journeySaving=false}}

 if(['setup','run'].includes(step)&&chosenActivityTitle==='P300 speller'&&!spellerRunning){prepareSpeller();if(step==='run')await startSpeller();return}
 if(typingStarting){toast('Starting recording — please wait.');return}
 if(step!=='run'&&state?.typing?.running){await leaveTypingRun(step,true);return}
 if(['setup','run'].includes(step)&&!chosenActivityTitle){toast('Select an activity first.');return}
 if(step==='run'&&document.body.dataset.area==='trainer'){journeySetStep('run');return}
 if(step==='run'){if(!journeyRun&&!typingView&&document.body.dataset.area==='lab'){preflightOverride=true;await beginRun();return}journeySetStep(journeyRun||typingView?'run':'setup');return}
 if(!leaving&&step==='summary'&&journeyStep==='summary'&&!document.body.classList.contains('results-browser')){if(individualSessionReturn)individualSessionReturn();else showResultsBrowser('library');return}
 if(step==='summary'&&document.body.dataset.area==='trainer'){showResultsBrowser('library');return}
 if(step==='summary'&&(!journeyFreshResult||typingView)){showResultsBrowser();return}
 if(step==='headset'||step==='summary'){journeySetStep(step);return}
 if(!personalLeave())return;
 if(step==='choose'){if(document.body.dataset.area==='lab'){labTypeChosen=true;buildProtocols();showLabStep('choose')}else personalRoute(document.body.dataset.area||'insights')}
 else if(step==='setup'){if(document.body.dataset.area==='trainer'){show('developerPanel');}else if(document.body.dataset.area==='lab')showLabStep('settings');else if(!typingView){if(!activityResume[document.body.dataset.area]){toast('Choose an activity first.');return}activityResume[document.body.dataset.area]()}}
 journeySetStep(step);window.scrollTo({top:0,behavior:'smooth'});
}
// Step buttons keep their plain text ("4 Run"); the number gets its own badge for styling.
function setJourneyStepLabel(button,text){
 if(button.textContent===text&&button.querySelector('.step-number'))return;
 const [number,...words]=text.split(' '),badge=document.createElement('span'),name=document.createElement('span');badge.className='step-number';badge.textContent=number;name.className='step-name';name.textContent=words.join(' ');button.replaceChildren(badge,' ',name);
}
function initJourney(){
 document.body.classList.add('journey-theme');
 const header=document.createElement('div');header.id='journeyHeader';header.innerHTML='<strong class="journey-brand"><img src="/bandstand-logo.png" alt=""> Bandstand</strong><nav aria-label="Recording workflow" id="journeySteps"></nav><div id="journeyAccount"></div>';
 for(const [id,label]of [['headset','1 Headset'],['choose','2 Activity'],['setup','3 Setup'],['run','4 Run'],['summary','5 Results']]){const b=personalButton(label,()=>journeyGo(id));setJourneyStepLabel(b,label);b.dataset.step=id;header.querySelector('nav').append(b)}
 const branch=document.createElement('div');branch.id='activityBranch';branch.innerHTML='<span id="activityBranchName">Selected activity</span><div></div>';header.querySelector('nav').append(branch);for(const id of ['setup','run'])branch.lastChild.append(header.querySelector('[data-step='+id+']'));
 const resultsArrow=document.createElement('span');resultsArrow.className='results-step-arrow';resultsArrow.textContent='›';resultsArrow.setAttribute('aria-hidden','true');header.querySelector('nav').append(resultsArrow,header.querySelector('[data-step=summary]'));
 const account=$('accountNav'),contribute=$('contributeNav');header.querySelector('#journeyAccount').append(account,contribute);document.body.prepend(header);new ResizeObserver(()=>document.documentElement.style.setProperty('--journey-header-height',header.getBoundingClientRect().height+'px')).observe(header);
 const areas=document.querySelector('.area-navigation');areas.id='journeyAreas';areas.setAttribute('aria-label','Activity collection');
 for(const b of areas.children){b.replaceChildren(activityCategoryIcon(b.dataset.area),document.createTextNode({lab:'Learn about your brain',insights:'Learn about your mind',bci:'BCI',growth:'Growth exercises',trainer:'Artifact Identification'}[b.dataset.area]));const original=b.onclick;b.onclick=async()=>{await original();journeyFreshResult=false;chosenActivityTitle='';if(b.dataset.area==='lab'){labTypeChosen=true;buildProtocols();showLabStep('choose')}journeySetup().open=true;journeySetStep('choose');journeyTick()}}
 $('headsetSetup').after(areas);
 const participant=document.createElement('details');participant.id='participantSetup';participant.className='settings-disclosure';participant.innerHTML='<summary><button type="button" id="participantDataToggle" aria-expanded="false"><span id="participantSetupLabel">Add participant data</span> <small>(optional)</small></button></summary><div class="form-grid"><label>Subject ID or name<input id="participantName" maxlength="120" autocomplete="off" placeholder="An ID is preferred"></label><label>Age<input id="participantAge" type="number" min="0" max="120"></label><label>Gender<input id="participantGender" maxlength="80"></label><label>Handedness<select id="participantHand"><option value="">Not specified</option><option>Right</option><option>Left</option><option>Both</option></select></label></div><fieldset><legend>Forms before the task</legend><label><input type="checkbox" value="extraversion"> Extraversion · 10 IPIP items</label><label><input type="checkbox" value="big5"> Big Five · 50 IPIP items</label><label><input type="checkbox" value="enneagram"> Enneagram · extended questionnaire (unvalidated)</label></fieldset><p class="muted">Forms appear in the activity screen and can be skipped. Form completion is a preparation phase; task recording starts afterward.</p>';
 const participantInfo=headsetHelp('Participant data',[personalElement('p','These details and answers are saved locally, separately from shared ERP data.')]);participantInfo.addEventListener('click',event=>{event.preventDefault();event.stopPropagation()});participant.append(participantInfo);const participantToggle=participant.querySelector('#participantDataToggle');participantToggle.onclick=event=>{event.preventDefault();participant.open=!participant.open;};participant.addEventListener('toggle',()=>participantToggle.setAttribute('aria-expanded',String(participant.open)));
 journeySetup().append(participant);
 const dock=document.createElement('section');dock.id='eegDock';dock.setAttribute('aria-label','Live EEG monitor');dock.innerHTML='<div class="dock-heading"><span id="dockState" role="status">Starting EEG service…</span><button id="dockToggle" aria-expanded="true">Hide EEG</button></div><div id="dockSignal"></div>';
 dock.querySelector('#dockSignal').append(createHeadsetMap('Open headset setup',()=>{if(!state||state.stale||$('dockSignal')?.querySelector('.map-disconnected')){const button=$('connectMuse');if(button&&!button.disabled)button.click();else toast('Preparing Bluetooth — please wait.')}else journeyGo('headset')}));header.insertBefore(dock,header.querySelector('#journeyAccount'));
 dock.before($('sourceControl'));
 $('dockToggle').onclick=()=>{const hidden=!$('dockSignal').hidden;$('dockSignal').hidden=hidden;$('dockToggle').textContent=hidden?'Show EEG':'Hide EEG';$('dockToggle').setAttribute('aria-expanded',String(!hidden));document.body.classList.toggle('eeg-view-hidden',hidden)};
 const brief=document.createElement('div');brief.id='journeyBrief';brief.innerHTML='<h2 id="briefTitle"></h2><p id="briefTask"></p><p id="briefDuration" class="muted"></p><div class="brief-actions"><button id="briefAdvanced">Advanced settings</button><button id="briefProtocol">Additional protocol details</button></div>';
 document.querySelector('.setup').prepend(brief);$('briefAdvanced').onclick=event=>{event.preventDefault();const panel=$('advancedSettings');panel.open=!panel.open;};$('briefProtocol').onclick=()=>$('expectedResults').closest('dialog').showModal();
 // Make both recording displays visible by default, while retaining one-click hiding.
 $('stage').classList.remove('results-collapsed');$('liveResultsToggle').textContent='Hide EEG & analysis';$('liveResultsToggle').setAttribute('aria-expanded','true');
 $('headsetSetup').open=true;labTypeChosen=true;buildProtocols();
 initPointStats();initWritingRunWorkspace();initWritingShortcut();initHeadsetDisplay();initLabSetupSequence();journeyReady=true;journeySetStep('headset');journeyTick();setInterval(journeyTick,300);
}
function journeyTick(){
 if(!journeyReady||journeyLeavingTyping)return;
 const running=Boolean(active||personalBusy||state?.typing?.running||state?.developer?.recording);
 if(running&&!journeyRun){journeyFreshResult=false;journeySetStep('run');$('dockSignal').hidden=false;$('dockToggle').textContent='Hide EEG';$('dockToggle').setAttribute('aria-expanded','true');document.body.classList.remove('eeg-view-hidden');$('stage').classList.remove('results-collapsed')}
 if(!running&&journeyRun){journeyFreshResult=true;if(!typingView&&document.body.dataset.area!=='trainer')journeySetStep('summary')}
 journeyRun=running;
 updateActivityBranch();
 const setup=journeySetup(),participant=$('participantSetup'),slot=journeyStep==='setup'?(document.body.classList.contains('personal-view')?$('participantSequenceSlot'):!typingView?$('labParticipantSequenceSlot'):$('writingParticipantSequenceSlot')):null,target=slot||setup;if(participant.parentElement!==target)target.append(participant);$('participantSetupLabel').textContent='Add participant data';
 for(const input of participant.querySelectorAll('input,select'))input.disabled=running||journeyStarting;
 for(const input of participant.querySelectorAll('input[type=checkbox]')){const automatic=({big5:'Big Five',enneagram:'Enneagram'})[input.value]===chosenActivityTitle;if(automatic){if(!input.dataset.automatic)input.dataset.previous=String(input.checked);input.checked=true;input.disabled=true;input.dataset.automatic='true';input.title='Included automatically during this activity';}else if(input.dataset.automatic){input.checked=input.dataset.previous==='true';delete input.dataset.automatic;input.title='';}}
 const contribute=$('contributeNav');contribute.hidden=!contribute.classList.contains('needs-choice');
 const name=!state?'Starting EEG service…':state?.source==='simulation'?'Demo EEG':state&&!state.stale?'Live EEG · 4 channels':'Waiting for EEG';if($('dockState').textContent!==name)$('dockState').textContent=name;
 const runButton=document.querySelector('[data-step="run"]');runButton.disabled=!chosenActivityTitle;setJourneyStepLabel(runButton,running?'4 Recording ●':'4 Run');runButton.classList.toggle('step-recording',running);
 drawHeadsetMaps();
 if(protocol){const design=['custom','custom_erp'].includes(protocol.id)?customDraft(protocol):null;const key=protocol.id+'/'+$('trialCount').value+JSON.stringify(design);if(key!==journeyLastBrief){journeyLastBrief=key;$('briefTitle').textContent=protocol.title;$('briefTask').textContent=participantInstruction(protocol.id);const duration=design?(design.conditions.length*design.repetitions*(design.duration_ms+design.interval_ms)+(design.break_every?Math.floor((design.conditions.length*design.repetitions-1)/design.break_every)*design.break_ms:0))/60000:(Number($('trialCount').value)||protocol.trials)*((protocol.stim_ms[0]+protocol.stim_ms[1]+protocol.isi_ms[0]+protocol.isi_ms[1])/2)/60000+(protocol.mode==='erp'?Math.floor(((Number($('trialCount').value)||protocol.trials)-1)/40)/6:0)+2/60;$('briefDuration').textContent='Time: about '+Math.max(1,Math.ceil(duration))+(Math.max(1,Math.ceil(duration))===1?' minute':' minutes')+(protocol.mode==='erp'?' · ERP':' · Spectral power')}}
}
async function journeyCapture(path,body){

 if(journeyStarting)throw Error('Preparing recording — please wait.');
 journeyStarting=true;
 try{
  if(!await runInstructionGate(path,body))throw Error('Recording cancelled.');
  const fields={subject:$('participantName')?.value.trim()||'',age:$('participantAge')?.value||'',gender:$('participantGender')?.value.trim()||'',handedness:$('participantHand')?.value||''};
  const forms=[...document.querySelectorAll('#participantSetup input[type=checkbox]:checked')].map(e=>e.value).filter(kind=>!(path==='personal/start'&&kind===body.kind));
  const answers=forms.length?await journeyForms(forms):[];
  if(answers===null)throw Error('Recording cancelled.');
  const context=Object.values(fields).some(Boolean)||forms.length?await rawApi('personal/context',{fields,forms:answers}):null;
  if(path==='start')await syncClock();
  const result=await rawApi(path,body);
  if(context)try{await rawApi('personal/context-link',{context_id:context.id,session_id:result.id||result.session?.id||result.session_id||'',kind:path})}catch(e){toast('Recording started; participant-link save failed: '+e.message)}
  return result;
 }catch(e){journeySetStep('setup');throw e}finally{journeyStarting=false}
}
function journeyForms(forms){
 return new Promise(resolve=>{
  const d=document.createElement('dialog');d.className='run-forms';d.innerHTML='<h2>Before your task</h2><p>Optional forms · skip any question or the whole form. EEG preview is live; task recording starts after the forms.</p><div class="form-eeg"></div><h3></h3><p class="form-question"></p><div class="form-answers"></div><div class="button-row"></div>';
  addActivityPreview(d.querySelector('.form-eeg'));
  let f=0,q=0,results=[],values=[],done=false;
  const finish=value=>{if(done)return;done=true;d.close();d.remove();resolve(value)};
  const nextForm=skipped=>{results.push({kind:forms[f],answers:values,skipped});f++;q=0;values=[];draw()};
  const draw=()=>{if(f>=forms.length){finish(results);return}const kind=forms[f],items=personalCatalog.questionnaires[kind];d.querySelector('h3').textContent=kind==='enneagram'?'Enneagram (unvalidated)':kind==='big5'?'Big Five · IPIP':'Extraversion · IPIP';d.querySelector('.form-question').textContent=`${q+1} / ${items.length} · ${items[q].text}`;const choices=d.querySelector('.form-answers');choices.replaceChildren();['Very inaccurate','Moderately inaccurate','Neither','Moderately accurate','Very accurate'].forEach((label,i)=>choices.append(personalButton(label,()=>{values[q]=i+1;q++;if(q===items.length)nextForm(false);else draw()})));const controls=d.querySelector('.button-row');controls.replaceChildren(personalButton('Cancel recording',()=>finish(null)),personalButton('Skip form',()=>nextForm(true)),personalButton('Skip question',()=>{values[q]=null;q++;if(q===items.length)nextForm(false);else draw()}));};
  d.addEventListener('cancel',e=>{e.preventDefault();finish(null)});document.body.append(d);d.showModal();draw();
 });
}

function createHeadsetMap(label,action){
 const el=document.createElement(action?'button':'div');el.className='headset-map';el.setAttribute('aria-label',label);if(action){el.type='button';el.onclick=action}
 el.innerHTML='<svg viewBox="0 0 240 155" role="img" aria-label="Four-electrode headset, viewed from above"><path class="head-outline" d="M108 22l12-12 12 12c39 5 61 33 61 65s-24 57-73 57-73-25-73-57 22-60 61-65z"/><path class="head-band" d="M48 93C45 10 195 10 192 93"/><path class="head-outline" d="M47 78c-15-10-15 29 2 28M193 78c15-10 15 29-2 28"/>'+[['TP9',50,99,22,126],['AF7',82,42,58,24],['AF8',158,42,158,24],['TP10',190,99,195,126]].map(([ch,x,y,tx,ty])=>`<g data-electrode="${ch}"><circle class="artifact-ring" cx="${x}" cy="${y}" r="14"/><circle class="electrode-glow" cx="${x}" cy="${y}" r="10"/><text x="${tx}" y="${ty}">${ch}</text><title>${electrodeLabel(ch)}: waiting for EEG</title></g>`).join('')+'<path class="map-bluetooth" d="M115 67l17 16-12 11V61l12 11-17 16"/></svg>';
 const battery=document.createElement('span');battery.className='headset-battery';battery.hidden=true;battery.innerHTML='<svg viewBox="0 0 24 16" aria-hidden="true"><rect x="1" y="3" width="19" height="11" rx="2"/><path d="M23 6v5"/><rect class="battery-charge" x="4" y="6" width="3" height="5" rx="0"/></svg><span></span>';el.append(battery);
 return el;
}
let mapLastSample=null,mapLastChange=0;
function drawHeadsetMaps(){
 const percent=state?.battery?.percent,low=state?.source==='live'&&!state?.stale&&Number.isFinite(percent)&&percent<=20;
 document.querySelectorAll('.headset-battery').forEach(b=>{b.hidden=!low;if(low){b.querySelector('span').textContent='';b.querySelector('.battery-charge').setAttribute('width',String(Math.max(1,14*percent/100)));b.title='Headset battery low · '+Math.round(percent)+'%';b.setAttribute('aria-label',b.title)}});
 const trace=state?.trace,end=trace?.times?.at(-1),fresh=Number.isFinite(end);if(fresh&&end!==mapLastSample){mapLastSample=end;mapLastChange=performance.now()}const live=state&&!state.stale&&fresh&&performance.now()-mapLastChange<2000;document.querySelectorAll('.headset-map').forEach(m=>{m.classList.toggle('map-disconnected',!live);if(m.closest('#eegDock')){m.title=live?'EEG streaming · open headset setup':'No current EEG · connect Bluetooth';m.setAttribute('aria-label',m.title)}});
 for(const node of document.querySelectorAll('[data-electrode]')){
  const ch=node.dataset.electrode,index=boot?.channels.indexOf(ch);let sum=0,total=0,n=0;
  if(live&&index>=0)for(let i=trace.times.length-1;i>=0&&trace.times[i]>=end-.25;i--){const v=trace.values[i]?.[index];if(Number.isFinite(v)){sum+=v*v;total+=v;n++}}
  const rms=n?Math.sqrt(Math.max(0,sum/n-(total/n)**2)):0,level=n?Math.min(3,Math.max(.03,rms/8)):.03;
  const glow=node.querySelector('.electrode-glow');glow.style.fill=typeof colors!=='undefined'?colors[index]:'#346a9d';glow.style.filter=`saturate(${live?level:0})`;
  const artifact=live&&monitorRegions().some(r=>r.channels?.includes(ch)&&r.onset<=end&&r.offset>=end-.2);
  glow.style.opacity=!live?.08:artifact?.25:1;node.classList.toggle('has-artifact',!!artifact);node.querySelector('title').textContent=ch+(n?': '+rms.toFixed(1)+' µV RMS'+(artifact?' · recent artifact':''):': no current signal');
 }
}
function headsetHelp(label,nodes){
 const button=personalButton('?',()=>dialog.showModal());button.className='info-dot';button.title=label;button.setAttribute('aria-label',label);
 const dialog=document.createElement('dialog');dialog.className='plain-help';const title=document.createElement('h2');title.textContent=label;dialog.append(title,...nodes,personalButton('Close',()=>dialog.close()));document.body.append(dialog);button._helpDialog=dialog;button.addEventListener('click',event=>event.stopPropagation());
 queueMicrotask(()=>{const previous=button.previousElementSibling;if(previous?.classList.contains('info-dot')&&previous._helpDialog){const target=previous._helpDialog,close=target.lastElementChild;target.insertBefore(personalElement('h3',label),close);for(const node of nodes)target.insertBefore(node,close);previous.setAttribute('aria-label','More information');previous.title='More information';button.remove();dialog.remove()}});return button;
}
function headsetTextHelp(label,nodes){
 const button=personalElement('button',label,'settings-help-label');
 button.type='button';
 button.helpNodes=nodes;
 return button;
}
function installHeadsetHints(settings){
 const tip=personalElement('div',undefined,'headset-hint');
 tip.id='headsetHint';tip.hidden=true;tip.setAttribute('role','tooltip');
 document.body.append(tip);
 let active=null,first,more,leave;
 function cancel(){clearTimeout(first);clearTimeout(more);clearTimeout(leave)}
 function close(){
  cancel();
  if(active){
   active.anchor.classList.remove('hint-active');
   active.control.removeAttribute('aria-describedby');
  }
  active=null;tip.hidden=true;
 }
 function show(full){
  if(!active||!active.anchor.getClientRects().length){close();return}
  const {anchor,control,title,short,nodes}=active;
  tip.replaceChildren(personalElement('strong',title));
  tip.classList.toggle('expanded',full);
  if(full)tip.append(...nodes);
  else{
   tip.append(personalElement('p',short),personalElement('small','Keep hovering for more context'));
   more=setTimeout(()=>show(true),4000);
  }
  tip.hidden=false;
  tip.scrollTop=0;
  control.setAttribute('aria-describedby',tip.id);
  const r=anchor.getBoundingClientRect(),panel=settings.getBoundingClientRect();
  const x=panel.left>tip.offsetWidth+16?panel.left-tip.offsetWidth-6:r.right+6;
  tip.style.left=Math.max(8,Math.min(x,innerWidth-tip.offsetWidth-8))+'px';
  tip.style.top=Math.max(8,Math.min(r.top-8,innerHeight-tip.offsetHeight-8))+'px';
 }
 function start(item,immediate=false){
  clearTimeout(leave);
  if(active===item&&!immediate)return;
  close();active=item;
  item.anchor.classList.add('hint-active');
  if(immediate)show(true);
  else first=setTimeout(()=>show(false),1500);
 }
 function dismiss(){
  clearTimeout(leave);
  if(tip.hidden)close();
  else leave=setTimeout(close,250);
 }
 function bind(anchor,control,title,short,nodes){
  const item={anchor,control,title,short,nodes};
  anchor.addEventListener('pointerenter',()=>start(item));
  anchor.addEventListener('pointerleave',dismiss);
  anchor.addEventListener('focusin',e=>{if(e.target.matches(':focus-visible'))start(item)});
  anchor.addEventListener('focusout',dismiss);
  if(control.helpNodes)control.addEventListener('click',()=>start(item,true));
 }
 const intros={
  contactHelpLink:'Each card estimates how well one electrode is picking up a signal.',
  frequencyFiltersHeading:'Filters reduce selected frequencies in the EEG preview.',
  motionHelpLink:'The colors show rotation about each headset axis and acceleration along it.',
  oxygenHelpLink:'This headset has no calibrated oxygen saturation estimate in Bandstand.',
  spectrumHeading:'The window length applies to all visible power spectra.',
  groupingHeading:'Choose which electrodes share a plot and how frequencies are grouped.'
 };
 for(const button of settings.querySelectorAll('.settings-help-label')){
  bind(button.closest('.setting-switch')||button,button,button.textContent,intros[button.parentElement.id],button.helpNodes);
 }
 function row(id,title,short,detail){
  const control=settings.querySelector('#'+id);
  const anchor=control.closest('label')||control;
  bind(anchor,control,title,short,[personalElement('p',short),personalElement('p',detail)]);
 }
 row('spectrumWindow','Window length','Choose how many recent seconds contribute to each spectrum.','Longer windows give steadier estimates and reveal slower rhythms. Short windows respond faster. During startup, each plot uses the data available so far.');
 row('showEEG','EEG','Show the electrical signals recorded by the headset.','Time series shows voltage in microvolts. Power spectrum shows how that signal is distributed across frequencies. Use the electrode labels on either plot to control visibility.');
 row('displayHighPass','High pass','Reduce EEG drift below the selected frequency.','Higher cutoffs also reduce slow EEG activity. Choose a cutoff below the low-pass frequency. These filters only affect the preview.');
 row('displayLowPass','Low pass','Reduce EEG activity above the selected frequency.','Raise the cutoff or turn this off to inspect high frequencies, including muscle activity and electrical interference.');
 row('spectrumNotch','60 Hz notch','Reduce interference near 60 Hz in the EEG preview.','Electrical equipment can introduce a strong peak near 60 Hz. Turn this off to inspect the peak and nearby frequencies.');
 row('bandGrouping','Group by frequency bands','Sum power within each band instead of drawing a continuous spectrum.','The bars show integrated power in µV². Switch back to the curve in µV²/Hz to see individual peaks.');
 row('groupElectrodes','Group by electrodes','Choose which electrodes appear together.','Each electrode keeps its own measurements and color when grouped. These settings only change how the graphs are arranged.');
 const layouts={
  all:['Compare all electrodes on one plot.','Use the labels above the plot to hide individual electrodes.'],
  lr:['Show separate plots for the left and right sides.','Each plot pairs a frontal electrode with the temporal electrode on the same side.'],
  ft:['Show frontal and temporal electrodes in separate plots.','Within each plot, compare the left and right sides of the headset.'],
  separate:['Give each electrode its own spectrum.','Use this layout when several curves overlap and you want to inspect individual peaks.']
 };
 for(const radio of settings.querySelectorAll('#spectrumGrouping input')){
  const label=radio.closest('label'),[short,detail]=layouts[radio.value];
  bind(label,radio,label.textContent.trim(),short,[personalElement('p',short),personalElement('p',detail)]);
 }
 row('showOptics','fNIRS','Each side collects 20 usable seconds, pausing during brief interruptions.','Head motion alone does not invalidate a reading. Bandstand checks each side for abrupt optical changes. It repairs brief spikes and aligns small, stable shifts. A large sustained shift or reconnection can start a new baseline. Amber marks corrections or estimates that rely on fewer readings. Red marks unusable data. These are experimental previews.');
 row('showPhysiology','Physiology','Show pulse information from the optical sensors.','Heart rate is estimated from repeated changes in light intensity. Red shading marks periods of poor signal quality.');
 row('showHeart','Heart rate','Estimate beats per minute from the pulse signal.','The rate needs several beats to update. Movement and loose contact can make the estimate unreliable.');
 row('showRespiration','Respiration','Breathing rate is currently unavailable.','The pulse signal has not yielded a reliable breathing rate, so this option is disabled.');
 row('showRawSensors','Display all raw sensors','Inspect sensor readings before the usual display processing.','The view includes EEG, overall motion and available optical channels. The optical values are light readings before conversion to hemoglobin estimates.');
 tip.addEventListener('pointerenter',()=>clearTimeout(leave));
 tip.addEventListener('pointerleave',dismiss);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&active)close()});
 document.addEventListener('pointerdown',e=>{if(!tip.contains(e.target))close()});
 document.addEventListener('scroll',e=>{if(active&&!tip.contains(e.target))close()},true);
 window.addEventListener('resize',close);
}
function initHeadsetDisplay(){
 const panel=$('signalPanel'),row=panel.querySelector('.signal-help-row');$('headsetSetup').querySelector(':scope > summary').hidden=true;
 document.body.classList.add('show-raw-eeg');
 const oldContact=[...row.children].find(d=>d.querySelector('summary')?.textContent==='Electrode contact'),oldSignal=[...row.children].find(d=>d.querySelector('summary')?.textContent==='Signal details');
 const scale=$('displayScale').closest('label'),filters=panel.querySelector('.display-filter-controls');
 const toolbar=document.createElement('div');toolbar.className='signal-toolbar';
 const contactNodes=oldContact?[...oldContact.querySelector('.signal-help-body').children].filter(n=>!n.textContent.includes('Click an electrode')):[];
 contactNodes.unshift(personalElement('p','The four cards estimate electrode contact from the EEG signal and show peak-to-peak voltage. This connection does not measure impedance in kΩ. These cards are read-only. Use the electrode labels on the graphs to hide or restore traces.'));
 const motion=$('motionReadout');motion.hidden=true;$('traceScaleLabel').after(motion);const motionPlot=document.createElement('canvas');motionPlot.id='motionTrace';motionPlot.height=260;motionPlot.hidden=true;motion.after(motionPlot);
 scale.remove();
 const detail=document.createElement('div');detail.innerHTML='<p>Reference: FPz. Separate reference/ground traces are unavailable.</p><p>The cards report raw peak-to-peak voltage. With the 60 Hz notch on, interference resolved by the filter stays on the card without a red overlay. Artifact labels are estimates. Events under 150 ms are hidden on the voltage trace. Analysis still checks the raw samples.</p>';
 const loss=$('loss');if(loss){const line=document.createElement('p');line.append(loss);detail.append(line)}
 const diagnostics=document.createElement('p');diagnostics.id='signalDiagnostics';detail.append(diagnostics);
 const signalNodes=[detail];
 toolbar.append(headsetHelp('Signal details',signalNodes));
 const settings=document.createElement('aside');settings.id='headsetDisplaySettings';settings.hidden=true;settings.className='display-settings-dialog';settings.setAttribute('aria-label','Display settings');settings.innerHTML=`
 <section class="display-settings-section" id="spectrumSettings" hidden>
  <h3 id="spectrumHeading"></h3>
  <label id="spectrumOptions" class="spectrum-setting-row">Window length
   <select id="spectrumWindow" aria-label="Window length">
    <option value="2">2 seconds</option><option value="4">4 seconds</option>
    <option value="8" selected>8 seconds</option><option value="16">16 seconds</option><option value="30">30 seconds</option>
   </select>
  </label>
 </section>
 <section class="display-settings-section" id="signalSwitches">
  <label class="setting-switch"><input id="showEEG" type="checkbox" checked> EEG</label>
  <div id="eegFilterSection" class="sensor-children">
   <div class="setting-switch"><input id="showContactCards" type="checkbox" checked aria-label="Estimated contact" aria-controls="contactReadout"><span id="contactHelpLink"></span></div>
   <h3 id="frequencyFiltersHeading"></h3>
   <div id="displayFiltersSlot" class="sensor-children"></div>
   <div id="spectrumAdvanced" hidden>
    <h3 id="groupingHeading"></h3>
    <div class="sensor-children">
     <label class="setting-switch"><input id="bandGrouping" type="checkbox"> Group by frequency bands</label>
     <div id="groupElectrodes" class="setting-switch">Group by electrodes</div>
     <div id="spectrumGrouping" class="sensor-children" role="radiogroup" aria-labelledby="groupElectrodes">
      <label class="setting-switch"><input type="radio" name="spectrumLayout" value="all" checked> All together</label>
      <label class="setting-switch"><input type="radio" name="spectrumLayout" value="lr"> Left / right</label>
      <label class="setting-switch"><input type="radio" name="spectrumLayout" value="ft"> Frontal / temporal</label>
      <label class="setting-switch"><input type="radio" name="spectrumLayout" value="separate"> All separate</label>
     </div>
    </div>
   </div>
  </div>
  <div id="opticsSetting" hidden>
   <label class="setting-switch"><input id="showOptics" type="checkbox"> fNIRS</label>
  </div>
  <div id="physiologySetting" hidden>
   <label class="setting-switch"><input id="showPhysiology" type="checkbox"> Physiology</label>
   <div class="sensor-children" id="physChoices" hidden>
    <label class="setting-switch"><input id="showHeart" type="checkbox" checked> Heart rate</label>
    <label class="setting-switch disabled-sensor"><input id="showRespiration" type="checkbox" disabled> Respiration · unavailable</label>
    <div class="setting-switch disabled-sensor"><input disabled aria-label="SpO₂ unavailable" type="checkbox"><span id="oxygenHelpLink"></span></div>
   </div>
  </div>
  <div class="setting-switch"><input id="showMotion" type="checkbox" aria-label="Show rotation / acceleration"><span id="motionHelpLink"></span></div>
  <label class="setting-switch" id="rawSensorSetting"><input id="showRawSensors" type="checkbox"> Display all raw sensors</label>
 </section>
`;
 const explain=(id,title,lines)=>settings.querySelector('#'+id).append(headsetTextHelp(title,lines.map(t=>personalElement('p',t))));
 explain('oxygenHelpLink','SpO₂ · unavailable',['The headset provides light intensities. A trustworthy percentage requires a calibration for these specific sensors and wavelengths.']);
 settings.querySelector('#displayFiltersSlot').append(filters);
 scale.hidden=true;panel.append(scale);
 const motionHelp=document.createElement('p');motionHelp.textContent='X shows side tilt, Y nodding and Z turning. In the Muse 2 and Athena time series, downward nods and left turns point up on the graph. The raw sensor view preserves the original signs. The accelerometer measures in g and includes gravity, so tilting the headset changes the readings even when you hold still. The preview smooths each trace over about 0.1 seconds. The spectrum uses unsmoothed readings with the mean removed.';const motionLink=headsetTextHelp('Rotation / acceleration',[motionHelp]);settings.querySelector('#motionHelpLink').append(motionLink);
 settings.querySelector('#contactHelpLink').append(headsetTextHelp('Estimated contact',contactNodes));
 const filterHelp=document.createElement('p');filterHelp.textContent='The EEG time series and spectra share the high-pass, low-pass and 60 Hz notch settings. Turn off low pass to inspect higher frequencies. These controls change the display only. Saved EEG and analysis stay unchanged.';settings.querySelector('#frequencyFiltersHeading').append(headsetTextHelp('Frequency filters',[filterHelp]));
 const traceGroup=document.createElement('div');traceGroup.className='trace-and-settings';const traceColumn=document.createElement('div');traceColumn.className='trace-column';$('trace').before(traceGroup);traceGroup.append(traceColumn,settings);for(const el of [$('trace'),$('traceEmpty'),$('traceScaleLabel'),motion,motionPlot])traceColumn.append(el);
 const toggleSettings=visible=>{settings.hidden=!visible;traceGroup.classList.toggle('settings-open',visible);open.setAttribute('aria-expanded',String(visible));arrow.textContent=visible?'›':'‹';window.dispatchEvent(new Event('resize'))};
 const open=personalButton('Display settings',()=>toggleSettings(settings.hidden));const arrow=personalElement('span','‹','settings-direction');
 arrow.setAttribute('aria-hidden','true');open.append(arrow);
 open.id='headsetDisplayToggle';open.className='display-settings-toggle';open.setAttribute('aria-expanded','false');open.setAttribute('aria-controls','headsetDisplaySettings');const displayHeader=personalElement('div',undefined,'headset-display-header'),settingsHeading=personalElement('div',undefined,'display-settings-heading');settingsHeading.append(open);displayHeader.append(settingsHeading);traceGroup.before(displayHeader);
 for(const trace of [$('trace'),$('stageTrace')].filter(Boolean)){
 let drag=null;const startScale=$('displayScale').value;
 trace.addEventListener('pointerdown',e=>{if(e.clientX-trace.getBoundingClientRect().left>40)return;drag={y:e.clientY,value:Number($('displayScale').value)||75};trace.setPointerCapture(e.pointerId);trace.style.cursor='grabbing';e.preventDefault()});
 trace.addEventListener('pointermove',e=>{if(!drag){trace.style.cursor=e.clientX-trace.getBoundingClientRect().left<=40?'grab':'default';return}const value=Math.max(5,Math.min(2000,drag.value*Math.exp((e.clientY-drag.y)/120)));const select=$('displayScale');let option=select.querySelector('[data-drag]');if(!option){option=document.createElement('option');option.dataset.drag='true';select.append(option)}option.value=value;select.value=String(value);$('traceScaleLabel').textContent='±'+value.toFixed(1)+' µV per channel';drawTrace()});
 const stop=e=>{if(!drag)return;drag=null;const x=e.clientX-trace.getBoundingClientRect().left;trace.style.cursor=x>=0&&x<=40?'grab':''};trace.addEventListener('lostpointercapture',stop);trace.addEventListener('pointerup',stop);trace.addEventListener('pointercancel',stop);trace.style.touchAction='none';
 trace.addEventListener('dblclick',e=>{if(e.clientX-trace.getBoundingClientRect().left>40)return;$('displayScale').value=startScale;$('traceScaleLabel').textContent='±'+Number(startScale).toFixed(1)+' µV per channel';drawTrace(trace.id,trace.id!=='trace')});
 }
 $('showMotion').onchange=()=>{motionPlot.hidden=!$('showMotion').checked;drawMotionTraces()};
 initLiveSpectrum(traceColumn);initOptics(traceColumn);
 installHeadsetHints(settings);
 for(const id of ['opticsPanel','physiologyPanel','motionTrace','rawSensors']){
  const divider=personalElement('div',undefined,'sensor-divider');
  divider.setAttribute('aria-hidden','true');$(id).before(divider);
 }
 for(const id of ['opticsLeft','opticsRight'])bindOpticalFrequency($(id));
 bindFrequencyDrag(motionPlot,()=>motionRangeHz,setMotionRange,26);
 displayHeader.prepend(traceColumn.querySelector('.live-view-tabs'));row.replaceChildren(toolbar);
 $('start').onclick=()=>{preflightOverride=true;preflightContactRejected=false;void beginRun()};
 $('briefTask').hidden=true;const instructionToggle=personalButton('Click for instructions',()=>{$('briefTask').hidden=!$('briefTask').hidden;instructionToggle.setAttribute('aria-expanded',String(!$('briefTask').hidden))});instructionToggle.setAttribute('aria-expanded','false');instructionToggle.setAttribute('aria-controls','briefTask');$('briefTask').before(instructionToggle);
 $('eegLabel').before($('contactReadout'));
 const footer=personalElement('div',undefined,'voltage-footer');
 $('traceScaleLabel').before(footer);
 const key=panel.querySelector('.artifact-key');
 footer.append(key,$('traceScaleLabel'));
 const spectrumKey=key.cloneNode(true);spectrumKey.classList.add('spectrum-key');
 $('liveSpectrum').append(spectrumKey);
 const plot=personalElement('div',undefined,'voltage-plot');
 const labels=personalElement('div');labels.id='voltageChannels';
 $('trace').before(plot);plot.append($('trace'),$('traceEmpty'),labels);
 // One accessible label per voltage row. Leave the rest of the left
 // gutter available for dragging the voltage scale.
 for(const ch of boot.channels){
  const button=personalButton('',()=>toggleHeadsetChannel(ch));
  button.dataset.channel=ch;
  button.append(personalElement('span',electrodeLabel(ch)));
  labels.append(button);
 }
 syncVoltageLabels();
}

// Additional view, independent of the EEG filters. Fetch optical samples only
// while the plot is visible, and never pass them into the recording pipeline.
// Native wire positions, not the reordered Muse SDK list. See OpenMuse PR 31.
// Pair left and right on the same row. Keep ambient readings distinct from LEDs.
function opticalLayout(width){
 const groups=width===16?['Red','Amb','730','850']:['730','850'];
 const sites=width===16?['I','O']:width===8?['O','I']:['I'];
 if(![4,8,16].includes(width))return [];
 return sites.flatMap((site,i)=>groups.map((light,j)=>({site,light,index:1+2*(j*sites.length+i)})));
}
function spectrumSeconds(){return Number($('spectrumWindow')?.value)||8}
let opticsSource=null;
let opticsBusy=false, opticsNext=0, opticsRevision=0, opticsFrame=0;
let opticalRows=[], opticalWidth=0, opticalPaths=[], opticalEnd=0, opticalLastDraw=0;
let opticalPSD=null, opticalPSDNext=0, opticalPSDBusy=false, opticalPSDMode=false;
let pulseNext=0,pulseBusy=false,pulseData={},pulseSamples=[],pulseFilter=null,pulseFailures=[],motionPeriods=[];
function resetOptics(){
 monitorData=null;monitorNext=0;opticsRevision++;opticsNext=0;opticalRows=[];opticalPaths=[];opticalEnd=0;
 opticalPSD=null;opticalPSDNext=0;pulseNext=0;pulseData={};pulseSamples=[];pulseFailures=[];pulseFilter=null;motionPeriods=[];
 cancelAnimationFrame(opticsFrame);opticsFrame=0;
}
const nirsViews=[
 ['density','Optical density'],['tissue','Tissue hemoglobin'],
 ['cortical','Cortical hemoglobin'],['activation','Cortical activation']
];
let nirsStage='activation',monitorData=null,monitorNext=0,monitorBusy=false;
let restoreActivation=false;
function selectNirs(next){
 if(!nirsViews.some(([key])=>key===next)||$('nirsStep-'+next).hidden)return;
 restoreActivation=false;
 setNirsStage(next);
 refreshOptics();
}
function setNirsStage(next){
 if(next!==nirsStage){
  nirsStage=next;opticsRevision++;monitorNext=opticalPSDNext=0;monitorData=opticalPSD=null;
  $('opticsTrace').hidden=true;$('opticsStatus').textContent='';
 }
 for(const [key] of nirsViews)$('nirsStep-'+key).setAttribute('aria-pressed',String(key===next));
}
function initOptics(column){
 // Reset only at launch. Polls, reconnects and tab changes keep the user's selections.
 for(const id of ['showEEG','showOptics','showPhysiology','showMotion','showRawSensors']){
  $(id).checked=id==='showEEG';
 }
 $('motionTrace').hidden=true;
 const view=personalElement('section');view.id='opticsPanel';view.hidden=true;
 view.innerHTML='<div id="nirsSteps" role="group" aria-label="fNIRS processing stage"></div>'+
  '<div class="optics-header"><small class="signal-source" id="opticsLabel">fNIRS</small><span id="opticsStatus" role="status"></span></div>'+
  '<div id="opticsTrace" hidden><canvas id="opticsLeft" aria-label="Left forehead optical channels"></canvas><canvas id="opticsRight" aria-label="Right forehead optical channels"></canvas></div>';
 const pulse=personalElement('section');pulse.id='physiologyPanel';pulse.hidden=true;
 pulse.innerHTML='<section id="heartMetric"><div class="pulse-metrics"><strong>Heart rate</strong><small id="pulseChannel"></small><b id="pulseRate" role="status" class="pending">Waiting for pulse data…</b></div>'+
  '<canvas id="pulseTrace" height="108" hidden aria-label="Pulse waveform, relative amplitude"></canvas></section>';
 const raw=personalElement('section');raw.id='rawSensors';raw.hidden=true;
 raw.innerHTML='<small class="signal-source">Raw sensors · 8 seconds</small>'+
  '<canvas id="rawEEG" aria-label="Unfiltered EEG in microvolts"></canvas>'+
  '<canvas id="rawMotion" aria-label="Unsmoothed rotation and acceleration"></canvas>'+
  '<small id="rawOpticsKey">Optical counts · L/R left/right · I/O inner/outer · Red 660 nm · Amb ambient light</small>'+
  '<div id="rawOptics"><canvas id="rawLeft" aria-label="Left optical counts"></canvas><canvas id="rawRight" aria-label="Right optical counts"></canvas></div>';
 column.append(view,pulse,$('motionTrace'),raw);
 nirsViews.forEach(([key,title],index)=>{
  const button=personalButton('',()=>selectNirs(key));button.id='nirsStep-'+key;
  button.append(personalElement('span',String(index+1)),document.createTextNode(title));
  button.setAttribute('aria-pressed',String(key===nirsStage));
  $('nirsSteps').append(button);
 });
 const notes=['The curves show changes in 730 and 850 nm light relative to the median over the last 20 seconds. L and R indicate left and right forehead. Red and ambient readings are only shown under Display all raw sensors.', 'Changes in oxygenated (HbO) and deoxygenated (HbR) hemoglobin add up to total hemoglobin (HbT). The first 20 usable seconds set the baseline. Interruptions pause progress. The measurements include scalp and deeper tissue. Values include unknown light path length (µM·cm).', 'This experimental estimate uses inner channels to reduce superficial blood flow effects in the outer channels. Scalp signals can remain and brain signals can be removed. This correction has not been validated on Athena.', 'An experimental model estimates neural activity from the contrast between corrected oxygenated and deoxygenated hemoglobin. It assumes a vascular response shape, has a six-second delay and has not been validated on Athena.'];
 const help=headsetHelp('How fNIRS works',[
  personalElement('h3','Baseline and corrections'),
  personalElement('p','A baseline needs 20 usable seconds per side. Progress pauses during disturbances and resumes with clean readings. Cortical views need both inner and outer sensors. Reconnecting or a large sustained light change can restart calibration.'),
  personalElement('p','The motion sensor makes the optical checks more sensitive. Movement alone does not turn estimates red. Amber marks repaired spikes, aligned shifts or estimates noticeably affected by missing readings. Red marks unusable optical data. Optical density stays uncorrected.'),
  personalElement('p','Cortical activation uses 16 seconds of history. The model can omit damaged blocks and use the surrounding signal. A gap means too much of the relevant signal was lost. Corrections affect this preview only.'),
  personalElement('p','Drag the frequency axis left to see higher frequencies or right to zoom in. Double-click to reset to 3 Hz. Amber indicates a repaired or partially excluded hemoglobin window. All three hemoglobin curves share the same optical readings. Cortical activation is available in the time view only.'),
  ...nirsViews.flatMap(([,name],i)=>[personalElement('h3',name),personalElement('p',notes[i])])
 ]);
 help.className='nirs-help';$('nirsSteps').append(help);
 $('showOptics').onchange=refreshOptics;
 for(const id of ['showEEG','showContactCards','showPhysiology','showHeart','showRawSensors']){
  $(id).onchange=()=>{
   if(id==='showPhysiology'&&$('showPhysiology').checked)$('showHeart').checked=true;
   if(id==='showHeart'&&!$('showHeart').checked)$('showPhysiology').checked=false;
   pulseNext=0;refreshOptics();
  };
 }
 $('showMotion').addEventListener('change',refreshOptics);
 const prompt=personalElement('p','Choose a signal in Display settings.','muted');prompt.id='signalPrompt';prompt.hidden=true;column.append(prompt);
 window.addEventListener('resize',()=>{if(monitorData)drawHemoglobin();else if(opticalPSDMode&&opticalPSD)drawOpticalSpectrum()});
}
function opticalWaitMessage(){
 if(state?.stale)return 'Waiting for the headset to reconnect…';
 return state?.athena?.eeg_samples>=5*256
  ? 'EEG is streaming, but no optical samples are arriving. Check the pod and restart the headset.'
  : 'Waiting for optical samples…';
}
function refreshOptics(){
 const view=$('opticsPanel');if(!view)return;
 const demo=state?.source==='simulation',live=state?.source==='live'&&state?.status?.athena===true;
 const available=demo||live;
 if(opticsSource!==state?.source){
  resetOptics();opticalWidth=0;opticsSource=state?.source;
  delete sensorAnchors.optics;
  $('opticsTrace').hidden=$('pulseTrace').hidden=true;
  $('opticsStatus').textContent='';
 }
 const optics=demo?{channels:16,optical_live:true}:state?.athena;
 const eeg=$('showEEG').checked,opt=available&&$('showOptics').checked;
 const nav=$('headsetViews');
 const mode=nav?.querySelector('[aria-pressed="true"]')?.dataset.view||'voltage';
 const surface=mode==='surface'&&!!$('spectralSurface'),spectral=mode==='spectral';
 const phys=!spectral&&live&&$('showPhysiology').checked;
 const heart=phys&&$('showHeart').checked;
 const raw=!spectral&&$('showRawSensors').checked;
 const motion=$('showMotion').checked;
 const motionPlot=$('motionTrace');
 if(motionPlot.dataset.mode!==mode){
  motionPlot.dataset.mode=mode;motionPlot._frequencyAxes=null;
  if(motionPlot._verticalAxes)motionPlot._verticalAxes.length=0;
 }
 motionPlot.hidden=!motion;
 $('rawSensorSetting').hidden=spectral;$('rawSensors').hidden=!raw;
 $('physChoices').hidden=!phys;
 // Cortical activation is a delayed time-domain estimate. Switch to its
 // measured input for PSD, then restore it unless another stage was chosen.
 $('nirsStep-activation').hidden=spectral;
 if(spectral&&nirsStage==='activation'){restoreActivation=true;setNirsStage('cortical')}
 if(!spectral&&restoreActivation){restoreActivation=false;setNirsStage('activation')}
 const derived=nirsStage!=='density',activation=nirsStage==='activation';
 if(surface&&!eeg){nav.querySelector('[data-view="voltage"]').click();return}
 if(nav){
  // Preserve a way back to time-only settings when the last spectrum is unchecked.
  nav.hidden=!spectral&&!eeg&&!opt&&!motion;
  const button=nav.querySelector('[data-view="voltage"]'),title='Time series';
  if(button&&button.textContent!==title)button.textContent=title;
  const three=nav.querySelector('[data-view="surface"]');if(three)three.hidden=!eeg;
 }
 $('signalPrompt').hidden=eeg||opt||heart||raw||motion;
 $('opticsSetting').hidden=!available; $('physiologySetting').hidden=!live||spectral;
 $('eegLabel').hidden=$('eegFilterSection').hidden=!eeg;
 $('contactReadout').hidden=!eeg||!$('showContactCards').checked;
 $('spectrumAdvanced').hidden=!spectral||!eeg;
 $('spectrumSettings').hidden=!spectral;
 $('liveSpectrum').hidden=!eeg||!spectral;
 $('trace').hidden=$('traceScaleLabel').hidden=!eeg||spectral||surface;
 $('traceEmpty').classList.toggle('spectral-hidden',!eeg||spectral||surface);
 const legend=$('signalPanel').querySelector('.voltage-footer .artifact-key');if(legend)legend.hidden=!eeg||spectral||surface;
 const panel=$('physiologyPanel');
 panel.hidden=!heart;view.hidden=!opt;
 $('heartMetric').hidden=!heart;
 const status=$('opticsStatus'),trace=$('opticsTrace'),width=optics?.channels||0;
 const visible=(raw&&available&&$('rawSensors').getClientRects().length)||(opt&&view.getClientRects().length)||(!panel.hidden&&panel.getClientRects().length);
 const label=(demo?'Synthetic ':'')+(activation?'fNIRS':derived?(spectral?'fNIRS · (µM·cm)²/Hz':'fNIRS · µM·cm'):(spectral?'fNIRS · ΔOD²/Hz':'fNIRS · ΔOD'));
 if($('opticsLabel').textContent!==label)$('opticsLabel').textContent=label;
 if(visible&&width===opticalWidth&&width&&!optics?.optical_live&&opticalRows.length){
  // Keep the visible history across short dropouts, with a break on recovery.
  status.textContent=opticalWaitMessage();showPulse({status:status.textContent});return;
 }
 if(!visible||!optics?.optical_live||!width){
  if(opticalRows.length||opticsFrame||opticalWidth)resetOptics();
  opticalWidth=0;trace.hidden=true;$('pulseTrace').hidden=true;
  if(visible){status.textContent=opticalWaitMessage();showPulse({status:status.textContent});}
  return;
 }
 if(width!==opticalWidth){resetOptics();opticalWidth=width;trace.hidden=true;$('pulseTrace').hidden=true}
 if(opticalPSDMode!==spectral){
  opticalPSDMode=spectral;monitorNext=opticalPSDNext=0;monitorData=opticalPSD=null;trace.hidden=true;opticsRevision++;
 }
 for(const t of optics.recent_motion||[optics.optical_motion]){
  if(Number.isFinite(t)&&t>(motionPeriods.at(-1)?.[1]-.6||0))extendFlag(motionPeriods,t-.2,t+.6);
 }
 if(!panel.hidden)refreshPhysiology();
 if(opt&&derived)refreshHemoglobin();
 else if(opt&&spectral)refreshOpticalSpectrum();
 if(opt&&spectral&&!activation&&panel.hidden&&!raw)return;
 if(opticsBusy||performance.now()<opticsNext)return;
 opticsNext=performance.now()+75;opticsBusy=true;
 const rev=opticsRevision;
 api('optics/display',{source:state.source,after:opticalRows.at(-1)?.[0]}).then(rows=>{
  if(rev!==opticsRevision||!optics?.optical_live||!rows.length||rows.some(r=>r.length!==width+1))return;
  const prior=opticalRows.at(-1)?.[0];
  for(const row of rows)if(!opticalRows.length||row[0]>opticalRows.at(-1)[0])opticalRows.push(row);
  const end=opticalRows.at(-1)[0];
  opticalRows=opticalRows.filter(r=>end-r[0]<=20.5);
  if(!opticalEnd||Math.abs(end-opticalEnd)>.8){
   delete sensorAnchors.optics;opticalEnd=end-.28;
  }
  motionPeriods=motionPeriods.filter(r=>r[1]>end-61);
  if(heart)appendPulse(rows,prior);
  if(!derived&&!spectral&&!view.hidden){trace.hidden=false;status.textContent='730 / 850 nm · 64 Hz'}
  opticalPaths=[];
  if(!opticsFrame&&(!panel.hidden||!spectral||activation))opticsFrame=requestAnimationFrame(animateOptics);
 }).catch(()=>{if(rev===opticsRevision){status.textContent='Optical stream unavailable';showPulse({status:status.textContent})}}).finally(()=>{opticsBusy=false});
}
function animateOptics(t){
 opticsFrame=0;
 const pulse=!$('physiologyPanel').hidden,light=!$('opticsPanel').hidden&&(!opticalPSDMode||nirsStage==='activation');
 if(!opticalRows.length||!(pulse||light)||document.hidden)return;
 if(t>opticalLastDraw){
  opticalEnd=sensorWindowEnd('optics',opticalRows.at(-1)[0],t,.28);
  opticalLastDraw=t;
  if(light){if(nirsStage==='density')drawOptics();else drawHemoglobin()}
  if(pulse){if(!$('heartMetric').hidden)drawPulse()}
 }
 opticsFrame=requestAnimationFrame(animateOptics);
}
function extendFlag(spans,start,end){
 const last=spans.at(-1);
 if(last&&last[1]>=start)last[1]=Math.max(last[1],end);
 else spans.push([start,end]);
}
function shadeBad(ctx,spans,toX,top,bottom){
 ctx.fillStyle='rgba(205,44,65,.14)';
 for(const [a,b] of spans)ctx.fillRect(toX(a),top,Math.max(1,toX(b)-toX(a)),bottom-top);
}
function showPulse(data){
 const rate=$('pulseRate');
 const value=data.pulse?data.pulse+' beats/min':data.status||'Waiting for pulse data…';
 rate.classList.toggle('poor',!!data.bad);
 rate.classList.toggle('pending',!data.pulse);
 if(rate.textContent!==value)rate.textContent=value;
}
function refreshPhysiology(){
 if(pulseBusy||performance.now()<pulseNext)return;
 pulseBusy=true;pulseNext=performance.now()+500;
 const rev=opticsRevision;
 api('physiology/display',{preferred:pulseFilter?.channel}).then(data=>{
  if(rev!==opticsRevision||$('physiologyPanel').hidden)return;
  pulseData=data;showPulse(data);recordPulseQuality(data);
 }).catch(()=>{if(rev===opticsRevision){pulseData={bad:true,status:'Pulse data unavailable'};showPulse(pulseData)}}).finally(()=>{pulseBusy=false});
}
function recordPulseQuality(data){
  const last=data.time;
  // Quality is time-local. Never repaint earlier history when a rate changes.
  if(Number.isFinite(last)){
   if(data.bad&&!data.moving)extendFlag(pulseFailures,last-.5,last+.1);
  }
}
function pulseChannel(rows,width){
 // Prefer the most recent qualified pulse source; never use the ambient slots.
 if(pulseData.channel&&pulseData.channel<=width)return pulseData.channel;
 const candidates=opticalLayout(width).filter(v=>v.light!=='Amb').flatMap(v=>[v.index,v.index+1]);
 const valid=candidates.filter(i=>rows.at(-1)[i]>0&&rows.at(-1)[i]<1048575);
 return valid.includes(pulseFilter?.channel)?pulseFilter.channel:(valid[0]||candidates[0]);
}
function appendPulse(rows,prior){
 const ch=pulseChannel(rows,opticalWidth);
 if(!ch)return;
 const name=pulseData.bad&&pulseData.pulse?'Pulse waveform · low confidence':'Pulse waveform · PPG';
 if($('pulseChannel').textContent!==name)$('pulseChannel').textContent=name;
 // Display only. Remove the slow DC level and smooth above 5 Hz at native cadence.
 // Rate estimation uses the separate, longer quality-checked optical window.
 if(!pulseFilter||pulseFilter.channel!==ch){
  // Never redraw previously observed samples from a newly selected detector.
  pulseFilter={channel:ch,t:-Infinity};
  if(!pulseSamples.length){rows=opticalRows;prior=undefined}
 }
 const f=pulseFilter;
 for(const row of rows){
  const t=row[0],v=row[ch];
  if(t<=f.t||t<=prior)continue;
  const good=v>0&&v<1048575,split=t-f.t>1.5/64||!f.valid;
  if(split||!good){f.dc=v;f.ac=0;f.flatStart=t;}
  if(v!==f.prev)f.flatStart=t;
  const jump=!split&&Math.abs(v-f.prev)>.06*Math.max(1,f.dc);
  f.dc+=.043*(v-f.dc);f.ac+=.39*(f.dc-v-f.ac);
  f.prev=v;f.t=t;f.valid=good;
  pulseSamples.push({t,y:good?f.ac:NaN,split,bad:!good||jump||t-f.flatStart>.5});
 }
 pulseSamples=pulseSamples.filter(r=>r.t>f.t-20.6);
 pulseFailures=pulseFailures.filter(r=>r[1]>f.t-21);
 $('pulseTrace').hidden=!pulseSamples.length;
}
function drawPulse(){
 if(!pulseSamples.length)return;
 const el=$('pulseTrace'),{ctx,w,h}=canvas(el.id),left=16,right=w-17,mid=(h-16)/2;
 const toX=t=>right+(t-opticalEnd)*(right-left)/10;
 const recent=pulseSamples.filter(s=>s.t>=opticalEnd-10.25);
 const peak=Math.max(1,...recent.map(s=>Number.isFinite(s.y)?Math.abs(s.y):0));
 const limit=chartAxis(el,'PPG',-peak,peak,{l:left,t:4,b:h-20},drawPulse,'symmetric')[1];
 for(let sec=0;sec<=10;sec+=2){
  const x=toX(opticalEnd-sec);line(ctx,[[x,5],[x,h-20]],'#e0e6ee');
  text(ctx,sec?'−'+sec+' s':'Now',x-13,h-4,'#63738a',11);
 }
 ctx.save();ctx.beginPath();ctx.rect(left,3,right-left,h-23);ctx.clip();
 const flags=[],pts=[];
 let previous;
 for(const s of recent){
  const x=toX(s.t);
  if(s.split&&previous){extendFlag(flags,previous.t,s.t);pts.push([NaN,NaN])}
  if(s.bad)extendFlag(flags,s.t-.02,s.t+.02);
  pts.push([x,mid-s.y*(mid-6)/limit]);previous=s;
 }
 const spans=[...flags,...motionPeriods,...pulseFailures];
 shadeBad(ctx,spans,toX,3,h-20);
 line(ctx,pts,'#138074',1.6);
 if(spans.length){
  ctx.beginPath();
  for(const [a,b] of spans)ctx.rect(toX(a),3,toX(b)-toX(a),h-23);
  ctx.clip();ctx.clearRect(left,3,right-left,h-23);ctx.fillStyle='rgba(205,44,65,.12)';ctx.fillRect(left,3,right-left,h-23);line(ctx,pts,'#c63748',1.7,.5);
 }
 ctx.restore();
}
function refreshHemoglobin(){
 if(monitorBusy||performance.now()<monitorNext)return;
 const limit=opticalPSDMode&&nirsStage!=='activation'?32:null;
 monitorBusy=true;monitorNext=performance.now()+(limit?750:125);
 const rev=opticsRevision;
 api('optics/monitor',{source:state.source,stage:nirsStage,limit,spectrum_seconds:spectrumSeconds()}).then(data=>{
  if(rev!==opticsRevision||$('opticsPanel').hidden)return;
  monitorData=data;$('opticsTrace').hidden=!data;
  if(!data)return;
  const description=nirsStage==='activation'?'6 s delay':
   'HbO + HbR = HbT · '+(limit?'drag Hz to zoom':'change from 20 s baseline');
  const status=[description,opticalWarning(data)].filter(Boolean).join(' · ');
  if($('opticsStatus').textContent!==status)$('opticsStatus').textContent=status;
  drawHemoglobin();
 }).catch(()=>{
  if(rev===opticsRevision){monitorData=null;$('opticsTrace').hidden=true;$('opticsStatus').textContent='Optical analysis unavailable'}
 }).finally(()=>{monitorBusy=false});
}
function opticalWarning(data){
 const reasons=[];
 const end=(opticalEnd||data.end)-.35-(nirsStage==='activation'?6:0);
 const visible=t=>!Number.isFinite(end)||(t>=end-8.125&&t<=end+.125);
 if(data.sides.some(side=>side.corrected===true||Array.isArray(side.corrected)&&side.corrected.some(visible)))reasons.push('Amber · corrected');
 if(data.sides.some(side=>side.poor||side.samples?.some(r=>visible(r[0])&&(!r[1]||r[2]===null))))reasons.push('Red · unusable signal');
 return reasons.join(' · ');
}
// Shape-preserving interpolation for display only. Break at rejected samples and packet gaps.
function opticalCurve(rows,col,x,y){
 const pts=[];
 const slope=(a,b)=>a*b>0?2*a*b/(a+b):0;
 const connected=(a,b)=>a&&b&&Number.isFinite(a[col])&&Number.isFinite(b[col])&&b[0]>a[0]&&b[0]-a[0]<.38;
 for(let i=0;i<rows.length;i++){
  const a=rows[i],b=rows[i+1];
  if(!Number.isFinite(a[col])){pts.push([NaN,NaN]);continue}
  pts.push([x(a[0]),y(a[col])]);
  if(!b)continue;
  if(!connected(a,b)){if(Number.isFinite(b[col]))pts.push([NaN,NaN]);continue}
  const d=b[col]-a[col],p=rows[i-1],n=rows[i+2];
  const left=connected(p,a)?slope(a[col]-p[col],d):d;
  const right=connected(b,n)?slope(d,n[col]-b[col]):d;
  for(let j=1;j<8;j++){
   const t=j/8,u=1-t;
   pts.push([x(a[0]+t*(b[0]-a[0])),y(a[col]+t*t*(3-2*t)*d+t*u*(u*left-t*right))]);
  }
 }
 return pts;
}
// Keep eight seconds of estimates. The last six seconds
// have no causal estimate yet, even when the optical signal is clean.
function activationDelay(ctx,left,right,top,bottom,h,flags=[]){
 const pxPerSecond=(right-left)/14,cutoff=right-6*pxPerSecond;
 const start=cutoff-.5*pxPerSecond,finish=cutoff+.5*pxPerSecond;
 // Paint a single field over the trace. A flagged interval at the edge
 // blends directly into purple. Never erase pixels at the clipping edge.
 const clear='rgba(107,78,181,0)',red='rgba(205,44,65,.14)',purple='rgba(107,78,181,.10)';
 ctx.save();
 const field=ctx.createLinearGradient(left,0,right,0);
 const add=(x,color)=>field.addColorStop(Math.max(0,Math.min(1,(x-left)/(right-left))),color);
 let from=start,ink=clear;
 for(const [a,b] of flags){
  if(b<=left||a>=cutoff)continue;
  add(a,clear);add(a,red);
  if(b>=cutoff){
   from=Math.max(start,a);ink=red;break;
  }
  add(b,red);add(b,clear);from=Math.max(from,b);
 }
 add(from,ink);add(finish,purple);
 // Canvas strokes straddle their coordinates. Cover both outer edges.
 const halfStroke=.5;
 ctx.fillStyle=field;ctx.fillRect(left,top-halfStroke,right-left,bottom-top+2*halfStroke);
 ctx.textAlign='center';
 text(ctx,'−6 s',cutoff,h-4,'#614997',10);
 text(ctx,'0 s',right,h-4,'#614997',10);
 ctx.restore();
 return cutoff;
}
// A soft pen only on the newest half-second. Nested strokes approximate
// a Gaussian edge in WebKit without blurring the grid or inventing samples.
function activationTrace(ctx,points,cutoff,pxPerSecond,alpha){
 const start=cutoff-.5*pxPerSecond;
 const pen=(a,b)=>{
  const gradient=ctx.createLinearGradient(start,0,cutoff+.25*pxPerSecond,0);
  gradient.addColorStop(0,'rgba(113,69,180,'+a+')');
  gradient.addColorStop(2/3,'rgba(113,69,180,'+b+')');
  gradient.addColorStop(1,'rgba(113,69,180,0)');
  return gradient;
 };
 const i=points.findIndex(p=>p[0]>=start);
 if(i<0){line(ctx,points,'#7145b4',1.7,alpha);return}
 const tail=points.slice(Math.max(0,i-1));
 ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
 for(const [width,opacity] of [[8,.045],[6,.09],[4,.16],[2.6,.21]]){
  line(ctx,tail,pen(0,opacity),width,alpha);
 }
 line(ctx,points,pen(1,.28),1.7,alpha);
 ctx.restore();
}
function drawHemoglobin(){
 if(!monitorData||nirsStage==='density'||$('opticsPanel').hidden)return;
 const model=nirsStage==='activation',colors=model?['#7145b4']:['#821537','#3278bf','#148266'];
 const names=model?['Relative estimate']:['HbO','HbR','HbT'];
 for(const [index,id] of ['opticsLeft','opticsRight'].entries()){
  const data=monitorData.sides[index],el=$(id);el.dataset.logicalHeight='172';
  const {ctx,w,h}=canvas(id),left=44,right=w-21,top=30,bottom=h-21;
  if(el._verticalAxes)el._verticalAxes.length=0;
  el._frequencyAxis=opticalPSDMode&&!model?{left,right,bottom}:null;
  text(ctx,index?'Right':'Left',1,15,'#304560',12);
  names.forEach((s,i)=>text(ctx,s,left+6+46*i,15,colors[i],11));
  const cutoff=model?right-(right-left)*6/14:right;
  const drawDelay=flags=>{if(model)activationDelay(ctx,left,right,top,bottom,h,flags)};
  if(data.message){drawDelay();text(ctx,data.message,4,90,'#66768a',12);continue}
  // Crop the display and scale together. Preserve the full physiological
  // baseline and model history in the optical monitor.
  const end=(opticalEnd||monitorData.end)-.35,delay=model?6:0;
  const spectral=!!data.power,rows=(data.samples||[]).filter(r=>r[0]>=end-delay-8.25&&r[0]<=end-delay+(model ? .5 : .25)),limit=opticalRangeHz;
  const bins=spectral?data.power.values.map(v=>v.slice(0,1+Math.round(limit/data.power.hz))):null;
  const values=(spectral?bins.flat():rows.flatMap(r=>r.slice(2))).filter(Number.isFinite);
  if(!values.length){
   if(rows.length){ctx.fillStyle='rgba(205,44,65,.14)';ctx.fillRect(left,top,cutoff-left,bottom-top)}
   drawDelay();text(ctx,'Check optical contact',left,80,'#b82937',12);continue
  }
  const peak=Math.max(.000001,...values.map(Math.abs))*1.12;
  const [lo,hi]=chartAxis(el,nirsStage+(spectral?' PSD':''),spectral?0:-peak,peak,{l:left,t:top,b:bottom},drawHemoglobin,spectral?'positive':'symmetric');
  const y=v=>Number.isFinite(v)?bottom-(v-lo)*(bottom-top)/(hi-lo):NaN;
  // Leave enough buffered time for the next measured 250 ms block.
  const x=t=>right+(t-end)*(right-left)/(8+delay);
  for(let i=0;i<=(model?3:4);i++){
   const xx=left+(cutoff-left)*i/4;
   line(ctx,[[xx,top],[xx,bottom]],'#e1e8ee');
   const sec=2*(4-i)+delay;
   if(!spectral)text(ctx,sec?'−'+sec+' s':'Now',xx-14,h-4,'#687f93',10);
  }
  if(spectral)opticalTicks(ctx,left,right,h,limit);
  for(const v of spectral?[0,hi]:[lo,0,hi]){
   line(ctx,[[left,y(v)],[cutoff,y(v)]],v===0?'#b2c1ce':'#e2e8ed');
   text(ctx,String(Number(v.toPrecision(3))),1,y(v)+3,'#65798b',10);
  }
  // A buffered quarter-second of actual estimates can extend under the tint.
  // The gradient fades the stroke without a hard cut at the −6 s grid position.
  ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
  if(spectral&&data.poor){ctx.fillStyle='rgba(205,44,65,.12)';ctx.fillRect(left,top,right-left,bottom-top)}
  const bad=[],amber=[];
  if(spectral&&data.corrected===true){
   ctx.fillStyle='rgba(227,151,20,.12)';ctx.fillRect(left,top,right-left,bottom-top);
  }
  if(Array.isArray(data.corrected)){
   for(const t of data.corrected)extendFlag(amber,t-.125,t+.125);
   ctx.fillStyle='rgba(227,151,20,.18)';
   for(const [a,b] of amber)if(x(b)>left&&x(a)<cutoff)
    ctx.fillRect(x(a),top,Math.min(cutoff,x(b))-x(a),bottom-top);
  }
  for(const [t,quiet,v] of rows)if(!quiet||v===null)extendFlag(bad,t-.125,t+.125);
  if(!model)shadeBad(ctx,bad,x,top,bottom);
  colors.forEach((color,i)=>{
   const points=spectral?bins[i].map((v,j)=>[left+(right-left)*j*data.power.hz/limit,y(v)]):opticalCurve(rows,i+2,x,y);
   if(model)activationTrace(ctx,points,cutoff,(right-left)/14,data.poor ? .5 : 1);
   else line(ctx,points,color,i===2?1.2:1.7,data.poor ? .5 : 1);
  });
  ctx.restore();if(model)drawDelay(bad.map(([a,b])=>[x(a),x(b)]));
 }
}
function shownOptics(){
 const layout=opticalLayout(opticalWidth);
 return layout.filter(r=>(opticalWidth===4||r.site==='O')&&['730','850'].includes(r.light));
}
function refreshOpticalSpectrum(){
 if(opticalPSDBusy||performance.now()<opticalPSDNext)return;
 opticalPSDBusy=true;opticalPSDNext=performance.now()+750;
 const rev=opticsRevision,limit=32;
 api('optics/spectrum',{source:state.source,limit,spectrum_seconds:spectrumSeconds()}).then(data=>{
  if(rev!==opticsRevision||!opticalPSDMode||$('opticsPanel').hidden)return;
  opticalPSD=data?.power?.length===opticalWidth?data:null;
  if(opticalPSD)motionPeriods=motionPeriods.filter(r=>r[1]>data.end-61);
  $('opticsTrace').hidden=!opticalPSD;
  $('opticsStatus').textContent=opticalPSD?spectrumSeconds()+' s · drag Hz to zoom'+(data.gap?' · signal gaps':''):'Waiting for continuous light data…';
  if(opticalPSD)drawOpticalSpectrum();
 }).catch(()=>{if(rev===opticsRevision){opticalPSD=null;$('opticsTrace').hidden=true;$('opticsStatus').textContent='Optical spectrum unavailable'}}).finally(()=>{opticalPSDBusy=false});
}
// The sensor is sampled at 64 Hz. Fetch through Nyquist once per PSD
// refresh, then crop locally so dragging never starts another analysis.
let opticalRangeHz=3;
function setOpticalRange(hz){
 const value=Math.max(.25,Math.min(32,Math.round(hz*4)/4));
 if(value===opticalRangeHz)return;
 opticalRangeHz=value;
 if(nirsStage==='density')drawOpticalSpectrum();else drawHemoglobin();
}
function opticalTicks(ctx,left,right,h,limit){
 ctx.save();
 for(let i=0;i<=4;i++){
  if(i%2&&(right-left<215||limit<1))continue;
  ctx.textAlign=i===4?'right':i?'center':'left';
  text(ctx,String(limit*i/4)+(i===4?' Hz':''),left+(right-left)*i/4,h-5,'#63738a',10);
 }
 ctx.restore();
}
function bindOpticalFrequency(el){
 bindFrequencyDrag(el,()=>opticalRangeHz,setOpticalRange,3);
}
function bindFrequencyDrag(el,read,update,initial){
 let drag=null;
 const enabled=()=>el.id==='motionTrace'?el.dataset.mode==='spectral':opticalPSDMode;
 const hit=e=>{
  if(!enabled())return false;
  const r=el.getBoundingClientRect(),x=(e.clientX-r.left)*el.clientWidth/r.width,y=(e.clientY-r.top)*Number(el.dataset.logicalHeight)/r.height;
  return (el._frequencyAxes||[el._frequencyAxis]).some(a=>a&&x>=a.left&&x<=a.right+12&&y>=a.bottom-3&&y<=a.bottom+23);
 };
 el.addEventListener('pointerdown',e=>{
  if(e.button!==0||!hit(e))return;
  drag={id:e.pointerId,x:e.clientX,hz:read()};
  el.setPointerCapture(e.pointerId);el.style.cursor='var(--axis-x-grabbing)';e.preventDefault();
 });
 el.addEventListener('pointermove',e=>{
  if(!drag){el.style.cursor=hit(e)?'var(--axis-x-grab)':'';return}
  if(e.pointerId!==drag.id||!enabled())return;
  const hz=drag.hz*Math.exp((drag.x-e.clientX)/110);
  update(hz);
 });
 const end=e=>{
  if(drag?.id!==e.pointerId)return;
  drag=null;el.style.cursor=hit(e)?'var(--axis-x-grab)':'';
 };
 for(const type of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(type,end);
 el.addEventListener('dblclick',e=>{if(hit(e)){e.preventDefault();update(initial)}});
}
function drawOpticalSpectrum(){
 if(!opticalPSD||!opticalPSDMode||nirsStage!=='density'||$('opticsPanel').hidden)return;
 const {power,hz,segments,count,end,gap}=opticalPSD;
 const layout=shownOptics(),limit=opticalRangeHz,height=72;
 for(const [side,id] of ['opticsLeft','opticsRight'].entries()){
  const el=$(id);el.dataset.logicalHeight=String(height*layout.length+20);
  const {ctx,w,h}=canvas(id),left=67,right=w-18;
  el._frequencyAxis={left,right,bottom:h-23};
  if(el._verticalAxes)el._verticalAxes.length=0;
  layout.forEach(({site,light,index},i)=>{
   const k=index+side-1,values=power[k]?.slice(0,1+Math.round(limit/hz)),top=i*height+3,bottom=(i+1)*height-5;
   const bad=gap||count[k]<segments;
   const label=(side?'R ':'L ')+light;
   const col=bad?'#c33749':opticalColor(light);
   if(bad){ctx.fillStyle='rgba(205,44,65,.10)';ctx.fillRect(left,top,right-left,bottom-top)}
   text(ctx,label,2,top+21,col,11);
   for(let j=0;j<=4;j++){
    const x=left+(right-left)*j/4;line(ctx,[[x,top],[x,bottom]],'#dee5ec');
   }
   line(ctx,[[left,bottom],[right,bottom]],'#cbd7e3');
   if(!values){text(ctx,'Check signal',left+5,top+21,col);return}
   // Scale in milli-OD internally for the shared drag handler. Labels remain in OD²/Hz.
   const max=chartAxis(el,'PSD '+label,0,Math.max(1e-16,...values)*1.1e6,{l:left,t:top,b:bottom},drawOpticalSpectrum,'positive',i)[1]/1e6;
   text(ctx,max.toExponential(1),2,top+36,'#697e92',10);
   ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
   line(ctx,values.map((v,j)=>[left+(right-left)*j*hz/limit,bottom-v*(bottom-top)/max]),col,1.5);ctx.restore();
  });
  opticalTicks(ctx,left,right,h,limit);
 }
}
function opticalColor(light){return ({'730':'#7050a2','850':'#0f8078',Red:'#b35338',Amb:'#62748a'})[light]}
function opticalPath(rows,channel){
 const levels=rows.map(r=>r[channel]).filter(v=>v>0&&v<1048575).sort((a,b)=>a-b);
 if(!levels.length)return {};
 const ref=levels[Math.floor(levels.length/2)];
 const amplitude=v=>-Math.log10(v/ref);
 const auto=Math.max(.0001,1.15*Math.max(amplitude(levels[Math.floor(.01*levels.length)]),-amplitude(levels[Math.floor(.99*levels.length)])));
 const path=new Path2D(),origin=rows[0][0],flags=[];let prior=-Infinity,flat=origin,previous,flatValue;
 for(const row of rows){
  const v=row[channel],x=row[0]-origin;
  if(Number.isFinite(previous)&&row[0]-previous>1.5/64)extendFlag(flags,previous,row[0]);
  previous=row[0];
  if(!(v>0&&v<1048575)){extendFlag(flags,row[0]-.02,row[0]+.02);prior=-Infinity;continue}
  if(v!==flatValue){flat=row[0];flatValue=v}
  if(row[0]-flat>.5)extendFlag(flags,flat,row[0]);
  if(x-prior>1.5/64)path.moveTo(x,amplitude(v));else path.lineTo(x,amplitude(v));
  prior=x;
 }
 return {origin,path,auto,flags};
}
function drawOptics(){
 if(!opticalRows.length||opticalPSDMode)return;
 const layout=shownOptics(),rowHeight=78;
 for(const [side,id] of ['opticsLeft','opticsRight'].entries()){
  const el=$(id);el.dataset.logicalHeight=String(layout.length*rowHeight+22);
  const {ctx,w,h}=canvas(id),left=63,right=w-17;
  if(el._verticalAxes)el._verticalAxes.length=0;
  layout.forEach(({site,light,index},i)=>{
   const channel=index+side,top=i*rowHeight+3,bottom=(i+1)*rowHeight-3,mid=(top+bottom)/2;
   const col=opticalColor(light);
   const label=(side?'R ':'L ')+light;
   text(ctx,label,2,mid-3,col,11);line(ctx,[[left,mid],[right,mid]],'#d8dfea');
   const {origin,path,auto,flags}=opticalPaths[channel]??=opticalPath(opticalRows,channel);
   if(!path){ctx.fillStyle='rgba(205,44,65,.12)';ctx.fillRect(left,top,right-left,bottom-top);text(ctx,'No light signal',left+5,mid-4,'#c33749');return}
   const max=chartAxis(el,label,-auto,auto,{l:left,t:top,b:bottom},drawOptics,'symmetric',i)[1];
   text(ctx,'±'+Number(max.toPrecision(3)),2,mid+10,'#66768a',10);
   ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
   // Transform coordinates, not the pen width, and never join missing samples.
   const sx=(right-left)/8,sy=-(bottom-top)/(2*max);
   shadeBad(ctx,[...flags,...motionPeriods],t=>right+(t-opticalEnd)*sx,top,bottom);
   const projected=new Path2D();
   projected.addPath(path,{a:sx,d:sy,e:right-(opticalEnd-origin)*sx,f:mid});
   ctx.strokeStyle=col;ctx.lineWidth=1.25;ctx.stroke(projected);ctx.restore();
  });
  for(let s=0;s<=8;s+=w<350?4:2)text(ctx,s?'−'+s+' s':'Now',right-(right-left)*s/8-13,h-6,'#63738a',10);
 }
}
// Show the unfiltered values available to the live monitor. Keep the user's
// normal graph choices and filters intact when this inspector closes.
// Shape-preserving cubic segments pass through every reading, without
// rounding off extrema or connecting two packets across a missing sample.
function sensorPath(points,origin,gap){
 const path=new Path2D();
 const tangent=(a,b)=>a*b>0?2*a*b/(a+b):0;
 let prev=null,priorSlope=0;
 for(let i=0;i<points.length;i++){
  const row=points[i],next=points[i+1],x=row[0]-origin,v=row[1];
  if(!Number.isFinite(v)||!Number.isFinite(x)){prev=null;continue}
  const dt=prev?row[0]-prev[0]:0;
  if(dt<=0||dt>gap){path.moveTo(x,v);prev=row;priorSlope=null;continue}
  const slope=(v-prev[1])/dt;
  const nextDt=next?next[0]-row[0]:0;
  const start=priorSlope===null?slope:tangent(priorSlope,slope);
  const end=nextDt>0&&nextDt<=gap&&Number.isFinite(next[1])?tangent(slope,(next[1]-v)/nextDt):slope;
  path.bezierCurveTo(x-2*dt/3,prev[1]+start*dt/3,x-dt/3,v-end*dt/3,x,v);
  priorSlope=slope;prev=row;
 }
 return path;
}
const projectedPaths=new WeakMap();
function strokeSensor(ctx,path,origin,end,left,right,top,bottom,lo,hi,color,width,alpha=1){
 const sx=(right-left)/8,sy=-(bottom-top)/(hi-lo);
 let cached=projectedPaths.get(path);
 if(!cached||cached.sx!==sx||cached.sy!==sy){
  const projected=new Path2D();
  projected.addPath(path,{a:sx,d:sy});
  cached={projected,sx,sy};projectedPaths.set(path,cached);
 }
 ctx.save();ctx.translate(right+(origin-end)*sx,bottom-sy*lo);
 ctx.strokeStyle=color;ctx.lineWidth=width;ctx.globalAlpha=alpha;ctx.stroke(cached.projected);ctx.restore();
}
const sensorAnchors={};
function sensorWindowEnd(key,latest,tick=performance.now(),buffer=.15){
 // Use the sample clock, immune to WebKit wall-clock drift after sleep.
 if(!Number.isFinite(latest)){delete sensorAnchors[key];return 0}
 let anchor=sensorAnchors[key];
 if(!anchor||Math.abs(latest-anchor.latest)>.5||tick-anchor.tick>500)anchor=sensorAnchors[key]={latest,tick,position:latest-buffer};
 const predicted=anchor.position+Math.max(0,tick-anchor.tick)/1000;
 if(anchor.latest!==latest){
  // Absorb polling jitter without rewinding the traces at each new packet.
  anchor.position=Math.max(anchor.position,predicted+Math.min(.02,.1*(latest-buffer-predicted)));
  anchor.latest=latest;
 }else anchor.position=predicted;
 anchor.tick=tick;
 return key==='optics'?Math.min(latest,anchor.position):anchor.position;
}

function rawChart(id,source,count,channels,latest,gap){
 const el=$(id),step=54;
 el.dataset.logicalHeight=String(step*count+20);
 const {ctx,w}=canvas(id),left=85,right=w-18;
 // Reuse native paths between packets. Only the transform scrolls each frame.
 let cache=el._sensorCache;
 if(!cache||cache.latest!==latest||cache.source!==source||cache.rows.length!==count){
  const rows=channels().map(({label,points,color})=>{
   const values=points.map(r=>r[1]).filter(Number.isFinite);
   if(!values.length)return {label,color};
   const min=Math.min(...values),max=Math.max(...values);
   return {label,color,center:(min+max)/2,half:Math.max(.0001,(max-min)*.54),
    path:sensorPath(points,latest,gap)};
  });
  cache=el._sensorCache={latest,source,rows};
 }
 const end=Math.min(latest,sensorWindowEnd(id,latest));
 const toX=t=>right+(right-left)*(t-end)/8;
 if(el._verticalAxes)el._verticalAxes.length=0;
 cache.rows.forEach(({label,color,center,half,path},i)=>{
  const top=i*step+4,bottom=top+step-8;
  text(ctx,label,1,(top+bottom)/2+4,color,11);
  for(let n=0;n<=8;n+=2)line(ctx,[[toX(end-n),top],[toX(end-n),bottom]],'#dde5ef');
  if(!path){text(ctx,'Waiting for signal',left+8,top+24,'#778599');return}
  const [lo,hi]=chartAxis(el,label,center-half,center+half,{l:left,t:top,b:bottom},drawRawSensors,'ends',i);
  ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
  strokeSensor(ctx,path,latest,end,left,right,top,bottom,lo,hi,color,1.1);ctx.restore();
 });
 for(let n=0;n<=8;n+=2)text(ctx,n?'−'+n+' s':'Now',toX(end-n)-11,step*count+16,'#64768a',10);
}
function drawRawSensors(){
 const panel=$('rawSensors');
 if(!panel||panel.hidden||!panel.getClientRects().length)return;

 const trace=state?.display_trace,available=state?.source==='simulation'||(state?.source==='live'&&state?.status?.athena);
 const colors=['#198574','#bd7741','#587bb2','#7145b4'];
 const times=trace?.times||[],values=trace?.values||[];
 rawChart('rawEEG',state.stale?null:times,boot.channels.length,()=>boot.channels.map((name,i)=>({
  label:name+' µV',color:colors[i%4],
  points:state.stale?[]:times.map((t,j)=>[t,values[j]?.[i]])
 })),times.at(-1)||0,1.75/256);
 const motion=state.motion_trace||{};
 const last=Math.max(motion.gyro?.at(-1)?.[0]||0,motion.acc?.at(-1)?.[0]||0);
 $('rawMotion').hidden=!last;
 if(last)rawChart('rawMotion',state.stale?null:motion,6,()=>['gyro','acc'].flatMap((key,i)=>{
  const rows=(motion[key]||[]).filter(r=>r[0]>=last-8.2).sort((a,b)=>a[0]-b[0]);
  return ['X','Y','Z'].map((name,axis)=>({
   label:(i?'Acc ':'Gyro ')+name+(i?' g':' °/s'),color:motionColors[axis],
   points:state.stale?[]:rows.map(([t,v])=>[t,v[axis]])
  }));
 }),last,1.6/52);
 $('rawOptics').hidden=$('rawOpticsKey').hidden=!available;
 if(!available)return;
 const key=opticalRows.length?(state.source==='simulation'?'Synthetic optical counts':'Optical counts')+' · L/R left/right · I/O inner/outer · Red 660 nm · Amb ambient light':'Waiting for optical samples…';
 if($('rawOpticsKey').textContent!==key)$('rawOpticsKey').textContent=key;
 $('rawOptics').hidden=!opticalRows.length;
 if(!opticalRows.length)return;
 const layout=opticalLayout(opticalWidth),end=opticalRows.at(-1)[0];
 for(const [side,id] of ['rawLeft','rawRight'].entries()){
  rawChart(id,opticalRows,layout.length,()=>layout.map(({site,light,index})=>({
   label:(side?'R':'L')+site+' '+light,color:opticalColor(light),
   points:opticalRows.slice(-528).map(row=>[row[0],row[index+side]])
  })),end,1.5/64);
 }
}
let motionRangeHz=26;
const motionColors=['#198574','#b36b23','#437aa5'];
function motionAxes(i){
 const names=i?['Forward / back','Side to side','Vertical']:['Tilt','Nod','Turn'];
 const mapped=state?.status?.model==='Muse 2'||state?.status?.athena;
 return names.map((name,k)=>'XYZ'[k]+(mapped?' · '+name:''));
}
function motionLegend(ctx,i,w,y){
 const labels=motionAxes(i);
 if(!labels.length)return;
 ctx.save();ctx.textAlign='right';
 let x=w-14;
 for(let k=2;k>=0;k--){
  const label=w<465?labels[k][0]:labels[k];
  text(ctx,label,x,y,motionColors[k],11);
  x-=(ctx.measureText(label)?.width||15)+16;
 }
 ctx.restore();
}
function setMotionRange(hz){
 const next=Math.min(26,Math.max(2,Math.round(hz*2)/2));
 if(next!==motionRangeHz){motionRangeHz=next;drawMotionTraces()}
}
function drawMotionSpectrum(el,ctx,w,h,colors){
 const limit=motionRangeHz,left=62,right=w-18;
 el._frequencyAxes=[];
 if(el._verticalAxes)el._verticalAxes.length=0;
 const seconds=spectrumSeconds();
 const description='X, Y, Z rotation and acceleration power · '+seconds+' s · drag a frequency axis to zoom, double-click to reset';
 if(el.title!==description){el.title=description;el.setAttribute('aria-label',description)}
 for(const [i,key,label,unit] of [[0,'gyro','Rotation rate','(°/s)²/Hz'],[1,'acc','Acceleration','g²/Hz']]){
  const top=i*h/2+23,bottom=(i+1)*h/2-23;
  text(ctx,label+' · '+unit,2,top-9,'#405970',11);
  motionLegend(ctx,i,w,top-9);
  el._frequencyAxes.push({left,right,bottom});
  const entry=!state.stale&&state.motion_spectra?.[key];
  if(entry&&entry.seconds!==seconds){text(ctx,'Updating…',left,top+34);continue}
  if(!entry){text(ctx,'Waiting for 2 s of continuous motion data',left,top+34);continue}
  const bins=1+Math.round(limit/entry.hz);
  const curves=entry.power.map(values=>values.slice(0,bins));
  const factor=i?1e6:1;
  const peak=Math.max(1e-6,...curves.flat().map(v=>v*factor))*1.1;
  const max=chartAxis(el,key+' axes'+' PSD',0,peak,{l:left,t:top,b:bottom},drawMotionTraces,'positive',i)[1]/factor;
  for(let step=0;step<=4;step++){
   const x=left+(right-left)*step/4;
   line(ctx,[[x,top],[x,bottom]],'#e1e8ee');
  }
  opticalTicks(ctx,left,right,bottom+21,limit);
  for(const v of [0,max/2,max]){
   const y=bottom-v*(bottom-top)/max;
   line(ctx,[[left,y],[right,y]],'#e1e8ee');
   text(ctx,v>0&&v<.001?v.toExponential(1):String(Number(v.toPrecision(3))),1,y+3,'#65798b',10);
  }
  ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
  curves.forEach((values,k)=>line(ctx,values.map((v,j)=>[left+(right-left)*j*entry.hz/limit,bottom-v*(bottom-top)/max]),colors[k],1.5));
  ctx.restore();
 }
}
function drawMotionTraces(){
 const el=$('motionTrace');
 if($('rawSensors')&&!$('rawSensors').hidden)drawRawSensors();
 if(!el||el.hidden||!el.getClientRects().length)return;
 const {ctx,w,h}=canvas('motionTrace'),series=state?.motion_trace||{},labels=[];
 const colors=motionColors;
 if(el.dataset.mode==='spectral'){drawMotionSpectrum(el,ctx,w,h,colors);return}
 for(const [i,key,label,unit] of [[0,'gyro','Rotation rate','°/s'],[1,'acc','Acceleration','g']]){
  const input=series[key]||[],latest=input.at(-1)?.[0],end=motionWindowEnd(key,latest);
  const top=i*h/2+22,bottom=(i+1)*h/2-24,mid=(top+bottom)/2;
  // The Athena and legacy packet decoders use opposite gyro signs.
  // Normalize the time plot only. Keep the raw inspector and recordings intact.
  const reverse=!i&&state.status?.athena;
  const scope=key+' axes'+(reverse?' Athena':'');
  let cache=el['_'+key];
  if(!cache||cache.input!==input||cache.scope!==scope){
   const samples=reverse?input.map(([t,v])=>[t,v.map(n=>-n)]):input;
   const rows=motionWindow(smoothMotionRows(scope,samples),latest);
   const peak=Math.max(0,...rows.flatMap(r=>r[1].map(Math.abs)));
   const paths=Array.from({length:3},(_,k)=>sensorPath(rows.map(([t,v])=>[t,v[k]]),latest,1.6/52));
   const span=latest-rows[0]?.[0];
   const cadence=span>2?' · '+((rows.length-1)/span).toFixed(1)+' samples/s':'';
   cache=el['_'+key]={input,scope,paths,peak,cadence};
  }
  const target=Math.max(i?1.2:10,cache.peak*1.04);
  const auto=Math.max(target,smoothMotionScale(scope,target));
  const [min,max]=chartAxis(el,scope,-auto,auto,{l:42,t:top,b:bottom},drawMotionTraces,'symmetric',i);
  const title=label+' · ±'+Number(max.toPrecision(3))+' '+unit;
  text(ctx,title,2,i*h/2+12);
  motionLegend(ctx,i,w,i*h/2+12);
  for(let t=0;t<=8;t++){const x=42+t*(w-55)/8;line(ctx,[[x,top],[x,bottom]],'#e5e9ef');text(ctx,(t-8)+'s',x-5,bottom+15)}
  for(const v of [min,0,max]){
   const y=bottom-(v-min)*(bottom-top)/(max-min);
   line(ctx,[[42,y],[w-13,y]],v===0?'#b9c8d3':'#e5e9ef');
   text(ctx,String(Number(v.toPrecision(3))),2,y+3);
  }
  if(!input.length||state.stale||end-latest>1){text(ctx,'Waiting for motion sensor data',48,mid);continue}
  labels.push(label+' · '+motionAxes(i).join(', ')+cache.cadence);
  ctx.save();ctx.beginPath();ctx.rect(42,top,w-55,bottom-top);ctx.clip();
  cache.paths.forEach((path,k)=>strokeSensor(ctx,path,latest,end,42,w-13,top,bottom,min,max,colors[k],1.6));
  ctx.restore();
 }
 const description=labels.join(' · ')||'Waiting for motion sensor data';
 if(el.getAttribute('aria-label')!==description){el.setAttribute('aria-label',description);el.title=description}
}

function initLiveSpectrum(column){
 const nav=document.createElement('div');nav.id='headsetViews';nav.className='live-view-tabs results-plot-modes';nav.setAttribute('aria-label','Headset visualization');
 const area=document.createElement('section');area.id='liveSpectrum';area.hidden=true;
 area.innerHTML='<div id="spectrumLegend" role="group" aria-label="Visible spectrum electrodes"></div><p id="spectrumStatus" class="muted"></p><div id="groupedSpectra"><canvas id="combinedSpectrum" height="300" aria-label="Power spectral density by electrode"></canvas><canvas id="pairedSpectrum" height="300" hidden></canvas></div><div class="spectrum-grid"></div>';
 const help=document.createElement('p');help.textContent='Recomputed every 250 ms, with approximately 0.5-second visual smoothing of curves. Drag the left power axis up/down to change its scale; drag the bottom frequency axis left to reveal higher frequencies (up to 128 Hz), or right to zoom in. Double-click either axis to reset it. Grouped Gamma bars represent 30–40 Hz. The optional 60 Hz notch attenuates nearby power; turn off “60 Hz notch” in Display settings to inspect the unnotched signal. 128 Hz is the Nyquist limit at 256 samples/second, not a guarantee of flat hardware response. Frequencies above it cannot be resolved. High pass and low pass apply the EEG display filters’ power response to each frequency bin. Turn off all three filters to inspect the full spectrum. Each Welch segment has its mean removed. The Y-axis is set from the first available samples and stays fixed as power changes; larger values clip at the top. Without a manual power scale, changing visible electrodes selects their fixed scale. Display smoothing does not change recordings or analysis. Uses 2-second Hann windows with 50% overlap. PSD is in µV²/Hz; band power is in µV². Each electrode skips flagged samples and gaps. Shorter clean stretches use 1 or 0.5 second segments with reduced frequency resolution. With no clean half-second, a faint red preview includes flagged samples. Red also warns of poor contact, missing data or very little clean EEG. Hover over an electrode to see how much was excluded. The recent window selects how many seconds of EEG contribute; during startup, the available duration may be shorter. A longer recent window smooths the estimate. Gamma is particularly sensitive to muscle activity.';
 $('spectrumHeading').append(headsetTextHelp('Spectrum settings',[
  personalElement('p','Window length sets how much recent data to use for EEG, fNIRS, rotation and acceleration. A longer window gives a steadier spectrum but responds more slowly to changes. Short windows make changes easier to spot but can miss slow fNIRS rhythms.'),
  personalElement('p','The default is 8 seconds. As readings arrive, each plot uses the available data up to that length. EEG and motion average shorter segments within the window. The fNIRS baseline and the time series stay unchanged.'),
  personalElement('h3','EEG power'),help
 ]));
 const electrodesHelp=personalElement('p','Use one plot, split electrodes by side or location, or give each electrode its own plot. The lines keep their electrode colors. Group by frequency bands shows integrated power for each band. These settings affect only the EEG display.');
 $('groupingHeading').append(headsetTextHelp('Display groupings',[electrodesHelp]));
 $('spectrumGrouping').onchange=drawLiveSpectrum;
 $('bandGrouping').onchange=drawLiveSpectrum;
 hiddenSpectrumBands.clear();
 const legend=area.querySelector('#spectrumLegend');
 for(const ch of electrodeNames(boot.channels)){
  const toggle=personalButton('',()=>toggleHeadsetChannel(ch));
  toggle.append(personalElement('span','','spectrum-cause'),personalElement('span',electrodeLabel(ch)));
  toggle.dataset.channel=ch;
  toggle.setAttribute('aria-pressed',String(!hiddenTraceChannels.has(ch)));
  legend.append(toggle);
 }
 for(const ch of electrodeNames(boot.channels)){const card=document.createElement('div');electrodeGridPosition(card,ch);const plot=document.createElement('canvas');plot.id='liveSpectrum'+ch;plot.height=190;card.append(plot);area.querySelector('.spectrum-grid').append(card)}
 const notchLabel=document.createElement('label');notchLabel.className='setting-switch';notchLabel.id='spectrumNotchSetting';notchLabel.innerHTML='<input id="spectrumNotch" type="checkbox" checked> 60 Hz notch';$('displayFiltersSlot').querySelector('.display-filter-controls').append(notchLabel);$('spectrumNotch').onchange=()=>{drawTrace();drawLiveSpectrum()};
 const change=kind=>{for(const b of nav.children)b.setAttribute('aria-pressed',String(b.dataset.view===kind));refreshOptics();drawLiveSpectrum();if(kind==='voltage'&&!$('trace').hidden)drawTrace()};
 for(const [kind,label] of [['voltage','Time series'],['spectral','Power spectrum']]){const b=personalButton(label,()=>change(kind));b.dataset.view=kind;b.setAttribute('aria-pressed',String(kind==='voltage'));nav.append(b)}column.prepend(nav);const label=personalElement('small','EEG','signal-source');label.id='eegLabel';$('trace').before(label);$('traceScaleLabel').after(area);renderBandControls();
 $('spectrumWindow').onchange=()=>{
  // Discard late optical replies from the previous window. Keep the calibrated baseline.
  opticsRevision++;monitorNext=opticalPSDNext=0;monitorData=opticalPSD=null;
  $('opticsTrace').hidden=true;
  if(!$('opticsPanel').hidden)$('opticsStatus').textContent='Updating…';
  refreshOptics();drawLiveSpectrum();drawMotionTraces();
 };
}
function syncVoltageLabels(){
 const labels=$('voltageChannels');
 if(!labels?.children)return;
 for(const button of labels.children){
  const ch=button.dataset.channel,visible=!hiddenTraceChannels.has(ch);
  button.setAttribute('aria-pressed',String(visible));
  button.title=(visible?'Dim ':'Restore ')+electrodeLabel(ch);
 }
}
function toggleHeadsetChannel(ch){
 if(hiddenTraceChannels.has(ch))hiddenTraceChannels.delete(ch);else hiddenTraceChannels.add(ch);
 syncVoltageLabels();
 renderArtifacts();
 drawLiveSpectrum();
 if($('trace')?.hidden===false)drawTrace();
}
function updateSpectrumLegend(data){
 for(const button of $('spectrumLegend').children){
  const ch=button.dataset.channel,i=boot.channels.indexOf(ch),entry=data?.channels[i];
  const visible=!hiddenTraceChannels.has(ch),pressed=String(visible);
  if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);
  const ink=spectrumInk(visible?entry:null,i);
  if(button.dataset.ink!==ink){button.style.setProperty('color',ink,'important');button.dataset.ink=ink}
  const causes=visible?entry?.causes||[]:[];
  const caption=causes[0]||'';
  if(button.firstElementChild.textContent!==caption)button.firstElementChild.textContent=caption;
  const note=entry?.preview_only?'Preview includes artifacts · no clean half-second':entry?.excluded_seconds?Number(entry.excluded_seconds.toFixed(2))+' s excluded':'';
  const title=[(visible?'Hide ':'Show ')+electrodeLabel(ch),...causes,visible?note:''].filter(Boolean).join(' · ');
  if(button.title!==title)button.title=title;
 }
}
function spectrumCauses(ch,regions,contact,gap){
 // Newest identifiable event first. Keep other causes in the tooltip.
 const labels=artifactCaptions(regions,[ch]).sort((a,b)=>b.offset-a.offset).map(artifactDescription);
 if(contact?.state&&contact.level!=='green')labels.push(contact.state);
 if(gap)labels.push('Data missing');
 const captions=new Set();
 for(const label of labels){
  if(/blink/i.test(label))captions.add('👁 Blink');
  else if(/eye movement/i.test(label))captions.add('👁 Eye movement');
  else if(label==='Muscle')captions.add('💢 Muscle');
  else if(label==='Electrode contact')captions.add('● Electrode contact');
  else if(label==='60 Hz interference')captions.add('● 60 Hz');
  else if(label==='Data missing')captions.add('Data missing');
  else if(/head|tongue|speech/i.test(label))captions.add('💢 '+label);
 }
 return [...captions];
}
function liveSpectrumQuality(data,seconds,notch=true){
 if(!data)return null;
 // A newer movement can already be visible in the time series while the
 // previous clean spectrum is still on screen. Color only the displayed bins.
 const frame=state.spectrum_quality||state;
 const end=frame.end??state.display_trace?.times?.at(-1);
 const channels=data.channels.map((entry,i)=>{
  if(!entry)return null;
  const ch=boot.channels[i];
  const regions=frame.artifact_regions?.filter(a=>a.channels.includes(ch)&&a.offset>=end-seconds&&a.onset<=end)||[];
  const lineRemoved=notch&&regions.some(a=>a.mains_only&&a.offset>=end-2);
  const contact=frame.contact?.find(q=>q.channel===ch);
  const relevant=regions.filter(a=>!notch||!a.mains_only);
  // A recognized excursion can keep the one-second contact card and the
  // two-second quality check elevated after the PSD already excluded it.
  const masked=entry.excluded_seconds>0&&!entry.preview_only;
  const pending=relevant.filter(a=>!masked||a.mains_only||a.offset>entry.mask_end+1/256);
  const accounted=masked&&entry.mask_end>=end-3;
  const coveredClip=accounted&&(contact?.clip_masked??['Probable blink','Eye movement','Muscle'].includes(contact?.state));
  const contactFault=contact?.level==='red'&&!coveredClip;
  const review=!accounted&&!lineRemoved&&(contact?.level==='yellow'||frame.quality?.some(q=>q.channel===ch&&q.state==='review'));
  const scarce=masked&&entry.excluded_seconds>(data.duration||seconds)/2;
  const noisy=entry.preview_only||entry.gap||contactFault||pending.length>0||review||scarce;
  const causes=noisy?spectrumCauses(ch,entry.preview_only||scarce?relevant:pending,contact,entry.gap):
   masked?spectrumCauses(ch,relevant.filter(a=>a.offset>=end-1),null,false).map(s=>s+' excluded'):[];
  return {...entry,artifact:Boolean(noisy),causes};
 });
 const short=channels.filter((e,i)=>e?.segment_seconds<2&&!hiddenTraceChannels.has(boot.channels[i]));
 const notices=[];
 if(channels.some((e,i)=>e?.preview_only&&!hiddenTraceChannels.has(boot.channels[i])))notices.push('No clean half-second on affected channels · preview includes artifacts');
 if(short.length)notices.push([...new Set(short.map(e=>e.segment_seconds))].join(' / ')+' s segments · lower resolution');
 return {...data,channels,artifact:channels.some((e,i)=>e?.artifact&&!hiddenTraceChannels.has(boot.channels[i])),warning:notices.join(' · ')};
}
function spectrumInk(entry,i){return entry?.artifact?'#d33441':colors[i]}
function spectrumOpacity(entry,clean=1){return entry?.artifact ? .30 : clean}
function drawLiveSpectrum(){
 if(!$('liveSpectrum')||$('liveSpectrum').hidden)return;
 const seconds=$('spectrumWindow').value,notch=$('spectrumNotch')?.checked!==false,filters=spectrumFilters(),data=liveSpectrumQuality(smoothSpectrum(state?.stale?null:spectrumDisplayData(state?.live_spectra?.[seconds],notch,filters),seconds+'/'+notch+'/'+filters),Number(seconds),notch),bands=$('bandGrouping').checked;
 updateSpectrumLegend(data);
 $('spectrumStatus').textContent=state?.stale?'Waiting for live EEG':data?.warning||'';$('spectrumStatus').hidden=!$('spectrumStatus').textContent;
 const grouping=$('spectrumGrouping').querySelector('input:checked').value,combined=grouping!=='separate';$('groupedSpectra').hidden=!combined;$('liveSpectrum').querySelector('.spectrum-grid').hidden=combined;
 if(combined){const groups=spectrumGroups(grouping);$('pairedSpectrum').hidden=groups.length<2;groups.forEach((g,i)=>(bands?drawCombinedBands:drawCombinedSpectrum)(data,i?'pairedSpectrum':'combinedSpectrum',g.channels,g.label,i===0));return}
 const labels=['δ 1–4','θ 4–8','α 8–13','β 13–20','β 20–30','γ 30–40'];
 boot.channels.forEach((ch,i)=>{const el=$('liveSpectrum'+ch);el.parentElement.hidden=hiddenTraceChannels.has(ch);if(el.parentElement.hidden)return;const {ctx,w,h}=canvas(el.id),entry=data?.channels[i],l=46,r=w-12,t=30,b=h-35;
 text(ctx,electrodeLabel(ch),48,13,spectrumInk(entry,i),11);if(bands||i===boot.channels.findIndex(ch=>!hiddenTraceChannels.has(ch)))text(ctx,bands?'µV²':'µV²/Hz',2,13);if(!entry||state?.stale){text(ctx,state?.stale?'No current EEG':'Need 0.5 s of continuous EEG',l,65);return}
 const values=bands?entry.bands:entry.psd,auto=bands?smoothSpectrumAxis('channel'+i,Math.max(.01,...values.filter((v,j)=>!hiddenSpectrumBands.has(j)))*1.1):psdMaximum(data);const max=bands?chartAxis(el,'bands',0,auto,{l,t,b},drawLiveSpectrum,'positive')[1]:auto;if(!bands){if(el._verticalAxes)el._verticalAxes.length=0;bindLiveSpectrumScale(el,{l,r,t,b,max});drawFrequencyGuides(ctx,l,r,t,b)}else el._spectrumGeometry=null;for(let k=0;k<=3;k++){const y=b-k*(b-t)/3;line(ctx,[[l,y],[r,y]],'#e1e7ee');if(bands||i===boot.channels.findIndex(ch=>!hiddenTraceChannels.has(ch)))text(ctx,(max*k/3).toPrecision(2),1,y+3)}
 if(bands){const visible=visibleBandIndices(),step=(r-l)/Math.max(1,visible.length);visible.forEach((j,position)=>{const v=values[j];ctx.fillStyle=spectrumInk(entry,i);ctx.globalAlpha=spectrumOpacity(entry,.75);ctx.fillRect(l+position*step+step*.15,b-Math.min(v/max,1)*(b-t),step*.7,Math.min(v/max,1)*(b-t));ctx.globalAlpha=1;text(ctx,labels[j],l+position*step,b+16,undefined,8)})}
 else{line(ctx,values.map((v,j)=>[frequencyX(data.frequencies[j],l,r),frequencyVisible(data.frequencies[j])?b-Math.min(v/max,1)*(b-t):NaN]),spectrumInk(entry,i),1.6,spectrumOpacity(entry));drawFrequencyTicks(ctx,l,r,b)}
 });
}

function finishStartup(){
 if(!journeyReady||!state||!document.body.classList.contains('app-loading'))return;
 if(!active&&!personalBusy&&!state?.typing?.running&&!state?.developer?.recording){chosenActivityTitle='';for(const area of Object.keys(activityResume))delete activityResume[area];}
 updateActivityBranch();journeySetStep(personalBusy&&personalKind==='matrix'?'run':'headset');document.body.classList.remove('app-loading');
}
function startupProblem(message){
 const status=$('startupMessage');if(!status)return;status.dataset.startupError='true';status.textContent='Startup could not finish: '+message;
 for(const d of document.querySelectorAll('dialog[open]'))d.close();
 if(!$('startupRetry')){const retry=personalButton('Retry',()=>location.reload());retry.id='startupRetry';$('startupScreen').append(retry)}
}
setTimeout(()=>{if(document.body.classList.contains('app-loading')&&!$('startupMessage')?.dataset.startupError){$('startupMessage').textContent='Still starting the local service. Bluetooth will be available shortly.'}},8000);

function spectrumGroups(mode){return mode==='lr'?[{label:'Left',channels:['AF7','TP9']},{label:'Right',channels:['AF8','TP10']}]:mode==='ft'?[{label:'Frontal',channels:['AF7','AF8']},{label:'Temporal',channels:['TP9','TP10']}]:[{label:'',channels:['AF7','TP9','AF8','TP10'].filter(ch=>boot.channels.includes(ch))}] }
function drawCombinedSpectrum(data,id='combinedSpectrum',include=boot.channels,title='',labelAxis=true,options={}){
 const {ctx,w,h}=canvas(id),l=48,r=w-15,b=h-36;let t=38;
 const channels=boot.channels.map((ch,i)=>({ch,i,entry:data?.channels[i]})).sort((a,b)=>include.indexOf(a.ch)-include.indexOf(b.ch)).filter(c=>include.includes(c.ch)&&(options.training||options.recorded||!hiddenTraceChannels.has(c.ch)));
 if(labelAxis)text(ctx,'µV²/Hz',2,13);if(title)text(ctx,title,l,12);
 if(options.recorded||options.training){let legendX=l,legendY=24;channels.forEach(c=>{const label=electrodeLabel(c.ch)+(c.entry?'':' · waiting');ctx.font='10px -apple-system,sans-serif';const width=ctx.measureText(label).width;if(legendX+width>r){legendX=l;legendY+=13}text(ctx,label,legendX,legendY,spectrumInk(c.entry,c.i),10);legendX+=width+18});t=Math.max(t,legendY+15);}else t=24;
 const hidden=options.hiddenBands||hiddenSpectrumBands,visible=f=>{const i=spectrumBandDefinitions.findIndex(([,lo,hi],i)=>f>=lo&&(f<hi||i===5&&f<=hi));return i>=0&&!hidden.has(i)},bands=spectrumBandDefinitions.filter((_,i)=>!hidden.has(i)),total=bands.reduce((sum,[,lo,hi])=>sum+hi-lo,0),rx=f=>l+bands.reduce((sum,[,lo,hi])=>sum+Math.max(0,Math.min(f,hi)-lo),0)/Math.max(1,total)*(r-l);const auto=options.recorded?(options.axes[options.key]??=Math.max(.01,...channels.flatMap(c=>(c.entry?.psd||[]).filter((v,j)=>visible(data.frequencies[j]))))*1.15):options.training?smoothSpectrumAxis('feedback-preview',Math.max(.01,...channels.flatMap(c=>(c.entry?.psd||[]).filter((v,j)=>data.frequencies[j]<=40)))*1.1,!!data):psdMaximum(data);const x=f=>options.training?l+f/40*(r-l):options.recorded?rx(f):frequencyX(f,l,r);if(options.recorded){bands.forEach(([name,lo,hi],i)=>{ctx.fillStyle=i%2?'#34567804':'#34567809';ctx.fillRect(x(lo),t,x(hi)-x(lo),b-t);text(ctx,name,(x(lo)+x(hi))/2-10,t+12,'#8796a6',9)})}else if(!options.training)drawFrequencyGuides(ctx,l,r,t,b);
 const el=$(id);
 const max=options.training||options.recorded?chartAxis(el,'power-'+(options.key||''),0,auto,{l,t,b},()=>drawCombinedSpectrum(data,id,include,title,labelAxis,options),'positive')[1]:auto;
 if(!options.training&&!options.recorded){if(el._verticalAxes)el._verticalAxes.length=0;bindLiveSpectrumScale(el,{l,r,t,b,max})}
 for(let k=0;k<=4;k++){const y=b-k*(b-t)/4;line(ctx,[[l,y],[r,y]],'#e1e7ee');if(labelAxis)text(ctx,Number((max*k/4).toPrecision(4)),2,y+3)}
 if(options.training||options.recorded){for(const f of (options.recorded?[1,4,8,12,20,30,40].filter(visible):[0,4,8,13,20,30,40]))text(ctx,String(f),x(f)-5,b+16);text(ctx,'Hz',r-12,b+31)}else drawFrequencyTicks(ctx,l,r,b);
 if((!options.recorded&&state?.stale)||!channels.some(c=>c.entry)){text(ctx,channels.length?(options.recorded?'No recorded spectrum':state?.stale?'No current EEG':'Need 0.5 s of continuous EEG'):'Select an electrode above',l,65);return}
 if(options.recorded){ctx.save();ctx.beginPath();ctx.rect(l,t,r-l,b-t);ctx.clip();for(const c of channels){if(!c.entry?.ci_low||!c.entry?.ci_high)continue;for(const [,lo,hi]of bands){const ids=data.frequencies.map((f,i)=>f>=lo&&f<=hi?i:-1).filter(i=>i>=0);if(ids.length<2)continue;ctx.beginPath();ids.forEach((j,k)=>{const px=x(data.frequencies[j]),py=b-c.entry.ci_high[j]/max*(b-t);k?ctx.lineTo(px,py):ctx.moveTo(px,py)});[...ids].reverse().forEach(j=>ctx.lineTo(x(data.frequencies[j]),b-c.entry.ci_low[j]/max*(b-t)));ctx.closePath();ctx.fillStyle=spectrumInk(c.entry,c.i);ctx.globalAlpha=.13;ctx.fill()}}ctx.restore()}
 if(options.references?.length){ctx.save();ctx.beginPath();ctx.rect(l,t,r-l,b-t);ctx.clip();for(const reference of options.references){ctx.setLineDash(reference.dash);for(const c of channels){line(ctx,reference.psd[c.i].map((v,j)=>[x(1+j*.5),visible(1+j*.5)?b-Math.min(v/max,1)*(b-t):NaN]),spectrumInk(c.entry,c.i),1.4)}}ctx.restore()}
 ctx.save();ctx.beginPath();ctx.rect(l,t,r-l,b-t);ctx.clip();
 for(const c of channels)if(c.entry)line(ctx,c.entry.psd.map((v,j)=>[x(data.frequencies[j]),(options.training?data.frequencies[j]<=40:(options.recorded?visible(data.frequencies[j]):frequencyVisible(data.frequencies[j])))?b-Math.min(v/max,1)*(b-t):NaN]),spectrumInk(c.entry,c.i),1.7,spectrumOpacity(c.entry));ctx.restore();
}

const fixedSpectrumAxes={};
// Manual scales are display-only and shared by the live electrode plots.
const liveSpectrumScale={high:40,power:null};
function spectrumFilters(){
 const highPass=$('displayHighPass')?.checked?Number($('displayLow').value):0;
 const lowPass=$('displayLowPass')?.checked?Number($('displayHigh').value):0;
 return [highPass,lowPass];
}
function spectrumDisplayData(entry,notch=true,[hp,lp]=spectrumFilters()){
 if(!entry)return null;
 const data=notch?entry:{...entry,channels:entry.raw_channels||[]};
 if(!hp&&!lp)return data;
 // Squared frequency responses of the two displayTrace recurrences at 256 Hz.
 // Weight the Welch bins before integration, without modifying the shared spectra.
 const a=1/(1+2*Math.PI*hp/256),b=Math.exp(-2*Math.PI*lp/256);
 const gains=data.frequencies.map(f=>{
  const d=4*Math.sin(Math.PI*f/256)**2;
  return (hp?a*a*d/((1-a)**2+a*d):1)*(lp?(1-b)**2/((1-b)**2+b*d):1);
 });
 const step=data.frequencies[1]-data.frequencies[0];
 return {...data,channels:data.channels.map(ch=>{
  if(!ch)return null;
  const psd=ch.psd.map((power,i)=>power*gains[i]);
  const bands=spectrumBandDefinitions.map(([,lo,hi])=>{
   let total=0;
   for(let i=0;i<psd.length&&data.frequencies[i]<hi;i++)if(data.frequencies[i]>=lo)total+=psd[i];
   return total*step;
  });
  return {...ch,psd,bands};
 })};
}

function liveSpectrumSpans(){return spectrumBandDefinitions.map(([name,lo,hi],i)=>[name,lo,Math.min(liveSpectrumScale.high,i===5?128:hi)]).filter(([,lo,hi],i)=>hi>lo&&!hiddenSpectrumBands.has(i))}
function spectrumDraggedScale(start,delta,axis){return axis==='x'?Math.max(8,Math.min(128,start*Math.exp(-delta/180))):Math.max(.001,Math.min(1e9,start*Math.exp(delta/100)))}
function bindLiveSpectrumScale(el,geometry){
 const cursor=(axis,down=false)=>axis==='x'?(down?'var(--axis-x-grabbing)':'var(--axis-x-grab)'):axis==='y'?(down?'grabbing':'grab'):'';
 el._spectrumGeometry=geometry;if(el._spectrumScaleBound)return;el._spectrumScaleBound=true;el.style.touchAction='none';
 el.title='Drag left axis to scale power; drag bottom axis to scale frequency (up to 128 Hz). Double-click an axis to reset.';
 let drag=null;
 const position=e=>{const box=el.getBoundingClientRect();return {x:e.clientX-box.left,y:e.clientY-box.top}},axisAt=e=>{const g=el._spectrumGeometry;if(!g)return null;const {x,y}=position(e);return x>=0&&x<g.l&&y>=g.t-12&&y<=g.b+12?'y':x>=g.l&&x<=g.r&&y>=g.b?'x':null};
 el.addEventListener('pointerdown',e=>{if(e.button!==0)return;const axis=axisAt(e);if(!axis)return;e.preventDefault();const p=position(e);drag={axis,start:axis==='x'?liveSpectrumScale.high:el._spectrumGeometry.max,origin:axis==='x'?p.x:p.y};el.style.cursor=cursor(axis,true);el.setPointerCapture(e.pointerId)});
 el.addEventListener('pointermove',e=>{el.style.cursor=drag?cursor(drag.axis,true):cursor(axisAt(e));if(!drag)return;const p=position(e),value=spectrumDraggedScale(drag.start,(drag.axis==='x'?p.x:p.y)-drag.origin,drag.axis);if(drag.axis==='x')liveSpectrumScale.high=value;else liveSpectrumScale.power=value;drawLiveSpectrum()});
 const end=e=>{if(!drag)return;drag=null;el.style.cursor=cursor(axisAt(e));if(el.hasPointerCapture(e.pointerId))el.releasePointerCapture(e.pointerId)};
 el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);el.addEventListener('lostpointercapture',end);
 el.addEventListener('dblclick',e=>{const axis=axisAt(e);if(!axis)return;e.preventDefault();if(axis==='x')liveSpectrumScale.high=40;else liveSpectrumScale.power=null;drawLiveSpectrum()});
}

let spectrumAnimation={key:null,time:0,data:null,axes:{}};
function smoothSpectrum(target,key,clock=performance.now()){
 if(!target){spectrumAnimation={key:null,time:clock,data:null,axes:{}};return null}
 const old=spectrumAnimation;
 if(old.key!==key||!old.data||clock-old.time>1500){spectrumAnimation={key,time:clock,data:JSON.parse(JSON.stringify(target)),axes:{}};return spectrumAnimation.data}
 const alpha=1-Math.exp(-Math.max(0,clock-old.time)/500);old.time=clock;
 old.data={...target,channels:target.channels.map((entry,i)=>{if(!entry)return null;const previous=old.data.channels[i];if(!previous||previous.psd.length!==entry.psd.length||previous.preview_only!==entry.preview_only||previous.mask_end!==entry.mask_end)return {...entry,psd:[...entry.psd],bands:[...entry.bands]};return {...entry,psd:entry.psd.map((v,j)=>previous.psd[j]+alpha*(v-previous.psd[j])),bands:entry.bands.map((v,j)=>previous.bands[j]+alpha*(v-previous.bands[j]))}})};
 return old.data;
}
function smoothSpectrumAxis(key,target,ready=true){
 // Scale only on an explicit visibility change, never in response to evolving EEG.
 key=$('bandGrouping').checked+'/'+key+'/'+[...hiddenSpectrumBands].sort().join(',')+'/'+[...hiddenTraceChannels].sort().join(',');
 if(!ready)return fixedSpectrumAxes[key]||target;
 if(fixedSpectrumAxes[key]===undefined)fixedSpectrumAxes[key]=niceAxisBound(target);
 return fixedSpectrumAxes[key];
}

function psdMaximum(data){
 return liveSpectrumScale.power??smoothSpectrumAxis('sharedPSD',Math.max(1,...(data?.channels||[]).flatMap((c,i)=>hiddenTraceChannels.has(boot.channels[i])?[]:(c?.psd||[]).filter((v,j)=>frequencyVisible(data.frequencies[j]))))*1.15,Boolean(data?.channels?.some(Boolean)));
}
function drawFrequencyGuides(ctx,l,r,t,b,condensed=true){
 const bands=condensed?liveSpectrumSpans().map(([label,lo,hi])=>[({Delta:'δ',Theta:'θ',Alpha:'α','Low beta':'Low β','High beta':'High β',Gamma:'γ'})[label],lo,hi]):[['δ',1,4],['θ',4,8],['α',8,13],['Low β',13,20],['High β',20,30],['γ',30,40]];
 ctx.save();ctx.font='10px -apple-system,sans-serif';ctx.textAlign='center';
 bands.forEach(([label,lo,hi],i)=>{const x=condensed?frequencyX(lo,l,r):l+(lo-1)/39*(r-l),right=condensed?frequencyX(hi,l,r):l+(hi-1)/39*(r-l);ctx.fillStyle=i%2?'rgba(77,108,145,.025)':'rgba(77,108,145,.045)';ctx.fillRect(x,t,right-x,b-t);ctx.fillStyle='rgba(67,89,115,.45)';ctx.fillText(label,(x+right)/2,t+13)});ctx.restore();
}
function visibleBandIndices(){return spectrumBandDefinitions.map((_,i)=>i).filter(i=>!hiddenSpectrumBands.has(i))}
function frequencyX(f,l,r){const spans=liveSpectrumSpans(),total=spans.reduce((n,[,lo,hi])=>n+hi-lo,0),distance=spans.reduce((n,[,lo,hi])=>n+Math.max(0,Math.min(f,hi)-lo),0);return l+distance/Math.max(1,total)*(r-l)}
function drawFrequencyTicks(ctx,l,r,b){
 const ticks=[...new Set([1,4,8,12,20,30,40,50,60,80,100,120,128,Math.round(liveSpectrumScale.high*10)/10])].sort((a,b)=>a-b).filter(f=>liveSpectrumSpans().some(([,lo,hi])=>f>=lo&&f<=hi+.001));let previous=-Infinity;
 for(const f of ticks){const x=frequencyX(f,l,r);if(x-previous<22)continue;text(ctx,String(f),x-3,b+16);previous=x}
 text(ctx,'Hz',r-12,b+30);
 if(!liveSpectrumSpans().length)text(ctx,'Restore a frequency band above',l,b-25);
}

function drawCombinedBands(data,id,include,title,labelAxis,options={}){
 const {ctx,w,h}=canvas(id),l=48,r=w-15,b=h-35;let t=55;if(!options.recorded)$(id)._spectrumGeometry=null;
 const channels=boot.channels.map((ch,i)=>({ch,i,entry:data?.channels[i]})).sort((a,b)=>include.indexOf(a.ch)-include.indexOf(b.ch)).filter(c=>include.includes(c.ch)&&(options.recorded||!hiddenTraceChannels.has(c.ch)));
 const byBand=true,names=['Delta','Theta','Alpha','Low β','High β','Gamma'],palette=['#839bb2','#8171a8','#3a9a8b','#ba984c','#be805c','#aa708d'];
 if(labelAxis)text(ctx,'µV²',2,13);if(title)text(ctx,title,l,13);
 if(options.recorded){
 const legend=byBand?channels.map(c=>[electrodeLabel(c.ch),spectrumInk(c.entry,c.i)]):names.map((n,i)=>[n,palette[i]]);
 let legendX=l,legendY=29;legend.forEach(([n,color])=>{ctx.font='10px -apple-system,sans-serif';const width=ctx.measureText(n).width;if(legendX+width>r){legendX=l;legendY+=13}text(ctx,n,legendX,legendY,color,10);legendX+=width+18});t=Math.max(t,legendY+15);
 }else t=24;
 const hidden=options.hiddenBands||hiddenSpectrumBands;const auto=options.recorded?(options.axes[options.key]??=Math.max(.01,...channels.flatMap(c=>(c.entry?.bands||[]).filter((v,j)=>!hidden.has(j))))*1.15):smoothSpectrumAxis('groupBands',Math.max(1,...(data?.channels||[]).flatMap((c,i)=>hiddenTraceChannels.has(boot.channels[i])?[]:(c?.bands||[]).filter((v,j)=>!hiddenSpectrumBands.has(j))))*1.15,Boolean(data?.channels?.some(Boolean)));
 const max=chartAxis($(id),'bands-'+(options.key||''),0,auto,{l,t,b},()=>drawCombinedBands(data,id,include,title,labelAxis,options),'positive')[1];
 for(let k=0;k<=4;k++){const y=b-k*(b-t)/4;line(ctx,[[l,y],[r,y]],'#e1e7ee');if(labelAxis)text(ctx,Number((max*k/4).toPrecision(4)),2,y+3)}
 if((!options.recorded&&state?.stale)||!channels.some(c=>c.entry)){text(ctx,channels.length?(options.recorded?'No recorded spectrum':state?.stale?'No current EEG':'Need 0.5 s of continuous EEG'):'Select an electrode above',l,80);return}
 const visible=options.recorded?spectrumBandDefinitions.map((_,i)=>i).filter(i=>!hidden.has(i)):visibleBandIndices(),groups=visible.length,step=(r-l)/Math.max(1,groups),count=byBand?channels.length:6,width=step*.78/count;
 for(let g=0;g<groups;g++){const bandIndex=visible[g];
 text(ctx,byBand?names[bandIndex]:channels[g].ch,l+g*step+step*.1,b+17,undefined,10);
 for(let j=0;j<count;j++){const c=byBand?channels[j]:channels[g],band=byBand?bandIndex:j;if(!c.entry)continue;const height=Math.min(1,c.entry.bands[band]/max)*(b-t);ctx.fillStyle=byBand?spectrumInk(c.entry,c.i):palette[band];ctx.globalAlpha=spectrumOpacity(c.entry,.8);ctx.fillRect(l+g*step+step*.1+j*width,b-height,width*.85,height);ctx.globalAlpha=1}
 }
}

const motionDisplayCache={};
function motionWindowEnd(key,latest,tick=performance.now()){
 return sensorWindowEnd(key,latest,tick);
}
function motionWindow(rows,end){
 // Keep the playback buffer and the predecessor at the left clipping edge.
 const start=rows.findIndex(r=>r[0]>=end-8.2);
 if(start<0)return [];
 return rows.slice(Math.max(0,start-1)).filter(r=>r[0]<=end);
}
function smoothMotionRows(key,rows){
 if(!rows.length){delete motionDisplayCache[key];return []}
 // BLE packet arrival times can overlap. Keep monotonic samples and never
 // substitute raw values for late rows missing from the smoothed cache.
 const ordered=[...new Map(rows.filter(r=>Number.isFinite(r[0])&&r[1]?.every(Number.isFinite)).map(r=>[r[0],r])).values()].sort((a,b)=>a[0]-b[0]);
 if(!ordered.length)return [];
 let cache=motionDisplayCache[key];
 if(!cache||ordered.at(-1)[0]<cache.time-.25||ordered[0][0]>cache.time+.25)cache=motionDisplayCache[key]={time:-Infinity,value:null,rows:new Map()};
 for(const [t,value] of ordered){if(t<=cache.time)continue;
 const reset=!cache.value||t-cache.time>.25,alpha=reset?1:1-Math.exp(-Math.max(0,t-cache.time)/.1);
 cache.value=value.map((v,i)=>reset?v:cache.value[i]+alpha*(v-cache.value[i]));cache.time=t;cache.rows.set(t,[...cache.value]);
 }
 for(const t of cache.rows.keys())if(t<ordered[0][0])cache.rows.delete(t);
 return ordered.flatMap(([t])=>cache.rows.has(t)?[[t,cache.rows.get(t)]]:[]);
}
const motionScaleCache={};
function smoothMotionScale(key,target,clock=performance.now()){
 const old=motionScaleCache[key],value=!old||clock-old.time>1500?target:old.value+(1-Math.exp(-Math.max(0,clock-old.time)/500))*(target-old.value);
 motionScaleCache[key]={value,time:clock};return value;
}

const hiddenSpectrumBands=new Set();
const spectrumBandDefinitions=[['Delta',1,4],['Theta',4,8],['Alpha',8,13],['Low beta',13,20],['High beta',20,30],['Gamma',30,40]];
function frequencyVisible(f){return liveSpectrumSpans().some(([,lo,hi])=>f>=lo&&(f<hi||hi===liveSpectrumScale.high&&f<=hi))}
function renderBandControls(){
 const root=$('spectrumBandControls');if(!root)return;root.replaceChildren();
 const row=document.createElement('div');row.className='band-chips';row.setAttribute('aria-label','Frequency band visibility');
 spectrumBandDefinitions.forEach(([name,lo,hi],i)=>{const off=hiddenSpectrumBands.has(i),button=personalButton(name,()=>{hiddenSpectrumBands.has(i)?hiddenSpectrumBands.delete(i):hiddenSpectrumBands.add(i);renderBandControls();drawLiveSpectrum()});button.classList.toggle('band-disabled',off);button.title=(off?'Restore ':'Hide ')+name+' · '+lo+'–'+hi+' Hz'+(i===5?' in grouped bars; through the plotted limit in PSD':'');button.setAttribute('aria-pressed',String(!off));row.append(button)});root.append(row);
}

let chosenActivityTitle='';
function updateActivityBranch(){
 const title=chosenActivityTitle;
 if($('activityBranchName'))$('activityBranchName').textContent=title||'Activity not yet selected';
 $('activityBranch')?.classList.toggle('activity-locked',!title);
 for(const step of ['setup','run']){const button=document.querySelector('[data-step="'+step+'"]');button.disabled=!title;button.setAttribute('aria-disabled',String(!title));button.title=title?'':'Select an activity first';}
 journeyResults().querySelector('.result-navigation')?.remove();
}
// Browser history contains opaque view IDs only; session data stays in memory.
let individualSessionReturn=null;const deletedSessionIds=new Set();
const resultsViews=new Map();let resultsViewSequence=0,resultsHistoryIndex=0,resultsReplaying=false,resultsSwipe=0,resultsSwipeAt=0,resultsSwipeCooldown=0;
function rememberResultsView(restore){
 if(resultsReplaying)return;const id=++resultsViewSequence;resultsViews.set(id,restore);
 if(!history.state?.bandstandResults){resultsHistoryIndex=0;history.replaceState({bandstandResults:id,index:0},'')}else{resultsHistoryIndex++;history.pushState({bandstandResults:id,index:resultsHistoryIndex},'')}
 updateResultsBack();
}
function updateResultsBack(){const button=$('resultsBack');if(button)button.disabled=!individualSessionReturn&&resultsHistoryIndex<=0}
function goResultsBack(){if(individualSessionReturn){const restore=individualSessionReturn;individualSessionReturn=null;restore();rememberResultsView(restore);updateResultsBack();return}if(resultsHistoryIndex>0)history.back();else showResultsBrowser('library')}

window.bandstandNavigate=direction=>{if(journeyStep!=='summary')return false;if(direction<0)goResultsBack();else history.forward();return true};
window.addEventListener('mousedown',event=>{if(journeyStep==='summary'&&(event.button===3||event.button===4)){event.preventDefault();event.stopPropagation()}},true);
window.addEventListener('mouseup',event=>{if(journeyStep==='summary'&&(event.button===3||event.button===4)){event.preventDefault();event.stopPropagation();window.bandstandNavigate(event.button===3?-1:1)}},true);
window.addEventListener('auxclick',event=>{if(journeyStep==='summary'&&(event.button===3||event.button===4))event.preventDefault()},true);
window.addEventListener('keydown',event=>{if(journeyStep!=='summary'||event.target.closest('input,textarea,[contenteditable=true]'))return;const back=(event.altKey&&event.key==='ArrowLeft')||(event.metaKey&&event.key==='['),forward=(event.altKey&&event.key==='ArrowRight')||(event.metaKey&&event.key===']');if(back||forward){event.preventDefault();window.bandstandNavigate(back?-1:1)}},true);

window.addEventListener('popstate',async event=>{const saved=event.state,restore=resultsViews.get(saved?.bandstandResults);if(!restore||journeyStep!=='summary')return;resultsHistoryIndex=saved.index||0;resultsReplaying=true;try{await restore()}finally{resultsReplaying=false;updateResultsBack()}});
window.addEventListener('wheel',event=>{
 if(journeyStep!=='summary'||document.querySelector('dialog[open]')||resultsHistoryIndex<=0||event.ctrlKey||event.target.closest('canvas,svg,input,select,textarea,[contenteditable=true]'))return;
 if(Math.abs(event.deltaX)<Math.abs(event.deltaY)*2||Math.abs(event.deltaX)<3)return;
 const now=performance.now();if(now<resultsSwipeCooldown)return;event.preventDefault();if(now-resultsSwipeAt>200)resultsSwipe=0;resultsSwipeAt=now;resultsSwipe+=event.deltaX;
 if(resultsSwipe < -120){resultsSwipe=0;resultsSwipeCooldown=now+800;goResultsBack()}
},{passive:false});
let resultsDevMode=false,resultsDevChoice='big5';
function setResultsNavigation(mode){
 if(['library','combined'].includes(mode))$('resultsSessionBranch')?.remove();
 const nav=$('resultsNavigation');if(!nav)return;const combined=mode==='combined';let banner=$('combinedProvisional');if(!banner){banner=personalElement('aside','This section is ultraprovisional — needs much attention.','combined-provisional');banner.id='combinedProvisional';document.querySelector('main').prepend(banner)}banner.hidden=!combined;document.body.dataset.resultsSection=combined?'combined':'individual';
 nav.querySelectorAll('[data-results-tab]').forEach(button=>{const selected=button.dataset.resultsTab===(resultsDevMode?'dev':combined?'combined':'individual');button.setAttribute('aria-pressed',String(selected));button.setAttribute('aria-selected',String(selected))});

}
function ensureResultsNavigation(){
 let nav=$('resultsNavigation');if(!nav){
 nav=personalElement('section');nav.id='resultsNavigation';const tabs=personalElement('div',undefined,'results-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Results');tabs.setAttribute('aria-orientation','vertical');
 for(const [key,label]of [['individual','Browse individual sessions'],['dev','Results dev mode']]){const button=personalButton(label,()=>{showResultsBrowser(key==='dev'?'dev':'library')});button.dataset.resultsTab=key;button.setAttribute('role','tab');button.onkeydown=event=>{if(['ArrowUp','ArrowDown','Home','End'].includes(event.key)){event.preventDefault();const buttons=[...tabs.children],at=buttons.indexOf(button),target=buttons[event.key==='Home'?0:event.key==='End'?buttons.length-1:(at+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length];target.focus();target.click()}};tabs.append(button)}
 const toolbar=personalElement('div',undefined,'results-toolbar'),back=personalButton('‹ Back',goResultsBack);back.id='resultsBack';back.title='Previous Results view · swipe right to go back';toolbar.append(back);nav.append(tabs,toolbar);document.querySelector('main').prepend(nav)
 }setResultsNavigation('session');updateResultsBack();return nav;
}


// Conservative browsing heuristics, never a scientific validation or a deletion rule.
function sessionQuality(r){
 if(r.recordType==='artifact')return {category:'artifact',reason:'Deliberately cued artifacts; clean-recording rules do not apply'};
 const reasons=[],duration=Number(r.ended)-Number(r.created??r.started??r.date),m=r.quality_metrics;
 if(r.synthetic||r.source==='simulation'||r.source==='synthetic-preview')return {category:'test',reason:'Simulated or invented session'};
 if(Number.isFinite(duration)&&duration<60)reasons.push('Less than 60 seconds');
 if(m&&m.usable<10)reasons.push('Fewer than 10 usable EEG clips or trials');
 if(m&&m.total>0&&m.usable/m.total<.5)reasons.push('Fewer than half the clips or trials usable on any channel');
 if(['big5','enneagram','extraversion','matrix'].includes(r.kind)){
  if(m&&m.answers<10)reasons.push('Fewer than 10 answers');
  if(m?.median_answer_seconds!=null&&m.median_answer_seconds<1)reasons.push('Median answer time below one second');
 }
 if(reasons.length)return {category:'test',reason:reasons.join(' · ')};
 const knownSource=['live','muse','ble','bluetooth'].includes(r.source),timingKnown=!['big5','enneagram','extraversion','matrix'].includes(r.kind)||m?.median_answer_seconds!=null;
 if(!knownSource||!Number.isFinite(duration)||!m||!timingKnown)return {category:'review',reason:'Not enough saved quality metadata to classify'};
 return {category:'clean',reason:'Meets the browsing criteria; does not establish artifact-free or valid results'};
}

function mountSessionActions(host,record,onDeleted){
 setResultsSessionBranch(record);
 host.dataset.actionSession=record.id;for(const id of ['pointStatsPanel','supplementalResults']){const tool=$(id);if(tool&&host.contains(tool))document.body.append(tool)}host.querySelector('.session-actions')?.remove();const header=personalElement('div',undefined,'session-actions'),buttons=personalElement('div',undefined,'button-row');header.append(buttons);if(['lab','personal','writing'].includes(record.recordType)&&typeof artifactSessionDetails==='function'){header.prepend(artifactSessionDetails(record,record,{started:record.started||record.date,participant:{subject_id:record.subject}},record.title||'Session'));host.querySelector(':scope > h2')?.remove();}
 const readStars=()=>{try{return new Set(JSON.parse(localStorage.getItem('bandstandStarredSessions')||'[]'))}catch{return new Set()}};
 const star=personalButton('',()=>{const stars=readStars();stars.has(record.id)?stars.delete(record.id):stars.add(record.id);localStorage.setItem('bandstandStarredSessions',JSON.stringify([...stars]));updateStar()});
 const updateStar=()=>{const selected=readStars().has(record.id);star.textContent=selected?'★':'☆';star.title=selected?'Unstar session':'Star session';star.setAttribute('aria-label',star.title);star.className='session-star';star.setAttribute('aria-pressed',String(selected))};updateStar();buttons.append(star);
 const remove=personalButton('',()=>{
  const dialog=personalElement('dialog',undefined,'session-delete-dialog');dialog.setAttribute('aria-label','Delete local session data');dialog.append(personalElement('h2','Delete this session?'),personalElement('p',`${record.title||record.kind} · ${new Date(record.date*1000).toLocaleString()}`),personalElement('p','This permanently removes this session’s local recording, answers, processed data and app-managed exports. Shared ERP copies and files you copied elsewhere are not removed.'));
  if(record.recordType==='writing')dialog.append(personalElement('p','Local decoder caches and learned models will also be cleared and can be rebuilt from your remaining recordings.'));
  const status=personalElement('p');status.setAttribute('role','status');const actions=personalElement('div',undefined,'button-row'),cancel=personalButton('Cancel',()=>dialog.close()),confirm=personalButton('Delete this session',async()=>{confirm.disabled=true;try{await api('sessions/delete',{id:record.id,kind:record.recordType,confirmation:record.id});const stars=readStars();stars.delete(record.id);localStorage.setItem('bandstandStarredSessions',JSON.stringify([...stars]));deletedSessionIds.add(record.id);resultsViews.clear();resultsHistoryIndex=0;history.replaceState({},'');individualSessionReturn=null;selectedResult=null;journeyFreshResult=false;renderRevision='';$('personalResultsBody')?.replaceChildren();$('savedWritingSession')?.replaceChildren();dialog.close();onDeleted();showResultsBrowser('library')}catch(error){status.textContent=error.message;confirm.disabled=false}});confirm.className='danger';actions.append(cancel,confirm);dialog.append(status,actions);dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();cancel.focus();
 });remove.title='Delete local data';remove.setAttribute('aria-label',remove.title);remove.prepend(statsIcon('trash'));remove.className='session-delete';remove.disabled=Boolean(record.synthetic||record.importedResult||String(record.id).startsWith('import-'));if(remove.disabled)remove.title='This is an imported or invented preview, not a local recorded session.';buttons.append(remove);voltageAction(buttons,record);
 const summary=host.querySelector(':scope > summary');if(summary)summary.after(header);else host.prepend(header);
}

function showResultsBrowser(initialMode='library'){
 resultsDevMode=initialMode==='dev';document.body.dataset.resultsDev=String(resultsDevMode);
 $('resultsSessionBranch')?.remove();
 individualSessionReturn=null;document.body.classList.remove('individual-session-open','writing-session-open','artifact-session-open');
 journeySetStep('summary');document.body.classList.add('results-browser');let panel=$('savedResultsBrowser');if(!panel){panel=personalElement('section',undefined,'panel');panel.id='savedResultsBrowser';document.querySelector('main').append(panel)}buildResultsBrowser(panel,initialMode);
}
function openPreviousActivities(){if(!personalLeave())return;showResultsBrowser('library')}
function savedActivityGroup(record){
 if(record.recordType==='artifact'||/^artifact[: _-]|^artifact (trainer|identification)/i.test(record.kind||''))return {key:'artifact-identification',label:'Artifact Identification'};
 const key=record.kind==='extraversion'?'big5':record.kind;
 const labels={big5:'Big Five',enneagram:'Enneagram',matrix:'Matrix reasoning',cognitive:'Cognitive functioning',writing:'Writing decoder',meditation:'Meditation',biofeedback:'Biofeedback',reset:'Find your reset'};
 const protocol=typeof boot!=='undefined'&&Array.isArray(boot.protocols)?boot.protocols.find(p=>p.id===key):null;
 return {key,label:labels[key]||protocol?.title||record.title||key||'Other activity'};
}
function isSavedParticipantSession(record){return !record.synthetic&&!/simulation|synthetic|example|demo/i.test(record.source||'')}
function groupWritingResults(records){
 const groups=new Map(),result=[];
 for(const record of records){
  if(record.recordType!=='writing'){result.push(record);continue}
  const subject=String(record.subject||'').trim(),key=subject;
  let group=groups.get(key);
  if(!group){group={...record,subject,writingParticipant:true,writingSessionIds:[],participantSeconds:0,title:subject?'Writing decoder · '+subject:'Writing decoder'};groups.set(key,group);result.push(group)}
  group.writingSessionIds.push(record.id);group.participantSeconds+=resultsRecordingSeconds(record);
  if(record.date>group.date){group.id=record.id;group.date=record.date;group.started=record.started;group.ended=record.ended}
 }
 return result.sort((a,b)=>b.date-a.date);
}
async function buildResultsBrowser(panel,initialMode='latest'){
 panel.replaceChildren();const nav=personalElement('div'),body=personalElement('div');panel.append(body);body.textContent='Loading saved sessions…';
 try{
 const [catalog,sessions,contexts,artifactRecords]=await Promise.all([api('personal/catalog',{}),api('sessions'),api('personal/context-list',{}),api('developer/history',{})]);const subjects=contexts.subjects||{};
 const records=groupWritingResults([...artifactRecords.map(r=>({...r,recordType:'artifact',date:r.started,kind:'artifact:'+r.requested_action,title:artifactLabel(r.requested_action)})),...(contexts.writing||[]).map(r=>({...r,recordType:'writing',date:r.started,kind:'writing',title:'Writing decoder'})),...(catalog.history||[]).map(r=>({...r,recordType:'personal',date:r.created,title:({matrix:'Matrix reasoning',big5:'Big Five',enneagram:'Enneagram',meditation:'Meditation',biofeedback:'Biofeedback',reset:'Find your reset'})[r.kind]||r.kind})),...sessions.filter(r=>!r.running).map(r=>({...r,recordType:'lab',date:r.started,kind:r.protocol||r.title}))].filter(isSavedParticipantSession).map(r=>({...r,subject:subjects[r.id]||r.subject_id||''})).sort((a,b)=>b.date-a.date));
 let browserRefresh=()=>{};
 const open=async r=>{const openedAt=performance.now();if(deletedSessionIds.has(r.id)){showResultsBrowser('library');return}const browserNodes=[...panel.childNodes],listNodes=[...body.childNodes];const restore=()=>{individualSessionReturn=null;document.body.classList.remove('individual-session-open','writing-session-open','artifact-session-open');journeySetStep('summary');document.body.classList.add('results-browser');panel.replaceChildren(...browserNodes);body.replaceChildren(...listNodes);setResultsNavigation('library');browserRefresh();window.scrollTo({top:0,behavior:'instant'})};individualSessionReturn=restore;rememberResultsView(()=>open(r));
 try{document.body.classList.remove('artifact-session-open');if(r.recordType==='artifact'){await openArtifactResults(r);updateResultsBack();return}if(r.recordType==='writing'){await openSavedWriting(r);updateResultsBack();return}
 if(r.recordType==='personal'){personalRoute(['reset','meditation','biofeedback'].includes(r.kind)?'growth':'insights');renderPersonalResult(r)}else{personalRoute('lab');chosenActivityTitle=r.title;const loading=artifactLoading('Loading session results…');panel.prepend(loading);await artifactPaint();try{selectedResult=r.importedResult||await api('results/'+r.id)}finally{loading.remove()}renderRevision='';updateResultExports()}
 journeyFreshResult=true;journeySetStep('summary');document.body.classList.remove('writing-session-open');document.body.classList.add('individual-session-open');const target=r.recordType==='personal'?$('personalResultsBody'):$('experimentResults');mountSessionActions(target,r,()=>{deletedSessionIds.add(r.id);selectedResult=null;showResultsBrowser('library')});window.scrollTo({top:0,behavior:'instant'});requestAnimationFrame(()=>{if(r.recordType==='lab'&&selectedResult?.session?.id===r.id){render()}target.querySelectorAll('details.insight-disclosure').forEach(d=>d.open=true);requestAnimationFrame(()=>target.dataset.firstPlotMs=String(Math.round(performance.now()-openedAt)))});updateResultsBack();
 }catch(error){restore();toast('Could not open session: '+error.message)}};
 const importFiles=document.createElement('input');importFiles.type='file';importFiles.accept='.json,application/json';importFiles.multiple=true;importFiles.hidden=true;panel.append(importFiles);importFiles.onchange=async()=>{try{const additions=[];for(const file of importFiles.files){if(file.size>10*1024*1024)throw Error('Choose JSON session summaries smaller than 10 MB.');const data=JSON.parse(await file.text()),id='import-'+crypto.randomUUID();if(data.session&&data.analysis?.channels){additions.push({id,recordType:'lab',kind:data.session.protocol,title:data.session.title||data.session.protocol||file.name,date:data.session.started||0,source:data.session.source||'imported',subject:data.session.subject_id||'',importedResult:data})}else if(['matrix','big5','enneagram','reset','meditation','biofeedback'].includes(data.kind)&&(data.scores||data.summary)){additions.push({...data,id,recordType:'personal',kind:data.kind,title:data.kind,date:data.created||0,source:data.source||'imported',subject:data.subject_id||''})}else throw Error('Choose an exported ERP result or personal-session summary JSON. Raw EEG and writing files are not supported here.')}records.push(...additions);draw('combined')}catch(error){toast(error.message)}finally{importFiles.value=''}};
 const draw=mode=>{ensureResultsNavigation();setResultsNavigation(mode);body.replaceChildren();for(const b of nav.children)b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
 if(mode==='dev'){
  mountResultsDevBar(records,open,()=>{individualSessionReturn=null;journeySetStep('summary');document.body.classList.remove('individual-session-open','writing-session-open','artifact-session-open');document.body.classList.add('results-browser');body.replaceChildren(personalElement('p','No saved recording for this activity yet.','results-dev-empty'));setResultsNavigation('dev')});return;
 }
 if(mode==='latest'){const r=records.find(r=>!r.synthetic);if(r){void open(r).then(()=>setResultsNavigation('latest')).catch(error=>toast(error.message))}else body.append(personalElement('p','No saved sessions yet.'));return}
 const controls=personalElement('div',undefined,'results-filters'),activity=document.createElement('select'),subject=document.createElement('select'),source=document.createElement('select'),sort=document.createElement('select'),list=personalElement('div');
 const option=(select,value,text)=>{const o=personalElement('option',text);o.value=value;select.append(o)};
 option(activity,'','All activities');const groups=new Map();for(const r of records){if(mode==='combined'&&r.recordType==='artifact')continue;const group=savedActivityGroup(r);groups.set(group.key,group.label)}for(const [key,label]of [...groups].sort((a,b)=>a[1].localeCompare(b[1])))option(activity,key,label);
 option(subject,'','All participants');for(const name of [...new Set(records.map(r=>r.subject).filter(Boolean))])option(subject,name,name);option(subject,'__unknown','No participant ID');
 for(const [value,text]of [['','All recorded sources'],['real','Headset recordings'],['simulation','Simulated recordings']])option(source,value,text);
 if(mode==='library')option(source,'examples','Invented examples');option(sort,'new','Newest first');option(sort,'old','Oldest first');for(const [el,label]of [[activity,'Activity'],[subject,'Participant'],[source,'Source'],[sort,'Sort sessions']]){el.setAttribute('aria-label',label);controls.append(el)}const quality=document.createElement('select');quality.setAttribute('aria-label','Recording quality');for(const [value,label]of [['clean','Clean headset recordings'],['test','Test sessions'],['review','Needs review'],['artifact','Artifact examples'],['all','All session qualities']])option(quality,value,label);if(document.body.dataset.area==='trainer'&&mode!=='combined')quality.value='artifact';controls.prepend(quality);controls.append(headsetHelp('Session classification',[personalElement('p','Clean is a browsing rule, not scientific validation: at least 60 seconds, 10 usable clips/trials, half usable on one or more channels; questionnaires need 10 answers and median response time of at least one second. Simulated, sparse, short or fast sessions are tests. Unknown metadata needs review. Deliberately cued artifacts have their own Artifact examples category.')]));body.append(controls,list);
 const selected=new Set(),combined=personalElement('div'),aggregation=document.createElement('select');aggregation.setAttribute('aria-label','Combine sessions');for(const [v,t]of [['group','Across people'],['within','Within one person / over time']]){const o=personalElement('option',t);o.value=v;aggregation.append(o)}if(mode==='combined'){body.prepend(personalElement('h3','Select saved sessions'));controls.append(aggregation,personalButton('Import files',()=>importFiles.click()))}if(mode==='combined'){body.append(combined);body.append(headsetHelp('How sessions are combined',[personalElement('p','Only matching activities, sources and measurement settings are combined. Each session contributes its summary, not its individual EEG clips. Sessions with the same participant ID are averaged first; records without an ID remain separate and may belong to one person. These are descriptive means and ranges, not group significance tests. Invented personality references are excluded.')]));}
 const proceed=personalButton('Proceed to combined results',async()=>{const selectionNodes=[...body.childNodes];proceed.disabled=true;combined.textContent='Checking session compatibility…';try{const prepared=await prepareCombinedSessions(records.filter(r=>selected.has(r.id)),aggregation.value),nodes=[...body.childNodes],back=()=>{body.replaceChildren(...nodes);refreshCombined()};const show=()=>renderCombinedViewer(body,prepared,aggregation.value,()=>{rememberResultsView(back);back()});rememberResultsView(back);rememberResultsView(show);await show()}catch(error){if(!combined.isConnected)body.replaceChildren(...selectionNodes);combined.textContent=error.message;proceed.disabled=false}});
 if(mode==='combined')body.append(proceed);
 const refreshCombined=()=>{const rows=records.filter(r=>selected.has(r.id)),same=new Set(rows.map(r=>`${r.recordType}/${r.kind}/${r.source}`)).size<=1,subjectOK=aggregation.value!=='within'||rows.every(r=>r.subject)&&new Set(rows.map(r=>r.subject)).size<=1;proceed.disabled=rows.length<2||!same||!subjectOK;combined.textContent=!same?'Select the same activity and recording source.':!subjectOK?'Select the same participant ID for a within-person comparison.':rows.length<2?'Select at least two compatible sessions.':`${rows.length} selected · ready to check protocols and proceed`;};
 let starred;try{starred=new Set(JSON.parse(localStorage.getItem('bandstandStarredSessions')||'[]'))}catch{starred=new Set()}const onlyStars=document.createElement('select');onlyStars.setAttribute('aria-label','Session stars');option(onlyStars,'all','All sessions');option(onlyStars,'starred','Starred sessions');controls.append(onlyStars);aggregation.onchange=()=>refreshCombined();const refresh=()=>{syncResultsFilterButtons(controls);try{starred=new Set(JSON.parse(localStorage.getItem('bandstandStarredSessions')||'[]'))}catch{}list.replaceChildren();selected.clear();const filtered=records.filter(r=>(mode!=='combined'||r.recordType!=='artifact')&&!deletedSessionIds.has(r.id)&&(quality.value==='all'||quality.value===sessionQuality(r).category)&&(onlyStars.value!=='starred'||starred.has(r.id))&&(source.value==='examples'?r.synthetic:!r.synthetic)&&(!activity.value||savedActivityGroup(r).key===activity.value)&&(!subject.value||(subject.value==='__unknown'?!r.subject:r.subject===subject.value))&&(!source.value||source.value==='examples'||(source.value==='simulation'?r.source==='simulation':r.source!=='simulation'&&r.source!=='synthetic-preview'))).sort((a,b)=>sort.value==='old'?a.date-b.date:b.date-a.date);
 if(!filtered.length)list.append(personalElement('p','No sessions match this activity or starred selection.'));
 if(mode==='combined'){const all=personalButton('Select displayed sessions',()=>{for(const cb of list.querySelectorAll('input')){cb.checked=true;selected.add(cb.value)}refreshCombined()});list.append(all)}
 for(const r of filtered){const row=personalElement('div',undefined,'saved-session-row'),star=personalButton(starred.has(r.id)?'★':'☆',()=>{starred.has(r.id)?starred.delete(r.id):starred.add(r.id);try{localStorage.setItem('bandstandStarredSessions',JSON.stringify([...starred]))}catch{toast('Could not save session stars on this device.')}star.textContent=starred.has(r.id)?'★':'☆';star.setAttribute('aria-pressed',String(starred.has(r.id)));if(onlyStars.value==='starred')refresh()});star.setAttribute('aria-label','Star '+r.title+' '+new Date(r.date*1000).toLocaleString());star.setAttribute('aria-pressed',String(starred.has(r.id)));star.className='session-star';row.append(star);if(mode==='combined'){const cb=document.createElement('input');cb.type='checkbox';cb.value=r.id;cb.setAttribute('aria-label','Include '+r.title+' '+new Date(r.date*1000).toLocaleString());cb.onchange=()=>{if(cb.checked)selected.add(r.id);else selected.delete(r.id);refreshCombined()};row.append(cb)}const entry=personalButton('',()=>open(r));entry.className='session-open';entry.append(personalElement('span',({artifact:'◉',writing:'✎',personal:'◇',lab:'∿'})[r.recordType]||'◦','session-type-icon'),personalElement('strong',r.title),personalElement('span',new Date(r.date*1000).toLocaleString()+sessionCompletionLabel(r)));entry.setAttribute('aria-label',r.title+' · '+new Date(r.date*1000).toLocaleString());row.append(entry);if(r.subject)row.append(personalElement('small',r.subject));list.append(row)}if(mode==='combined')refreshCombined();};for(const el of [activity,subject,source,sort,quality,onlyStars])el.onchange=refresh;activity.onchange=refresh;browserRefresh=refresh;compactResultsFilters(controls,{activity,subject,source,sort,quality,onlyStars});refresh();
 };
 draw(initialMode);
 if(initialMode!=='latest'){const nodes=[...panel.childNodes];rememberResultsView(()=>{journeySetStep('summary');document.body.classList.add('results-browser');panel.replaceChildren(...nodes);setResultsNavigation(initialMode)})}
 }catch(e){body.textContent='Could not load saved sessions: '+e.message}
}
async function combinedSessionMetrics(records){
 const grouped={};const add=(r,label,value)=>{if(!Number.isFinite(value))return;const key=`${r.title} · ${r.source} · ${label}`,subject=r.subject||'session:'+r.id;((grouped[key]??={})[subject]??=[]).push(value)};
 for(const r of records){if(r.recordType==='writing'){add(r,'recording duration (minutes)',Math.max(0,(r.ended-r.started)/60));continue}if(r.recordType==='personal'){
 for(const [name,v]of Object.entries(r.scores||{}))add(r,name+' (survey score)',v);
 for(const [phase,channels]of Object.entries(r.summary?.phases||{}))for(const [ch,data]of Object.entries(channels))if(data.n>0)data.db?.forEach((v,i)=>add(r,`${phase} · ${ch} · ${['theta','alpha','low beta','high beta'][i]} (dB)`,v));
 }else{const full=r.importedResult||await api('results/'+r.id),a=full.analysis;for(const [ch,data]of Object.entries(a.channels||{}))for(const group of data.groups||[])if(group.accepted>0)add(r,`${ch} · ${group.label} · window ${(full.session.window||[]).join('–')} · band ${(a.band||[]).join('–')} · ${a.metric||full.session.metric||'mean'} (${data.unit||a.unit||'µV'})`,group.mean)}}
 return Object.fromEntries(Object.entries(grouped).map(([key,subjects])=>[key,Object.values(subjects).map(v=>v.reduce((a,b)=>a+b,0)/v.length)]));
}

function sessionCompatibilityKey(row,full){
 const r=full?.session||row;
 const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])])):value??null;
 const key={type:row.recordType,activity:row.kind,source:row.source};
 if(row.recordType==='lab')Object.assign(key,{protocol:r.protocol,mode:r.mode,conditions:r.conditions,window:r.window,metric:r.metric,polarity:r.polarity,band:r.mode==='tf'?full.analysis.band||r.band:null,channels:[...(r.channels||[])].sort(),thresholds:r.thresholds,reference:r.reference||'Muse hardware reference',filters:r.filters||null});
 if(row.recordType==='personal')Object.assign(key,{questionnaire:row.questionnaire_version||row.questionnaire_items?.map(i=>[i.text,i.domain,i.reverse])||null,phases:row.plan?.map(p=>p[0])||Object.keys(row.summary?.phases||{}),feedback:row.feedback||null});
 return JSON.stringify(stable(key));
}
async function prepareCombinedSessions(rows,mode){
 if(rows.some(r=>r.recordType==='artifact'))throw Error('Artifact examples are viewed within individual sessions.');
 if(rows.length<2)throw Error('Select at least two sessions.');
 if(new Set(rows.map(r=>`${r.recordType}/${r.kind}/${r.source}`)).size!==1)throw Error('Choose the same activity and recording source for every session.');
 if(mode==='within'&&(rows.some(r=>!r.subject)||new Set(rows.map(r=>r.subject)).size!==1))throw Error('Choose sessions with the same participant ID.');
 const prepared=await Promise.all(rows.map(async row=>{
  const full=row.recordType==='lab'?(row.importedResult||await api('results/'+row.id)):null;
  let spectra=row.summary?.spectra;
  if(row.recordType==='personal'&&!Object.keys(spectra||{}).length&&!row.synthetic){const result=await api('personal/spectral-results',{id:row.id});spectra=result.spectra}
  return {row,full,spectra,key:sessionCompatibilityKey(row,full)};
 }));
 if(new Set(prepared.map(r=>r.key)).size!==1)throw Error('These sessions use different protocols, conditions, questionnaire versions or analysis settings. Choose matching sessions.');
 return prepared;
}
function renderSessionOverlay(host,prepared){
 const channels=document.createElement('select'),condition=document.createElement('select'),layout=document.createElement('select'),controls=personalElement('div',undefined,'spectrum-controls'),legend=personalElement('div',undefined,'combined-session-legend'),plots=personalElement('div');
 channels.setAttribute('aria-label','Overlay electrode');condition.setAttribute('aria-label','Overlay phase or condition');layout.setAttribute('aria-label','Session plot layout');
 const add=(el,value,label)=>{const o=personalElement('option',label);o.value=value;el.append(o)};
 ['TP9','AF7','AF8','TP10'].forEach(ch=>add(channels,ch,electrodeLabel(ch)));add(layout,'overlay','Overlay sessions');add(layout,'separate','Separate sessions');
 const lab=prepared[0].row.recordType==='lab',spectral=!lab||prepared[0].full.session.mode==='tf';
 const conditions=lab?prepared[0].full.session.conditions||[]:Object.keys(prepared[0].spectra||{});
 conditions.forEach(name=>add(condition,name,name));controls.append(channels,condition,layout);host.append(controls,legend,plots);
 const enabled=new Set(prepared.map((_,i)=>i)),palette=['#315c9e','#b77b26','#548f7b','#955f98','#b25e5e','#587b8c'];
 prepared.forEach(({row},i)=>{const label=personalElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=true;check.onchange=()=>{check.checked?enabled.add(i):enabled.delete(i);draw()};label.style.color=palette[i%palette.length];label.append(check,document.createTextNode(`${i+1} · ${row.subject||'No ID'} · ${new Date(row.date*1000).toLocaleString()}`));legend.append(label)});
 function curves(){return prepared.flatMap(({row,full,spectra},i)=>{
  if(!enabled.has(i))return [];let x,y,lower,upper;
  if(!lab){const data=spectra?.[condition.value],entry=data?.channels[['TP9','AF7','AF8','TP10'].indexOf(channels.value)];x=data?.frequencies;y=entry?.psd;lower=entry?.ci_low;upper=entry?.ci_high}
  else{const group=full.analysis.channels?.[channels.value]?.groups?.find(g=>g.label===condition.value);x=spectral?full.analysis.frequencies:full.analysis.times?.map(t=>t*1000);const estimate=spectral?group?.psd:group?.erp;y=estimate?.mean;if(estimate?.ci95){lower=y.map((v,j)=>v-estimate.ci95[j]);upper=y.map((v,j)=>v+estimate.ci95[j])}}
  return x?.length&&y?.length&&x.length===y.length?[{x,y,i,lower,upper}]:[];
 })}
 function draw(){plots.replaceChildren();const rows=curves();if(!rows.length){plots.append(personalElement('p','No usable data for this electrode and condition.'));return}
  const all=rows.flatMap(r=>[...r.y,...(r.lower||[]),...(r.upper||[])]).filter(Number.isFinite),xmin=Math.min(...rows.map(r=>r.x[0])),xmax=Math.max(...rows.map(r=>r.x.at(-1))),low=Math.min(0,...all),high=Math.max(...all),pad=Math.max(.01,(high-low)*.08),ymin=spectral&&!lab?0:low-pad,ymax=high+pad;
  for(const panel of layout.value==='overlay'?[rows]:rows.map(r=>[r])){
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 900 310');svg.setAttribute('role','img');svg.setAttribute('aria-label',`${channels.value} · ${condition.value} · ${spectral?'Power spectrum':'ERP'} · ${panel.length} sessions`);svg.style.width='100%';
   const node=(name,attrs,textValue)=>{const e=document.createElementNS(svg.namespaceURI,name);for(const [k,v]of Object.entries(attrs))e.setAttribute(k,v);if(textValue!==undefined)e.textContent=textValue;svg.append(e);return e};
   const x=v=>65+(v-xmin)/Math.max(.001,xmax-xmin)*810,y=v=>260-(v-ymin)/(ymax-ymin)*225;
   for(let k=0;k<=4;k++){const v=ymin+k*(ymax-ymin)/4;node('line',{x1:65,x2:875,y1:y(v),y2:y(v),stroke:'#e1e7ee'});node('text',{x:4,y:y(v)+4,fill:'#718292','font-size':12},v.toPrecision(3))}
   for(let k=0;k<=5;k++){const v=xmin+k*(xmax-xmin)/5;node('text',{x:x(v)-8,y:283,fill:'#718292','font-size':12},Math.round(v))}
   node('text',{x:65,y:18,fill:'#526a80','font-size':13},`${channels.value} · ${condition.value} · ${spectral?(lab?'dB re 1 µV²/Hz':'µV²/Hz'):'µV'}`);node('text',{x:790,y:306,fill:'#718292','font-size':12},spectral?'Frequency (Hz)':'Time (ms)');
   for(const row of panel){if(row.lower?.length===row.x.length&&row.upper?.length===row.x.length){const band=row.x.map((v,j)=>`${j?'L':'M'}${x(v)},${y(row.upper[j])}`).join(' ')+row.x.map((v,j)=>`L${x(v)},${y(row.lower[j])}`).reverse().join(' ')+' Z';node('path',{d:band,fill:palette[row.i%palette.length],'fill-opacity':.10,stroke:'none'})}let pen=false;const d=row.x.map((v,j)=>{if(!Number.isFinite(row.y[j])){pen=false;return ''}const command=pen?'L':'M';pen=true;return `${command}${x(v).toFixed(2)},${y(row.y[j]).toFixed(2)}`}).join(' ');node('path',{d,fill:'none',stroke:palette[row.i%palette.length],'stroke-width':2,'stroke-dasharray':row.i>=palette.length?'5 3':'none'})}plots.append(svg);
  }
 }
 const available=['TP9','AF7','AF8','TP10'].find(ch=>prepared.some(p=>lab?p.full.analysis.channels?.[ch]?.groups?.some(g=>g.erp?.mean||g.psd?.mean):Object.values(p.spectra||{}).some(d=>d.channels[['TP9','AF7','AF8','TP10'].indexOf(ch)])));if(available)channels.value=available;channels.onchange=condition.onchange=layout.onchange=draw;draw();
}
async function renderCombinedViewer(body,prepared,mode,back){
 body.replaceChildren();window.scrollTo({top:0,behavior:'instant'});body.append(personalButton('‹ Change selected sessions',back),personalElement('h3',`${prepared[0].row.title} · ${prepared.length} sessions`));
 const rows=prepared.map(p=>p.row),plotHost=personalElement('section');body.append(plotHost);if(rows[0].recordType!=='writing')renderSessionOverlay(plotHost,prepared);
 const details=personalElement('details',undefined,'combined-statistics');details.append(personalElement('summary','Summary statistics'));body.append(details);
 const metrics=await combinedSessionMetrics(mode==='within'?rows.map(r=>({...r,subject:'session:'+r.id})):rows),table=personalElement('table',undefined,'combined-metrics'),header=personalElement('tr');for(const label of ['Measurement','Mean','Range','Summaries'])header.append(personalElement('th',label));table.append(header);
 for(const [key,values]of Object.entries(metrics)){const row=personalElement('tr');for(const value of [key,(values.reduce((a,b)=>a+b,0)/values.length).toFixed(2),`${Math.min(...values).toFixed(2)}–${Math.max(...values).toFixed(2)}`,String(values.length)])row.append(personalElement('td',value));table.append(row)}details.append(table,personalElement('p','Descriptive summaries. Across people, sessions sharing a participant ID are averaged first. The overlay shows individual sessions, not independent participant observations.'));
}

function activityInstructions(path,body){
 if(path==='start')return participantInstruction(body.protocol||protocol.id);
 if(path==='typing/start')return 'Write naturally in your selected app. Stop and save when you finish.';
 const kind=body.kind;if(kind==='big5'||kind==='enneagram'||kind==='extraversion')return 'Describe yourself as you generally are. Choose one response, then Next. EEG records while you answer.';
 if(kind==='reset')return 'Compare breathing, quiet attention, and gratitude. Keep your eyes open and follow each cue.';
 if(kind==='meditation')return 'Keep your eyes open. Notice your breath and gently return your attention when it wanders.';
 return 'Follow each activity cue. Keep your head still and your jaw relaxed.';
}
function runInstructionGate(path,body){
 if(path==='personal/start'||path==='typing/start'||path==='start')return Promise.resolve(true);
 return new Promise(resolve=>{const previous=journeyStep;journeySetStep('run');const d=document.createElement('dialog');d.className='plain-help run-instruction-gate';const title=personalElement('h2',$('activityBranchName')?.textContent||'Ready to begin'),instruction=personalElement('p',activityInstructions(path,body));instruction.hidden=true;
 const start=personalButton('Begin recording',()=>finish(true));start.hidden=true;const reveal=personalButton('Click for instructions',()=>{instruction.hidden=false;start.hidden=false;reveal.hidden=true});
 const finish=ok=>{d.close();d.remove();if(!ok)journeySetStep(previous);resolve(ok)};d.append(title,reveal,instruction,start,personalButton('Back',()=>finish(false)));d.addEventListener('cancel',e=>{e.preventDefault();finish(false)});document.body.append(d);d.showModal();reveal.focus();});
}

function activityCategoryIcon(kind){
 const paths={
 insights:'<circle cx="12" cy="7" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3"/>',
 lab:'<path d="M12 5c-2-5-7-2-6 1-5 0-5 7-2 8-2 5 3 8 6 6l2-2V5Zm0 0c2-5 7-2 6 1 5 0 5 7 2 8 2 5-3 8-6 6l-2-2M6 6l2 3M4 14l4-2m10-6-2 3m4 5-4-2"/>',
 bci:'<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M8 1v4m8-4v4M8 19v4m8-4v4M1 8h4m-4 8h4M19 8h4m-4 8h4"/>',
 trainer:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
 growth:'<circle cx="12" cy="4" r="2"/><path d="m8 9 4-1 4 1 2 5 4 2m-14-7-2 5-4 2m8-4 2 4 2-4m-2 4-6 2c-5 2-2 5 6 3 8 2 11-1 6-3l-6-2"/>'
 };
 const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');icon.setAttribute('class','activity-category-icon');icon.innerHTML=paths[kind]||paths.insights;return icon;
}

function initLabSetupSequence(){
 const brief=$('journeyBrief'),sequence=document.createElement('ol');sequence.className='setup-sequence';
 const participant=document.createElement('li');participant.id='labParticipantSequenceSlot';
 const instructions=document.createElement('li'),task=$('briefTask'),button=task.previousElementSibling;
 if(button?.tagName==='BUTTON')instructions.append(button);instructions.append(task);
 const start=document.createElement('li'),startRow=document.querySelector('.setup .start-row');startRow.querySelector('#start').textContent='Start activity';start.append(startRow);
 const advanced=document.createElement('li'),advancedPanel=$('advancedSettings'),advancedButton=$('briefAdvanced');
 advancedPanel.open=false;advancedPanel.querySelector('summary').replaceChildren(advancedButton);
 advancedButton.setAttribute('aria-expanded','false');advancedButton.setAttribute('aria-controls','advancedSettings');
 advancedPanel.addEventListener('toggle',()=>advancedButton.setAttribute('aria-expanded',String(advancedPanel.open)));
 advanced.append(advancedPanel);
 sequence.append(participant,advanced,instructions,start);const protocolHelp=$('briefProtocol');protocolHelp.textContent='?';protocolHelp.className='protocol-info-button';protocolHelp.setAttribute('aria-label','Additional protocol details');advancedPanel.append(protocolHelp);brief.append(sequence,brief.querySelector('.brief-actions'));brief.classList.add('personal-setup-sequence');
}

async function leaveTypingRun(step,throughNavigation=false){
 if(journeyLeavingTyping)return;
 journeyLeavingTyping=true;
 try{
  await stopTyping('Left the Run tab');
  if(state?.typing?.running)throw Error('Recording is still stopping. Please try again.');
  journeyRun=false;
  if(throughNavigation)await journeyGo(step);else journeySetStep(step);
 }catch(error){toast('Could not stop recording: '+error.message);journeySetStep('run')}
 finally{journeyLeavingTyping=false}
}
function initWritingRunWorkspace(){
 const run=personalElement('section',undefined,'panel');run.id='writingRun';$('writingParadigm').after(run);
 const context=$('writingModelSettings');if(context){
  context.querySelector('summary').textContent='Advanced settings';
  const options=personalElement('div',undefined,'model-options');
  for(const id of ['typingHistory','typingDelay'])options.append($(id).closest('label'));
  const information=[...context.children].filter(el=>el.tagName!=='SUMMARY'&&el.type!=='hidden');
  for(const el of information)el.remove();
  const captureInfo=information.find(el=>el.tagName==='DETAILS');if(captureInfo)captureInfo.querySelector('p').textContent='Across-app capture records new typing while the Run tab is active. Password fields and unsupported editors are excluded. Switching to another Bandstand workflow tab stops and saves the recording. Switching to another application does not stop across-app capture.';
  for(const el of information){if(el.textContent.startsWith('Later phrases are evaluated'))el.textContent='The combined test trains on earlier days and excludes repeated training phrases and post-onset sessions. It compares the same four choices for each model. Movement and eye signals may contribute.'}
  for(const el of information)if(el.textContent.startsWith('EEG ending'))el.textContent='A local model combines EEG with previously completed phrases, motion, pulse and optical summaries when available. The one-second delay option is exploratory and excluded from the forward test. Screen contents and audio are not collected.';
  context.append(options,headsetHelp('Decoder model and evaluation',information));
 }
 const performance=$('writingAnalysis').querySelector('.performance-panel');const explanation=performance?.querySelector(':scope > p:last-child');if(explanation){explanation.remove();performance.querySelector('h2').title=explanation.textContent;}
 const metrics=$('stageMetrics');if(metrics){const notes=[$('stageStats'),metrics.querySelector(':scope > small')].filter(Boolean);notes.forEach(n=>n.remove());metrics.querySelector('h3')?.remove();metrics.prepend(headsetHelp('Live plots and annotations',notes));}

}
function arrangeWritingWorkspace(step){
 const run=$('writingRun'),setup=$('writingParadigm');if(!run||!setup)return;
 const target=step==='run'&&typingView?run:setup;
 for(const id of ['writingEditor','typingCapturePreview'])if($(id)&&$(id).parentElement!==target)target.append($(id));
 const controls=$('typingStop')?.closest('.writing-controls');if(controls&&controls.parentElement!==run)run.append(controls);
 if($('typingStartFeedback')&&$('typingStartFeedback').parentElement!==run)run.append($('typingStartFeedback'));
 for(const id of ['typingHistory','typingDelay'])if($(id))$(id).disabled=Boolean(state?.typing?.running);
 if(typeof arrangeWritingHierarchy==='function')arrangeWritingHierarchy(step);
}
async function showRunTaskIntro(instruction,id){
 const stimulus=$('stimulus');$('stageInstruction').textContent='';stimulus.textContent=instruction;stimulus.classList.add('run-task-intro');
 try{await delay(Math.min(6500,Math.max(3000,instruction.split(/\s+/).length*240)),id);stimulus.classList.add('fade-out');await delay(350,id)}
 finally{stimulus.classList.remove('run-task-intro','fade-out');stimulus.textContent=''}
}

function setResultsSessionBranch(record){
 const nav=ensureResultsNavigation();$('resultsSessionBranch')?.remove();
 const child=personalElement('div',undefined,'results-session-branch');child.id='resultsSessionBranch';child.setAttribute('aria-current','page');
 const title=(record.title||record.kind||'Session').replace(/^Artifact · /,'').replace(/ · alternating$/,''),date=Number(record.date||record.started||record.created||0);
 child.append(personalElement('strong',title));if(record.recordType!=='artifact')child.append(personalElement('small',date?new Date(date*1000).toLocaleDateString(undefined,{month:'short',day:'numeric'})+' · '+new Date(date*1000).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}):''));
 nav.querySelector(resultsDevMode?'[data-results-tab="dev"]':'[data-results-tab="individual"]').after(child);
}
function syncResultsFilterButtons(controls){
 controls.querySelectorAll('[data-filter-value]').forEach(b=>b.setAttribute('aria-pressed',String(b._filterSelect.value===b.dataset.filterValue)));
 const order=controls.querySelector('.session-sort-button');if(order)order.textContent=order._filterSelect.value==='old'?'↑ Oldest first':'↓ Newest first';
}
function compactResultsFilters(controls,fields){
 const {activity,subject,source,sort,quality,onlyStars}=fields;
 const extras=[...controls.children].filter(el=>el===controls.querySelector('[aria-label="Combine sessions"]')||el.tagName==='BUTTON'&&el.textContent==='Import files');controls.replaceChildren();
 const wrap=(title,control,cls='')=>{const label=personalElement('label',undefined,'session-filter-field '+cls);label.append(personalElement('span',title),control);return label};
 subject.value='';source.value='';quality.value='all';
 const first=personalElement('div',undefined,'session-filter-main');first.append(wrap('Activity',activity));
 const sortButton=personalButton('↓ Newest first',()=>{sort.value=sort.value==='new'?'old':'new';sort.onchange()});sortButton.className='session-sort-button';sortButton._filterSelect=sort;first.append(wrap('Sort by',sortButton));
 const starred=document.createElement('input');starred.type='checkbox';starred.setAttribute('aria-label','Starred sessions only');starred.checked=onlyStars.value==='starred';starred.onchange=()=>{onlyStars.value=starred.checked?'starred':'all';onlyStars.onchange()};const star=personalElement('label',undefined,'session-star-filter');star.append(starred,document.createTextNode('☆ Starred'));first.append(star);controls.append(first);
 controls.append(...extras,sort,onlyStars);sort.hidden=true;onlyStars.hidden=true;
 syncResultsFilterButtons(controls);
}

function sessionCompletion(r){
 if(r.recordType==='writing'||r.synthetic)return null;
 if(r.completion){const values=[r.completion.eeg_percent,r.completion.survey_percent].filter(Number.isFinite);return values.length?Math.round(Math.min(...values)):null}
 if(['cognitive','enneagram'].includes(r.kind))return null;
 if(Number.isFinite(r.completion_percent))return Math.max(0,Math.min(100,Math.round(r.completion_percent)));
 if(r.recordType==='personal'){
  const answered=Number.isFinite(r.quality_metrics?.answers)?r.quality_metrics.answers:Array.isArray(r.answers)?r.answers.filter(v=>v!==null&&v!==undefined).length:null;
  if(r.questionnaire_items?.length&&answered!==null)return Math.min(100,Math.round(answered/r.questionnaire_items.length*100));
  if(r.kind==='matrix'&&r.matrix_plan?.length&&r.matrix_state)return r.matrix_state.stage==='practice'?0:Math.min(100,Math.round(r.matrix_state.index/r.matrix_plan.length*100));
  if(!['reset','meditation','biofeedback','social_probe'].includes(r.kind))return null;
  const duration=r.plan?.reduce((sum,item)=>sum+(Number(item[1])||0),0);
  if(duration>0&&Number.isFinite(r.ended)&&Number.isFinite(r.created))return Math.max(0,Math.min(100,Math.round((r.ended-r.created)/duration*100)));
 }
 return null;
}

async function openSavedWriting(record){
 let host=$('savedWritingSession');if(!host){host=personalElement('section');host.id='savedWritingSession';document.querySelector('main').append(host)}
 journeySetStep('summary');document.body.classList.remove('results-browser','artifact-session-open');document.body.classList.add('individual-session-open','writing-session-open');
 host.replaceChildren(artifactLoading('Loading writing results…'));await artifactPaint();
 const result=await api('typing/saved',{id:record.id,participant:Boolean(record.writingParticipant)});if(!document.body.classList.contains('writing-session-open'))return;
 host.replaceChildren();const title=personalElement('h2',record.title||'Writing decoder'),grid=personalElement('div',undefined,'saved-writing-grid'),history=sectionDisclosure('History','result-category'),test=sectionDisclosure('Held-out phrase prediction','result-category');
 const metrics=personalElement('div',undefined,'training-score-metrics');
 for(const [value,label]of [[result.history.words,'Words recorded'],[result.history.usable_words,'Usable word epochs'],[Math.max(0,(result.history.duration_seconds??(result.session.ended-result.session.started))/60).toFixed(1),'Minutes']]){const metric=personalElement('div');metric.append(personalElement('strong',String(value)),personalElement('span',label));metrics.append(metric)}history.append(metrics);if(result.history.sessions)history.append(personalElement('p',`${result.history.sessions} recordings`,'muted'));
 const report=result.decoder,{score,rows,headline,note}=writingComparison(report);if(!score)test.firstChild.textContent='Forward prediction test';
 if(score){test.append(personalElement('strong',headline),personalElement('p',note,'muted'));
  for(const [label,value]of rows){if(!Number.isFinite(value))continue;const row=personalElement('div',undefined,'performance-row'+(label==='Chance'?' random-baseline':'')),bar=document.createElement('progress'),track=personalElement('div',undefined,'performance-track');bar.max=1;bar.value=value;bar.setAttribute('aria-label',label+': '+Math.round(value*100)+' percent');track.append(bar);if(score.chance_range){const band=personalElement('span',undefined,'chance-band');band.style.left=(score.chance_range.low*100)+'%';band.style.width=((score.chance_range.high-score.chance_range.low)*100)+'%';band.title='95% range expected from independent random guesses';track.append(band);if(label!=='Chance')row.classList.add(Math.round(value*score.n)>=score.chance_range.minimum_above?'above-chance':'within-chance')}row.append(personalElement('span',label),track,personalElement('strong',Math.round(value*100)+'%'));test.append(row)}
 }else if(Number.isFinite(report?.accuracy)){test.append(personalElement('strong',Math.round(report.accuracy*100)+'% correct'),personalElement('p',`${report.validation_trials} later-block validation words · chance ${Math.round(report.chance*100)}%.`));}
 else test.append(personalElement('p',result.unavailable_reason||'No completed prediction test was saved by the end of this session.'));
 grid.append(history,test);host.append(title,grid);
 const more=sectionDisclosure('Supplementary results','results-supplementary',false);
 if(report&&result.scope)more.append(personalElement('p',result.scope));
 more.append(personalElement('p',score?'Each model selects one of four held-out phrases. Motion can improve a prediction without indicating neural decoding. Where available, optical signals, pulse and movement contribute to the headset model. The all-input model adds previous writing.':'History includes recorded writing. Only usable EEG epochs contribute to testing.'));
 host.append(more);setResultsSessionBranch(record);
 const header=personalElement('div',undefined,'session-actions writing-session-header');header.append(title);host.prepend(header);
}


// Visible navigation only on launch; capture begins only after a deliberate click.
function initWritingShortcut(){
 if($('writingShortcut'))return;
 const shortcut=personalButton('✎',async()=>{
  if(typingStarting)return;
  if(active||personalBusy||state?.developer?.recording||typeof spellerRunning!=='undefined'&&spellerRunning){toast('Finish and save the current activity first.');return}
  if(state?.typing?.running){journeySetStep('run');return}
  personalRoute('bci','writing');chooseTypingMode('system');journeySetStep('run');
  await startWriting('system');
  // Readiness or OS permission failures leave the normal setup controls visible.
  if(!state?.typing?.running)journeySetStep('setup');
 });
 shortcut.id='writingShortcut';shortcut.className='writing-shortcut';shortcut.setAttribute('aria-label','Head to writing decoder');shortcut.title='Open Writing decoder and start recording across apps';
 document.body.append(shortcut);
}


function resultsRecordingSeconds(record){
 if(Number.isFinite(record.participantSeconds))return record.participantSeconds;
 if(Number.isFinite(record.completion?.recorded_seconds))return record.completion.recorded_seconds;
 if(Number.isFinite(record.duration))return record.duration;
 return Math.max(0,(Number(record.ended)||0)-(Number(record.started||record.created||record.date)||0));
}
function resultsDevActivities(records){
 const transient=r=>/^(blink|eyes|saccade|look_|head_|tongue_)/.test(r.requested_action||r.kind?.replace(/^artifact:/,'')||'');
 const definitions=[
  ['enneagram','Enneagram','insights',r=>r.kind==='enneagram'],
  ['biofeedback','Biofeedback','growth',r=>r.kind==='biofeedback'],
  ['speller','P300 speller','bci',r=>r.kind==='speller'],
  ['writing','Writing decoder','bci',r=>r.recordType==='writing'],
  ['tf','Steady state','lab',r=>r.recordType==='lab'&&r.mode==='tf'],
  ['erp','Event-related','lab',r=>r.recordType==='lab'&&r.mode==='erp'&&r.kind!=='speller'],
  ['artifact','Artifact · event-related','trainer',r=>r.recordType==='artifact'&&transient(r)],
  ['sustained','Artifact · steady state','trainer',r=>r.recordType==='artifact'&&!transient(r)]
 ];
 // Use processed epochs/windows for lab records, captured samples for artifacts,
 // and recorded time for personal sessions and grouped writing histories.
 const dataSize=r=>r.recordType==='lab'?r.quality_metrics?.usable||0:r.recordType==='artifact'?r.samples||0:resultsRecordingSeconds(r);
 const fullest=(a,b)=>dataSize(b)-dataSize(a)||(b.quality_metrics?.total||0)-(a.quality_metrics?.total||0)||resultsRecordingSeconds(b)-resultsRecordingSeconds(a)||b.date-a.date;
 return definitions.map(([id,label,icon,match])=>({id,label,icon,record:records.filter(r=>isSavedParticipantSession(r)&&!r.running&&match(r)).sort(fullest)[0]||null}));
}
function mountResultsDevBar(records,open,empty){
 let bar=$('resultsDevBar');if(!bar){bar=personalElement('nav');bar.id='resultsDevBar';bar.setAttribute('aria-label','Development results by activity');document.querySelector('main').prepend(bar)}bar.replaceChildren();
 const choices=resultsDevActivities(records);let opening=false;
 const choose=async item=>{if(opening)return;resultsDevChoice=item.id;bar.querySelectorAll('button').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.activity===item.id));b.disabled=true});opening=true;try{if(item.record)await open(item.record);else empty()}finally{opening=false;bar.querySelectorAll('button').forEach(b=>b.disabled=false);setResultsNavigation('dev')}};
 for(const item of choices){const button=personalButton(item.label,()=>choose(item));button.prepend(activityCategoryIcon(item.icon));button.dataset.activity=item.id;button.dataset.empty=String(!item.record);button.title=item.record?'Open the saved recording with the most EEG':'No saved recording yet';bar.append(button)}
 const first=choices.find(r=>r.id===resultsDevChoice)||choices.find(r=>r.record)||choices[0];if(first)void choose(first);
}

function sessionCompletionLabel(record){
 if(record.completion){return [['eeg_percent','EEG'],['survey_percent','Survey / test']].filter(([key])=>Number.isFinite(record.completion[key])).map(([key,label])=>' · '+label+' '+Math.round(record.completion[key])+'%').join('')}
 const value=sessionCompletion(record);return value===null?'':' · '+value+'% complete';
}
