let typingStaleSince=null;
const inferenceFeed=createInferenceFeed();
let typingWasRunning=false,typingStarting=false,typingInferenceSession=null;
/* Free-writing acquisition. Text is sent as labels; it is never a decoder input. */
let typingAccessState=null,typingMarkerSequence=0,typingStopping=false,typingView=false,typingWord=null,typingChain=Promise.resolve(),typingDocTimer=null,typingPlotRevision=-1;
function typingEvent(body){typingChain=typingChain.then(()=>api('typing/event',body)).catch(e=>{toast(e.message);$('typingStatus').textContent='Recording issue: '+e.message});return typingChain}
function updateTypingMode(){
 if(typeof boot!=='undefined'&&boot?.capabilities?.windows_preview&&!state?.typing?.running)$('typingCapture').value='editor';
 const running=!!state?.typing?.running,system=(running?state.typing.session?.capture:$('typingCapture').value)==='system';
 $('writingEditor').hidden=system;
 for(const [id,on] of [['typingModeEditor',!system],['typingModeSystem',system]]){$(id).setAttribute('aria-pressed',String(on));$(id).disabled=running||typingStarting;$(id).textContent=running&&on?'● Recording '+(system?'across apps':'in Bandstand'):typingStarting&&on?'Starting…':id==='typingModeEditor'?'Write in Bandstand app':'Write across all apps';}
 if((typeof boot!=='undefined'&&boot?.capabilities?.windows_preview)){$('typingModeSystem').disabled=true;$('typingModeSystem').title='Not available in the Windows preview';}
 $('typingAccess').hidden=!system||!!typingAccessState?.available&&!typingAccessState?.secureInput;
 $('typingCheckAccess').hidden=!system||!window.museNative||!!typingAccessState?.available;
}
function chooseTypingMode(capture){
 if(state?.typing?.running)return;
 $('typingCapture').value=capture;updateTypingMode();
 if(capture==='system')checkTypingAccess();
}
$('typingModeEditor').onclick=()=>chooseTypingMode('editor');
$('typingModeSystem').onclick=()=>chooseTypingMode('system');
function selectTypingView(on){
 if(active)return toast('Finish the experiment before changing workspace.');
 if(state?.typing?.running&&!on)return toast('Stop the typing recording before changing workspace.');
 if(typeof arrangeWorkspace==='function')arrangeWorkspace(on?'writing':document.body.classList.contains('personal-view')?'personal':'lab');
 typingView=on;if(on)document.querySelectorAll('[data-mode]').forEach(b=>b.classList.remove('active'));document.body.classList.toggle('typing-view',on);show('typingWorkspace',on);$('typingNav').classList.toggle('active',on);
 if(on){$('modeCrumb').textContent='WRITING DECODER';$('pageTitle').textContent='Writing decoder';$('pageSubtitle').textContent='';show('developerPanel',false)}else setMode(mode);
}
function closeTypingWord(cancel=false){
 if(!typingWord)return Promise.resolve();const w=typingWord;typingWord=null;
 return typingEvent({kind:cancel?'cancel':'commit',id:w.id,text:w.text,onset:now(),edited:w.edited,unsupported:w.unsupported});
}
async function stopTyping(reason='Stopped by writer'){
 if(typingStopping)return;typingStopping=true;try{
 clearTimeout(typingDocTimer);if(state.typing?.session?.capture!=='system'){await closeTypingWord();await typingEvent({kind:'document',onset:now(),text:$('writingEditor').value});}await typingChain;
 if(state.typing?.session?.capture==='system')await api('system_typing/stop',{}).catch(()=>{});const stopped=await api('typing/stop',{reason});state.typing=stopped;$('headsetSetup').open=false;renderTyping();await checkTypingAccess();}finally{typingStopping=false}
}
// Shared by Run and Results. Never compare different test sets in one chart.
function writingComparison(report){
 const f=report?.forward,matched=f?.sensor_scores;
 const score=matched||f?.scores||report?.four_choice;
 if(!score)return {score:null,rows:[],headline:'First test pending',note:'Keep writing to collect enough phrases on separate days.'};
 const forward=!!f?.scores;
 const rows=[['Chance',.25],['Previous writing',score.text_history],['EEG alone',score.eeg]];
 if(forward)rows.push(['Writing + EEG',score.writing_eeg]);
 if(matched)rows.push(['All headset signals',score.headset],['All available info',score.all_info]);
 const best=matched?score.all_info:forward?score.writing_eeg:score.eeg;
 const title=matched?'All available info':forward?'Writing + EEG':'EEG alone';
 const headline=title+' · '+Math.round(best*100)+'% correct';
 const n=score.n;
 let note=Math.round(best*n)+' of '+n+' phrases · four choices. ';
 if(forward){
  note+=matched?'Same later-day phrases with additional sensors for every comparison. ':'Train on earlier days, test on '+f.test_days+' later days. ';
  if(!matched){
   const acquired=Math.max(0,...Object.values(f.earlier_counts||{}));
   note+='All available info pending · '+acquired+' sensor training phrases, '+(f.sensor_test_n||0)+'/16 later test phrases. ';
  }
  if(!matched&&f.with_history<n)note+='Previous writing available for '+f.with_history+' phrases. Otherwise the text baseline uses the training average and the combined model uses EEG.';
  if(matched)note+='Writing + EEG across all '+f.scores.n+' later phrases · '+Math.round(100*f.scores.writing_eeg)+'%.';
 }else note+='Earlier time-block test. Update the test after recording on different days for combined scores.';
 return {score,rows,headline,note};
}
function renderTyping(){
 const d=state?.typing;if(!d)return;const running=d.running;updateTypingMode();const feedback=$('typingStartFeedback');if(feedback&&running)feedback.textContent=(d.capture_status?.paused?'● EEG recording · typing paused · ':'● Recording · ')+Math.floor(Math.max(0,Date.now()/1000-(d.session?.started||Date.now()/1000))/60)+' min · '+(d.lifetime_words??d.total??0)+' dataset words · '+(d.semantic_phrases||0)+' phrases · '+(d.session?.capture==='system'?'Across apps':'In Bandstand')+' · saved automatically';if(feedback&&!running&&typingWasRunning)feedback.textContent='Recording saved. Choose where to write to start a new session.';updateWritingSignalGuard(d,!!state.stale);

 $('typingExport').disabled=running||!d.session;
 $('typingStart').textContent=running?(d.capture_status?.paused?'Keystroke monitoring paused':'Keystroke monitoring in progress'):'Start activity';
 const preview=$('typingCapturePreview');if(preview){preview.hidden=!running;const last=d.session?.capture==='system'?d.capture_preview:{text:$('writingEditor').value.slice(-160),app:'Bandstand',at:Date.now()/1000};if(typeof renderWritingCapture==='function')renderWritingCapture(preview,last,d.session);else preview.textContent=last?.text?'Last captured: “'+redactPhrase(last.text)+'” · '+(last.app||'Another app'):'Waiting for writing…';}
 $('typingRestart').textContent=running?'Save session & continue':'Continue recording';
 $('typingRequirements').textContent=typingAccessState?.available?'Typing access available.':'Enable typing access to record across apps.';
 $('typingStart').disabled=running||active||!!state.developer?.recording;show('typingStop',true);$('typingStop').disabled=!running;$('typingWindow').disabled=running;
 $('typingStatus').textContent=running?'Recording locally · space or Enter completes a word':d.session?(d.session.stop_reason||'Recording saved locally'):'Ready when you are';
 $('writingEditor').readOnly=!running||d.session?.capture==='system';
 for(const id of ['typingHistory','typingDelay','typingCapture']){$(id).disabled=running||typingStarting;}
 if(running&&d.session?.capture==='system'){
  const capture=d.capture_status||{},paused=!!capture.paused;
  $('typingStatus').textContent=(paused?'EEG recording · typing paused: ':'')+(capture.reason||'Recording EEG · type in another app');
  $('typingStatus').classList.toggle('capture-paused',paused);
 }else $('typingStatus').classList.remove('capture-paused');
 $('typingCounts').textContent=`${d.accepted} usable · ${d.rejected} excluded · ${d.pending} pending`;
 $('typingPrediction').textContent=(d.prediction?.word?redactPhrase(d.prediction.word):null)||(d.decoder?.ready?'No confident estimate':'Collecting evidence');
 $('typingPredictionNote').textContent=d.prediction?.reason||d.decoder?.reason||'No EEG prediction yet.';
 const r=d.decoder;$('typingEvidence').textContent=r?.accuracy!==undefined?`Later-block accuracy ${(r.accuracy*100).toFixed(1)}% · balanced ${(r.balanced_accuracy*100).toFixed(1)}% · chance ${(r.chance*100).toFixed(1)}% · majority ${(r.majority_accuracy*100).toFixed(1)}% · ${r.validation_trials} validation words. ${r.reason}`:r?.reason||'';
 if(r?.kind==='semantic')$('typingEvidence').textContent=r.cosine!==undefined?`${r.training_phrases} live-model training phrases · ${r.validation_trials} held-out phrases · EEG cosine ${r.cosine.toFixed(3)} · text-history baseline ${r.text_history_baseline.toFixed(3)} · quality baseline ${r.mask_baseline.toFixed(3)} · gain over strongest baseline ${r.gain.toFixed(3)}. ${r.reason}`:r.reason;
 if(d.session?.id!==typingInferenceSession){typingInferenceSession=d.session?.id;inferenceFeed.reset()}
 if(state.stale||d.signal_paused)inferenceFeed.reset();
 const feed=inferenceFeed.update((state.stale||d.signal_paused)?null:d.prediction,performance.now());
 if(feed.current){$('typingPrediction').textContent=feed.current.gist?redactPhrase(feed.current.gist):'Meaning unclear';$('typingPredictionNote').textContent=(feed.current.validated?'Exploratory':'Ultra-tentative · unvalidated')+' · similarity '+feed.current.score.toFixed(3)+' · '+(running?'Receiving live EEG matches':'Recording stopped; last match shown')+'. Similarity is not probability.';}
 $('semanticCandidates').textContent=feed.mode==='best'?'Stronger or repeated matches, held for reading time plus up to 5 seconds.':'All received matches in history; the headline stays long enough to read.';
 const details=$('gistMatches');if(details){const key=JSON.stringify(feed.current?.matches||[]);if(details.dataset.key!==key){details.dataset.key=key;const list=$('gistMatchList');list.replaceChildren(...(feed.current?.matches||[]).map(m=>{const p=document.createElement('p');p.textContent=redactPhrase(m.text)+' · similarity '+m.similarity.toFixed(3);return p}));}}
 const historyKey=feed.mode+JSON.stringify(feed.previous.map(x=>[redactPhrase(x.text),x.time]));
 if($('inferenceHistory').dataset.key!==historyKey){$('inferenceHistory').dataset.key=historyKey;$('inferenceHistory').replaceChildren(...feed.previous.map(item=>{const row=document.createElement('div');const phrase=document.createElement('p');phrase.textContent=item.gist?redactPhrase(item.gist):'Meaning unclear';const meta=document.createElement('small');meta.textContent=new Date(item.time*1000).toLocaleTimeString()+' · similarity '+item.score.toFixed(3);row.append(phrase,meta);return row}));}
 renderLearningCurve(r?.learning_curve);
 $('typingUpdateTest').disabled=!!d.fitting;
 $('typingUpdateTest').textContent=d.fitting?'Updating test…':'Update test';
 $('typingTestStatus').textContent=(r?.evaluated_at?'Last updated '+new Date(r.evaluated_at*1000).toLocaleTimeString()+'. ':'')+'Automatically checks every 5 minutes when enough new data are available. Repeated tests are exploratory; accuracy may rise or fall.';
 const {score,rows:comparisons,headline,note}=writingComparison(r);
 $('typingProgress').textContent=`${d.lifetime_words??d.total} words recorded · ${d.semantic_phrases||0} phrases indexed for cumulative training · ${d.session_count??0} sessions · ${(d.recording_minutes||0).toFixed(1)} minutes recording${d.fitting?' · Updating model…':''}`;
 $('performanceHeadline').textContent=headline;
 $('performanceSummary').textContent=note+(score?.chance_range?' Shaded band shows the 95% range for independent guesses.':'');
 $('performanceBars').replaceChildren(...comparisons.map(([label,value])=>{const row=document.createElement('div');row.className='performance-row'+(label==='Chance'?' random-baseline':'');const name=document.createElement('span');name.textContent=label;const bar=document.createElement('progress');bar.max=1;bar.value=value;bar.setAttribute('aria-label',label+': '+Math.round(value*100)+' percent correct');const n=document.createElement('strong');n.textContent=Math.round(value*100)+'%';const track=document.createElement('div');track.className='performance-track';track.append(bar);if(score.chance_range){const band=document.createElement('span');band.className='chance-band';band.style.left=(score.chance_range.low*100)+'%';band.style.width=((score.chance_range.high-score.chance_range.low)*100)+'%';band.title='95% range expected from independent random guesses';track.append(band);if(label!=='Chance'){const above=Math.round(value*score.n)>=score.chance_range.minimum_above;row.classList.add(above?'above-chance':'within-chance')}}else if(label!=='Chance'){row.classList.add('within-chance')}row.append(name,track,n);return row}));
 $('typingStorage').textContent=d.session?`Saved in data/typing/${d.session.id} · EEG, headset features, writing and word epochs`:'Ready for a new recording.';
 if(running){$('source').disabled=true;$('start').disabled=true;$('developerStart').disabled=true;if($('developerFree'))$('developerFree').disabled=true}
 if(!running&&typingWasRunning){api('system_typing/stop',{}).catch(()=>{});notifyWritingStopped(d.session?.stop_reason||'Recording ended',d.session?.id,false,d.session_stats?.words)}
 if(running&&!typingWasRunning)dismissWritingStopNotice();typingWasRunning=running;
 if(typeof renderWritingSemantics==='function')renderWritingSemantics(d,feed);

}
$('typingNav').onclick=()=>selectTypingView(true);
document.querySelectorAll('[data-mode]').forEach(b=>b.addEventListener('click',()=>{if(typingView)selectTypingView(false)}));
async function checkTypingAccess(){
 if(!window.museNative){typingAccessState={available:false,reason:'Across-app capture requires the Bandstand desktop app.'};}
 else try{typingAccessState=await api('system_typing/status',{});}catch(e){typingAccessState={available:false,reason:'Could not check typing access: '+e.message+'. Quit and reopen Bandstand, then try again.'};}
 const p=typingAccessState;
 $('typingAccess').hidden=!!p.available;
 $('typingAccess').textContent=p.available?(p.secureInput?'macOS Secure Input is on. Choose “Write in Bandstand app” to record words now. Across-app typing will wait until Secure Input clears.':''):(window.museNative?'Typing access needed. Enable '+(!p.accessibility?'Accessibility':'Input Monitoring')+' in macOS Settings, then return to Bandstand.':p.reason);
 $('typingCheckAccess').hidden=!window.museNative||!!p.available;
 $('typingCheckAccess').textContent=p.accessibility?'Open Input Monitoring':'Open Accessibility';
 updateTypingMode();

}
async function enableTypingAccess(){if(!window.museNative||typingAccessState?.available)return checkTypingAccess();try{await api('system_typing/request_access',{});await checkTypingAccess()}catch(e){toast(e.message)}}
$('typingCheckAccess').onclick=enableTypingAccess;
window.addEventListener('focus',()=>checkTypingAccess());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkTypingAccess()});
async function startWriting(capture=$('typingCapture').value){
 if(typingStarting||state?.typing?.running)return;
 typingStarting=true;updateTypingMode();
 let started=false;
 const feedback=$('typingStartFeedback');if(feedback)feedback.textContent='Checking recording readiness…';
 try{
  if(active||state?.developer?.recording||personalBusy)throw new Error('Stop the current activity before starting a writing recording.');
  if(!await ensureWritingEEG())return;
  chooseTypingMode(capture);
  if(capture==='system'){await checkTypingAccess();if(!typingAccessState?.available)throw new Error(typingAccessState?.reason||'Enable typing access first.');}
  await syncClock();
  const recording=await api('typing/start',{window:'context',history:Number($('typingHistory').value),delay:Number($('typingDelay').value),capture,synthetic:state.source==='simulation'});state.typing=recording;started=true;if(typeof journeySetStep==='function'){journeyRun=true;journeySetStep('run')};
  typingWord=null;typingPlotRevision=-1;clearTimeout(typingDocTimer);
  if(capture==='system'){
   const result=await api('system_typing/start',{});if(!result.active)throw new Error(result.reason||'Typing capture could not start.');
  }else{
   const el=$('writingEditor');el.value='';el.readOnly=false;el.hidden=false;el.focus();el.setSelectionRange(0,0);
   await typingEvent({kind:'document',onset:now(),text:''});
  }
  if(feedback)feedback.textContent=capture==='system'?(typingAccessState?.secureInput?'EEG recording · cross-app typing paused by macOS':'Recording EEG · waiting for another app'):'Recording EEG and writing below. Text saves automatically.';
 }catch(e){
  if(started){if(capture==='system')await api('system_typing/stop',{}).catch(()=>{});const stopped=await api('typing/stop',{reason:'Capture could not start'});state.typing=stopped;}
  if(feedback)feedback.textContent=e.message;toast(e.message);
  if(/headset|EEG/i.test(e.message)){$('headsetSetup').open=true;$('headsetSetup').scrollIntoView({behavior:'smooth'});}
 }finally{typingStarting=false;renderTyping();}
}
$('typingStart').hidden=true;
$('typingStart').onclick=()=>startWriting();
$('typingStop').onclick=()=>stopTyping().catch(e=>toast(e.message));
$('writingEditor').addEventListener('beforeinput',e=>{
 if(!state?.typing?.running||state.typing.session?.capture==='system')return;const el=e.target,onset=now(),atEnd=el.selectionStart===el.value.length&&el.selectionEnd===el.value.length;
 const direct=e.inputType==='insertText'&&!e.isComposing&&e.data&&e.data.length===1;
 if(!typingWord&&direct&&!/\s/u.test(e.data)&&atEnd&&(!el.value.length||/\s/u.test(el.value.at(-1)))){
  typingWord={id:globalThis.crypto?.randomUUID?crypto.randomUUID():'word-'+Date.now().toString(36)+'-'+(++typingMarkerSequence),start:el.value.length,text:'',edited:false,unsupported:false};typingEvent({kind:'onset',id:typingWord.id,onset});
 }
 if(typingWord){if(e.inputType.startsWith('delete'))typingWord.edited=true;if(!atEnd||(!direct&&!['deleteContentBackward','insertLineBreak','insertParagraph'].includes(e.inputType)))typingWord.unsupported=true}
 typingEvent({kind:'edit',onset,input_type:e.inputType,data:e.data,selection:[el.selectionStart,el.selectionEnd],composing:e.isComposing});
});
$('writingEditor').addEventListener('input',e=>{
 if(!state?.typing?.running||state.typing.session?.capture==='system')return;
 if(typingWord){const suffix=e.target.value.slice(typingWord.start);typingWord.text=suffix.split(/\s/u)[0];if(!suffix.length)closeTypingWord(true);else if(/\s/u.test(suffix))closeTypingWord();}
 clearTimeout(typingDocTimer);typingDocTimer=setTimeout(()=>typingEvent({kind:'document',onset:now(),text:$('writingEditor').value}),500);
});
window.addEventListener('beforeunload',e=>{if(state?.typing?.running){e.preventDefault();e.returnValue=''}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&state?.typing?.running&&state.typing.session?.capture!=='system')stopTyping('Editor hidden').catch(e=>toast(e.message))});
selectTypingView(true);

