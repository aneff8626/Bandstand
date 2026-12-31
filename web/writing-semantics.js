/* Small, local vocabulary classifier of EEG-retrieved text. Not a validated semantic EEG decoder. */
const writingCategoryLexicon={
 Topic:{'Work & study':['work','job','meeting','project','class','student','students','teach','teaching','school','study','exam','assignment','research','lecture'], 'Technology':['computer','software','code','app','data','model','eeg','electrode','electrodes','brain','signal','algorithm','python'], 'Relationships':['friend','friends','family','mother','father','partner','love','relationship','together','children'], 'Everyday plans':['today','tomorrow','weekend','dinner','lunch','travel','home','shopping','schedule','appointment','visit'], 'Arts & interests':['music','movie','book','reading','art','game','sport','band','song','film'], 'Feelings & wellbeing':['feel','feeling','happy','sad','worried','tired','stress','sleep','anxious','excited','calm']},
 Purpose:{'Asking':['how','why','what','where','when','whether','question','could you','can you'], 'Explaining':['because','means','example','therefore','since','reason','that is','which means'], 'Planning':['will','plan','going to','next','tomorrow','should','intend','need to'], 'Evaluating':['good','bad','better','worse','useful','prefer','like','dislike','best','problem'], 'Recalling':['remember','yesterday','last week','used to','previously','earlier'], 'Requesting':['please','help','send','make','show','add','remove','change','implement']},
 Perspective:{'Self':['i','me','my','mine','myself'], 'Other people':['you','your','he','she','they','their','him','her'], 'Shared':['we','our','us','together'], 'General':['people','someone','everyone','anyone','one','human','humans']},
 'Time focus':{'Past':['yesterday','previously','earlier','last week','remember','used to'],'Present':['now','currently','today','at the moment'],'Future':['tomorrow','next week','will','plan','planning','going to','soon']},
 Emotion:{'Enthusiasm':['excited','exciting','enjoy','love','delighted','enthusiastic'],'Frustration':['frustrated','annoyed','irritated','frustrating','hate'],'Concern':['worried','worry','anxious','afraid','concerned'],'Calm':['calm','relaxed','peaceful','comfortable','content']},
 'Work / personal':{'Work':['work','job','meeting','project','class','student','students','lecture','grading','research','colleague','department','committee','syllabus'],'Personal':['family','friend','friends','partner','children','home','dinner','weekend','holiday','vacation','hobby']},
 'Work function':{'Lecture prep':['lecture','lectures','slides','syllabus','lesson','teaching','class prep'],'Grading':['grade','grades','grading','rubric','feedback','marking','exam','assignments'],'Research':['research','study','dataset','analysis','experiment','hypothesis','manuscript','publication'],'Reading / learning':['reading','read','learning','learn','article','paper','chapter','book'],'Emails':['email','emails','inbox','reply','replied','recipient','subject line'],'Administrative':['administrative','admin','paperwork','form','forms','budget','committee','department','scheduling'],'Meetings / mentoring':['meeting','meetings','mentoring','mentor','advising','office hours','supervision'],'Coding / development':['code','coding','debug','debugging','software','implement','implementation','app','python']},
 Tone:{'Positive':['happy','great','love','excellent','good','excited','enjoy'], 'Concerned':['worried','concern','concerned','afraid','problem','risk','difficult'], 'Uncertain':['maybe','perhaps','might','unsure','possibly','guess'], 'Directive':['must','need','please','ensure','remove','change','implement']}
};
function classifyWritingMatches(matches){
 const unique=[...new Map((matches||[]).filter(m=>typeof m.text==='string'&&Number.isFinite(m.similarity)&&m.similarity>0).map(m=>[m.text.toLowerCase().trim(),m])).values()].slice(0,5),result={};
 for(const [dimension,labels]of Object.entries(writingCategoryLexicon)){
  const scores=new Map(),support=new Map();
  for(const m of unique){const normalized=' '+(m.text.toLowerCase().match(/[a-z]+/g)||[]).join(' ')+' ';const hits=Object.entries(labels).map(([label,words])=>[label,words.filter(word=>normalized.includes(' '+word+' ')).length]).filter(([,n])=>n>0),total=hits.reduce((n,[,v])=>n+v,0);
   for(const [label,n]of hits){scores.set(label,(scores.get(label)||0)+m.similarity*n/total);support.set(label,(support.get(label)||0)+1)}
  }
  const ranked=[...scores].filter(([label])=>support.get(label)>=2).sort((a,b)=>b[1]-a[1]);const max=ranked[0]?.[1]||1;
  result[dimension]=ranked.slice(0,3).map(([label,score])=>({label,strength:score/max,support:support.get(label)}));
 }
 return result;
}
let writingPrivate=false,writingSemanticKey='',writingPrivateInitialized=false;
function setWritingPrivacy(hidden){
 writingPrivate=!!hidden;document.body.classList.toggle('writing-private',writingPrivate);try{localStorage.setItem('bandstand-hide-writing',String(writingPrivate))}catch{}
 const b=$('writingPrivacy');if(b){b.textContent=writingPrivate?'Show private text':'Hide private text';b.setAttribute('aria-pressed',String(writingPrivate))}if(typeof renderTyping==='function')renderTyping();
}
function initWritingHierarchy(){
 if($('writingPrivacy')||!$('writingRun'))return;
 if(!writingPrivateInitialized){try{writingPrivate=localStorage.getItem('bandstand-hide-writing')==='true'}catch{}writingPrivateInitialized=true;document.body.classList.toggle('writing-private',writingPrivate)}
 const run=$('writingRun'),recording=personalElement('div',undefined,'writing-recording-heading'),privacy=personalButton(writingPrivate?'Show private text':'Hide private text',()=>setWritingPrivacy(!writingPrivate));privacy.id='writingPrivacy';privacy.setAttribute('aria-pressed',String(writingPrivate));privacy.title='Hides writing and source names on screen. Recording continues; semantic categories remain visible.';const back=personalButton('Back to setup',()=>journeyGo('setup'));back.id='writingReturnSetup';recording.append(personalElement('h2','Recording'),back,privacy);run.prepend(recording);
 const session=personalElement('section',undefined,'writing-session');session.id='writingSession';const metrics=personalElement('div');metrics.id='writingSessionMetrics';const preview=personalElement('div');preview.id='writingSessionPreview';session.append(metrics,preview);run.append(session);
 const prediction=document.querySelector('.prediction-panel'),eyebrow=prediction.querySelector('.eyebrow');eyebrow.textContent='Live inference';
 const head=personalElement('div',undefined,'writing-inference-heading');eyebrow.before(head);
 const help=headsetTextHelp('Live inference',[personalElement('p','These categories summarize historical phrases retrieved using EEG, prior writing and available headset signals. A local vocabulary classifier requires support from at least two distinct matches. Bars show relative match support, not probabilities or validated category accuracy. Completed phrases can inform the next prediction. The model updates between keystrokes. Accuracy during silent thought has not been established. Visible categories are held for at least 10 seconds. No generative LLM or network request is added.'),personalElement('p','Hide private text conceals the editor, captured excerpts and app names on screen. Recording continues. Broad semantic labels remain visible and may still reveal meaning.')]);eyebrow.remove();head.append(help);
 const activity=personalElement('span',undefined,'writing-eeg-activity');activity.id='writingInferenceActivity';activity.setAttribute('role','status');activity.innerHTML='<svg viewBox="0 0 32 20" aria-hidden="true"><path class="writing-eeg-wave" d="M-80 10H-5l3-7 5 14 4-12 3 5H100"/></svg><span>Not recording</span>';head.append(activity);
 const ranks=personalElement('div',undefined,'writing-semantic-ranks');ranks.id='writingSemanticRanks';prediction.insertBefore(ranks,$('typingPrediction'));

 $('typingPrediction').hidden=true;$('semanticCandidates').hidden=true;$('gistMatches')?.remove();
 // Retain legacy rendering targets off-screen, without a phrase-retrieval disclosure.
 const legacy=personalElement('div');legacy.hidden=true;legacy.append(prediction.querySelector('.inference-tabs'),$('inferenceHistory'));prediction.append(legacy);
 const performance=document.querySelector('.performance-panel');performance.querySelector('.eyebrow').hidden=true;
 const disclosure=personalElement('details',undefined,'writing-accuracy');disclosure.addEventListener('toggle',()=>{if(disclosure.open){typingPlotRevision=-1;renderTyping()}});disclosure.append(personalElement('summary','Decoding accuracy'),performance);
 const archive=personalElement('details',undefined,'writing-learning-history');archive.append(personalElement('summary','History'),$('typingProgress'),$('typingCounts'));
 const left=personalElement('div',undefined,'writing-inference-column');left.append(prediction,archive);
 const layout=document.querySelector('#writingAnalysis .writing-layout');layout.replaceChildren(left,disclosure);disclosure.open=true;
 const captureNote=personalElement('div',undefined,'writing-capture-note');
 captureNote.id='writingCaptureNote';captureNote.setAttribute('role','status');captureNote.hidden=true;
 const useEditor=personalButton('Save & write in Bandstand',async()=>{
  if(!state?.typing?.running||state.typing.session?.capture!=='system'||typingStarting||typingStopping||useEditor.disabled)return;
  useEditor.disabled=true;
  try{
   await stopTyping('Switched to the Bandstand editor');
   if(!state.typing?.running)await startWriting('editor');
  }catch(e){toast(e.message)}finally{useEditor.disabled=false}
 });
 useEditor.id='writingUseEditor';useEditor.hidden=true;
 metrics.after(captureNote,useEditor);
 $('typingStatus').hidden=true;
 initWritingSetup();
}
function initWritingSetup(){
 const setup=$('writingParadigm'),sequence=personalElement('ol',undefined,'setup-sequence'),participant=personalElement('li');participant.id='writingParticipantSequenceSlot';
 const instructions=personalElement('li'),details=personalElement('details',undefined,'writing-instructions'),summary=personalElement('summary'),button=personalButton('Click for instructions',()=>{});button.onclick=event=>{event.preventDefault();details.open=!details.open};button.setAttribute('aria-expanded','false');details.addEventListener('toggle',()=>button.setAttribute('aria-expanded',String(details.open)));summary.append(button);
 details.append(summary,personalElement('p','Write naturally while EEG is recorded. Choose the Bandstand editor or across-app capture, then start. Topic, purpose and perspective are tentative summaries from your personal model; early sessions may only collect training data. Stop & save when you finish. Leaving Run saves and stops recording.'));
 instructions.append(details);const start=personalElement('li');const startButton=personalButton('Start activity',()=>startWriting());startButton.id='writingBegin';startButton.className='primary';start.append($('typingModes'),$('typingAccess'),$('typingCheckAccess'),startButton);const advanced=personalElement('li'),settings=$('writingModelSettings'),settingsSummary=settings.querySelector('summary'),settingsButton=personalButton('Advanced settings',()=>{});settings.classList.add('settings-disclosure');settings.open=false;settingsButton.setAttribute('aria-controls','writingModelSettings');settingsButton.setAttribute('aria-expanded','false');settingsButton.onclick=event=>{event.preventDefault();settings.open=!settings.open};settings.addEventListener('toggle',()=>settingsButton.setAttribute('aria-expanded',String(settings.open)));settingsSummary.replaceChildren(settingsButton);advanced.append(settings);sequence.append(participant,instructions,advanced,start);
 const heading=personalElement('h2','Writing decoder'),wrap=personalElement('div',undefined,'personal-setup-sequence writing-setup-sequence');wrap.append(heading,sequence);setup.append(wrap);setup.querySelector(':scope > summary').hidden=true;
}
function arrangeWritingHierarchy(step){
 initWritingHierarchy();if(!$('writingSession'))return;
 const run=step==='run'&&typingView;
 if(run){if($('typingCapturePreview').parentElement!==$('writingSessionPreview'))$('writingSessionPreview').append($('typingCapturePreview'));if($('writingSession').nextElementSibling!==$('writingEditor'))$('writingSession').after($('writingEditor'));const controls=$('typingStop').closest('.writing-controls');if(controls&&controls.parentElement!==document.querySelector('.writing-recording-heading'))document.querySelector('.writing-recording-heading').insertBefore(controls,$('writingPrivacy'));if($('writingAnalysis').parentElement!==$('writingRun'))$('writingRun').append($('writingAnalysis'));}
 else if($('writingAnalysis').parentElement!==$('writingResults'))$('writingResults').append($('writingAnalysis'));
}
function writingInferenceStatus(d,signalStale,feed){
 if(!d.running)return {stale:true,note:'Recording stopped. Start a new activity to continue.',empty:'Not recording'};
 if(d.session?.source==='simulation')return {stale:true,note:'Synthetic EEG · interface demo, not evidence of decoding accuracy.',empty:'Synthetic EEG'};
 if(signalStale||d.signal_paused)return {stale:true,note:'EEG interrupted · recording will resume automatically when the signal returns.',empty:'Waiting for EEG'};
 const latest=d.prediction,age=Date.now()/1000-(latest?.generated_at||0),matchAge=Date.now()/1000-(feed.current?.time||0);
 if(!latest?.candidates?.length||age>15||matchAge>35)return {stale:true,note:'Recording · '+(latest?.reason||d.decoder?.reason||'collecting examples for the first inference.'),empty:'Collecting evidence'};
 return {stale:false,note:'',empty:'Unclear'};
}
function writingCaptureNotice(d){
 if(!d.running){
  return d.session?.stop_reason==='Left the Run tab'?'Saved when you left Run. Start a new recording to capture more writing.':'';
 }
 if(d.session?.capture!=='system')return '';
 const status=d.capture_status||{};
 const own=status.reason?.startsWith('Use another app');
 const reason=own?status.last_pause:status.reason;
 if(status.paused&&reason){
  const prefix=own?'Last pause · ':'';
  if(reason.startsWith('Secure input'))return own
   ?'Secure Input ended. Focus a supported text field in another app to resume.'
   :'macOS Secure Input is on. Cross-app typing will resume automatically when it clears and you return to a supported text field. You can write here instead.';
  if(reason.startsWith('Editor not exposed'))return prefix+'This editor didn’t expose a supported text field. Try TextEdit or choose “Write in Bandstand app” in Setup.';
  if(reason.startsWith('Capture access'))return prefix+'Typing access unavailable. Check Accessibility and Input Monitoring in macOS Settings.';
  return prefix+reason;
 }
 if(!d.capture_preview?.at){
  return 'Keep Run open and type in a supported text field in another app. Pasted text and dictation don’t count.';
 }
 if(!d.session_stats?.words&&!d.pending&&!d.signal_paused)return 'Text received. Type a space, a word and another space to mark a complete word.';
 return '';
}
function renderWritingSemantics(d,feed){
 if(!$('writingSemanticRanks'))return;
 $('writingReturnSetup').hidden=!!d.running;
 const synthetic=d.session?.source==='simulation';
 $('learningCurve').hidden=synthetic;$('learningCurveNote').hidden=synthetic;document.querySelector('.performance-panel h3').hidden=synthetic;
 if(synthetic){$('performanceHeadline').textContent='No accuracy score for synthetic EEG';$('performanceSummary').textContent='Use a headset to collect real training and test data.';$('typingUpdateTest').hidden=true;$('typingTestStatus').hidden=true;$('performanceBars').hidden=true;}else{$('typingUpdateTest').hidden=false;$('typingTestStatus').hidden=false;$('performanceBars').hidden=false;if(!d.decoder?.four_choice)$('performanceSummary').textContent='Collect more writing to test your decoder on held-out phrases.';}
 if(typingView&&state?.source==='simulation')$('simulationBanner').textContent='SYNTHETIC EEG · Demo recording, kept separate from your real writing data.';
 const status=writingInferenceStatus(d,!!state?.stale,feed),stale=status.stale;
 renderWritingInferenceActivity(d,!!state?.stale);
 const matches=stale?[]:(feed.current?.matches||[]),categories=classifyWritingMatches(matches),key=JSON.stringify([categories,status.empty]);
 if(writingSemanticKey!==key){writingSemanticKey=key;const host=$('writingSemanticRanks');host.replaceChildren();for(const dimension of ['Tone','Topic','Purpose','Perspective','Time focus','Emotion','Work / personal','Work function']){const group=personalElement('section');group.append(personalElement('h3',dimension));const rows=categories[dimension];if(!rows.length)group.append(personalElement('p',status.empty,'semantic-unclear'));for(const [index,row]of rows.entries()){const item=personalElement('div',undefined,'semantic-rank'+(index===0?' leading':'')),label=personalElement('span',row.label),bar=personalElement('span',undefined,'semantic-support');bar.style.setProperty('--support',row.strength);bar.setAttribute('aria-hidden','true');item.append(label,bar);group.append(item)}host.append(group)}}
 $('typingPredictionNote').textContent=status.note;$('typingPredictionNote').hidden=!status.note;
 const stats=d.session_stats||{},session=$('writingSessionMetrics');session.textContent=`${stats.words??0} ${(stats.words??0)===1?'word':'words'}${d.pending?' · '+d.pending+' pending':''} · ${stats.recent_phrases??0} recent usable phrases · ${d.running?Math.floor(Math.max(0,Date.now()/1000-(d.session?.started||Date.now()/1000))/60)+' min':'Not recording'}`;
 const note=$('writingCaptureNote'),message=writingCaptureNotice(d)||(d.sensor_warning?'Additional sensors unavailable. EEG recording continues.':d.history_warning?'Previous phrase unavailable. Headset inference continues.':'');
 if(note.textContent!==message)note.textContent=message;
 note.hidden=!message;
 $('writingUseEditor').hidden=!(d.running&&d.session?.capture==='system'&&d.capture_status?.paused&&message);
 const preview=$('typingCapturePreview');if(writingPrivate){preview.getAnimations?.().forEach(a=>a.cancel());preview.textContent=d.running?'Private text hidden · recording continues':'Private text hidden';preview.hidden=false}
 else if(d.session?.capture==='system')preview.hidden=!d.running||Boolean(message&&!d.capture_preview?.at);
 const feedback=$('typingStartFeedback');if(feedback)feedback.textContent=d.running?(d.session?.source==='simulation'?'● Recording synthetic EEG':(state?.stale||d.signal_paused)?'● EEG interrupted · will resume automatically':d.capture_status?.paused?(d.capture_status.reason?.startsWith('Use another app')?'● Recording EEG · waiting for another app':'● Recording EEG · typing paused'):'● Recording EEG')+' · '+(d.session?.capture==='system'?'Across apps':'In Bandstand'):(d.session?'Saved locally':'Ready');const begin=$('writingBegin');if(begin){begin.disabled=!!d.running||typingStarting;begin.textContent=typingStarting?'Starting…':'Start activity'}
}

