let personalNavigationStop=null;
/* Consumer workspaces reuse the one headset component. All personal APIs are local. */
let personalCatalog=null,personalBusy=false,personalKind=null,personalTimer=null,personalLast=null;
const personalInstructions={Baseline:'Rest comfortably, eyes open. Keep your jaw and head relaxed.',Breathing:'Breathe comfortably with the circle. Keep your eyes open; do not force your breathing.', 'Quiet attention':'Keep your eyes open. Rest your attention on one spot and gently return when it wanders.',Gratitude:'Eyes open: silently recall something you appreciate. Keep your posture unchanged.',Meditation:'Keep your eyes open. Notice your breath and gently return your attention when it wanders.','Eyes-open rest':'Rest with your eyes open. Keep your head still and jaw relaxed.'};
function personalElement(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e}
function personalButton(text,fn){const b=personalElement('button',text);b.type='button';b.onclick=async()=>{try{await fn()}catch(e){toast(e.message)}};return b}

function createActivityRow({id,title,meta,description,advanced,onProceed,disabled=false}){
 const row=personalElement('article',undefined,'activity-row');if(['custom','custom_erp','biofeedback'].includes(id))row.classList.add('custom-activity');
 const header=personalElement('div',undefined,'activity-row-header'),heading=personalElement('div',undefined,'activity-row-heading');
 heading.append(personalElement('h3',title),personalElement('p',meta,'activity-row-meta'));
 const actions=personalElement('div',undefined,'activity-row-actions'),panel=personalElement('div',undefined,'activity-row-info');panel.id='activity-info-'+id;panel.hidden=true;
 const info=personalButton('More info',()=>{panel.hidden=!panel.hidden;info.textContent=panel.hidden?'More info':'Less info';info.setAttribute('aria-expanded',String(!panel.hidden))});info.setAttribute('aria-expanded','false');info.setAttribute('aria-controls',panel.id);
 const proceed=personalButton('Proceed to activity setup',onProceed);proceed.className='activity-proceed';proceed.disabled=disabled;
 actions.append(info,proceed);header.append(heading,actions);panel.append(personalElement('p',[description,advanced].filter(Boolean).join(' ')));
 row.append(header,panel);return row;
}
const activityExplanations={
 'Matrix reasoning':['Solve 15 visual pattern puzzles while EEG records. Three practice puzzles come first; each test puzzle has a 30-second limit.','Your percentile uses 12 MaRs-IB reference items; three original pilot items are interspersed randomly and saved separately for future calibration. This is a modeled research-reference percentile, not population IQ. EEG scores are synthetic demonstrations. The mixed test retains the MaRs-IB noncommercial restriction; the separate Bandstand pilot bank is MIT.'],
 'Big Five':['Answer personality statements while EEG records. View questionnaire scores alongside a separate EEG-based demonstration.','The EEG display matches invented profiles and has no demonstrated personality accuracy. Survey answers score the questionnaire; they are not evidence that EEG can predict personality. Paired recordings can support future validation.'],
 'Enneagram':['Respond to statements about your motivations while EEG records. Compare questionnaire results with a separate EEG-based demonstration.','EEG estimates use synthetic profiles, not a validated Enneagram predictor. Questionnaire scores describe your responses and should not be treated as a diagnosis or definitive type.'],
 'Find Your Reset':['Try breathing, quiet attention and gratitude, with rest periods. Compare which activity changes your recorded EEG most.','A larger spectral change does not establish a better or healthier state. Eye movements, muscle activity and contact can affect power; noisy channels are screened.'],
 'Meditation practice':['Practice with a glowing circle and sound that respond to your EEG after a resting baseline.','Feedback tracks your selected frequency band and available electrodes. Changes in power are not a direct measure of meditation quality; movement and eye activity can influence the signal.'],
 'Biofeedback':['Choose a frequency band and electrodes, then train with visual and auditory feedback.','A baseline establishes the target comparison. Feedback uses usable selected channels; artifacts and missing data can interrupt it. This exercise does not establish lasting training benefits.'],
 'P300 speller':['Attend to a letter while rows and columns flash. Eight calibration letters (about three minutes) train a local EEG classifier; then try spelling. This is an experimental Muse adaptation, with no established spelling accuracy. Stop if flashing is uncomfortable.',''],
 'Writing decoder':['Write here or use the desktop app to record typing across apps. Watch tentative EEG-based phrase retrieval while your personal dataset grows.','Writing, EEG and embeddings stay local. Live suggestions are exploratory, not validated mind reading. Leaving Run stops and saves the recording; decoder settings are available in Setup.']
};
function personalLeave(){if(personalBusy||active||state?.typing?.running||state?.developer?.recording||developerPhase){toast('Stop and save the current recording before switching activities.');return false}return true}
const activityResume={};
function activitySetupStep(id,selected,back){
 const participant=$('participantSetup');if(participant)$(id)?.append(participant);
 if(typeof journeySetStep==='function')journeySetStep(selected?'setup':'choose');
 const panel=$(id);if(!panel)return;
 let nav=panel.querySelector('.activity-step-nav');
 if(!nav){nav=personalElement('div',undefined,'activity-step-nav');panel.querySelector('summary').after(nav)}
 nav.replaceChildren();nav.setAttribute('role','tablist');nav.setAttribute('aria-label','Activity setup');
 const area=document.body.dataset.area||'insights';
 for(const [label,on,fn] of [['Select an activity',!selected,()=>{if(personalLeave())(back||(()=>personalHome(area)))()}],['Settings & start',selected,()=>{if(personalLeave())activityResume[area]?.()}]]){
  const button=personalButton(label,fn);button.setAttribute('role','tab');button.setAttribute('aria-selected',String(on));button.disabled=!on&&label==='Settings & start'&&!activityResume[area];nav.append(button);
 }
 if(typeof addActivityPreview==='function')addActivityPreview(nav);
}
function preparePersonalActivity(title,description,start){
 chosenActivityTitle=title;
 if(!personalLeave())return;
 activityResume[document.body.dataset.area]=()=>preparePersonalActivity(title,description,start);activitySetupStep('personalSetup',true,()=>personalHome(document.body.dataset.area));
 const heading=title==='Enneagram'?'Enneagram Personality type predictor':title==='Big Five'?'Big Five Personality dimensions':title;
 const body=$('personalSetupBody');body.replaceChildren();const wrapper=personalElement('section',undefined,'personal-setup-sequence');wrapper.append(personalElement('h2',heading));
 const steps=personalElement('ol',undefined,'setup-sequence');
 const participantStep=personalElement('li');participantStep.id='participantSequenceSlot';
 const taskInstructions=title==='Matrix reasoning'?'Choose the pattern that completes the missing cell. Complete three practice puzzles, then 15 puzzles with 30 seconds each. Three are original experimental items that do not affect your percentile. If unsure, make your best guess. Keep your head still while EEG records.':title==='P300 speller'?'Look at the cued letter and silently count each flash containing it. Keep your eyes on that letter and remain still. After eight calibration letters, choose any letter, then select it with EEG. Blink between letters. Calibration takes about three minutes; each selection takes about 20 seconds. Stop if flashing is uncomfortable.':title==='Big Five'||title==='Enneagram'?'Read each statement and choose how accurately it describes you in everyday life. Answer honestly; there are no right or wrong answers. Keep your head still and jaw relaxed while EEG records.':title==='Meditation practice'?'Keep your eyes open and breathe comfortably. Relax your jaw and remain still. After the baseline, use the alpha-power feedback to practice gently increasing the target rhythm.':title==='Find Your Reset'?'Follow each cue for breathing, quiet attention and gratitude. Keep your eyes open and remain still during each activity and rest period.':description;
 const instructionStep=personalElement('li'),instructions=personalElement('p',taskInstructions);instructions.hidden=true;const instructionButton=personalButton('Click for instructions',()=>{instructions.hidden=!instructions.hidden;instructionButton.setAttribute('aria-expanded',String(!instructions.hidden))});instructionButton.setAttribute('aria-expanded','false');instructionStep.append(instructionButton,instructions);
 const training=['Biofeedback','Meditation practice'].includes(title);if(training)instructions.textContent='Choose a frequency band and one or more electrodes, then keep your eyes open and relax your jaw for a 30-second baseline and two minutes of training. The ripples and rain sound become stronger as clean band power moves toward your chosen target, relative to that baseline. A gong marks a sustained movement away from the target; a brief buzz indicates sustained loss of usable signal across all selected electrodes. Remaining usable electrodes continue contributing. These cues reflect EEG power, not a proven measure of distraction or meditation quality. Use your device volume controls for a comfortable sound level.';let feedbackConfig=null;
 const startStep=personalElement('li'),startButton=personalButton('Start activity',()=>training?startPersonal(title==='Biofeedback'?'biofeedback':'meditation',feedbackConfig):start());startButton.className='primary';startButton.disabled=training;if(training){startButton.textContent='🔒 Start activity';startButton.title='Save customized feedback before starting'}startStep.append(startButton);steps.append(participantStep,instructionStep);
 if(training){const customizeStep=personalElement('li'),status=personalElement('p','','feedback-choice-status'),customize=personalButton('Customize feedback',()=>configureFeedback(title==='Biofeedback'?'biofeedback':'meditation',config=>{feedbackConfig=config;startButton.disabled=false;startButton.textContent='Start activity';startButton.title='';customize.classList.remove('feedback-required');customize.textContent='Customize feedback';status.textContent=`${config.range?config.range.map(v=>Number(v).toFixed(2)).join('–')+' Hz':['Theta','Alpha','Low beta','High beta'][config.band]} · ${config.channels.join(', ')} · ${config.direction===1?'increase':'decrease'}`},feedbackConfig));customize.classList.add('feedback-required');customize.append(personalElement('small','required','feedback-required-label'));customizeStep.append(customize,status);steps.append(customizeStep)}
 steps.append(startStep);wrapper.append(steps);body.append(wrapper);
 if($('participantSetup')){participantStep.append($('participantSetup'));$('participantSetupLabel').textContent='Add participant data';}
 if(typeof updateActivityBranch==='function')updateActivityBranch();

}
function personalRoute(area,view='home'){
 
 if(!personalLeave())return;
 document.body.dataset.area=area;document.body.classList.toggle('personal-view',area!=='lab'&&view!=='writing');
 document.body.classList.toggle('growth-theme',area==='growth');document.body.classList.toggle('insight-theme',area==='insights');
 $('personalWorkspace').hidden=area==='lab'||view==='writing';$('personalLinks').hidden=true;$('labLinks').hidden=area!=='lab';$('typingNav').hidden=true;
 for(const b of document.querySelectorAll('[data-area]'))b.setAttribute('aria-current',b.dataset.area===area?'page':'false');
 if(area==='trainer'){selectTypingView(false);$('personalWorkspace').hidden=true;chosenActivityTitle='Artifact Identification';show('developerPanel');return}
 show('developerPanel',false);
 if(area==='lab'){selectTypingView(false);$('pageTitle').textContent='Learn About Your Brain';$('modeCrumb').textContent='RESEARCH LAB';return}
 if(view==='writing'){chosenActivityTitle='Writing decoder';activityResume.bci=()=>personalRoute('bci','writing');selectTypingView(true);activitySetupStep('writingParadigm',true,()=>personalRoute('bci'));return}
 selectTypingView(false);$('pageTitle').textContent=area==='growth'?'Growth Exercises':'Learn About Your Mind';$('modeCrumb').textContent=area==='growth'?'PRACTICE & EXPLORE':'DISCOVER YOUR PATTERNS';
 personalHome(area);
 try{localStorage.setItem('bandstandArea',area)}catch{}
}
function personalHome(area){
 chosenActivityTitle='';
 activitySetupStep('personalSetup',false);
 const setup=$('personalSetupBody');setup.replaceChildren();$('personalResultsBody').replaceChildren();
 const cards=personalElement('div',undefined,'activity-list');setup.append(cards);
 const entries=area==='bci'?[['P300 speller','Calibrate, then select letters with EEG · experimental',()=>startSpeller()],['Writing decoder','Write in Bandstand or across your apps',()=>personalRoute('bci','writing')]]:area==='growth'?[
 ['Find Your Reset','Find the activity with the largest EEG change · about 4 minutes',()=>startPersonal('reset')],
 ['Meditation practice','Train alpha power (8–13 Hz) with live EEG feedback · 2½ minutes',()=>startPersonal('meditation')],
 ['Biofeedback','Choose a frequency band and electrodes · 2½ minutes',()=>startPersonal('biofeedback')]
 ]:[
 ['Big Five','Five personality dimensions · about 5 minutes',()=>personalQuestionnaire('big5')],
 ['Enneagram','Explore nine personality motivations',()=>personalQuestionnaire('enneagram')],
 ['Matrix reasoning','15 visual puzzles · about 5–8 minutes',()=>startMatrixReasoning()]
 ];
 for(const [title,description,fn]of entries){const explanation=activityExplanations[title]||[description,''];cards.append(createActivityRow({id:title.toLowerCase().replace(/[^a-z0-9]+/g,'-'),title,meta:description,description:explanation[0],advanced:explanation[1],onProceed:()=>title==='Writing decoder'?fn():preparePersonalActivity(title,description,fn)}))}
 renderPersonalHistory(area);
}
async function personalQuestionnaire(kind,resume=null,related=null){
 if(!resume&&!personalLeave())return;
 let recording;try{recording=resume||await api('personal/start',{kind,related_activity:related})}catch(e){$('headsetSetup').open=true;$('headsetSetup').scrollIntoView({behavior:'smooth'});throw e}
 activitySetupStep('personalSetup',true,()=>personalHome('insights'));personalBusy=true;personalKind=kind;journeyRun=true;journeySetStep('run');$('personalResults').open=false;document.body.classList.add('questionnaire-recording');$('headsetSetup').open=true;
 const endQuestionnaire=()=>{personalNavigationStop=null;journeyRun=false;$('headsetSetup').open=false;clearInterval(personalTimer);personalBusy=false;document.body.classList.remove('questionnaire-recording')};

 const items=recording.questionnaire_items||personalCatalog.questionnaires[kind],answers=recording.answers?.length===items.length?recording.answers:new Array(items.length).fill(null);const order=items.map((_,i)=>i);if(kind==='big5')order.sort((a,b)=>(a%10)*5+Math.floor(a/10)-((b%10)*5+Math.floor(b/10)));let at=Math.max(0,order.findIndex(i=>answers[i]===null));
 const host=$('personalSetupBody');host.replaceChildren();const layout=personalElement('div',undefined,'questionnaire-run-layout'),setup=personalElement('section',undefined,'questionnaire-task'),viewer=personalElement('section',undefined,'questionnaire-viewer');viewer.setAttribute('aria-label','Live personality estimates');layout.append(setup,viewer);host.append(layout);const toggle=personalButton('Hide live estimates',()=>{const hidden=viewer.hidden=!viewer.hidden;layout.classList.toggle('viewer-hidden',hidden);toggle.textContent=hidden?'Show live estimates':'Hide live estimates';toggle.setAttribute('aria-expanded',String(!hidden))});toggle.setAttribute('aria-expanded','true');toggle.className='questionnaire-view-toggle';host.prepend(toggle);
 const eegStatus=personalElement('p','● EEG recording · answers and EEG stay local','questionnaire-status');viewer.append(eegStatus);const prediction=personalElement('section');prediction.id='livePersonalityEstimate';viewer.append(prediction);renderEEGPersonality(prediction,kind,recording.summary);personalTimer=setInterval(async()=>{try{const r=await api('personal/status',{});if(r.running){renderEEGPersonality(prediction,kind,r.summary);}eegStatus.textContent=r.running?`● ${r.source==='simulation'?'SYNTHETIC EEG':'EEG'} recording · ${r.summary.clean_clips} usable clips`:'EEG stopped — partial recording saved. Restart to complete the questionnaire.';if(!r.running){endQuestionnaire();next.disabled=true;choices.querySelectorAll('button').forEach(b=>b.disabled=true)}}catch(e){eegStatus.textContent=e.message;next.disabled=true}},1000);
 let readyButton=null;const renderPartial=()=>{const groups={};items.forEach((item,i)=>{if(answers[i]!==null)(groups[item.domain]??=[]).push(item.reverse?6-answers[i]:answers[i])});const scores=Object.fromEntries(Object.entries(groups).map(([name,values])=>[name,values.reduce((a,b)=>a+b,0)/values.length]));prediction._surveySpread=Object.fromEntries(Object.entries(groups).map(([name,v])=>[name,sampleSpread(v)]));renderEEGPersonality(prediction,kind,prediction._summary||recording.summary,scores);if(readyButton){const ready=enneagramReadiness(items,answers);readyButton.hidden=!ready;readyButton.classList.toggle('results-ready',ready)}};renderPartial();
 const progress=personalElement('progress');progress.max=items.length;progress.setAttribute('aria-label','Questionnaire completion');const progressLabel=personalElement('span',undefined,'questionnaire-progress-label');setup.append(progressLabel);const question=personalElement('h3'),choices=personalElement('div',undefined,'personal-answers'),controls=personalElement('div',undefined,'button-row');setup.append(progress,question,choices,controls);
 let answering=false;
 const advance=async()=>{if(!personalBusy)return;if(at<items.length-1){const target=at+1;await api('personal/questionnaire-event',{index:order[target]});at=target;draw();return}const result=await api('personal/questionnaire',{kind,answers});endQuestionnaire();personalCatalog=await api('personal/catalog',{});renderPersonalResult(result);journeyFreshResult=true;journeySetStep('summary');};
 const draw=()=>{progress.value=answers.filter(x=>x!==null).length;progressLabel.textContent=`${at+1} / ${items.length}`;question.textContent=items[order[at]].text;choices.replaceChildren();['Very inaccurate','Moderately inaccurate','Neither','Moderately accurate','Very accurate'].forEach((label,i)=>{const b=personalButton(label,async()=>{
 if(answering||!personalBusy)return;answering=true;const index=order[at];
 for(const button of choices.querySelectorAll('button')){button.disabled=true;button.setAttribute('aria-pressed',String(button===b))}back.disabled=true;next.disabled=true;
 try{await Promise.all([api('personal/questionnaire-event',{index,value:i+1}),new Promise(resolve=>setTimeout(resolve,220))]);answers[index]=i+1;renderPartial();await advance();}
 catch(error){if(personalBusy)draw();throw error}finally{answering=false}
 });b.setAttribute('aria-pressed',String(answers[order[at]]===i+1));choices.append(b)});next.disabled=answers[order[at]]===null;next.textContent=at===items.length-1?'Save & view results':'Next';next.hidden=answers[order[at]]===null;back.disabled=at===0;};
 const back=personalButton('Back',async()=>{if(answering||!personalBusy)return;const target=at-1;if(target<0)return;await api('personal/questionnaire-event',{index:order[target]});at=target;draw()}),next=personalButton('Next',async()=>{if(answering||!personalBusy)return;answering=true;next.disabled=true;try{await advance()}catch(error){if(personalBusy)draw();throw error}finally{answering=false}});
 if(kind==='enneagram'){readyButton=personalButton('Results are ready',async()=>{if(answering||!personalBusy)return;answering=true;try{const result=await api('personal/questionnaire',{kind,answers});endQuestionnaire();personalCatalog=await api('personal/catalog',{});renderPersonalResult(result);journeyFreshResult=true;journeySetStep('summary')}finally{answering=false}});readyButton.hidden=true;controls.append(readyButton,headsetHelp('When results are ready',[personalElement('p','This original 108-item questionnaire is exploratory, not validated. After at least six answers per dimension, readiness means each dimension mean changes by at most 0.25 points when its two latest answers are omitted. This is a descriptive stability rule, not a probability of a correct type. You can continue answering until all items are complete; a mixed profile is valid and no type is forced.')]))}
 personalNavigationStop=async()=>{if(answering)throw Error('Please wait for the current answer to save.');await api('personal/stop',{});endQuestionnaire();personalCatalog=await api('personal/catalog',{});journeyFreshResult=false;};
 controls.append(back,next,personalButton('Stop & save partial',async()=>{await personalNavigationStop();personalHome('insights')}));await api('personal/questionnaire-event',{index:order[at]});draw();

}