$('typingExport').onclick=async()=>{try{const r=await api('typing/export',{});toast(r.message)}catch(e){toast(e.message)}};



// New editor sessions start blank; historical documents stay in their recording folders.

checkTypingAccess();

$('typingRestart').onclick=async()=>{try{if(state?.typing?.running)await stopTyping('New recording requested');$('writingParadigm').open=true;$('writingParadigm').scrollIntoView({behavior:'smooth'});await $('typingStart').onclick()}catch(e){toast(e.message)}};

for(const [id,value] of [['inferenceBest','best'],['inferenceAll','all']])$(id).onclick=()=>{inferenceFeed.setMode(value);$('inferenceBest').setAttribute('aria-selected',String(value==='best'));$('inferenceAll').setAttribute('aria-selected',String(value==='all'));renderTyping()};

function renderLearningCurve(curve){
 const canvas=$('learningCurve');if(!canvas)return;
 const points=curve?.points||[],w=Math.max(300,canvas.clientWidth||500),h=250,dpr=window.devicePixelRatio||1;
 canvas.width=w*dpr;canvas.height=h*dpr;const c=canvas.getContext('2d');c.scale(dpr,dpr);
 const left=48,right=w-18,top=18,bottom=205,max=Math.max(1,...points.map(p=>p.training_phrases));
 const [lo,hi]=chartAxis(canvas,'accuracy',0,1,{l:left,t:top,b:bottom},()=>renderLearningCurve(curve));
 const x=n=>left+n/max*(right-left),y=v=>bottom-(v-lo)/(hi-lo)*(bottom-top);
 c.font='12px sans-serif';c.textAlign='right';
 for(const value of Array.from({length:5},(_,i)=>lo+(hi-lo)*i/4)){c.strokeStyle='#e1e6df';c.beginPath();c.moveTo(left,y(value));c.lineTo(right,y(value));c.stroke();c.fillStyle='#708074';c.fillText(Math.round(value*100)+'%',left-8,y(value)+4)}
 c.save();c.beginPath();c.rect(left,top,right-left,bottom-top);c.clip();
 if(curve?.chance_range){c.fillStyle='rgba(177,122,40,.14)';c.fillRect(left,y(curve.chance_range.high),right-left,y(curve.chance_range.low)-y(curve.chance_range.high))}
 c.strokeStyle='#b17a28';c.setLineDash([5,4]);c.beginPath();c.moveTo(left,y(.25));c.lineTo(right,y(.25));c.stroke();c.setLineDash([]);
 c.strokeStyle='#87918d';c.beginPath();points.forEach((p,i)=>{if(i)c.lineTo(x(p.training_phrases),y(p.accuracy));else c.moveTo(x(p.training_phrases),y(p.accuracy))});c.stroke();
 c.restore();c.textAlign='center';for(const p of points){c.fillText(String(p.training_phrases),Math.min(right-8,x(p.training_phrases)),bottom+18);if(p.accuracy<lo||p.accuracy>hi)continue;c.fillStyle=curve.chance_range&&p.correct>=curve.chance_range.minimum_above?'#278252':'#92999b';c.beginPath();c.arc(x(p.training_phrases),y(p.accuracy),5,0,Math.PI*2);c.fill();c.fillStyle='#526458';c.fillText(Math.round(p.accuracy*100)+'%',Math.min(right-10,x(p.training_phrases)),y(p.accuracy)-10)}
 c.fillText('Training phrases',w/2,h-8);
 $('learningCurveNote').textContent=points.length?'EEG alone · separate time-block test. Same '+points[0].n+' held-out phrases at every point. Gold: random guessing and its 95% range. Chronological training subsets from the archive; same held-out test at every point, not historical scores.':'Waiting for the next model evaluation. The curve will use increasing training subsets and one fixed test set.';
}

