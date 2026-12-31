/* Local cued examples. Requested actions are labels, not detector ground truth. */
let artifactIntroStarted=null;
let artifactSelection=null,artifactLastCue='',artifactSeenCapture=null,artifactSpeechWarned=false;
const artifactDirections={eyes:['look_left','look_right','look_up','look_down'],head_rotation:['head_left','head_right','head_up','head_down'],tongue_movement:['tongue_left','tongue_right','tongue_up','tongue_down','tongue_out_pressed','tongue_out_open']};
const artifactFamilyColors={eyes:'#e3ac64',head_rotation:'#75b9bd',tongue_movement:'#b899e2'};
const artifactActions=[['blink','Blink'],['eyes','Eye movement'],['jaw_clench','Clench jaw'],['smile','Smile'],['talking','Speech'],['head_rotation','Head movement'],['tongue_movement','Tongue movement']];
function artifactLabel(action){
 if(typeof action!=='string'||!action.trim())return 'Unlabelled artifact';
 if(action.startsWith('speech_'))return ['1','2','3','4','5','A','B','C','D','E','pop','sun','moon','fish','chew','paper','turtle','cookie','lemon','zebra'][Number(action.slice(7))]||action;
 const names={smile_teeth:'Smile · teeth',smile_closed:'Smile · no teeth',all:'All',unknown:'Unlabelled artifact',eyes:'Eye movement',blink:'Blink',jaw_clench:'Clench jaw',smile:'Smile',talking:'Speech',head_rotation:'Head movement',tongue_movement:'Tongue movement',saccade:'Eye movement · alternating',look_up_down:'Eye movement · up / down',free_recording:'Unlabelled recording',tongue_out_pressed:'Tongue out · lips pressed',tongue_out_open:'Tongue out · lips open'};
 return names[action]||(action.startsWith('head_')?'Head · '+action.slice(5):action.startsWith('look_')?'Eyes · '+action.slice(5):action.startsWith('tongue_')?'Tongue · '+action.slice(7):action.replaceAll('_',' '));
}
function artifactFamily(action){return action?.startsWith('look_')?'eyes':action?.startsWith('head_')?'head_rotation':action?.startsWith('tongue_')?'tongue_movement':action}
function artifactInstructions(action){
 if(action==='eyes'||action==='head_rotation')return 'Move your '+(action==='eyes'?'eyes':'head')+' in the direction shown at the beep. At the next beep, return to the center'+(action==='eyes'?'. Keep your head still.':'. Move gently within a comfortable range.');
 if(artifactDirections[action])return 'As instructed, move your '+({eyes:'eyes',head_rotation:'head',tongue_movement:'tongue'}[action])+' in each of these ways: left, right, up, down'+(action==='tongue_movement'?', out with lips pressed, out with lips open. Return to rest at “Relax”.':'. Return to center at “Center”.')+(action==='eyes'?' Keep your head still.':'');
 if(action==='talking')return 'Read the displayed number, letter, or word aloud when prompted. Rest between utterances.';
 if(action==='smile')return 'As instructed, alternate smiling with teeth showing and without teeth showing. Hold until “Relax”.';
 if(action.startsWith('head_')&&action!=='head_rotation')return `At “Turn ${action.slice(5)}”, gently turn your head ${action.slice(5)}. At “Center” and the second tone, face the center of the screen again.`;
 if(action.startsWith('tongue_')&&action!=='tongue_movement')return (action==='tongue_out_pressed'?'Extend your tongue with your lips gently touching it.':action==='tongue_out_open'?'Extend your tongue with your lips apart.':`Move your tongue ${action.slice(7)} inside your mouth.`)+' Follow Ready and Set, hold at the action cue, then return to rest at “Relax” and the second tone.';
 if(action==='blink')return 'When the screen says “Blink”, blink once.';
 if(action.startsWith('look_'))return `When the screen says “Look ${action.slice(5)}”, move your eyes ${action.slice(5)} without moving your head. Return to the center at “Center” and the second tone.`;
 return {jaw_clench:'At “Clench”, gently clench your jaw until “Stop”. Stop early if uncomfortable.',smile:'At “Smile”, hold your smile until “Stop”.',talking:'Say each number aloud when it appears below. Pause at “Stop”.',head_rotation:'At “Turn left and right”, gently turn your head within a comfortable range until “Stop”.',tongue_movement:'At “Move your tongue”, move it gently left and right inside your mouth until “Stop”.'}[action];
}
function setArtifactCue(copy){
 const cue=$('developerCue');if(!cue||artifactLastCue===copy)return;artifactLastCue=copy;cue.textContent=copy;
 cue.getAnimations().forEach(a=>a.cancel());if(!matchMedia('(prefers-reduced-motion: reduce)').matches)cue.animate(['Ready','Set','Blink'].includes(copy)?[{opacity:0,offset:0},{opacity:1,offset:.2},{opacity:1,offset:.75},{opacity:0,offset:1}]:[{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'translateY(0)'}],{duration:['Ready','Set','Blink'].includes(copy)?950:230,fill:'both'});
}
function chooseArtifact(action){
 if(state?.developer?.recording||developerBusy)return;
 artifactSelection=artifactDirections[artifactFamily(action)]?artifactFamily(action):action;artifactSeenCapture=null;artifactLiveData=null;artifactLiveKey='';
 const family=artifactFamily(artifactSelection),directions=$('artifactDirections');directions.replaceChildren();directions.hidden=true;
 $('artifactSelection').style.setProperty('--artifact-family',artifactFamilyColors[family]||'#9bb2cf');
 for(const id of artifactDirections[family]||[]){const label=id.split('_').slice(1).join('_'),b=personalElement('span',label==='out_pressed'?'Out · lips pressed':label==='out_open'?'Out · lips open':label[0].toUpperCase()+label.slice(1),'artifact-direction-label');b.dataset.direction=id;directions.append(b)}
 document.querySelectorAll('[data-artifact]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.artifact===family)));
 requestAnimationFrame(drawArtifactBranches);
 artifactIntroStarted=performance.now();
 $('developerInstruction').textContent=artifactInstructions(artifactSelection);$('developerInstruction').hidden=false;
 setArtifactCue('');renderArtifactTrainer();drawArtifactLiveResults();
 updateArtifactIntroduction();
}
async function loadArtifactExperiments(){
 const menu=$('artifactExperiment');try{const rows=await api('sessions');const value=menu.value;menu.replaceChildren(new Option('No linked experiment',''));for(const r of rows.filter(r=>!r.running))menu.append(new Option(`${r.title||r.protocol||'Experiment'} · ${new Date(r.started*1000).toLocaleString()}`,r.id));menu.value=value;}catch(e){toast('Could not load experiments: '+e.message)}
}
function initArtifactTrainer(){
 if(typeof speechSynthesis!=='undefined')speechSynthesis.getVoices();
 const panel=$('developerPanel');panel.replaceChildren();panel.classList.add('artifact-trainer');
 const choose=personalElement('div',undefined,'artifact-choose');choose.append(createActivityRow({id:'artifact-practice',title:'Artifact Identification',meta:'Eye movements · facial muscles · movement',description:'See how eye movements, blinks and different muscle movements affect the EEG signal. Follow the cues, then explore the recorded waveforms and power changes.',onProceed:()=>{chosenActivityTitle='Artifact Identification';journeySetStep('setup');updateActivityBranch();void loadArtifactExperiments()}}));
 const setup=personalElement('section',undefined,'artifact-setup personal-setup-sequence');setup.append(personalElement('h2','Artifact Identification'));
 const steps=personalElement('ol',undefined,'setup-sequence'),dataStep=personalElement('li'),details=personalElement('div'),dataButton=personalButton('Add participant data (optional)',()=>{details.hidden=!details.hidden;dataButton.setAttribute('aria-expanded',String(!details.hidden))});details.hidden=true;dataButton.setAttribute('aria-expanded','false');details.className='form-grid';
 const subject=personalElement('label','Subject ID'),input=document.createElement('input');input.id='artifactSubject';input.maxLength=120;input.autocomplete='off';subject.append(input);
 const experiment=personalElement('label','Attach to an experiment'),menu=document.createElement('select');menu.id='artifactExperiment';menu.append(new Option('No linked experiment',''));experiment.append(menu);details.append(subject,experiment);dataStep.append(dataButton,details);
 const instructionStep=personalElement('li'),instruction=personalElement('p','Select an action in Run and follow the timeline. Stay relaxed between cues. Single actions have five repetitions; grouped actions and utterances have three each. Speech takes about two minutes. Waveforms and power spectra build on the right. Movement variants can be explored separately or together in Results.'),help=personalButton('Click for instructions',()=>{instruction.hidden=!instruction.hidden;help.setAttribute('aria-expanded',String(!instruction.hidden))});instruction.hidden=true;help.setAttribute('aria-expanded','false');instructionStep.append(help,instruction);
 const startStep=personalElement('li'),enter=personalButton('Start activity',()=>{chosenActivityTitle='Artifact Identification';journeySetStep('run');renderArtifactTrainer();drawArtifactLiveResults()});enter.className='primary';startStep.append(enter);steps.append(dataStep,instructionStep,startStep);setup.append(steps);
 const run=personalElement('section',undefined,'artifact-run');run.id='artifactRun';
 const center=personalElement('div',undefined,'artifact-presentation'),selection=personalElement('div');selection.id='artifactSelection';selection.append(personalElement('h2','Select an artifact to identify'));
 const nav=personalElement('div',undefined,'artifact-action-tabs');nav.setAttribute('role','group');nav.setAttribute('aria-label','Artifact to practice');
 for(const [id,label]of artifactActions){const b=personalButton(label,()=>chooseArtifact(id));b.dataset.artifact=id;nav.append(b)}
 const dirs=personalElement('div',undefined,'artifact-directions');dirs.id='artifactDirections';dirs.hidden=true;
 const tree=personalElement('div',undefined,'artifact-tree-content'),scroll=personalElement('div',undefined,'artifact-tree-scroll'),links=document.createElementNS('http://www.w3.org/2000/svg','svg');links.id='artifactBranches';links.setAttribute('aria-hidden','true');tree.append(nav,links,dirs);scroll.append(tree);selection.append(scroll);const instructionRun=personalElement('p');instructionRun.id='developerInstruction';instructionRun.hidden=true;
 const cue=personalElement('h2');cue.id='developerCue';cue.setAttribute('aria-live','polite');
 const controls=personalElement('div',undefined,'artifact-run-controls'),start=personalButton('Begin',startArtifactExample);start.id='developerStart';start.className='primary';start.hidden=true;
 const stop=personalButton('Stop',async()=>{cancelDeveloperGuidance();if(typeof speechSynthesis!=='undefined')speechSynthesis.cancel();try{await api('developer/stop',{cancel:true});const snapshot=await api('state');state.developer=snapshot.developer;renderArtifactTrainer()}catch(e){toast(e.message)}});stop.id='developerStop';stop.hidden=true;controls.append(start,stop);
 const connection=personalElement('p');connection.id='artifactConnection';connection.setAttribute('role','status');

 const hint=personalElement('p','See the timeline above.');hint.id='artifactTimelineHint';center.append(hint,instructionRun,cue,connection,controls);
 const timeline=personalElement('canvas');timeline.id='artifactTimeline';timeline.height=90;timeline.hidden=false;timeline.setAttribute('aria-label','Upcoming action timeline; the current cue is displayed below.');
 const eeg=personalElement('section',undefined,'artifact-eeg');eeg.id='artifactLiveResults';
 const resultHead=personalElement('div',undefined,'artifact-live-heading'),label=personalElement('label','Recent repetitions'),select=document.createElement('select');select.id='artifactLiveCondition';select.setAttribute('aria-label','Artifact result direction');select.onchange=()=>{artifactLiveLast=0;artifactLiveFinished='';void refreshArtifactLiveResults()};label.append(select);resultHead.append(label,headsetTextHelp('Included repetitions',[personalElement('p','A lightweight preview uses up to six recent completed repetitions and refreshes at most every two seconds. Speech pools recent utterances; other movements keep directions separate. Full-session averages, utterance groups and ERSP are available in Results. Each faint line is one repetition; the bold line is their average. Blinks, eye, head and tongue movements show voltage; facial muscle actions show power relative to initial rest. Clipping, flat signals, gaps and missing or late cues are excluded separately for each electrode. The intended blink or muscle activity is retained. These are requested-action labels, not verified movement times.') ]));eeg.append(resultHead);
 const plots=personalElement('div',undefined,'artifact-live-plots');for(const ch of ['AF7','AF8','TP9','TP10']){const section=personalElement('section'),heading=personalElement('h3',electrodeLabel(ch)),plot=personalElement('canvas');plot.id='artifactLive-'+ch;plot.height=235;plot.setAttribute('aria-label',electrodeLabel(ch)+' accumulating artifact results');section.append(heading,plot);plots.append(section)}eeg.append(plots);run.append(selection,timeline,center,eeg);
 const rate=personalElement('span');rate.id='renderRate';rate.hidden=true;panel.append(choose,setup,run,rate);
 $('developerNav').onclick=()=>{if(!personalLeave())return;personalRoute('trainer');journeySetStep('choose')};
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&state?.developer?.recording){if(typeof speechSynthesis!=='undefined')speechSynthesis.cancel();cancelDeveloperGuidance();api('developer/stop',{cancel:true}).catch(e=>toast(e.message))}});
}
async function startArtifactExample(){
 if(!artifactSelection||!artifactIntroductionState().ready||developerBusy||state?.developer?.recording)return;
 const scrollTop=$('artifactRun').scrollTop;
 developerBusy=true;artifactSpeechWarned=false;renderArtifactTrainer();try{
 if(!audioCtx)audioCtx=new AudioContext();await audioCtx.resume();if(audioCtx.state!=='running')throw Error('Enable system audio, then try again.');await syncClock();
 const started=await api('developer/start',{action:artifactSelection,presentation:'identification-v6',participant:{subject_id:$('artifactSubject').value.trim(),experiment_session_id:$('artifactExperiment').value}});state.developer=started;developerCueKey='';cancelDeveloperGuidance();
 const c=started.capture;if(!c)throw Error('No artifact capture was returned.');artifactSeenCapture=c.id;artifactLiveData=null;artifactLiveLast=0;artifactLiveKey='';developerLast=started.last?.id||null;artifactLastCue='';
 // Tones are emitted with the displayed transitions, so a late render cannot cue an early action.
 chosenActivityTitle='Artifact Identification';if(journeyStep!=='run')journeySetStep('run');
 }catch(e){toast(e.message)}finally{developerBusy=false;renderArtifactTrainer();$('artifactRun').scrollTop=scrollTop;requestAnimationFrame(()=>{$('artifactRun').scrollTop=scrollTop})}
}
function drawArtifactTrainerCue(){
 if(document.body.dataset.area!=='trainer'||journeyStep!=='run'||!$('artifactLiveResults'))return;
 void refreshArtifactLiveResults();updateArtifactIntroduction();
 const c=state?.developer?.capture;drawArtifactTimeline(state?.developer?.recording?c:null,now());if(!state?.developer?.recording||!c)return;
 const t=now(),cue=artifactCueAt(c,t),i=cue?.index??-1,key=c.id+'/'+i;
 const copy=t<c.action_onset?(t>=c.action_onset-1?'Set':t>=c.action_onset-2?'Ready':t<(c.quiet_started||c.started)?artifactReadingCopy(c.action):'Rest'):cue?.label||'Finishing…';
 setArtifactCue(copy);
 if(cue&&developerCueKey!==key){developerCueKey=key;let speech=null;if(cue.phase==='listen'){speech=artifactSpeak(cue.spoken)?'requested':'unavailable';if(speech==='unavailable'&&!artifactSpeechWarned){artifactSpeechWarned=true;toast('No local speech voice is available. Read the prompt, then repeat it at the response cue.')}}else if(cue.phase==='repeat'&&typeof speechSynthesis!=='undefined'){speechSynthesis.cancel()}if(cue.transition)developerBeep(cue.active===false?550:850,.1,audioCtx.currentTime);api('developer/cue',{capture_id:c.id,index:i,displayed_at:t,speech_prompt:speech}).catch(e=>toast(e.message))}
}
function renderArtifactTrainer(){
 if(!$('artifactRun'))return;const d=state?.developer,running=!!d?.recording||developerBusy;
 $('artifactRun').classList.toggle('artifact-is-recording',running);$('artifactSelection').hidden=false;$('artifactSelection').classList.toggle('artifact-selection-running',running);document.querySelectorAll('[data-artifact]').forEach(b=>b.disabled=running);$('developerInstruction').hidden=running||!artifactSelection||!!artifactLastCue;
 $('developerStart').hidden=running||!artifactSelection;$('developerStart').disabled=running||!artifactIntroductionState().ready||!!state?.stale||active||personalBusy||!!state?.typing?.running||state?.source!=='live';$('developerStop').hidden=!running;
 $('artifactConnection').textContent=state?.source!=='live'||state?.stale?'Connect a live headset to begin.':'';$('artifactConnection').hidden=running||!$('artifactConnection').textContent;
 drawArtifactBranches();
 for(const input of [$('artifactSubject'),$('artifactExperiment')])input.disabled=running;
 if(d?.last&&artifactSeenCapture===d.last.id&&developerLast!==d.last.id){developerLast=d.last.id;cancelDeveloperGuidance();setArtifactCue(d.last.cancelled?'Stopped':'Finished');if(!d.last.cancelled&&audioCtx?.state==='running')developerBeep(440,.4,audioCtx.currentTime);if(!d.last.cancelled)void artifactPersonalizationDialog(d.last.id);}
}