// Excerpts stay local; only actual text changes restart the five-second highlight.
let writingCaptureKey='';
function renderWritingCapture(preview,last,session){
 const raw=last?.text||'',key=(session?.id||'')+'\0'+raw;
 if(!raw){preview.textContent=session?.capture==='system'?'Waiting for typing in another app…':'Ready for your writing below…';writingCaptureKey=key;return}
 const changed=key!==writingCaptureKey;writingCaptureKey=key;
 if(!changed&&preview.querySelector('.writing-captured-text'))return;
 preview.replaceChildren(document.createTextNode('Last captured: '));
 const excerpt=document.createElement('span');excerpt.className='writing-captured-text';excerpt.textContent='“'+redactPhrase(raw)+'”';
 const source=document.createElement('span');source.className='writing-capture-source';source.textContent=' · '+(last.app||'Another app');preview.append(excerpt,source);
 if(changed&&!writingPrivate&&!matchMedia('(prefers-reduced-motion: reduce)').matches)excerpt.animate([{textShadow:'0 0 10px #ce789eaa',backgroundColor:'#f2dce8'},{textShadow:'0 0 5px #ce789e55',backgroundColor:'#f2dce844',offset:.6},{textShadow:'none',backgroundColor:'transparent'}],{duration:5000});
}

// The waveform moves continuously only while usable EEG estimates remain fresh.
function writingInferenceActivity(d,signalStale,now=Date.now()/1000){
 if(!d.running)return {active:false,label:'Not recording'};
 if(signalStale||d.signal_paused)return {active:false,label:'Waiting for EEG'};
 if(d.session?.source==='simulation')return {active:false,label:'Synthetic EEG'};
 const p=d.prediction;
 if(p?.candidates?.length&&now-(p.generated_at||0)<=15)return {active:true,label:p.inputs?.length>1?'Updating · '+[...new Set(p.inputs.map(k=>({eeg:'EEG',writing:'writing',pulse:'pulse',motion:'motion'})[k]||'fNIRS'))].join(' + '):'Updating from EEG',stamp:p.generated_at};
 return {active:false,label:p?.live?'Waiting for usable EEG':'Collecting training data'};
}
function renderWritingInferenceActivity(d,signalStale){
 const el=$('writingInferenceActivity');if(!el)return;
 const activity=writingInferenceActivity(d,signalStale);
 el.classList.toggle('active',activity.active);el.querySelector('span').textContent=activity.label;
 el.title=activity.active?'New EEG estimates continue between keystrokes. Categories stay visible for at least 10 seconds.':activity.label;

}