$('typingUpdateTest').onclick=async()=>{try{$('typingUpdateTest').disabled=true;state.typing=await api('typing/update_test',{});renderTyping()}catch(e){toast(e.message)}finally{if(!state?.typing?.fitting)$('typingUpdateTest').disabled=false}};

async function ensureWritingEEG(){
 if(state?.source==='live'&&!state?.stale)return true;
 if(state?.source!=='simulation'){
  const use=await new Promise(resolve=>{
   const d=document.createElement('dialog');d.className='plain-help synthetic-writing-prompt';const finish=value=>{d.close();d.remove();resolve(value)};
   d.append(personalElement('h2','No headset access'),personalElement('p','Would you like to use synthetic data?'),personalElement('p','Demo recordings are kept separate from real EEG. Writing still saves locally.'),personalButton('Cancel',()=>finish(false)),personalButton('Use synthetic data',()=>finish(true)));
   d.lastChild.className='primary';d.addEventListener('cancel',e=>{e.preventDefault();finish(false)});document.body.append(d);d.showModal();
  });
  if(!use)return false;
  await api('source',{source:'simulation'});
 }
 for(let i=0;i<20;i++){const fresh=await api('state');state=fresh;if(fresh.source==='simulation'&&!fresh.stale){render();return true}await new Promise(resolve=>setTimeout(resolve,150))}
 throw Error('Synthetic EEG could not start. Please try again.');
}