let artifactResultData=null,artifactResultMode='waveform',artifactExampleMode='waveform',artifactResultsRequest=0;
// Results are progressively enriched without replacing the visible controls or plots.
let artifactOriginalData=null,artifactSingleTrials=false,artifactTrialIndex=0,artifactBusyLabel="";
function artifactLoading(label){
 const el=personalElement('div',undefined,'artifact-loading');el.setAttribute('role','status');
 el.innerHTML='<svg viewBox="0 0 40 20" aria-hidden="true"><path class="artifact-loading-wave" d="M-80 10H-5l3-7 5 14 4-12 3 5H100"/></svg>';
 el.append(personalElement('span',label));return el;
}
function artifactBusy(label,blocking=false){
 artifactBusyLabel=label;const host=$('savedArtifactSession');if(!host)return;
 let el=host.querySelector('.artifact-load-status');
 if(!el){el=personalElement('div',undefined,'artifact-load-status');host.append(el)}
 el.replaceChildren(...(label?[artifactLoading(label)]:[]));el.hidden=!label;
 host.setAttribute('aria-busy',String(!!label));
}
const artifactPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
function artifactRequestCurrent(request){return request===artifactResultsRequest&&journeyStep==='summary'&&document.body.classList.contains('artifact-session-open')}
let artifactAnalysisQueue=Promise.resolve(),artifactTFLoading='';
function artifactAnalyze(request,body){const job=artifactAnalysisQueue.catch(()=>{}).then(()=>{if(!artifactRequestCurrent(request))return null;return api('developer/explore',{...body,compact:true}).then(decodeArtifactArrays)});artifactAnalysisQueue=job;return job}
async function loadArtifactStages(record,grouping,selected,initial=false){
 const request=++artifactResultsRequest,filters={...artifactFilters},openedAt=performance.now();
 artifactBusy(initial?'Loading voltage plots…':'Applying display settings…',!initial);await artifactPaint();
 try{
  const data=await artifactAnalyze(request,{id:record.id,grouping,filters,selection:selected||'all',stage:'waveform'});if(!artifactRequestCurrent(request))return;
  artifactGrouping=grouping;artifactOriginalData=data;
  const optionsOpen=!!document.querySelector('#savedArtifactSession .artifact-display-options')?.open;
  renderSavedArtifact(record,data,data.conditions?.includes(selected)?selected:undefined);
  await artifactPaint();if(!artifactRequestCurrent(request))return;if($('savedArtifactSession')?.dataset)$('savedArtifactSession').dataset.firstPlotMs=String(Math.round(performance.now()-openedAt));
  const options=document.querySelector('#savedArtifactSession .artifact-display-options');if(options)options.open=optionsOpen;
  for(const [stage,label]of [['power','Calculating power spectra…']]){
   artifactBusy(label);await artifactPaint();if(!artifactRequestCurrent(request))return;
   const next=await artifactAnalyze(request,{id:record.id,grouping,filters,selection:artifactResultCondition||'all',stage});if(!artifactRequestCurrent(request))return;
   mergeArtifactResult(data,next);artifactResultData=data.by_condition?.[artifactResultCondition]||data;drawArtifactResults();
  }
  artifactBusy('');if(artifactResultMode==='ersp')void ensureArtifactTF();else scheduleArtifactWarmup(request);
 }catch(e){if(artifactRequestCurrent(request)){artifactBusy('Could not finish analysis. '+e.message);toast(e.message)}}

}
function scheduleArtifactWarmup(request){
 const prepare=()=>{
  if(!artifactRequestCurrent(request))return;
  const recording=state?.developer?.recording||state?.typing?.running||state?.session?.running||active||personalBusy;
  if(document.hidden||recording){setTimeout(()=>scheduleArtifactWarmup(request),1000);return}
  void ensureArtifactTF(true);
 };
 // Paint and input take priority; scrolling is compatible with the background
 // process, whose OS priority and numeric thread count are deliberately reduced.
 if(typeof requestIdleCallback==='function')requestIdleCallback(prepare);
 else setTimeout(prepare,800);
}
async function ensureArtifactTF(background=false){
 const data=artifactResultData,request=artifactResultsRequest,trial=artifactSingleTrials?artifactTrialIndex:0;
 if(!data||data.analysis_stage==='waveform'||(!background&&artifactResultMode!=='ersp')||!artifactRequestCurrent(request))return;
 if(data.analysis_stage==='full'&&(!artifactSingleTrials||data.examples[trial]?.ersp?.length))return;
 const key=request+'/'+artifactResultCondition+'/'+trial;if(artifactTFLoading===key)return;artifactTFLoading=key;
 artifactBusy(background?'Preparing time–frequency maps…':'Calculating selected time–frequency maps…');await artifactPaint();
 try{
  const next=await artifactAnalyze(request,{id:artifactSavedRecord.id,grouping:artifactGrouping,filters:{...artifactFilters},selection:artifactResultCondition||'all',trial_index:trial,stage:'full'});
  if(!next||!artifactRequestCurrent(request))return;
  mergeArtifactResult(artifactOriginalData,next);artifactResultData=artifactOriginalData.by_condition?.[artifactResultCondition]||artifactOriginalData;
  artifactBusy('');drawArtifactResults();
 }catch(e){if(artifactRequestCurrent(request))artifactBusy('Could not calculate this map. '+e.message)}
 finally{if(artifactTFLoading===key)artifactTFLoading=''}
}
async function openArtifactResults(record){
 artifactSavedRecord=record;artifactGrouping='condition';artifactFilters={highpass:0,lowpass:0,notch:true};artifactResultMode='waveform';artifactExampleMode='waveform';artifactSingleTrials=false;artifactTrialIndex=0;artifactBusyLabel='';
 let host=$('savedArtifactSession');if(!host){host=personalElement('section');host.id='savedArtifactSession';document.querySelector('main').append(host)}
 journeySetStep('summary');document.body.classList.remove('results-browser','writing-session-open');document.body.classList.add('individual-session-open','artifact-session-open');
 host.replaceChildren();await loadArtifactStages(record,'condition',undefined,true);
}
function artifactModeButtons(items,value,onChange){
 const group=personalElement('div',undefined,'artifact-mode-buttons');group.setAttribute('role','group');
 for(const [id,label]of items){const b=personalButton(label,()=>{for(const other of group.children)other.setAttribute('aria-pressed',String(other===b));onChange(id)});b.dataset.artifactMode=id;b.setAttribute('aria-pressed',String(id===value));group.append(b)}return group;
}
let artifactResultCondition=null,artifactDrawQueued=false,artifactERSPAlignment='action',artifactTrialAlignment='action',artifactTFAbsolute=false;
function queueArtifactDraw(){if(artifactDrawQueued)return;artifactDrawQueued=true;requestAnimationFrame(()=>{artifactDrawQueued=false;drawArtifactResults()})}
let artifactShowAnnotations=true,artifactShowTrials=true,artifactShowCI=true,artifactShowN=true,artifactSavedRecord=null,artifactGrouping='condition',artifactFilters={highpass:0,lowpass:0,notch:true};
async function reloadArtifactResults(grouping=artifactGrouping){
 if(artifactSavedRecord)await loadArtifactStages(artifactSavedRecord,grouping,grouping===artifactGrouping?artifactResultCondition:undefined);
}
function artifactViewControls(host,toolbar){
 const header=personalElement('div',undefined,'artifact-single-heading'),row=personalElement('div',undefined,'artifact-controls-row'),toggle=personalElement('div',undefined,'artifact-view-toggle');
 const set=value=>{artifactSingleTrials=value;artifactExampleMode=artifactResultMode;renderSavedArtifact(artifactSavedRecord,artifactOriginalData,artifactResultCondition)};
 const averages=personalButton('Averages',()=>set(false)),trials=personalButton('Single trials',()=>set(true)),switcher=personalButton('',()=>set(!artifactSingleTrials));
 averages.className=trials.className='artifact-view-label';averages.setAttribute('aria-pressed',String(!artifactSingleTrials));trials.setAttribute('aria-pressed',String(artifactSingleTrials));
 switcher.className='artifact-view-switch';switcher.setAttribute('role','switch');switcher.setAttribute('aria-label','Show single trials');switcher.setAttribute('aria-checked',String(artifactSingleTrials));switcher.append(personalElement('span'));toggle.append(averages,switcher,trials);row.append(toggle);
 const modes=personalElement('div',undefined,'artifact-modes-cluster');modes.append(artifactModeButtons([['waveform','Voltage'],['power','PSD'],['ersp','ERSP']],artifactResultMode,value=>{artifactResultMode=value;artifactExampleMode=value;renderSavedArtifact(artifactSavedRecord,artifactOriginalData,artifactResultCondition)}));
 const nav=personalElement('div',undefined,'artifact-single-trial-nav');nav.hidden=!artifactSingleTrials;
 const move=delta=>{artifactTrialIndex=Math.max(0,Math.min((artifactResultData.examples?.length||1)-1,artifactTrialIndex+delta));drawArtifactResults()};
 const prev=personalButton('←',()=>move(-1)),position=personalElement('span'),next=personalButton('→',()=>move(1));prev.id='artifactTrialPrevious';next.id='artifactTrialNext';position.id='artifactTrialPosition';prev.setAttribute('aria-label','Previous trial');next.setAttribute('aria-label','Next trial');nav.append(prev,position,next);row.append(nav,modes,toolbar);header.append(row);host.append(header);
}