let recordedSpectrumId=0;
// These are visualization references from the invented fixture library, not biological norms.
function personalitySpectrumPrototypes(kind){
 const dataset=mindDemoData.datasets[kind];if(!dataset)return [];
 const rows=dataset.participants,domains=dataset.domains;
 const meanPSD=members=>[0,1,2,3].map(ch=>dataset.frequencies.map((_,i)=>members.reduce((sum,r)=>sum+r.psd[ch][i],0)/members.length));
 if(kind==='enneagram')return domains.map((domain,index)=>{
  const members=rows.filter(r=>domains.reduce((a,b)=>r.scores[a]>=r.scores[b]?a:b)===domain);if(!members.length)return null;
  const center=meanPSD(members),representative=members.reduce((best,r)=>{const distance=r.psd.reduce((sum,psd,ch)=>sum+psd.reduce((s,v,i)=>s+(Math.log1p(v)-Math.log1p(center[ch][i]))**2,0),0);return !best||distance<best.distance?{row:r,distance}:best},null).row;
  return {label:`Type ${index+1} · ${domain}`,references:[{label:`Synthetic type ${index+1}`,psd:representative.psd,dash:[6,4]}]};
 }).filter(Boolean);
 return domains.map(domain=>{const sorted=[...rows].sort((a,b)=>a.scores[domain]-b.scores[domain]),n=Math.ceil(sorted.length/4);return {label:domain,references:[{label:'Synthetic low trait',psd:meanPSD(sorted.slice(0,n)),dash:[7,4]},{label:'Synthetic high trait',psd:meanPSD(sorted.slice(-n)),dash:[2,4]}]}});
}