// A signal gap pauses inference, not the user's recording intent. The backend
// marks missing EEG and resumes this session when fresh samples arrive.
function updateWritingSignalGuard(d,stale,clock=Date.now()){
 if(!d.running||!stale){typingStaleSince=null;return false}
 typingStaleSince??=clock;
 return false;
}
const plannedWritingStops=new Set(['Stopped by writer','Left the Run tab','Stopped from menu bar','Desktop closed','Save session & continue','New recording requested']);
let writingStopNoticeKey='',writingNoticeAudio=null;
function dismissWritingStopNotice(){
 $('writingStoppedNotice')?.remove();
 if(window.museNative)api('writing/attention',{clear:true}).catch(()=>{});
}
function notifyWritingStopped(reason,id,serviceFailure=false,words){
 const key=(id||'')+':'+reason;if(key===writingStopNoticeKey)return;writingStopNoticeKey=key;
 $('writingStoppedNotice')?.remove();
 const notice=document.createElement('div');notice.id='writingStoppedNotice';notice.setAttribute('role','alert');
 const message=document.createElement('div'),title=document.createElement('strong'),detail=document.createElement('p');
 title.textContent=serviceFailure?'Writing recording interrupted':'Writing recording stopped';
 detail.textContent=serviceFailure?'The local service stopped. Reopen Bandstand; the latest recording may be incomplete.':reason+'. Recorded data were saved locally.';
 if(!serviceFailure&&words===0)detail.textContent=reason+'. Session saved with no complete words. Use the pencil to start again.';
 message.append(title,detail);const close=document.createElement('button');close.textContent='Dismiss';close.onclick=dismissWritingStopNotice;notice.append(message,close);document.body.append(notice);
 setTimeout(()=>{
  if(!notice.isConnected)return;
  notice.classList.add('notice-fading');
  setTimeout(()=>{if(notice.isConnected)dismissWritingStopNotice()},350);
 },10000);
 if(!window.museNative&&!plannedWritingStops.has(reason)){
  try{writingNoticeAudio??=new AudioContext();void writingNoticeAudio.resume();const at=writingNoticeAudio.currentTime;for(const [i,f]of [360,240].entries()){const oscillator=writingNoticeAudio.createOscillator(),gain=writingNoticeAudio.createGain();oscillator.type='triangle';oscillator.frequency.value=f;gain.gain.setValueAtTime(0,at+i*.17);gain.gain.linearRampToValueAtTime(.035,at+i*.17+.015);gain.gain.exponentialRampToValueAtTime(.001,at+i*.17+.14);oscillator.connect(gain);gain.connect(writingNoticeAudio.destination);oscillator.start(at+i*.17);oscillator.stop(at+i*.17+.15)}}catch{}
 }
}
window.addEventListener('bandstand-writing-service-stopped',()=>notifyWritingStopped('Local service stopped',state?.typing?.session?.id,true));