function renderSavedArtifact(record,original,condition=original.conditions?.[0]){
 const host=$('savedArtifactSession'),data=original.by_condition?.[condition]||original;artifactResultCondition=condition;host.classList.remove('artifact-settings-open');
 artifactResultData=data;artifactOriginalData=original;artifactTrialIndex=Math.min(artifactTrialIndex,Math.max(0,data.examples.length-1));
 host.replaceChildren();const sessionDetails=artifactSessionDetails(record,original,data),explorerRow=personalElement('div',undefined,'artifact-explorer-row');host.append(explorerRow);
 if(original.speech){const grouping=artifactModeButtons([['condition','Utterance'],['place','Initial sound · place'],['manner','Initial sound · manner']],artifactGrouping,value=>reloadArtifactResults(value));grouping.classList.add('artifact-speech-grouping');host.append(grouping)}
 if(original.conditions?.length){
  const explorer=personalElement('nav',undefined,'artifact-movement-explorer');explorer.setAttribute('aria-label','Movement');if(original.speech){explorer.classList.add('artifact-speech-explorer');explorer.style.setProperty('--speech-columns',artifactGrouping==='condition'?'7':'3')}explorer.style.setProperty('--movement-color',artifactFamilyColors[artifactFamily(original.action)]||'#9070b5');
  const tree=personalElement('div',undefined,'artifact-movement-tree');tree.append(personalElement('span',original.speech?'Utterances':'Movements','artifact-movement-parent'));const connectors=document.createElementNS('http://www.w3.org/2000/svg','svg');connectors.classList.add('artifact-result-connectors');connectors.setAttribute('aria-hidden','true');tree.append(connectors);
  const branches=personalElement('div',undefined,'artifact-movement-branches');for(const name of original.conditions){const b=personalButton(original.condition_labels?.[name]||artifactLabel(name).replace(/^(Eyes|Head|Tongue) · /,''),()=>loadArtifactStages(record,artifactGrouping,name));b.setAttribute('aria-pressed',String(name===condition));branches.append(b)}tree.style.setProperty('--branch-gap',(16+Math.ceil(original.conditions.length/2)*4)+'px');tree.append(branches);explorer.append(tree);explorerRow.append(explorer);
 }
 const toolbar=personalElement('div',undefined,'artifact-results-toolbar'),options=personalElement('details',undefined,'artifact-display-options');options.append(personalElement('summary','Display options'));options.ontoggle=()=>{host.classList.toggle('artifact-settings-open',options.open);queueArtifactDraw()};
 const settings=personalElement('div');settings.append(personalElement('h4','Annotations'));const label=personalElement('label'),check=document.createElement('input');check.type='checkbox';check.id='artifactResultHighlights';check.checked=artifactShowAnnotations;check.onchange=()=>{artifactShowAnnotations=check.checked;drawArtifactResults()};label.append(check,document.createTextNode('Estimated artifacts'));settings.append(label);options.append(settings);artifactDisplayControls(options);
 toolbar.append(options);
 if(!data.examples.length)host.append(personalElement('p','No saved action cues are available for this recording.'));
 artifactViewControls(host,toolbar);
 const grid=personalElement('div',undefined,'artifact-results-grid artifact-four-plots');
 for(const ch of ['AF7','AF8','TP9','TP10']){
  const section=personalElement('section',undefined,'artifact-electrode-result');section.style.setProperty('--electrode-color',colors[data.channels.indexOf(ch)]);section.append(personalElement('h3',electrodeLabel(ch)));
  const plot=personalElement('canvas');plot.addEventListener('wheel',artifactTrialWheel,{passive:false});plot.id='artifactView-'+ch;plot.height=260;plot.style.height='260px';plot.dataset.logicalHeight='260';plot.setAttribute('aria-label',electrodeLabel(ch));section.append(plot);grid.append(section);
 }
 host.append(grid);
 const evaluation=personalElement('details',undefined,'artifact-reading-guide artifact-evaluation');evaluation.append(personalElement('summary','Evaluate artifact annotation accuracy'));
 evaluation.append(personalButton('Compare default and personalized detection',()=>artifactPersonalizationDialog(data.id)));
 if(original.action==='eyes'||original.action?.startsWith('look_')){
  evaluation.append(personalElement('p','The plots show annotations saved during this session. Compare detectors to rescore the original EEG with the current rules.'));
 }else{
 const d=data.detection;evaluation.append(personalElement('p',d?.eligible?`The detector marked ${d.flagged} of ${d.eligible} usable instructed actions (${Math.round(d.percent)}%). This only checks whether any annotation occurred during the action; it does not establish that the movement happened, or that the detector named it correctly.`:'There are no evaluable, timed actions with saved detector annotations in this selection.'),personalElement('p','To evaluate accuracy, review the trials with Estimated artifacts enabled and independently mark whether each action actually occurred and whether its label was correct. Also review quiet periods for false alarms. No verified accuracy score is available yet; there is no tongue-specific classifier.'));
 }
 const supplementary=personalElement('details',undefined,'results-supplementary');supplementary.append(personalElement('summary','Supplementary results'),evaluation);host.append(supplementary);const help=personalElement('details',undefined,'artifact-reading-guide');help.append(personalElement('summary','How to read these plots'),personalElement('p',data.note));supplementary.append(help);mountSessionActions(host,record,()=>showResultsBrowser('library'));host.querySelector('.session-actions').prepend(sessionDetails);const v=voltageContext(record);
 if(artifactSingleTrials||artifactResultMode!=='waveform')v.enabled=false;
 const plots=[...grid.querySelectorAll('canvas')];
 for(const el of plots)el._redraw=()=>el._drawVoltage?.();
 setupVoltageStats(record,grid,plots,supplementary,{id:record.id,selection:artifactResultCondition||'all',grouping:artifactGrouping,filters:{...artifactFilters}});
 artifactBusy(artifactBusyLabel);requestAnimationFrame(drawArtifactResults);
}
function drawArtifactResults(){
 const data=artifactResultData;if(!data||!$('savedArtifactSession')||journeyStep!=='summary'||!document.body.classList.contains('artifact-session-open'))return;
 drawArtifactResultBranches();
 const hasReturn=data.has_return??data.examples.some(e=>e.return_offset!=null);
 artifactERSPAlignment='action';artifactTrialAlignment='action';
 for(const controls of document.querySelectorAll('.artifact-ersp-branch')){const value=artifactSingleTrials?artifactTrialAlignment:artifactERSPAlignment;controls.hidden=!hasReturn||artifactResultMode!=='ersp';controls.querySelectorAll('button').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.alignment===value));b.textContent=artifactCueNames(data)[b.dataset.alignment]});if(!controls.hidden)drawArtifactAlignmentBranches(controls)}
 document.querySelectorAll('[data-artifact-stat]').forEach(el=>{el.disabled=artifactSingleTrials||artifactResultMode==='ersp';el.title=el.disabled?'ERP and PSD averages only':''});
 const selected=data.examples[artifactTrialIndex];
 if(artifactSingleTrials&&!selected?.values)void ensureArtifactTrial();
 if($('artifactTrialPosition')){$('artifactTrialPosition').textContent=selected?`Trial ${artifactTrialIndex+1} of ${data.examples.length}`:'No trials';$('artifactTrialPrevious').disabled=artifactTrialIndex===0;$('artifactTrialNext').disabled=artifactTrialIndex>=data.examples.length-1}
 if(artifactResultMode==='ersp')void ensureArtifactTF();
 const ready=(!artifactSingleTrials||!!selected?.values)&&(artifactResultMode==='waveform'||artifactResultMode==='power'&&data.analysis_stage!=='waveform'||artifactResultMode==='ersp'&&(data.analysis_stage||'full')==='full'&&(!artifactSingleTrials||selected?.ersp?.length));
 for(const [chIndex,ch]of data.channels.entries()){
  const id='artifactView-'+ch;if(!$(id))continue;
  if(!ready){const {ctx}=canvas(id);text(ctx,artifactResultMode==='ersp'?'Calculating time–frequency map…':'Calculating power spectrum…',48,90,'#77558e',12);continue}
  if(!artifactSingleTrials){
   if(artifactResultMode==='ersp')artifactERSP(id,data,(artifactERSPAlignment==='return'?data.return_ersp:data.ersp)?.[chIndex],artifactSummaryMarkers(data,artifactERSPAlignment));
   else {const voltage=artifactResultMode==='waveform';const draw=()=>artifactPlot(id,voltage?(data.has_return?data.timeline_times||data.times:data.times):data.frequencies,artifactSummarySeries(data,chIndex,artifactResultMode),artifactResultMode,voltage?artifactSummaryMarkers(data,'action'):[],[],null);$(id)._drawVoltage=draw;draw()}
   continue;
  }
  const e=selected;if(!e){const {ctx}=canvas(id);text(ctx,'No saved trials',48,90,'#728092',12);continue}
  const shades=artifactShowAnnotations;
  if(artifactResultMode==='ersp'){const returning=artifactTrialAlignment==='return',offset=returning?(e.return_offset||0):0;artifactERSP(id,data,(returning?e.return_ersp:e.ersp)?.[chIndex],artifactTrialMarkers(data,e).map(m=>({...m,time:m.time-offset})),shades?e.highlights.filter(a=>a.channels.includes(ch)).map(a=>({...a,start:a.start-offset,end:a.end-offset})):[]);continue}
  const power=artifactResultMode==='power',series=power?[{values:data.spectra[chIndex].rest.psd,color:'#8897a6',label:'Rest'},{values:e.spectra[chIndex].psd,color:colors[chIndex],label:'Action'}]:[{values:e.values[chIndex],color:colors[chIndex],label:'Voltage'}];
  const limit=data.display_limits?.[chIndex]||Math.max(10,...e.values[chIndex].filter(Number.isFinite).map(Math.abs))*1.08;
  artifactPlot(id,power?data.frequencies:e.times,series,artifactResultMode,power?[]:artifactTrialMarkers(data,e),power||!shades?[]:e.highlights.filter(a=>a.channels.includes(ch)),power?null:[-limit,limit]);
 }
}
function artifactERSP(id,data,result,markers=[{time:0,label:'Go',observed:true}],highlights=[]){
 if(!$(id))return;const {ctx,w,h}=canvas(id),l=48,r=w-58,top=38,b=h-30;
 const matrix=artifactTFAbsolute?result?.absolute_db:result?.db;if(!matrix?.some(row=>row.some(Number.isFinite))){text(ctx,result?.absolute_db?'Baseline unavailable':'No usable EEG in this interval',l,70,'#728092',11);if(result?.absolute_db)text(ctx,'Choose Absolute power in Display options',l,90,'#728092',10);return}
 const [fmin,fmax]=chartAxis($(id),'artifact-hz',1,101,{l,t:top,b},()=>artifactERSP(id,data,result,markers,highlights));
 const times=data.ersp_times,freq=data.ersp_frequencies,low=times[0]-.03125,high=times.at(-1)+.03125,x=t=>l+(t-low)/(high-low)*(r-l),y=f=>b-(f-fmin)/(fmax-fmin)*(b-top),color=v=>artifactERSPColor(artifactTFAbsolute?v*12/30:v);
 ctx.save();ctx.beginPath();ctx.rect(l,top,r-l,b-top);ctx.clip();
 matrix.forEach((row,fi)=>row.forEach((v,ti)=>{if(v===null)return;ctx.fillStyle=color(v);ctx.fillRect(x(times[ti]-.03125),y(freq[fi]+1),Math.ceil((r-l)*.0625/(high-low))+.2,Math.ceil((b-top)*2/100)+.2)}));ctx.restore();
 drawArtifactCueMarkers(ctx,markers,x,l,r,top,b,true);
 for(const a of highlights){ctx.fillStyle='#bc4963';ctx.fillRect(x(Math.max(low,a.start)),top,Math.max(1,x(Math.min(high,a.end))-x(Math.max(low,a.start))),3)}
 for(const f of axisTicks(fmin,fmax))text(ctx,String(f),10,y(f)+3,'#778494',10);for(let t=Math.ceil(low);t<=Math.floor(high);t++)text(ctx,String(t),x(t)-3,b+14,'#778494',10);
 for(let i=0;i<100;i++){ctx.fillStyle=color((artifactTFAbsolute?30:12)*(1-2*i/99));ctx.fillRect(r+12,top+(b-top)*i/100,9,(b-top)/100+1)}
 text(ctx,artifactTFAbsolute?'+30':'+12',r+23,top+8,'#778494',9);text(ctx,'0',r+23,(top+b)/2,'#778494',9);text(ctx,artifactTFAbsolute?'−30':'−12',r+23,b,'#778494',9);text(ctx,'dB',r+12,h-2,'#778494',9);text(ctx,'Hz',10,top-7,'#778494',10);text(ctx,'Seconds from cue',l,h-2,'#778494',10);
 $(id).title=artifactTFAbsolute?`${result.absolute_n} usable trials · absolute power, dB re 1 µV²/Hz · no baseline subtraction`:`${result.n} usable trials · relative to pre-action baseline · warm increase / blue decrease / green unchanged · blank unavailable`;
}
function artifactPlotBounds(series,power){
 let low=0,high=0,count=0;
 const add=value=>{if(!Number.isFinite(value))return;const v=power?10*Math.log10(Math.max(value,1e-12)):value;if(!Number.isFinite(v))return;low=Math.min(low,v);high=Math.max(high,v);count++};
 const primary=power?series:series.filter(row=>!row.quiet&&row.values?.some(Number.isFinite));
 for(const row of primary.length?primary:series)for(let i=0;i<(row.values?.length||0);i++){
  const value=row.values[i];add(value);const ci=row.ci?.[i];
  if(power&&ci!=null){add(value+ci);if(value-ci>0)add(value-ci)}
 }
 return {low,high,count};
}
function artifactPlot(id,axis,series,mode,markers,highlights,fixed){
 const element=$(id);if(!element)return;const {ctx,w,h}=canvas(id),l=48,r=w-14,top=54,b=h-30,power=mode==='power';
 const transform=v=>Number.isFinite(v)?power?10*Math.log10(Math.max(v,1e-12)):v:NaN;
 const bounds=artifactPlotBounds(series,power);
 if(!bounds.count){text(ctx,power?'No usable power segments':'No usable timed repetitions',l,80,'#728092',11);return}
 const span=power?[1,100]:[axis[0]??-.5,axis.at(-1)??1.5],x=v=>l+(v-span[0])/(span[1]-span[0])*(r-l);
 let lo=fixed?.[0]??bounds.low,hi=fixed?.[1]??bounds.high;if(hi-lo<1)hi=lo+1;if(!fixed){const pad=(hi-lo)*.08;lo-=pad;hi+=pad}[lo,hi]=chartAxis(element,'artifact-'+mode,lo,hi,{l,t:top,b},()=>artifactPlot(id,axis,series,mode,markers,highlights,fixed));
 const y=v=>b-(v-lo)/(hi-lo)*(b-top);
 for(let i=0;i<=4;i++){const v=lo+(hi-lo)*i/4;line(ctx,[[l,y(v)],[r,y(v)]],'#e1e6ed');text(ctx,v.toFixed(1),2,y(v)+3,'#778494',10)}
 for(const highlight of highlights){const a=Math.max(l,x(highlight.start)),z=Math.min(r,x(highlight.end));ctx.fillStyle=highlight.kind==='ocular'?'#cf91472b':'#c1798126';ctx.fillRect(a,top,z-a,b-top);}
 ctx.save();ctx.beginPath();ctx.rect(l,top,r-l,b-top);ctx.clip();
 series.forEach(s=>{if(!s.values)return;if(s.ci){ctx.beginPath();s.values.forEach((v,i)=>{const px=x(axis[i]),py=y(transform(v+s.ci[i]));i?ctx.lineTo(px,py):ctx.moveTo(px,py)});for(let i=s.values.length-1;i>=0;i--){const v=s.values[i]-s.ci[i];ctx.lineTo(x(axis[i]),power&&v<=0?b:y(transform(v)))}ctx.closePath();ctx.globalAlpha=.14;ctx.fillStyle=s.color;ctx.fill();ctx.globalAlpha=1}line(ctx,s.values.map((v,i)=>[x(axis[i]),y(transform(v))]),s.color,s.width||1.7,s.alpha??1)});ctx.restore();
 series.filter(s=>s.values&&!s.quiet).forEach((s,i)=>text(ctx,s.label,l+(i%2)*(r-l)/2,14+Math.floor(i/2)*14,s.color,10));
 drawArtifactCueMarkers(ctx,markers,x,l,r,top,b);
 for(const v of power?[1,10,20,40,60,80,100]:Array.from({length:Math.floor(span[1])-Math.ceil(span[0])+1},(_,i)=>Math.ceil(span[0])+i))text(ctx,String(v),x(v)-6,b+14,'#778494',10);
 text(ctx,power?'Hz · dB re 1 µV²/Hz':'Seconds from cue · µV',l,h-1,'#778494',10);
 if(!power&&element._voltage)bindVoltageSelection(element,ctx,{l,r,t:top,b},x,axis);
 element.title=element._voltage?'Click or drag to compare a time window.':highlights.length?'Estimated: '+[...new Set(highlights.map(a=>a.label))].join(' · '):'';
}
window.addEventListener('resize',drawArtifactResults);