function createRecordedSpectrum(host,kind,saved=false){
 saved=saved||Boolean(host.closest('#personalResultsBody'));
 if(saved){const section=host.closest('details.insight-disclosure')||host.closest('details:not(.workspace-section)')||host;
  if(section!==$('personalResults')){section.classList.add('psychology-result-section','eeg-result-section');if(!section.querySelector(':scope > summary,:scope > h3'))section.prepend(personalElement('h3','Recorded EEG'))}
 }
 const area=personalElement('section',undefined,'recorded-spectrum'),controls=personalElement('div',undefined,'spectrum-controls'),phase=document.createElement('select'),group=document.createElement('select');phase.setAttribute('aria-label','Recording phase');group.setAttribute('aria-label','Group electrodes');for(const [v,t]of [['all','All electrodes'],['lr','Left / Right'],['ft','Frontal / Temporal'],['separate','Separate electrodes']]){const o=personalElement('option',t);o.value=v;group.append(o)}
 const selected=new Set(['TP9','AF7','AF8','TP10']),hidden=new Set(),electrodes=personalElement('div',undefined,'recorded-spectrum-toggles'),bands=personalElement('div',undefined,'recorded-spectrum-toggles'),plots=personalElement('div'),referenceLegend=personalElement('p',undefined,'muted'),note=personalElement('p',undefined,'muted');let grouped=false,current={},axis={};const key='recorded-spectrum-'+(++recordedSpectrumId);
 const prototypes=[],compare=document.createElement('select');compare.setAttribute('aria-label','Synthetic personality comparison');if(prototypes.length){const off=personalElement('option','Your EEG only');off.value='';compare.append(off);prototypes.forEach((p,i)=>{const option=personalElement('option',p.label);option.value=String(i);compare.append(option)});compare.onchange=()=>{axis={};draw()};controls.append(compare)}
 const bandButton=personalButton('Group by frequency bands',()=>{grouped=!grouped;bandButton.textContent=grouped?'Display all frequency values':'Group by frequency bands';axis={};draw()});controls.append(phase,group,bandButton,headsetHelp('Recorded power spectrum',[personalElement('p','This is recorded EEG, not the current headset signal. Each curve averages usable 2-second Hann-window spectra for that electrode; rejected channels are excluded individually. The signal is 60 Hz notched, and spectra are mean-centered. Shading is an approximate pointwise 95% t interval using ten-second time-block means (at least three blocks). Adjacent blocks may still be correlated; this is within-session uncertainty, not a population interval or a simultaneous interval across frequencies. PSD: µV²/Hz; grouped bands: µV². Grouping changes the presentation and resets the scale; it does not change the recorded EEG. Older sessions are reconstructed from local raw EEG using saved rejection decisions when available.') ]));
 for(const [i,ch]of ['TP9','AF7','AF8','TP10'].entries()){const b=personalButton(electrodeLabel(ch),()=>{selected.has(ch)?selected.delete(ch):selected.add(ch);b.setAttribute('aria-pressed',String(selected.has(ch)));axis={};draw()});b.style.color=colors[i];b.setAttribute('aria-pressed','true');electrodes.append(b)}
 for(const [i,[label]]of spectrumBandDefinitions.entries()){const b=personalButton(label,()=>{hidden.has(i)?hidden.delete(i):hidden.add(i);b.setAttribute('aria-pressed',String(!hidden.has(i)));axis={};draw()});b.setAttribute('aria-pressed','true');bands.append(b)}
 const comparisonNote=personalElement('p',undefined,'spectrum-comparison-note');if(prototypes.length){comparisonNote.textContent='Synthetic comparison prototypes · not validated personality signatures';comparisonNote.append(headsetHelp('About comparison prototypes',[personalElement('p','These spectra come from the invented demonstration library. Personality scores were assigned independently of EEG. Enneagram uses the spectrum closest to the mean of examples assigned each highest-scoring type. Big Five compares mean spectra in the bottom and top score quartiles. These are interface prototypes, not evidence of EEG differences between personalities. Solid lines show your recording; dashed lines show references in the same electrode color.')]));}if(saved){
  group.value='all';group.remove();const options=personalElement('details',undefined,'shared-display-options');options.append(personalElement('summary','Display options'),controls);const row=personalElement('div',undefined,'results-options-row');row.append(options);plots.classList.add('results-display-plots');area.classList.add('results-display-workspace');area.append(row,plots,note);configureResultsOptions(options);
 }else area.append(controls,plots,note);host.append(area);
 function draw(){if(!area.isConnected||area.closest('details:not([open])'))return;const data=current[phase.value],references=compare.value!==''&&prototypes[Number(compare.value)]?prototypes[Number(compare.value)].references:[],groups=group.value==='separate'?electrodeNames(selected).map(ch=>({label:electrodeLabel(ch),channels:[ch]})):spectrumGroups(group.value);referenceLegend.textContent=references.length?'Solid: your EEG · '+references.map((r,i)=>(i?'Dotted: ':'Dashed: ')+r.label).join(' · '):'';plots.replaceChildren();plots.classList.toggle('spectrum-grid',group.value==='separate'||group.value==='lr'||group.value==='ft');if(data&&axis.shared===undefined){const values=data.channels.flatMap((entry,i)=>selected.has(['TP9','AF7','AF8','TP10'][i])?(grouped?(entry?.bands||[]).filter((v,j)=>!hidden.has(j)):(entry?.ci_high||entry?.psd||[]).filter((v,j)=>{const f=data.frequencies[j],band=spectrumBandDefinitions.findIndex(([,lo,hi],k)=>f>=lo&&(f<hi||k===5&&f<=hi));return band>=0&&!hidden.has(band)})):[]);axis.shared=Math.max(.01,...values,...references.flatMap(ref=>ref.psd.flatMap((psd,i)=>selected.has(['TP9','AF7','AF8','TP10'][i])?psd.filter((v,j)=>{const f=1+j*.5,index=spectrumBandDefinitions.findIndex(([,lo,hi],k)=>f>=lo&&(f<hi||k===5&&f<=hi));return index>=0&&!hidden.has(index)}):[])))}groups.forEach((g,i)=>{const plot=document.createElement('canvas');plot.id=key+'-'+i;plot.height=300;plot.setAttribute('aria-label',g.label+' recorded power spectrum');if(group.value==='separate')electrodeGridPosition(plot,g.channels[0]);plots.append(plot);const include=g.channels.filter(ch=>selected.has(ch));(grouped?drawCombinedBands:drawCombinedSpectrum)(data,plot.id,include,g.label,i===0,{recorded:true,hiddenBands:hidden,axes:axis,key:'shared',references:grouped?[]:references})});note.textContent=data?(grouped?(references.length?'Switch to all frequency values to see comparison curves.':''):data.channels.some(c=>c?.ci_low)?'95% pointwise confidence interval':'Collect at least three usable time blocks to show a confidence interval.'):'No recorded spectrum available for this session.'}
 phase.onchange=()=>{axis={};draw()};group.onchange=()=>{axis={};draw()};let resizeFrame,priorPlotWidth=-1;const resize=new ResizeObserver(()=>{const width=plots.getBoundingClientRect().width;if(Math.abs(width-priorPlotWidth)<1)return;priorPlotWidth=width;cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(draw)});resize.observe(plots);const visibility=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))draw()});visibility.observe(area);area.closest('details')?.addEventListener('toggle',draw);
 return {update(spectra){const hadData=Object.keys(current).length;current=spectra||{};if(!hadData&&Object.keys(current).length)axis={};const previous=phase.value;phase.replaceChildren();Object.keys(current).forEach(name=>{const o=personalElement('option',name);o.value=name;phase.append(o)});if(current[previous])phase.value=previous;phase.hidden=Object.keys(current).length<2;requestAnimationFrame(()=>{draw();requestAnimationFrame(draw)})},dispose(){cancelAnimationFrame(resizeFrame);resize.disconnect();visibility.disconnect()}};
}
function renderTrainingScore(out,training){
 const card=personalElement('section',undefined,'training-score-card');out.append(card);const heading=personalElement('div',undefined,'training-score-heading');heading.append(personalElement('h3','Time on target'),headsetHelp('How this training score works',[personalElement('p','The target is above the baseline 80th percentile for increase training, or below its 20th percentile for decrease training, per selected electrode. Each clean clip uses the mean signed distance from those thresholds across available selected electrodes. Score = percentage of usable training clips meeting the target. At least 10 clean baseline clips per contributing electrode and 10 usable training clips are required. Noise and missing clips do not earn points and break streaks. This is a retrospective task score, not meditation skill, mental health, or a validated grade. The target differs from the continuous glow/gong feedback threshold.')]));card.append(heading);
 if(!training?.ready){card.append(personalElement('p','Not enough usable baseline and training data for a score.'));return}
 const metrics=personalElement('div',undefined,'training-score-metrics');for(const [value,label]of [[Math.round(training.score)+'%','of usable training time'],[training.target_seconds+' s','on target'],[training.longest_seconds+' s','longest streak'],[Math.round(training.coverage)+'%','usable clip coverage']]){const metric=personalElement('div');metric.append(personalElement('strong',value),personalElement('span',label));metrics.append(metric)}card.append(metrics);
 const bar=personalElement('div',undefined,'training-score-track'),fill=personalElement('div');fill.style.width=training.score+'%';bar.append(fill);bar.setAttribute('role','meter');bar.setAttribute('aria-label','Usable time on target');bar.setAttribute('aria-valuenow',training.score);bar.setAttribute('aria-valuemin',0);bar.setAttribute('aria-valuemax',100);card.append(bar);
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 700 160');svg.setAttribute('aria-label','Training history: green segments met the baseline-relative target; gray segments did not');svg.setAttribute('role','img');card.append(svg);const points=training.points,maxTime=Math.max(...points.map(p=>p.time)),minTime=Math.min(...points.map(p=>p.time))-2;
 for(const p of points){const rect=document.createElementNS(svg.namespaceURI,'rect');rect.setAttribute('x',20+(p.time-2-minTime)/(maxTime-minTime)*660);rect.setAttribute('y',p.success?35:75);rect.setAttribute('width',Math.max(1,2/(maxTime-minTime)*660-1));rect.setAttribute('height',35);rect.setAttribute('rx',2);rect.setAttribute('fill',p.success?'#578e87':'#c8d2dc');const title=document.createElementNS(svg.namespaceURI,'title');title.textContent=`${Math.round(p.time)} s · ${p.success?'on target':'below target'} · ${p.channels.join(', ')}`;rect.append(title);svg.append(rect)}const caption=document.createElementNS(svg.namespaceURI,'text');caption.setAttribute('x',20);caption.setAttribute('y',140);caption.setAttribute('fill','#728496');caption.setAttribute('font-size',12);caption.textContent='Training timeline · gaps indicate excluded data';svg.append(caption);
}
async function loadPersonalSpectra(r,viewer,scoreHost){
 let result={spectra:r.summary?.spectra,training:r.summary?.training};
 if((!Object.keys(result.spectra||{}).length||Object.values(result.spectra||{}).some(p=>p.channels.some(c=>c&&c.ci_blocks===undefined)))&&!r.synthetic){try{result=await api('personal/spectral-results',{id:r.id})}catch(error){if(scoreHost)scoreHost.append(personalElement('p','Recorded spectrum unavailable: '+error.message,'muted'))}}
 r.summary ||= {};Object.assign(r.summary,result);viewer.update(result.spectra);if(scoreHost)renderTrainingScore(scoreHost,result.training);
}

function renderPersonalResult(r){
 renderPersonalMain(r);
 const out=$('personalResultsBody'),more=sectionDisclosure('Supplementary results','results-supplementary',false);
 const completion=r.completion||{};
 const facts=[['Recorded EEG',completion.recorded_seconds,' s'],['EEG completion',completion.eeg_percent,'%'],['Assessment completion',completion.survey_percent,'%']].filter(([,v])=>Number.isFinite(v));
 if(facts.length)more.append(personalElement('p',facts.map(([label,v,unit])=>label+' · '+Math.round(v)+unit).join('   ·   ')));
 if(r.summary?.clean_clips!=null)more.append(personalElement('p',r.summary.clean_clips+' usable EEG clips'));
 if(!more.querySelector('p'))more.append(personalElement('p','Recorded EEG comes from this session. Rejected intervals are excluded from spectral estimates.'));
 out.append(more);
}
function renderPersonalMain(r){
 if(r.kind==='matrix'){renderMatrixResult(r);return}
 chosenActivityTitle=({big5:'Big Five',enneagram:'Enneagram',reset:'Find your reset',meditation:'Meditation practice'})[r.kind]||r.kind.replaceAll('_',' ');
 const out=$('personalResultsBody');out.replaceChildren();
 out.append(personalElement('h2',r.kind==='reset'?'Your reset comparison':r.kind==='meditation'?'Your meditation session':r.kind==='biofeedback'?'Your biofeedback session':r.kind==='social_probe'?'Your messaging response':r.kind==='eeg_profile'?'Your EEG profile':r.kind==='enneagram'?'Enneagram':'Big Five'));
 if(typeof mountSessionActions==='function'&&r.id)mountSessionActions(out,{...r,recordType:'personal',title:chosenActivityTitle,date:r.created},()=>showResultsBrowser('library'));
 if(r.synthetic)out.append(personalElement('p',r.subject_id+' · SYNTHETIC SUBJECT · invented answers and EEG','mind-demo-warning'));
 if(r.source==='simulation')out.append(personalElement('small','Synthetic EEG','mind-demo-warning'));
 if(['meditation','biofeedback'].includes(r.kind)){const scoreHost=personalElement('div'),spectrumHost=sectionDisclosure('Recorded EEG','psychology-result-section eeg-result-section');out.append(scoreHost,spectrumHost);const viewer=createRecordedSpectrum(spectrumHost,undefined,true);loadPersonalSpectra(r,viewer,scoreHost);return}
 if(['big5','enneagram','extraversion'].includes(r.kind)){const personalityKind=r.kind;const estimate=personalElement('section');out.append(estimate);const groups={};(personalCatalog.questionnaires[r.kind]||[]).forEach((item,i)=>{const v=r.answers?.[i];if(Number.isFinite(v))(groups[item.domain]??=[]).push(item.reverse?6-v:v)});estimate._surveyIntervals=r.survey_intervals||{};estimate._surveySpread=r.survey_spread||Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,sampleSpread(v)]));renderEEGPersonality(estimate,personalityKind,r.summary,r.scores);loadPersonalSpectra(r,estimate._panels.spectrumViewer);return}
 if(r.scores){for(const [name,value]of Object.entries(r.scores)){const row=personalElement('div',undefined,'personal-score');const label=personalElement('label',`${name} · ${value.toFixed(1)} / 5`),meter=document.createElement('meter');meter.min=1;meter.max=5;meter.value=value;meter.setAttribute('aria-label',name);row.append(label,meter);out.append(row)}out.append(personalElement('p',r.kind==='enneagram'?'Higher bars mean stronger endorsement of these prompts. This is not an Enneagram diagnosis or a conversion from Big Five scores.':'Scores reflect your answers on a 1–5 scale. They are not probabilities, percentiles or EEG predictions. Higher Extraversion scores indicate more endorsement of outgoing/social behavior.'));
 }else{
  const summary=r.summary||{};if(['meditation','biofeedback'].includes(r.kind)){const config=r.feedback||{band:1,channels:['TP9','AF7','AF8','TP10'],direction:1},phase=r.kind==='meditation'?'Meditation':'Training',phases=summary.phases||{};out.append(personalElement('h3',`Target: ${config.direction===1?'increase':'decrease'} ${['theta','alpha','low beta','high beta'][config.band]}`));for(const ch of config.channels){const before=phases.Baseline?.[ch]?.db?.[config.band],after=phases[phase]?.[ch]?.db?.[config.band];out.append(personalElement('p',ch+': '+(Number.isFinite(before)&&Number.isFinite(after)?`${(after-before).toFixed(2)} dB from baseline`:'insufficient usable data')))}out.append(headsetHelp('Interpreting training results',[personalElement('p','These changes describe this session, not lasting training benefit or a mental state. Each electrode uses its own clean baseline and training clips.')]));} if(summary.hypothesis){const h=summary.hypothesis;out.append(personalElement('h3',h.text));const d=personalElement('details');d.append(personalElement('summary','Evidence & limitations'),personalElement('p',h.basis));if(h.source){const a=personalElement('a','Workload research');a.href=h.source;a.target='_blank';d.append(a)}out.append(d)}if(r.kind==='social_probe'){out.append(personalButton('Add your personality questionnaire',()=>personalQuestionnaire('extraversion',null,r.id)));const form=personalElement('div');const inputs={};for(const [key,label]of [['effort','How mentally effortful was messaging?'],['social_ease','How comfortable did reaching out feel?']]){const l=personalElement('label',label+' (1 low – 5 high)');const input=document.createElement('select');for(let i=1;i<=5;i++){const o=personalElement('option',String(i));o.value=i;input.append(o)}input.value='3';l.append(input);form.append(l);inputs[key]=input}form.append(personalButton('Save reflection',async()=>{await api('personal/reflection',{id:r.id,effort:+inputs.effort.value,social_ease:+inputs.social_ease.value});form.replaceChildren(personalElement('p','Reflection saved alongside your EEG.'))}));out.append(form)}
  if(r.kind==='reset'&&summary.ranking?.length){const measured=summary.ranking.filter(x=>x.change_db!==null),best=measured[0];if(best&&measured.length>1){out.append(personalElement('h3','Largest measured EEG change: '+best.activity));out.append(personalElement('p','One session cannot separate small differences from ordinary run-to-run variation; treat this order as tentative.','muted'))}for(const [i,item]of summary.ranking.entries()){const row=personalElement('div',undefined,'personal-score');row.append(personalElement('strong',item.activity),personalElement('p',item.change_db===null?'Not enough clean data':`${item.change_db.toFixed(2)} dB average absolute spectral change · ${item.channels} electrodes`));out.append(row)}out.append(personalElement('p','Measured change from baseline, not necessarily the most helpful or desirable state. Repeat on other days before calling it a reliable personal pattern.'))}
  for(const [phase,channels]of Object.entries(summary.phases||{})){const chart=personalElement('div',undefined,'personal-band-grid');chart.append(personalElement('h3',phase));for(const [ch,v]of Object.entries(channels)){const row=personalElement('div',undefined,'personal-band-row');row.append(personalElement('strong',ch+' · '+v.n+' clips'));if(v.db){v.db.forEach((power,i)=>{const label=personalElement('span',['Theta 4–8','Alpha 8–13','Low beta 13–20','High beta 20–30'][i]+' Hz: '+power.toFixed(1)+' dB');const bar=document.createElement('meter');bar.min=-30;bar.max=40;bar.value=power;bar.setAttribute('aria-label',label.textContent);row.append(label,bar)})}else row.append(personalElement('span','No usable signal'));chart.append(row)}out.append(chart);}
  if(r.kind==='eeg_profile')out.append(personalElement('p','This is an EEG measurement, not a personality classification. Repeat at a similar time and posture to explore stability.'));
 }
}
function renderPersonalHistory(area){const out=$('personalResultsBody');const history=(personalCatalog.history||[]).filter(r=>area==='growth'?['reset','meditation','biofeedback'].includes(r.kind):!['reset','meditation','biofeedback'].includes(r.kind));if(!history.length){out.append(personalElement('p','Your saved results will appear here.'));return}const menu=document.createElement('select');menu.setAttribute('aria-label','Personal activity history');menu.hidden=true;history.forEach((r,i)=>{const o=personalElement('option',r.kind.replaceAll('_',' ')+' · '+new Date(r.created*1000).toLocaleString());o.value=i;menu.append(o)});menu.onchange=()=>{renderPersonalResult(history[+menu.value]);out.prepend(menu)};out.append(personalElement('p','Choose a saved activity to explore its results.'),personalButton('Browse saved results',openPreviousActivities));out.prepend(menu)}
async function startPersonal(kind,feedbackConfig=null){
 if(['meditation','biofeedback'].includes(kind)&&!feedbackConfig){configureFeedback(kind,config=>startPersonal(kind,config));return}
 if(!personalLeave())return;try{personalCueAudio=personalCueAudio||new (window.AudioContext||window.webkitAudioContext)();await personalCueAudio.resume()}catch{};const result=await api('personal/start',{kind,feedback:feedbackConfig});await mountPersonalActivity(kind,result);
}
async function mountPersonalActivity(kind,result){
 personalNavigationStop=null;stopFeedbackAudio();feedbackState={};personalCuePhase=null;personalBusy=true;personalKind=kind;personalLast=result;if(typeof journeySetStep==='function'){journeyRun=true;journeySetStep('run')};$('personalResultsBody').replaceChildren(personalElement('p','Recording this activity. Results are saved automatically.'));
 const setup=personalExerciseScreen();setup.replaceChildren();setup.classList.remove('training-exercise');const status=personalElement('p');status.id='personalLiveStatus';const prompt=personalElement('h2');prompt.id='personalPrompt';const orb=personalElement('div',undefined,'personal-orb');orb.setAttribute('aria-hidden','true');orb.id='personalOrb';const feedback=personalElement('p');feedback.id='personalFeedback';setup.append(status,prompt,orb,createPersonalFeedback(kind),feedback,personalButton('Stop & save',async()=>{await api('personal/stop',{});await personalTick()}));
 if(['meditation','biofeedback'].includes(kind)){setup.classList.add('training-exercise');orb.classList.add('feedback-ripples');prompt.hidden=true;const progress=document.createElement('progress');progress.id='trainingProgress';progress.max=150;progress.setAttribute('aria-label','Baseline and training progress');status.after(progress);feedbackVolume=.15;}
 await personalTick();if(personalBusy)personalTimer=setInterval(()=>personalTick().catch(e=>{clearInterval(personalTimer);stopFeedbackAudio();toast(e.message+' — use Stop & save to retry.')}),1000);
}
async function personalTick(){
 if(!personalBusy)return;const r=await api('personal/status',{});personalLast=r;
 if(!r.running){clearInterval(personalTimer);personalTimer=null;personalBusy=false;$('headsetSetup').open=false;closePersonalExercise();personalCatalog=await api('personal/catalog',{});const latest=personalCatalog.history.find(x=>x.kind===personalKind);$('personalSetupBody').replaceChildren(personalElement('p','Recording saved.'),personalButton('Choose another activity',()=>personalHome(document.body.dataset.area)));if(latest){renderPersonalResult(latest);$('personalResults').open=true}if(typeof journeySetStep==='function')journeySetStep('summary');return}
 drawPersonalFeedback(r);
 if(personalCuePhase!==r.phase){if(personalCuePhase&&personalCueAudio&&!['meditation','biofeedback'].includes(personalKind)){try{const o=personalCueAudio.createOscillator(),g=personalCueAudio.createGain();g.gain.value=.06;o.frequency.value=660;o.connect(g);g.connect(personalCueAudio.destination);o.start();o.stop(personalCueAudio.currentTime+.15)}catch{}}personalCuePhase=r.phase}
 $('personalLiveStatus').textContent=`${r.source==='simulation'?'SYNTHETIC DEMO · ':''}${r.phase} · ${Math.ceil(r.phase_remaining)} s in this step · ${Math.ceil(r.remaining)} s total`;$('personalPrompt').textContent=personalInstructions[r.phase]||r.phase;
 $('personalOrb').classList.toggle('breathing',r.phase==='Breathing'||r.phase==='Meditation');
 if(['meditation','biofeedback'].includes(personalKind)){$('personalLiveStatus').textContent=`${r.source==='simulation'?'Synthetic demo · ':''}${r.phase==='Baseline'?'Baseline → Training':'Baseline ✓ → Training'} · ${Math.ceil(r.phase_remaining)} s remaining`;$('trainingProgress').value=Math.max(0,150-r.remaining);updateTrainingFeedback(r);return}
 const ranking=r.summary.ranking||[],current=ranking.find(x=>x.activity===r.phase);$('personalFeedback').textContent=state?.motion?.moving?'Keep your head still; relax your jaw.':current?.change_db!==null&&current?.change_db!==undefined?`Spectral change from baseline: ${current.change_db.toFixed(2)} dB · change is not a calmness score`:`${r.summary.clean_clips} clean clips · keep your eyes open`;
 if(current?.change_db!==null&&current?.change_db!==undefined)$('personalOrb').style.opacity=String(.35+Math.min(.65,current.change_db/10));
}
async function openPersonalSettings(){
 const data=await api('personal/catalog',{}),d=$('personalSettings');$('personalizeChoice').checked=data.preferences.personalize;$('personalResearchChoice').checked=data.preferences.research_interest;d.showModal();
}
async function initPersonal(){
 personalCatalog=await api('personal/catalog',{});
 const nav=document.querySelector('aside nav'),lab=personalElement('div');lab.id='labLinks';for(const node of [...nav.children])if(node.id!=='typingNav')lab.append(node);nav.append(lab);
 const areas=personalElement('div',undefined,'area-navigation');for(const [id,title]of [['insights','👤 Learn About Your Mind'],['growth','🧘 Growth Exercises'],['bci','💻 BCI'],['lab','🧠 Learn About Your Brain'],['trainer','👁 Artifact Identification']]){const b=personalButton(title,()=>personalRoute(id));b.dataset.area=id;areas.append(b)}nav.prepend(areas);
 const links=personalElement('div');links.id='personalLinks';links.append(personalButton('Choose an activity',()=>personalRoute(document.body.dataset.area)),personalButton('Connected-data settings',openPersonalSettings));nav.append(links);
 $('typingNav').addEventListener('click',e=>{if(!personalLeave()){e.stopImmediatePropagation();return}document.body.classList.remove('personal-view');$('personalWorkspace').hidden=true;},true);
 const workspace=personalElement('section');workspace.id='personalWorkspace';workspace.hidden=true;
 for(const [id,title]of [['personalSetup','2 · Activity setup'],['personalResults','3 · Results']]){const d=personalElement('details',undefined,'panel workspace-section');d.id=id;d.open=id==='personalSetup';d.append(personalElement('summary',title));const body=personalElement('div');body.id=id+'Body';d.append(body);workspace.append(d)}$('headsetSetup').after(workspace);
 const d=personalElement('dialog');d.id='personalSettings';d.className='account-screen';d.innerHTML='<button class="dialog-close" id="closePersonalSettings" aria-label="Close connected-data settings">×</button><h2>Connected-data settings</h2><label class="check-label"><input id="personalizeChoice" type="checkbox"> Personalize my insights</label><p>Connect my activity data—including EEG, questionnaire answers, and locally recorded writing—to develop personal insights on this computer. Existing data may be included. Raw writing and embeddings remain local. This prototype records your choice; it does not yet predict personality from writing.</p><label class="check-label"><input id="personalResearchChoice" type="checkbox"> Contribute to research</label><p>Record my interest in future protected learning across these activities. Personal-insight and writing uploads are disabled. New consent describing the implemented sharing method will be required before they are enabled. ERP sharing is managed separately in Data Sharing Settings.</p><p>Both choices are optional. Turning personalization off stops future cross-activity linking; original activity records remain local.</p><button id="savePersonalSettings" class="primary">Save choices</button><p id="personalSettingsStatus" role="status"></p>';
 document.body.append(d);if($('sharingSettings')){const link=personalButton('Personal Insights & Growth settings',()=>{$('sharingSettings').close();openPersonalSettings()});link.className='info-link';$('sharingSettings').append(link)}$('closePersonalSettings').onclick=()=>d.close();$('savePersonalSettings').onclick=async()=>{try{await api('personal/preferences',{version:'personal-v1',personalize:$('personalizeChoice').checked,research_interest:$('personalResearchChoice').checked});personalCatalog=await api('personal/catalog',{});d.close();toast('Connected-data choices saved.')}catch(e){$('personalSettingsStatus').textContent=e.message}};
 let area='insights';try{area=localStorage.getItem('bandstandArea')||area}catch{};personalRoute(['insights','growth','lab','bci'].includes(area)?area:'insights');
 if(personalCatalog.running){const r=await api('personal/status',{});if(r.running){personalRoute(['reset','meditation','biofeedback'].includes(r.kind)?'growth':'insights');if(r.kind==='matrix')await startMatrixReasoning(r);else if(['extraversion','big5','enneagram'].includes(r.kind))await personalQuestionnaire(r.kind,r);else await mountPersonalActivity(r.kind,r)}}
 window.addEventListener('beforeunload',e=>{if(personalBusy){e.preventDefault();e.returnValue=''}});
}