function artifactUsesWaveform(action){return action==='blink'||action==='eyes'||action==='saccade'||action?.startsWith('look_')||action?.startsWith('head_')||action?.startsWith('tongue_')}
function drawArtifactBranches(){
 const svg=$('artifactBranches'),dirs=$('artifactDirections'),parent=document.querySelector('[data-artifact][aria-pressed="true"]');if(!svg)return;
 if(!parent||dirs.hidden){svg.replaceChildren();return}
 const box=svg.parentElement.getBoundingClientRect(),p=parent.getBoundingClientRect(),children=[...dirs.children];svg.setAttribute('viewBox',`0 0 ${box.width} ${box.height}`);svg.replaceChildren();
 children.forEach((child,i)=>{const c=child.getBoundingClientRect(),offset=(i-(children.length-1)/2)*5,x=p.left-box.left+p.width/2+offset,y=p.bottom-box.top,endX=c.left-box.left+c.width/2,endY=c.top-box.top,mid=y+13+i*5,path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',`M ${x} ${y} V ${mid} H ${endX} V ${endY}`);svg.append(path)});
}
let artifactLiveData=null,artifactLiveLast=0,artifactLiveBusy=false,artifactLiveKey='',artifactLiveFinished='';
async function refreshArtifactLiveResults(){
 const capture=state?.developer?.capture||state?.developer?.last;
 if(!capture||!artifactSeenCapture||capture.id!==artifactSeenCapture||artifactLiveBusy||performance.now()-artifactLiveLast<2000||!state?.developer?.recording&&artifactLiveFinished===capture.id)return;
 artifactLiveLast=performance.now();artifactLiveBusy=true;
 try{const data=await api('developer/live',{id:capture.id,notch:$('spectrumNotch')?.checked!==false,selection:$('artifactLiveCondition')?.value});if(data&&artifactSeenCapture===data.id){artifactLiveData=data;drawArtifactLiveResults();if(!state?.developer?.recording)artifactLiveFinished=capture.id}}catch(e){if($('artifactLiveResults'))$('artifactLiveResults').title='Results unavailable: '+e.message}finally{artifactLiveBusy=false}
}
function drawArtifactLiveResults(){
 if(!$('artifactLiveResults')||journeyStep!=='run'||document.body.dataset.area!=='trainer')return;
 const data=artifactLiveData,menu=$('artifactLiveCondition'),conditions=data?.conditions||[],key=(data?.id||'')+conditions.join('/');
 if(key!==artifactLiveKey){artifactLiveKey=key;menu.replaceChildren(new Option('Latest completed movement','follow'),...conditions.map(a=>new Option(artifactLabel(a),a)))}menu.hidden=!conditions.length;
 const c=state?.developer?.capture,nowCue=artifactCueAt(c,now()),active=nowCue?.action;
 const d=data,mode=d?.mode||(artifactUsesWaveform(artifactSelection)?'waveform':'power');
 const palette=['#638ca2','#b68148','#8b6ea8','#579986','#ad667c'];
 for(const ch of ['AF7','AF8','TP9','TP10']){
  const plot=$('artifactLive-'+ch);plot.dataset.logicalHeight=String(window.innerWidth>900?Math.max(100,Math.min(235,(window.innerHeight-$('artifactRun').getBoundingClientRect().top-$('artifactSelection').offsetHeight-90-210)/2)):210);
  const index=d?.channels?.indexOf(ch),series=d?artifactSummarySeries(d,index,mode):[];
  artifactPlot('artifactLive-'+ch,mode==='waveform'?d?.times||[]:d?.frequencies||[],series,mode,mode==='waveform'?[{time:0,label:'Action cue',observed:true}]:[],[],null);
 }
 document.querySelectorAll('[data-direction]').forEach(el=>el.classList.toggle('current-direction',el.dataset.direction===active));
}
window.addEventListener('resize',()=>{drawArtifactBranches();drawArtifactLiveResults()});

// The timeline and large cue share the recorded schedule and the same clock.
function artifactTimelineIntervals(c){
 const rows=[{onset:c.quiet_started||c.started,label:'Rest',active:false},{onset:c.action_onset-2,label:'Ready',active:false},{onset:c.action_onset-1,label:'Set',active:false},...c.cues],out=[];
 for(let i=0;i<rows.length;i++){const row=rows[i],end=rows[i+1]?.onset??c.ends,previous=out.at(-1);if(previous&&previous.label===row.label&&previous.active===row.active)previous.end=end;else out.push({...row,end})}return out;
}
function drawArtifactTimeline(c,t){
 const el=$('artifactTimeline');if(!el)return;el.hidden=false;const preview=!c;if(preview){c=artifactPreviewTimeline(artifactSelection);t=0;}
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const {ctx,w,h}=canvas('artifactTimeline'),nowX=w*.32,scale=Math.max(65,Math.min(125,w/9)),clock=preview?0:reduced?Math.floor(t*2)/2:artifactTimelineClock(c,t),x=v=>nowX+(v-clock)*scale,y=51;
 line(ctx,[[0,y],[w,y]],'#52697e',2);
 for(const row of artifactTimelineIntervals(c)){
  let a=x(row.onset),b=x(row.end);if(b<0||a>w)continue;
  const active=!preview&&t>=row.onset&&t<row.end,color=row.active?'#d8b7f0':'#a8bacb';
  if(row.impulse){ctx.fillStyle='#f4d581';ctx.beginPath();ctx.moveTo(a,y-7);ctx.lineTo(a+5,y);ctx.lineTo(a,y+7);ctx.lineTo(a-5,y);ctx.closePath();ctx.fill();ctx.textAlign='center';text(ctx,'Blink',a,28,color,12);ctx.textAlign='left';continue}
  if(active){ctx.fillStyle=row.active?'#9d69c32a':'#9caabb15';ctx.fillRect(Math.max(0,a),17,Math.min(w,b)-Math.max(0,a),59)}
  line(ctx,[[a,y],[b,y]],color,active?3:1.5);ctx.fillStyle=color;ctx.beginPath();ctx.arc(a,y,4,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.arc(b,y,4,0,Math.PI*2);ctx.fill();
  ctx.save();ctx.beginPath();ctx.rect(Math.max(0,a+5),0,Math.max(0,Math.min(w,b-5)-Math.max(0,a+5)),h);ctx.clip();ctx.textAlign='center';text(ctx,row.label,(a+b)/2,35,active?'#fff':color,12);ctx.restore();const arrow=artifactDirectionArrow(row.action);if(arrow&&row.active){ctx.textAlign='center';text(ctx,arrow,(a+b)/2,15,color,18);ctx.textAlign='left'}
 }
 line(ctx,[[nowX,43],[nowX,h-13]],'#f4d581',2);ctx.textAlign='center';text(ctx,preview?'START':'NOW',nowX,h-1,'#f4d581',10);ctx.textAlign='left';
}

function artifactCueAt(c,t){
 if(!c||t<c.action_onset||t>=c.ends)return null;
 // Cue indices need not equal elapsed seconds: blink pulses and speech use distinct durations.
 for(let i=c.cues.length-1;i>=0;i--)if(c.cues[i].onset<=t)return c.cues[i];return null;
}
function artifactDirectionArrow(action){return {left:'←',right:'→',up:'↑',down:'↓'}[action?.split('_').at(-1)]||''}
function artifactSpeak(word){
 if(typeof speechSynthesis==='undefined'||typeof SpeechSynthesisUtterance==='undefined')return false;
 speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(word);utterance.lang='en-US';utterance.rate=.9;
 // Prefer an installed voice: the app does not send utterances or recordings to a remote service.
 const voice=speechSynthesis.getVoices().find(v=>v.localService&&v.lang.startsWith('en'));if(!voice)return false;
 utterance.voice=voice;utterance.onerror=()=>toast('Speech prompt unavailable. Read the word, then repeat it at the cue.');speechSynthesis.speak(utterance);return true;
}
function artifactSummarySeries(data,index,mode){
 const color=colors[index]||'#745a91',series=[],nLabel=n=>artifactShowN?' · n='+n:'';
 if(mode==='waveform'){
  if(data.has_return&&data.timeline_waveform){const wave=data.timeline_waveform[index];if(!wave?.mean)return series;if(artifactShowTrials)for(const trial of wave.trials||[])series.push({values:trial.values,color,alpha:Math.min(.09,1.2/(wave.trials?.length||1)),width:.7,quiet:true});series.push({values:wave.mean,ci:artifactShowCI?wave.ci95:null,color,width:2.3,label:'Movement sequence'+nLabel(wave.n)});return series}
  for(const [key,label,shade]of [['waveform','Action',color],['return_waveform','Return','#b55a73'],['quiet_waveform','Quiet rest (no cue)','#7d8896']]){
   const wave=data?.[key]?.[index];if(!wave?.mean)continue;
   if(artifactShowTrials)for(const trial of wave.trials||[])series.push({values:trial.values,color:shade,alpha:Math.min(.09,1.2/(wave.trials?.length||1)),width:.7,quiet:true});
   series.push({values:wave.mean,ci:artifactShowCI?wave.ci95:null,color:shade,width:2.3,label:label+nLabel(wave.n)});
  }
 }else{
  const s=data?.spectra?.[index];if(s?.rest?.psd)series.push({values:s.rest.psd,color:'#8795a4',width:1.2,label:'Initial rest'});
  if(artifactShowTrials)for(const values of s?.action?.trials||[])series.push({values,color,alpha:Math.min(.09,1.2/(s.action.trials?.length||1)),width:.7,quiet:true});
  if(s?.action?.psd)series.push({values:s.action.psd,ci:artifactShowCI?s.action.ci95:null,color,width:2.3,label:'Action'+nLabel(s.action.trial_n)});
 }return series;
}
function artifactDisplayControls(options){
 const filters=personalElement('section',undefined,'artifact-filter-options');filters.append(personalElement('h4','Filters'));
 const fields={};for(const [key,label]of [['highpass','High pass'],['lowpass','Low pass']]){const wrap=personalElement('label',label),input=document.createElement('input');input.type='number';input.min=0;input.max=119;input.step=.1;input.value=artifactFilters[key]||'';input.placeholder='Off';input.setAttribute('aria-label',label+' Hz');fields[key]=input;wrap.append(input,document.createTextNode('Hz'));filters.append(wrap)}
 const notch=personalElement('label'),box=document.createElement('input');box.type='checkbox';box.checked=artifactFilters.notch;notch.append(box,document.createTextNode('60 Hz notch'));filters.append(notch);
 const apply=personalButton('Apply filters',()=>{const next={highpass:Number(fields.highpass.value||0),lowpass:Number(fields.lowpass.value||0),notch:box.checked};if(next.highpass>0&&next.highpass<.1||next.highpass<0||next.lowpass<0||next.highpass>=120||next.lowpass>=120||next.highpass&&next.lowpass&&next.highpass>=next.lowpass){toast('Use high pass ≥ 0.1 Hz, frequencies below 120 Hz, and high pass below low pass.');return}artifactFilters=next;void reloadArtifactResults()});filters.append(apply);
 const stats=personalElement('section',undefined,'artifact-stat-options');stats.append(personalElement('h4','Statistical display'));
 for(const [label,value,set]of [['Individual trials',artifactShowTrials,v=>artifactShowTrials=v],['95% interval',artifactShowCI,v=>artifactShowCI=v],['Trial count',artifactShowN,v=>artifactShowN=v]]){const row=personalElement('label'),input=document.createElement('input');input.type='checkbox';input.dataset.artifactStat=label;input.checked=value;input.onchange=()=>{set(input.checked);drawArtifactResults()};row.append(input,document.createTextNode(label));stats.append(row)}
 const tf=personalElement('section');tf.append(personalElement('h4','Time–frequency power'),artifactModeButtons([['relative','Baseline-relative dB'],['absolute','Absolute power dB']],artifactTFAbsolute?'absolute':'relative',value=>{artifactTFAbsolute=value==='absolute';drawArtifactResults()}));options.append(filters,stats,tf);
}

// Every child has its own square path; endpoints and elbows are spread apart.
function artifactBranchPath(parent,child,index,count){
 const spacing=Math.min(8,(parent.width-12)/Math.max(1,count-1)),x=parent.x+parent.width/2+(index-(count-1)/2)*spacing;
 const rank=count===2?index:index<=(count-1)/2?index:count-1-index+.5,maxRank=Math.max(1,(count-1)/2);
 const mid=parent.bottom+5+rank*Math.min(6,Math.max(0,child.top-parent.bottom-9)/maxRank);
 return `M ${x} ${parent.bottom} V ${mid} H ${child.x+child.width/2} V ${child.top}`;
}
function drawArtifactResultBranches(){
 for(const tree of document.querySelectorAll('#savedArtifactSession .artifact-movement-tree')){
  const svg=tree.querySelector('svg'),parent=tree.querySelector('.artifact-movement-parent'),children=[...tree.querySelectorAll('button')],box=tree.getBoundingClientRect(),p=parent.getBoundingClientRect();
  svg.setAttribute('viewBox',`0 0 ${box.width} ${box.height}`);svg.replaceChildren();
  children.forEach((child,i)=>{const c=child.getBoundingClientRect(),path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',artifactBranchPath({x:p.left-box.left,width:p.width,bottom:p.bottom-box.top},{x:c.left-box.left,width:c.width,top:c.top-box.top},i,children.length));svg.append(path)});
 }
}
function artifactERSPColor(value){
 // Fixed blue–cyan–green–yellow–red scale: 0 dB stays green across views.
 const stops=[[42,60,160],[25,170,210],[64,180,105],[247,210,66],[191,42,48]],t=Math.max(0,Math.min(4,(value+12)/6)),i=Math.min(3,Math.floor(t)),f=t-i;
 return `rgb(${stops[i].map((v,k)=>Math.round(v+(stops[i+1][k]-v)*f)).join(',')})`;
}

function artifactReadingCopy(action){return 'A timeline will appear above. '+artifactInstructions(action)}
function artifactReadingSeconds(action){return Math.max(8,Math.min(30,Math.ceil(artifactReadingCopy(action).split(/\s+/).length/3+2)))}
function artifactTFLabel(alignment){return artifactCueNames(artifactResultData)[alignment]+' · '+(artifactTFAbsolute?'absolute power':'pre-cue baseline')}
function artifactAlignmentControls(column){
 const wrap=personalElement('div',undefined,'artifact-ersp-branch');wrap.dataset.column=column;wrap.hidden=true;
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('aria-hidden','true');wrap.append(svg);
 for(const [value,label]of [['action','Action cue'],['return','Return / relax cue']]){const b=personalButton(label,()=>{if(column==='summary')artifactERSPAlignment=value;else artifactTrialAlignment=value;drawArtifactResults()});b.dataset.alignment=value;wrap.append(b)}return wrap;
}
function drawArtifactAlignmentBranches(wrap){
 const parent=wrap.parentElement.querySelector('[data-artifact-mode="ersp"]'),svg=wrap.querySelector('svg');if(!parent)return;
 const root=wrap.parentElement.getBoundingClientRect(),p=parent.getBoundingClientRect();svg.setAttribute('viewBox',`0 0 ${root.width} ${root.height}`);svg.replaceChildren();
 [...wrap.querySelectorAll('button')].forEach((child,i)=>{const c=child.getBoundingClientRect(),path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',artifactBranchPath({x:p.left-root.left,width:p.width,bottom:p.bottom-root.top},{x:c.left-root.left,width:c.width,top:c.top-root.top},i,2));svg.append(path)});
}

// Reserve one timeline and instruction layout; selection changes opacity, never geometry.
function artifactIntroductionProgress(elapsed,reduced=false){
 const fade=start=>Math.max(0,Math.min(1,(elapsed-start)/1000));
 return {hint:reduced?1:fade(500),timeline:reduced?1:.12+.88*fade(1500),instructions:reduced?1:fade(3500),ready:reduced||elapsed>=4500};
}
function artifactIntroductionState(){
 return artifactSelection&&artifactIntroStarted!==null?artifactIntroductionProgress(performance.now()-artifactIntroStarted,matchMedia('(prefers-reduced-motion: reduce)').matches):{hint:0,timeline:.12,instructions:0,ready:false};
}
function updateArtifactIntroduction(){
 const hint=$('artifactTimelineHint'),instruction=$('developerInstruction'),timeline=$('artifactTimeline');if(!hint||!instruction||!timeline)return;
 const running=!!state?.developer?.recording||developerBusy,p=artifactIntroductionState();
 hint.style.opacity=running?'0':String(p.hint);instruction.style.opacity=running?'0':String(p.instructions);
 hint.setAttribute('aria-hidden',String(running||p.hint===0));instruction.setAttribute('aria-hidden',String(running||p.instructions===0));
 timeline.style.opacity=running?'1':String(p.timeline);
 if(!running&&artifactSelection)$('developerStart').disabled=!p.ready||!!state?.stale||active||personalBusy||!!state?.typing?.running||state?.source!=='live';
}
function artifactPreviewTimeline(action){
 const label=action==='blink'?'Blink':action==='eyes'?'Look left':action==='head_rotation'?'Turn left':action==='tongue_movement'?'Tongue left':action==='jaw_clench'?'Clench':action==='smile'?'Smile · teeth':action==='talking'?'Repeat':'Action';
 return {started:0,action_onset:4,ends:9,cues:[{onset:4,label,action,active:true,impulse:action==='blink'},{onset:action==='blink'?4.15:6,label:['eyes','head_rotation'].includes(action)?'Center':action==='blink'?'Rest':'Relax',active:false},{onset:8,label:'Ready',active:false}]};
}
function artifactTimelineClock(c,t){
 // Ease only the first second of quiet rest. The visual clock begins 0.5 s
 // into that rest, accelerates from 0 to 1x, and rejoins the true clock at 1 s.
 // All Ready/Set/action markers and all recorded timestamps use the true clock.
 const elapsed=t-c.started;
 return elapsed>=0&&elapsed<1&&c.action_onset-c.started>=4?c.started+.5+.5*elapsed*elapsed:t;
}

function artifactSessionDetails(record,original,data,title){
 const details=personalElement('details',undefined,'artifact-session-details'),summary=personalElement('summary',title||artifactLabel(original.action));summary.title='Session details';summary.append(personalElement('small','session details','session-details-hint'));details.append(summary);
 const body=personalElement('div',undefined,'artifact-session-metadata');body.append(personalElement('p',new Date(data.started*1000).toLocaleString()));
 if(record.completion){for(const [key,label,basis]of [['eeg_percent','EEG recording','eeg_basis'],['survey_percent','Survey / test','survey_basis']]){const value=record.completion[key],line=personalElement('p',label+': '+(Number.isFinite(value)?Math.round(value)+'% complete':'not recorded'));line.title=record.completion[basis]||'';body.append(line)}}
 else {const completion=typeof sessionCompletion==='function'?sessionCompletion(record):null;if(completion!==null)body.append(personalElement('p',completion+'% completed'));}
 const duration=Number(record.ended)-Number(record.started||data.started);if(Number.isFinite(duration)&&duration>0)body.append(personalElement('p',(duration/60).toFixed(1)+' minutes recorded'));
 const participant=data.participant||{};if(participant.subject_id)body.append(personalElement('p','Participant: '+participant.subject_id));if(participant.experiment_session_id)body.append(personalElement('p','Linked experiment: '+participant.experiment_session_id));
 if(record.source)body.append(personalElement('p','Source: '+record.source));details.append(body);return details;
}
function artifactCueNames(data,example){
 let action=data?.action||'unknown',raw=example?.markers?.find(m=>Math.abs(m.time)<.01&&m.label.startsWith('Go · '))?.label.slice(5);
 if(raw){const direction=raw.match(/(?:Turn|Look|Tongue) (left|right|up|down)/i);if(direction)action=(/^Turn/i.test(raw)?'head_':/^Look/i.test(raw)?'look_':'tongue_')+direction[1].toLowerCase();}
 const direction=action.match(/^(head|look|tongue)_(left|right|up|down)$/);
 if(direction)return {action:(direction[1]==='tongue'?'Rest':'Center')+' → '+direction[2],return:direction[2][0].toUpperCase()+direction[2].slice(1)+' → '+(direction[1]==='tongue'?'rest':'center')};
 return {action:raw||artifactLabel(action),return:action==='head_rotation'||action==='eyes'?'Return to center':action==='jaw_clench'?'Release jaw':action?.startsWith('smile')?'Relax smile':action==='talking'||action?.startsWith('speech_')?'Rest':action?.startsWith('tongue')?'Tongue → rest':'Relax'};
}
function artifactTrialMarkers(data,e){
 const names=artifactCueNames(data,e);
 return e.markers.filter(m=>!(names.return==='Rest'&&Math.abs(m.time)>.01&&!e.return_observed)).filter(m=>Math.abs(m.time)<.01||e.return_offset!=null&&Math.abs(m.time-e.return_offset)<.01).map(m=>({...m,label:Math.abs(m.time)<.01?names.action:e.return_offset!=null&&Math.abs(m.time-e.return_offset)<.01?names.return:m.label.replace('Go · ','').replace('Return · ','')}));
}
function artifactSummaryMarkers(data,alignment){
 const names=artifactCueNames(data),returning=alignment==='return',rows=[{time:0,label:names[alignment],observed:true}];
 if(!data.has_return)return rows;
 const offsets=data.examples.filter(e=>(names.return!=='Rest'||e.return_observed)&&e.cue_verified!==false&&e.return_verified!==false&&Number.isFinite(e.return_offset)).map(e=>e.return_offset).sort((a,b)=>a-b);
 if(!offsets.length)return rows;const middle=Math.floor(offsets.length/2),offset=offsets.length%2?offsets[middle]:(offsets[middle-1]+offsets[middle])/2,spread=offsets.at(-1)-offsets[0];
 rows.push({time:returning?-offset:offset,label:names[returning?'action':'return']+(spread>.05?' · median cue':''),observed:spread<=.05});return rows;
}

// Float32 is a display transport only; statistics and saved EEG retain full precision.
function decodeArtifactArrays(value){
 if(value&&value.$f32){const bytes=Uint8Array.from(atob(value.$f32),c=>c.charCodeAt(0)),view=new DataView(bytes.buffer);return Array.from({length:bytes.length/4},(_,i)=>{const n=view.getFloat32(i*4,true);return Number.isFinite(n)?n:null})}
 if(Array.isArray(value))return value.map(decodeArtifactArrays);
 if(value&&typeof value==='object')for(const key of Object.keys(value))value[key]=decodeArtifactArrays(value[key]);return value;
}
function mergeArtifactResult(target,patch){
 for(const [key,value]of Object.entries(patch)){
  if(key==='examples'){target.examples??=[];for(let i=0;i<value.length;i++)target.examples[i]={...target.examples[i],...value[i]};}
  else if(key==='by_condition'){target.by_condition??={};for(const [name,row]of Object.entries(value))mergeArtifactResult(target.by_condition[name]??=( {} ),row);}
  else target[key]=value;
 }return target;
}
let artifactTrialLoading='',artifactWheelTotal=0,artifactWheelLast=0,artifactWheelLock=0;
function artifactTrialWheel(event){
 if(journeyStep!=='summary'||!artifactSingleTrials||event.ctrlKey||Math.abs(event.deltaX)<=Math.abs(event.deltaY))return;
 event.preventDefault();event.stopPropagation();const now=performance.now();
 if(now<artifactWheelLock)return;if(now-artifactWheelLast>180)artifactWheelTotal=0;artifactWheelLast=now;artifactWheelTotal+=event.deltaX*(event.deltaMode===1?16:1);
 if(Math.abs(artifactWheelTotal)<35)return;const next=Math.max(0,Math.min((artifactResultData?.examples?.length||1)-1,artifactTrialIndex+Math.sign(artifactWheelTotal)));
 artifactWheelTotal=0;artifactWheelLock=now+350;if(next!==artifactTrialIndex){artifactTrialIndex=next;drawArtifactResults()}
}
async function ensureArtifactTrial(){
 const request=artifactResultsRequest,trial=artifactTrialIndex,key=request+'/'+trial;
 if(artifactTrialLoading===key)return;artifactTrialLoading=key;artifactBusy('Loading trial…');
 try{const next=await artifactAnalyze(request,{id:artifactSavedRecord.id,grouping:artifactGrouping,filters:{...artifactFilters},selection:artifactResultCondition||'all',trial_index:trial,stage:'trial'});
  if(!next||!artifactRequestCurrent(request))return;mergeArtifactResult(artifactOriginalData,next);artifactResultData=artifactOriginalData.by_condition?.[artifactResultCondition]||artifactOriginalData;artifactBusy('');drawArtifactResults();
 }catch(e){if(artifactRequestCurrent(request))artifactBusy('Could not load trial. '+e.message)}finally{if(artifactTrialLoading===key)artifactTrialLoading=''}
}
function drawArtifactCueMarkers(ctx,markers,x,l,r,top,b,heatmap=false){
 const shown=markers.filter(m=>x(m.time)>=l&&x(m.time)<=r),width=(r-l)/Math.max(1,shown.length),palette=['#7546a3','#ba552a','#2d817c'];
 shown.forEach((m,i)=>{const at=x(m.time),color=palette[i%palette.length];ctx.setLineDash(m.observed?[]:[4,3]);if(heatmap)line(ctx,[[at,top],[at,b]],'#ffffffcc',3);line(ctx,[[at,top],[at,b]],color,1.2);ctx.setLineDash([]);
  let label=m.label;ctx.font='10px sans-serif';while(label.length>1&&ctx.measureText(label).width>width-15)label=label.slice(0,-2)+'…';
  const left=l+i*width;ctx.fillStyle=color;ctx.fillRect(left,top-16,6,6);text(ctx,label,left+10,top-9,color,10);
 });
}

// Training is off the acquisition thread. No evaluation response activates a model.
let artifactPersonalizationBusy=false;
async function artifactPersonalizationDialog(identifier){
 if(artifactPersonalizationBusy)return;artifactPersonalizationBusy=true;
 const dialog=document.createElement('dialog');dialog.className='feedback-dialog artifact-personalization-dialog';
 dialog.setAttribute('aria-label','Personalized artifact detection');
 const content=personalElement('div');content.append(personalElement('h2','Personalized artifact detection'),artifactLoading('Comparing detectors on held-out trials…'));
 const controls=personalElement('div',undefined,'feedback-dialog-actions'),close=personalButton('Not now',()=>dialog.close());controls.append(close);dialog.append(content,controls);
 dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();
 try{
  const result=await api('developer/personalize',{id:identifier});if(!dialog.open)return;
  content.replaceChildren(personalElement('h2','Personalized artifact detection'));
  const available=Object.values(result.comparisons).filter(v=>v.available);
  const improved=available.length&&available.every(v=>v.personalized.sensitivity>=v.default.sensitivity&&v.personalized.specificity>=v.default.specificity&&v.improved);
  content.append(personalElement('p',available.length?`We've trained a local algorithm to ${improved?'better detect':'detect'} ${available.map(v=>v.label.toLowerCase()).join(', ')}.`:'There are not enough usable repetitions to compare detectors yet.'));
  const percent=v=>v===null?'Unavailable':Math.round(v*100)+'%';
  for(const row of Object.values(result.comparisons)){
   content.append(personalElement('h3',row.label));
   if(!row.available){content.append(personalElement('p',row.reason));continue}
   const table=document.createElement('table');const header=document.createElement('tr');for(const title of ['','Default','Personalized'])header.append(personalElement('th',title));table.append(header);
   for(const [key,label]of [['sensitivity','Sensitivity'],['specificity','Specificity'],['accuracy','Accuracy']]){const tr=document.createElement('tr');tr.append(personalElement('th',label),...[row.default,row.personalized].map(m=>{const n=key==='sensitivity'?m.tp:key==='specificity'?m.tn:m.tp+m.tn,total=key==='sensitivity'?m.tp+m.fn:key==='specificity'?m.tn+m.fp:m.tp+m.fn+m.tn+m.fp;return personalElement('td',percent(m[key])+(total?' ('+n+'/'+total+')':''))}));table.append(tr)}
   content.append(table,personalElement('p',`${row.personalized.tp+row.personalized.fn} target trials · ${row.personalized.tn+row.personalized.fp} other/quiet trials · held-out ${row.split==='session'?'sessions':'repetitions'}.`));
  }
  if(result.comparisons.horizontal||result.comparisons.vertical){
   content.append(personalElement('p','Lateral means left or right. Vertical means up or down. The comparison scores the movement axis, including early responses to the timeline. The other axis and steady periods count as controls.'));
  }
  content.append(personalElement('p','Cue-based estimates: instructed movements and quiet periods have not been independently verified. Sensitivity counts detected target trials; specificity counts correctly rejected other/quiet trials.'));
  content.append(personalElement('p',result.subject_id?`${result.sessions} local session(s) for participant ${result.subject_id}. Future sessions with this same participant ID can contribute.`:'This unnamed session is evaluated on its own. Use the same participant ID to combine future sessions without mixing people.'));
  if(result.excluded)content.append(personalElement('p',`${result.excluded} repetitions excluded for missing/late cues, incomplete data, contact quality, or no suitable quiet interval.`));
  const status=await api('developer/annotation-model',{action:'status'});if(!dialog.open)return;
  content.append(personalElement('p',status.active?'Personalized annotations are currently enabled on this computer.':'Default annotations are currently enabled.'));
  if(result.candidate){content.append(personalElement('p','Use this personalized detector for future recordings on this computer? It is intended for this participant; it will not change saved recordings or the downloadable app.'));const apply=personalButton('Use personalized annotations',async()=>{apply.disabled=true;try{await api('developer/annotation-model',{action:'activate',candidate:result.candidate});toast('Personalized annotations enabled on this computer');dialog.close()}catch(e){toast(e.message);apply.disabled=false}});controls.prepend(apply)}
  const restore=personalButton('Restore defaults',async()=>{try{await api('developer/annotation-model',{action:'restore'});toast('Default annotations restored');dialog.close()}catch(e){toast(e.message)}});controls.prepend(restore);
 }catch(e){if(dialog.open)content.replaceChildren(personalElement('h2','Detector comparison unavailable'),personalElement('p',e.message),personalElement('p','The current detector has not changed. You can retry from the saved session.'))}
 finally{artifactPersonalizationBusy=false}
}