personalInstructions['Browse messages']='Open your usual messenger app and browse existing conversations for one minute. Read naturally; keep your head and jaw relaxed. No message contents are captured by this activity.';
personalInstructions['Send a message']='For one minute, compose and send someone an ordinary message you choose. If you finish early, stay with the conversation. You control the recipient and the message; Bandstand does not send or record it.';
function socialIntro(){activityResume.insights=socialIntro;activitySetupStep('personalSetup',true,()=>personalHome('insights'));const setup=$('personalSetupBody');setup.replaceChildren(personalElement('h2','Your response to social interaction'),personalElement('p','Two steps, one minute each. First browse your messages; then compose and send a message. Keep Bandstand visible beside your messenger, or use your phone. EEG records throughout. Afterwards, add your questionnaire and rate your experience to build a paired personal dataset.'),personalElement('p','This new task explores differences in your response; it is not a validated EEG test of introversion or extraversion.'),personalButton('Start messaging activity',()=>startPersonal('social_probe')))}
function personalExerciseScreen(){let screen=$('personalExercise');if(!screen){screen=personalElement('section');screen.id='personalExercise';screen.setAttribute('aria-label','Activity recording');screen.setAttribute('role','region');document.body.append(screen)}screen.hidden=false;document.body.classList.add('personal-exercising');return screen}
function closePersonalExercise(){stopFeedbackAudio();if($('personalExercise')){$('personalExercise').hidden=true;$('personalExercise').replaceChildren()}document.body.classList.remove('personal-exercising')}
document.addEventListener('keydown',async e=>{if(e.key==='Escape'&&personalBusy&&document.body.classList.contains('personal-exercising')){await api('personal/stop',{});await personalTick()}});

let personalCueAudio=null,personalCuePhase=null;

function createPersonalFeedback(kind){
 const training=['meditation','biofeedback'].includes(kind);if(training){const box=personalElement('section',undefined,'personal-live-feedback training-spectrum');box.id='personalLiveFeedback';const heading=personalElement('h3','Power spectrum'),plot=document.createElement('canvas');plot.id='trainingLiveSpectrum';plot.height=260;plot.setAttribute('aria-label','Live power spectrum of selected training electrodes');const toggle=personalButton('‹ Hide live EEG',()=>{plot.hidden=!plot.hidden;toggle.textContent=plot.hidden?'› Show live EEG':'‹ Hide live EEG';toggle.setAttribute('aria-expanded',String(!plot.hidden))});toggle.className='training-spectrum-toggle';toggle.setAttribute('aria-expanded','true');box.append(toggle,plot);return box}const box=personalElement(training?'details':'section',undefined,'personal-live-feedback');box.id='personalLiveFeedback';if(training)box.append(personalElement('summary','EEG measurements'));
 const title=personalElement('h3',kind==='meditation'?'Meditation · live EEG':kind==='biofeedback'?'Training · live EEG':kind==='reset'?'Your response to this exercise':kind==='social_probe'?'Your EEG during social interaction':'Your EEG while you respond');
 const select=document.createElement('select');select.id='personalLiveBand';select.setAttribute('aria-label','Live EEG frequency band');['Theta · 4–8 Hz','Alpha · 8–13 Hz','Low beta · 13–20 Hz','High beta · 20–30 Hz'].forEach((t,i)=>{const o=personalElement('option',t);o.value=i;select.append(o)});select.value=['meditation','reset','eeg_profile'].includes(kind)?'1':'0';if(['meditation','biofeedback'].includes(kind)){select.disabled=true;select.title='Training band selected in setup';}select.onchange=()=>{if(box._data)drawPersonalFeedback(box._data)};
 const plot=personalElement('div');plot.id='personalLivePlot';plot.setAttribute('aria-live','off');box.append(title,select,plot,personalElement('small','Last 60 seconds · 2-second EEG clips · gaps mark rejected data. Dashed line: baseline when available. Power is not a personality or calmness score.'));return box;
}
function drawPersonalFeedback(r){
 if($('trainingLiveSpectrum')){if($('trainingLiveSpectrum').hidden)return;const data=smoothSpectrum(state?.stale?null:state?.live_spectra?.['8'],'training-live');drawCombinedSpectrum(data,'trainingLiveSpectrum',r.feedback?.channels||boot.channels,'',true,{training:true});return}
 if(r.feedback&&$('personalLiveBand')){const select=$('personalLiveBand');if(r.feedback.range&&!select.querySelector('[value="4"]')){const option=personalElement('option',r.feedback.range.join('–')+' Hz');option.value='4';select.append(option)}select.value=r.feedback.band;}
 const box=$('personalLiveFeedback');if(!box)return;box._data=r;const host=$('personalLivePlot');host.replaceChildren();const band=+$('personalLiveBand').value,clips=r.recent_clips||[],channels=['TP9','AF7','AF8','TP10'],palette=['#198574','#c78e48','#679bb1','#9b83b0'];
 const vals=clips.flatMap(c=>channels.map(ch=>c.power[ch]?.[band]).filter(Number.isFinite));const refs=channels.map(ch=>r.summary?.phases?.Baseline?.[ch]?.db?.[band]);const all=vals.concat(refs.filter(Number.isFinite));let low=all.length?Math.floor(Math.min(...all)/5)*5:0,high=all.length?Math.ceil(Math.max(...all)/5)*5:20;if(high-low<10)high=low+10;
 const end=clips.at(-1)?.time||0,start=end-60;
 channels.forEach((ch,i)=>{const row=personalElement('div',undefined,'live-band-row'),last=clips.at(-1),value=last?.power[ch]?.[band];row.append(personalElement('strong',electrodeLabel(ch)),personalElement('span',Number.isFinite(value)?value.toFixed(1)+' dB':last?'No clean clip':'Collecting…'));
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 500 70');svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('role','img');svg.setAttribute('aria-label',`${ch} band power over the last 60 seconds, ${low} to ${high} dB`);
 const [lo,hi]=chartAxis(svg,'feedback-'+ch+'-'+band,low,high,{l:30,t:10,b:60},()=>drawPersonalFeedback(r));
 const y=v=>60-(v-lo)/(hi-lo)*50;let d='',pen=false,prior=null;for(const c of clips){const v=c.power[ch]?.[band];if(!Number.isFinite(v)){pen=false;continue}if(prior!==null&&c.time-prior>3)pen=false;d+=(pen?'L':'M')+(30+(c.time-start)/60*460).toFixed(1)+' '+y(v).toFixed(1)+' ';pen=true;prior=c.time}
 const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',d);path.setAttribute('fill','none');path.setAttribute('stroke',palette[i]);path.setAttribute('stroke-width','2');svg.append(path);
 if(Number.isFinite(refs[i])){const line=document.createElementNS(svg.namespaceURI,'path');line.setAttribute('d',`M30 ${y(refs[i])}H490`);line.setAttribute('stroke','#8b9290');line.setAttribute('stroke-dasharray','4 4');svg.append(line)}
 for(const [v,pos]of [[+hi.toFixed(1),12],[+lo.toFixed(1),61]]){const text=document.createElementNS(svg.namespaceURI,'text');text.textContent=v;text.setAttribute('x','0');text.setAttribute('y',pos);text.setAttribute('font-size','12');text.setAttribute('fill','currentColor');svg.append(text)}row.append(svg);host.append(row)});
}

function renderMindSummary(out,result){
 const fixture=mindDemoData.datasets[result.kind],preview=Boolean(result.synthetic)||result.source==='synthetic-preview';
 const warning=personalElement('p','SYNTHETIC REFERENCE DATA · 120 invented profiles. These comparisons are for testing the display, not population norms or validated EEG predictions.','mind-demo-warning');out.append(warning);
 const controls=personalElement('div',undefined,'live-view-tabs'),body=personalElement('div');out.append(controls,body);
 const help=personalElement('p',result.kind==='enneagram'?'These exploratory scores do not establish an Enneagram type. Reference scores and EEG are independently invented; there is no learned prediction model.':'Scores use your IPIP answers on a 1–5 scale. The reference scores and EEG are independently invented, not research norms or a learned prediction model.');controls.append(headsetHelp('About these results',[help]));
 const draw=mode=>{body.replaceChildren();for(const button of controls.querySelectorAll('[data-summary]'))button.setAttribute('aria-pressed',String(button.dataset.summary===mode));
 if(mode==='scores'){
 body.append(personalElement('p',preview?'Example answers · synthetic':'Your questionnaire answers','muted'));
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 720 '+(fixture.domains.length*46+48));svg.setAttribute('role','img');svg.setAttribute('aria-label','Questionnaire scores compared with synthetic reference profiles');svg.style.width='100%';body.append(svg);
 const node=(name,attrs,text)=>{const n=document.createElementNS(svg.namespaceURI,name);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,v);if(text)n.textContent=text;svg.append(n)};
 const x=v=>210+(v-1)*116;
 for(let v=1;v<=5;v++){node('line',{x1:x(v),x2:x(v),y1:10,y2:fixture.domains.length*46,stroke:'#e1e7ee'});node('text',{x:x(v),y:fixture.domains.length*46+25,fill:'#7c8995','font-size':12},String(v))}
 fixture.domains.forEach((name,i)=>{const y=26+i*46,values=fixture.participants.map(p=>p.scores[name]).sort((a,b)=>a-b),value=result.scores[name];node('text',{x:0,y:y+4,fill:'#28465f','font-size':13},name);node('line',{x1:x(values[3]),x2:x(values[116]),y1:y,y2:y,stroke:'#bac6d1','stroke-width':10,'stroke-linecap':'round'});node('circle',{cx:x(value),cy:y,r:6,fill:'#198574'});node('text',{x:690,y:y+4,fill:'#28465f','font-size':12},value.toFixed(1))});
 body.append(personalElement('p','Green: '+(preview?'example':'your')+' answers · Gray: middle 95% of invented reference scores (not a confidence interval).','muted'));
 }else{
 body.append(personalElement('p','SYNTHETIC EEG · example profile, not your recording','mind-demo-warning'));const chart=document.createElement('canvas');chart.id='mindDemoSpectrum';chart.height=300;body.append(chart);
 const paintExample=()=>{if(!chart.isConnected)return;const {ctx,w,h}=canvas(chart.id),l=48,r=w-15,t=40,b=h-35,entry=result.psd?{psd:result.psd}:fixture.participants[0],max=chartAxis(chart,'fixture',0,Math.max(.01,...entry.psd.flat())*1.15,{l,t,b},paintExample,'positive')[1];drawFrequencyGuides(ctx,l,r,t,b,false);text(ctx,'µV²/Hz',0,14);boot.channels.forEach((ch,i)=>{text(ctx,ch,l+i*70,24,colors[i],11);line(ctx,entry.psd[i].map((v,j)=>[l+(fixture.frequencies[j]-1)/39*(r-l),b-Math.min(1,v/max)*(b-t)]),colors[i],1.6)});for(let i=0;i<=4;i++){const y=b-i*(b-t)/4;line(ctx,[[l,y],[r,y]],'#e1e7ee');text(ctx,(max*i/4).toFixed(1),0,y+3)}for(const f of [1,10,20,30,40])text(ctx,String(f),l+(f-1)/39*(r-l),b+17);text(ctx,'Hz',r-12,b+30)};requestAnimationFrame(paintExample);
 }
 };
 for(const [mode,title] of [['scores','Questionnaire'],['eeg','Example power spectrum']]){const b=personalButton(title,()=>draw(mode));b.dataset.summary=mode;controls.prepend(b)}draw('scores');
}

// Display-only synthetic nearest-neighbor demonstration. Answers never enter this function.
function eegPersonalityDemo(kind,summary){
 const fixture=mindDemoData.datasets[kind];if(!fixture||!summary||summary.clean_clips<3)return null;
 const bands=[[4,8],[8,13],[13,20],[20,30]],channels=['TP9','AF7','AF8','TP10'],features=[];
 channels.forEach((ch,c)=>bands.forEach(([lo,hi],b)=>{const rows=Object.values(summary.phases||{}).map(p=>p[ch]).filter(v=>v?.n>0&&Number.isFinite(v.db?.[b]));const n=rows.reduce((a,v)=>a+v.n,0);if(n)features.push({c,b,lo,hi,value:rows.reduce((a,v)=>a+v.db[b]*v.n,0)/n})}));if(!features.length)return null;
 const neighbors=fixture.participants.map(p=>({p,d:features.reduce((sum,f)=>{const power=p.psd[f.c].reduce((a,v,j)=>a+(fixture.frequencies[j]>=f.lo&&fixture.frequencies[j]<f.hi?v*.5:0),0);return sum+(10*Math.log10(Math.max(power,1e-12))-f.value)**2},0)/features.length})).sort((a,b)=>a.d-b.d).slice(0,5);
 const scores=Object.fromEntries(fixture.domains.map(name=>[name,neighbors.reduce((sum,n)=>sum+n.p.scores[name],0)/neighbors.length]));Object.defineProperty(scores,'spread',{value:Object.fromEntries(fixture.domains.map(name=>[name,sampleSpread(neighbors.map(n=>n.p.scores[name]))]))});return scores;
}
function renderEEGPersonality(host,kind,summary,survey){
 if(survey)host._survey=survey;
 host._summary=summary;
 if(!host._panels){
  host.replaceChildren();host.classList.add('psychology-results-pair');
  const personality=personalElement('details',undefined,'insight-disclosure psychology-result-section personality-result-section');personality.open=true;personality.append(personalElement('summary','Personality'));
  const tools=personalElement('div',undefined,'personality-series');
  const choices={survey:{checked:true},eeg:{checked:true}};
  for(const [key,label]of [['survey','Survey'],['eeg','EEG inference']])tools.append(personalElement('span',label,'series-'+key));
  tools.append(hypotheticalDataTag('About personality estimates',[personalElement('p','Survey scores use answered items, reverse-scored where required. Radial survey whiskers are exploratory 95% t intervals for the mean of answered items (at least three), assuming exchangeable independent items; correlated items and fixed questionnaire content limit that interpretation. These are not validated confidence intervals for your underlying personality. EEG scores match recorded band powers to invented profiles whose scores were assigned independently; they have no demonstrated personality accuracy. Gold dashed whiskers show one SD across matched hypothetical profiles, not a confidence interval. Questionnaire answers are not used for the EEG match. Scores run from 1 to 5; connecting lines do not imply relationships between dimensions.') ]));

  const chart=personalElement('div',undefined,'personality-comparison');personality.append(tools,chart);
  const eeg=personalElement('details',undefined,'insight-disclosure psychology-result-section eeg-result-section');eeg.open=true;eeg.append(personalElement('summary','Recorded EEG'));
  const spectrumViewer=createRecordedSpectrum(eeg,kind,!!host.closest('#personalResultsBody'));host.append(personality,eeg);host._panels={choices,chart,spectrumViewer};
 }
 const {choices,chart,spectrumViewer}=host._panels,scores=eegPersonalityDemo(kind,summary),answers=host._survey||{},domains=mindDemoData.datasets[kind]?.domains||Object.keys(answers);
 chart.replaceChildren();
 drawPersonalityCircle(chart,domains,answers,scores,host._surveyIntervals||{},kind);
 if(choices.eeg.checked&&!scores)chart.append(personalElement('p',mindDemoData.datasets[kind]?'EEG estimate: waiting for 3 usable clips.':'No EEG personality estimate is available for this recording.','muted'));
 spectrumViewer.update(summary?.spectra);
}

function enneagramReadiness(items,answers){
 const groups={};items.forEach((item,i)=>{const v=answers[i];if(Number.isFinite(v))(groups[item.domain]??=[]).push(item.reverse?6-v:v)});
 return Object.keys(groups).length===9&&Object.values(groups).every(v=>{if(v.length<6)return false;const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;return Math.abs(mean(v)-mean(v.slice(0,-2)))<=.25});
}
function hypotheticalDataTag(title,content){
 const tag=headsetHelp(title,content);tag.textContent='Hypothetical data';tag.classList.remove('info-dot');tag.classList.add('hypothetical-data-tag');tag.setAttribute('aria-label','Hypothetical data: '+title);return tag;
}
function drawPersonalityCircle(host,domains,survey,eeg,intervals={},kind='big5'){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 520 430');svg.setAttribute('role','img');svg.setAttribute('aria-label','Personality scores: survey blue, hypothetical EEG gold; score 1 to 5; radial uncertainty whiskers');host.append(svg);
 const node=(tag,attrs,label)=>{const e=document.createElementNS(ns,tag);for(const [k,v]of Object.entries(attrs))e.setAttribute(k,v);if(label!==undefined)e.textContent=label;svg.append(e);return e};
 const angle=i=>-Math.PI/2+i*2*Math.PI/Math.max(1,domains.length),point=(i,r)=>[260+Math.cos(angle(i))*r,209+Math.sin(angle(i))*r];
 for(let v=1;v<=5;v++){node('circle',{cx:260,cy:209,r:v*28,fill:'none',stroke:'#dce5ed'});node('text',{x:265,y:209-v*28+11,'font-size':10,fill:'#7b8b99'},v)}
 domains.forEach((name,i)=>{const [x,y]=point(i,174),[ex,ey]=point(i,140);node('line',{x1:260,y1:209,x2:ex,y2:ey,stroke:'#e4eaf0'});const label=node('text',{x,y,'text-anchor':'middle','font-size':12,fill:'currentColor'});const words=(kind==='enneagram'?`${i+1} · ${name}`:name).split(' ');let line='',lines=[];for(const word of words){if((line+' '+word).length>18&&line){lines.push(line);line=word}else line+=(line?' ':'')+word}lines.push(line);lines.forEach((v,j)=>{const t=document.createElementNS(ns,'tspan');t.setAttribute('x',x);t.setAttribute('dy',j?14:0);t.textContent=v;label.append(t)})});
 for(const [key,values,color]of [['survey',survey,'#587c9f'],['eeg',eeg,'#ba9136']]){
  const seriesPoint=(i,r)=>{const [x,y]=point(i,r),offset=key==='survey'?-2:2;return [x-Math.sin(angle(i))*offset,y+Math.cos(angle(i))*offset]};
  const pts=domains.map((name,i)=>Number.isFinite(values?.[name])?seriesPoint(i,values[name]*28):null);
  if(domains.length>2&&pts.every(Boolean))node('polygon',{points:pts.map(p=>p.join(',')).join(' '),fill:color+'18',stroke:color,'stroke-width':2});
  pts.forEach((p,i)=>{if(!p)return;const name=domains[i],sd=eeg?.spread?.[name],range=key==='survey'?intervals[name]:Number.isFinite(sd)?[Math.max(1,values[name]-sd),Math.min(5,values[name]+sd)]:null;
   if(range){const lo=seriesPoint(i,range[0]*28),hi=seriesPoint(i,range[1]*28),dx=-Math.sin(angle(i))*4,dy=Math.cos(angle(i))*4;node('path',{d:`M${lo}L${hi}M${lo[0]-dx},${lo[1]-dy}L${lo[0]+dx},${lo[1]+dy}M${hi[0]-dx},${hi[1]-dy}L${hi[0]+dx},${hi[1]+dy}`,stroke:color,'stroke-width':2,'stroke-dasharray':key==='eeg'?'3 2':'none',fill:'none'})}
   const dot=node('circle',{cx:p[0],cy:p[1],r:4,fill:color}),title=document.createElementNS(ns,'title');title.textContent=`${name} · ${key}: ${values[name].toFixed(2)}${range?' · '+(key==='survey'?'95% item-mean interval ':'hypothetical profile ±1 SD ')+range.map(v=>v.toFixed(2)).join('–'):''}`;dot.append(title);
  });
 }
 if(Object.keys(intervals).length)host.append(personalElement('small','Survey whiskers: exploratory 95% item-mean intervals','personality-interval-note'));
}
function drawEnneagramCircle(host,domains,survey,eeg,choices){drawPersonalityCircle(host,domains,survey,eeg,{},'enneagram')}
function sampleSpread(values){if(values.length<2)return null;const mean=values.reduce((a,b)=>a+b,0)/values.length;return Math.sqrt(values.reduce((a,b)=>a+(b-mean)**2,0)/(values.length-1))}
function drawPersonalityBars(host,domains,survey,eeg,spread,choices){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 720 390');svg.setAttribute('role','img');svg.setAttribute('aria-label','Personality scores, survey and synthetic EEG match, on a one to five scale');svg.style.width='100%';host.append(svg);
 const node=(tag,attrs,text)=>{const n=document.createElementNS(svg.namespaceURI,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(text!==undefined)n.textContent=text;svg.append(n);return n};
 const left=45,right=625,top=30,bottom=235,y=v=>bottom-(v-1)/4*(bottom-top),step=(right-left)/domains.length,active=['survey','eeg'].filter(k=>choices[k].checked),width=Math.min(24,step/(active.length+1));
 node('text',{x:6,y:16,fill:'currentColor','font-size':12},'Score');
 for(let v=1;v<=5;v++){node('line',{x1:left,x2:right,y1:y(v),y2:y(v),stroke:'#e2e7ec'});node('text',{x:31,y:y(v)+4,'text-anchor':'end',fill:'#687c8e','font-size':12},v)}
 domains.forEach((name,i)=>{const center=left+step*(i+.5);node('text',{x:center-10,y:bottom+20,transform:`rotate(45 ${center-10} ${bottom+20})`,fill:'currentColor','font-size':12},name);
 active.forEach((key,j)=>{const value=(key==='survey'?survey:eeg)?.[name];if(!Number.isFinite(value))return;const x=center+(j-(active.length-1)/2)*width-width*.42,sd=(key==='survey'?spread:eeg?.spread)?.[name];const rect=node('rect',{x,y:y(value),width:width*.84,height:Math.max(1,bottom-y(value)),rx:2,fill:key==='survey'?'#587c9f':'#d6b657'});const title=document.createElementNS(svg.namespaceURI,'title');title.textContent=`${name}: ${key} ${value.toFixed(2)}${Number.isFinite(sd)?' ± '+sd.toFixed(2)+' SD':' (spread unavailable)'}`;rect.append(title);
 if(Number.isFinite(sd)){const cx=x+width*.42,hi=y(Math.min(5,value+sd)),lo=y(Math.max(1,value-sd));node('path',{d:`M${cx} ${hi}V${lo}M${cx-4} ${hi}H${cx+4}M${cx-4} ${lo}H${cx+4}`,stroke:'#344d61','stroke-width':1.4,fill:'none'})}
 });});
}

let feedbackState={},feedbackSound=null,feedbackVolume=.15;
function configureFeedback(kind,onSave=null,initial=null){
 const dialog=personalElement('dialog',undefined,'feedback-customizer');dialog.setAttribute('tabindex','-1');dialog.setAttribute('aria-label','Customize feedback');dialog.append(personalElement('h2','Customize feedback'));
 const bands=[['Theta',4,8],['Alpha',8,13],['Low beta',13,20],['High beta',20,30]];
 const graphSection=personalElement('section',undefined,'feedback-frequency-setup'),plot=document.createElement('canvas');plot.id='feedbackBandSpectrum';plot.height=180;plot.setAttribute('aria-label','Live power spectrum. Click or drag to select a training band.');
 graphSection.append(personalElement('h3','1 · Select the band to train'),personalElement('p','Drag across the spectrum or choose a band.'),plot);
 const range=initial?.range||bands[initial?.band??1].slice(1),low=document.createElement('input'),high=document.createElement('input');
 const bandLabel=personalElement('output'),bandButtons=personalElement('div',undefined,'feedback-band-presets'),rangeControls=personalElement('div',undefined,'feedback-range-controls');
 low.value=range[0];high.value=range[1];
 const changeRange=(lo,hi)=>{low.value=lo.toFixed(2);high.value=hi.toFixed(2);bandLabel.textContent=`${lo.toFixed(2)}–${hi.toFixed(2)} Hz`;[...bandButtons.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(lo===bands[i][1]&&hi===bands[i][2])))};
 bands.forEach(([name,lo,hi])=>bandButtons.append(personalButton(name,()=>changeRange(lo,hi))));low.oninput=high.oninput=()=>{bandLabel.textContent=`${low.value}–${high.value} Hz`};graphSection.append(bandLabel,bandButtons);
 dialog.append(graphSection);
 const channelSection=personalElement('section',undefined,'feedback-electrode-setup');channelSection.append(personalElement('h3','2 · Select the electrodes to train'));
 const selected=new Set(initial?.channels||['TP9','AF7','AF8','TP10']),map=createHeadsetMap('Select training electrodes');map.classList.add('feedback-headset');
 const refreshChannels=()=>{map.querySelectorAll('[data-electrode]').forEach(node=>{const on=selected.has(node.dataset.electrode);node.setAttribute('aria-pressed',String(on));node.classList.toggle('training-excluded',!on);node.setAttribute('aria-label',(on?'Included: ':'Include this electrode: ')+node.dataset.electrode)})};
 map.querySelectorAll('[data-electrode]').forEach(node=>{const hit=document.createElementNS('http://www.w3.org/2000/svg','rect'),coords={TP9:[18,78,50,60],AF7:[56,8,44,50],AF8:[140,8,48,50],TP10:[174,78,60,60]}[node.dataset.electrode];['x','y','width','height'].forEach((name,i)=>hit.setAttribute(name,coords[i]));hit.setAttribute('fill','transparent');hit.setAttribute('pointer-events','all');node.prepend(hit);const ring=document.createElementNS('http://www.w3.org/2000/svg','circle'),dot=node.querySelector('.electrode-glow');ring.setAttribute('cx',dot.getAttribute('cx'));ring.setAttribute('cy',dot.getAttribute('cy'));ring.setAttribute('r','17');ring.classList.add('training-selection-ring');node.prepend(ring);node.setAttribute('role','button');node.setAttribute('tabindex','0');node.setAttribute('aria-label',node.dataset.electrode);const toggle=()=>{const ch=node.dataset.electrode;selected.has(ch)?selected.delete(ch):selected.add(ch);refreshChannels()};node.onclick=toggle;node.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle()}}});refreshChannels();channelSection.append(personalElement('p','Green circle = included. Click an electrode to include or exclude it.'),map);dialog.append(channelSection);
 const direction=document.createElement('select');for(const [value,label]of [[1,'Increase power'],[-1,'Decrease power']]){const option=personalElement('option',label);option.value=value;direction.append(option)}direction.value=initial?.direction??1;const target=personalElement('label','Target');target.append(direction);dialog.append(target);


 const error=personalElement('p');error.setAttribute('role','status');const controls=personalElement('div',undefined,'feedback-dialog-actions');controls.append(personalButton('Save feedback settings',()=>{if(!selected.size){error.textContent='Select at least one electrode.';return}const lo=+low.value,hi=+high.value;if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo<1||hi>40||hi-lo<.05){error.textContent='Choose a range from 1 to 40 Hz, at least 0.05 Hz wide.';return}const config={band:4,range:[lo,hi],channels:[...selected],direction:+direction.value};if(onSave)onSave(config);dialog.close()}),personalButton('Cancel',()=>dialog.close()));dialog.append(error,controls);
 let frame=0;const draw=()=>{if(!dialog.open)return;const data=smoothSpectrum(state?.stale?null:state?.live_spectra?.['8'],'feedback-preview');drawCombinedSpectrum(data,plot.id,[...selected],'',true,{training:true});const ctx=plot.getContext('2d'),w=plot.clientWidth,l=48,r=w-15,t=38,b=144,lo=+low.value,hi=+high.value;ctx.fillStyle='#497bad25';ctx.fillRect(l+lo/40*(r-l),t,(hi-lo)/40*(r-l),b-t);ctx.strokeStyle='#497bad';ctx.strokeRect(l+lo/40*(r-l),t,(hi-lo)/40*(r-l),b-t);frame=requestAnimationFrame(draw)};
 const frequencyAt=e=>{const box=plot.getBoundingClientRect();return Math.max(1,Math.min(40,(e.clientX-box.left-48)/(box.width-63)*40))};let anchor=null;
 plot.onpointerdown=e=>{e.preventDefault();anchor=frequencyAt(e);plot.setPointerCapture(e.pointerId)};
 plot.onpointermove=e=>{if(anchor!==null&&plot.hasPointerCapture(e.pointerId)){const hz=frequencyAt(e);changeRange(Math.min(anchor,hz),Math.max(anchor,hz))}};
 plot.onpointerup=plot.onpointercancel=e=>{anchor=null;if(plot.hasPointerCapture(e.pointerId))plot.releasePointerCapture(e.pointerId)};
 dialog.addEventListener('close',()=>{cancelAnimationFrame(frame);dialog.remove()});document.body.append(dialog);dialog.showModal();dialog.focus({preventScroll:true});dialog.scrollTop=0;changeRange(+low.value,+high.value);draw();
}
function stopFeedbackAudio(){if(feedbackSound){for(const node of feedbackSound.sources){try{node.stop()}catch{}}feedbackSound.master.disconnect();feedbackSound=null}}
function feedbackSoundControls(){
 const row=personalElement('div',undefined,'feedback-sound-controls'),mute=personalButton('Mute',async()=>{if(personalCueAudio)await personalCueAudio.resume();ensureFeedbackAudio();feedbackVolume=feedbackVolume?0:+volume.value||.15;mute.textContent=feedbackVolume?'Mute':'Enable sound';if(feedbackSound)feedbackSound.master.gain.setTargetAtTime(feedbackVolume,personalCueAudio.currentTime,.1)}),volume=document.createElement('input');volume.type='range';volume.min=0;volume.max=.3;volume.step=.01;volume.value=feedbackVolume;volume.setAttribute('aria-label','Feedback volume');volume.oninput=()=>{feedbackVolume=+volume.value;mute.textContent=feedbackVolume?'Mute':'Enable sound';if(feedbackSound)feedbackSound.master.gain.setTargetAtTime(feedbackVolume,personalCueAudio.currentTime,.1)};
 const style=document.createElement('select');style.setAttribute('aria-label','Feedback visual');for(const text of ['Glow','Ripples'])style.append(personalElement('option',text));style.onchange=()=>$('personalOrb')?.classList.toggle('feedback-ripples',style.value==='Ripples');row.append(mute,volume,style);return row;
}
function ensureFeedbackAudio(){
 if(feedbackSound||!personalCueAudio||personalCueAudio.state!=='running')return;
 const a=personalCueAudio,master=a.createGain(),rainGain=a.createGain(),filter=a.createBiquadFilter(),noise=a.createBufferSource(),buffer=a.createBuffer(1,a.sampleRate*2,a.sampleRate),data=buffer.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
 noise.buffer=buffer;noise.loop=true;filter.type='lowpass';filter.frequency.value=1200;rainGain.gain.value=0;master.gain.value=feedbackVolume;noise.connect(filter);filter.connect(rainGain);rainGain.connect(master);master.connect(a.destination);noise.start();feedbackSound={master,rainGain,sources:new Set([noise])};
}
function feedbackCue(type){
 ensureFeedbackAudio();if(!feedbackSound)return;const a=personalCueAudio,t=a.currentTime;
 // All cues share the same bounded volume and mute control.
 const tones=type==='gong'?[[165,1],[277,.4],[383,.2]]:[[110,.4],[220,.2]];
 for(const [frequency,level]of tones){const o=a.createOscillator(),g=a.createGain();o.type=type==='gong'?'sine':'sawtooth';o.frequency.value=frequency;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.25*level,t+.025);g.gain.exponentialRampToValueAtTime(.0001,t+(type==='gong'?1.8:.35));o.connect(g);g.connect(feedbackSound.master);feedbackSound.sources.add(o);o.onended=()=>{feedbackSound?.sources.delete(o);o.disconnect();g.disconnect()};o.start(t);o.stop(t+2)}
}
function trainingFeedback(r){
 const config=r.feedback||{band:1,channels:['TP9','AF7','AF8','TP10'],direction:1},clip=r.recent_clips?.at(-1),baseline=r.summary?.phases?.Baseline||{},values=[];
 if(clip&&(!r.server_time||r.server_time-clip.time<4)&&clip.phase===r.phase)for(const ch of config.channels){const value=clip.power?.[ch]?.[config.band],ref=baseline[ch];if(Number.isFinite(value)&&ref?.n>=5&&Number.isFinite(ref.db?.[config.band]))values.push({ch,delta:config.direction*(value-ref.db[config.band]),sd:Math.max(1,ref.sd?.[config.band]||1)})}
 const delta=values.length?values.reduce((a,b)=>a+b.delta,0)/values.length:null;
 const contactLost=Boolean(clip)&&(!r.server_time||r.server_time-clip.time<4)&&clip.phase===r.phase&&r.phase_elapsed>4&&!config.channels.some(ch=>Number.isFinite(clip.power?.[ch]?.[config.band]));
 return {clip,values,delta,contactLost,level:delta===null?0:Math.max(0,Math.min(1,.5+delta/12)),deviant:values.length>0&&values.every(v=>v.delta<-Math.max(6,3*v.sd))};
}
function updateTrainingFeedback(r){
 const f=trainingFeedback(r),orb=$('personalOrb'),label=$('personalFeedback'),band=(r.feedback||{}).band??1;orb.classList.remove('breathing');orb.style.transition='opacity 1s linear, box-shadow 1s linear';ensureFeedbackAudio();
 if(r.phase==='Baseline'){orb.style.opacity='.25';label.textContent='Keep still with your eyes open';if(feedbackSound)feedbackSound.rainGain.gain.setTargetAtTime(0,personalCueAudio.currentTime,.2);return}
 orb.style.opacity=String(f.delta===null?.15:.1+.9*f.level);if(feedbackSound)feedbackSound.rainGain.gain.setTargetAtTime(f.delta===null?0:f.level*.35,personalCueAudio.currentTime,.25);
 label.textContent=f.delta===null?'Waiting for usable selected electrodes…':`Target-band power · ${r.feedback?.range?r.feedback.range.join('–')+' Hz':['Theta','Alpha','Low beta','High beta'][band]} · ${f.delta>=0?'+':''}${f.delta.toFixed(1)} dB toward target · ${f.values.map(v=>v.ch).join(' / ')}`;
 if(!f.clip||feedbackState.time===f.clip.time)return;const gap=feedbackState.time?f.clip.time-feedbackState.time:2;feedbackState.time=f.clip.time;if(gap>3){feedbackState.bad=0;feedbackState.deviant=0}
 // Count distinct, consecutive clips; repeated status polls cannot trigger a cue.
 feedbackState.bad=f.contactLost?(feedbackState.bad||0)+1:0;feedbackState.deviant=f.deviant?(feedbackState.deviant||0)+1:0;
 if(feedbackState.bad>=4&&f.clip.time-(feedbackState.lastContact||-1e12)>30){feedbackCue('contact');feedbackState.lastContact=f.clip.time}
 if(feedbackState.deviant>=2&&f.clip.time-(feedbackState.lastGong||-1e12)>20){feedbackCue('gong');feedbackState.lastGong=f.clip.time}
}


function drawTrainingSpectrum(){
 const plot=$('trainingLiveSpectrum');if(!plot||plot.hidden||!personalBusy||!plot.isConnected||document.body.classList.contains('eeg-view-hidden'))return;
 const data=smoothSpectrum(state?.stale?null:state?.live_spectra?.['8'],'training-live');drawCombinedSpectrum(data,plot.id,personalLast?.feedback?.channels||boot.channels,'',true,{training:true});
}

window.addEventListener('pagehide',stopFeedbackAudio);
