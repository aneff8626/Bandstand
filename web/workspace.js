/* One headset component shared by every workspace. Display choices do not change analysis. */
const hiddenTraceChannels=new Set();
let displayFilterKey='',displayFilterTime=-Infinity,displayFilterState=[],displayFilterCache=new Map();
function displayTrace(trace){
 if(!trace?.times?.length)return trace;
 const notch=$('spectrumNotch')?.checked!==false;
 if(notch&&trace.notched)trace={...trace,values:trace.notched};
 if(!$('displayHighPass')?.checked&&!$('displayLowPass')?.checked)return trace;
 const low=Number($('displayLow').value),high=Number($('displayHigh').value),key=`${low}/${high}/${$('displayHighPass').checked}/${$('displayLowPass').checked}/${notch}`;
 if(!(low>=.1&&high>low&&high<=128))return trace;
 if(key!==displayFilterKey||trace.times.at(-1)<displayFilterTime){displayFilterKey=key;displayFilterTime=-Infinity;displayFilterState=[];displayFilterCache.clear()}
 // Display-only first-order causal high/low pass on full-rate raw or notch-only samples.
 const values=trace.times.map((t,i)=>{if(t>displayFilterTime){const gap=t-displayFilterTime;if(gap>.1)displayFilterState=[];const dt=Number.isFinite(displayFilterTime)?Math.min(.1,gap):1/256;const hp=1/(1+2*Math.PI*low*dt),lp=1-Math.exp(-2*Math.PI*high*dt);const out=trace.values[i].map((x,ch)=>{if(!Number.isFinite(x)){displayFilterState[ch]=null;return null}const q=displayFilterState[ch]||{x,h:0,l:0};q.h=$('displayHighPass').checked?hp*(q.h+x-q.x):x;q.x=x;q.l=$('displayLowPass').checked?q.l+lp*(q.h-q.l):q.h;displayFilterState[ch]=q;return q.l});displayFilterCache.set(t,out);displayFilterTime=t}return displayFilterCache.get(t)||trace.values[i]});
 for(const t of displayFilterCache.keys())if(t<trace.times[0])displayFilterCache.delete(t);
 return {...trace,values};
}
function workspaceSection(id,title,before){const d=document.createElement('details');d.id=id;d.className='panel workspace-section';d.open=true;const summary=document.createElement('summary');summary.textContent=title;d.append(summary);before.before(d);return d}
function initWorkspace(){
 document.querySelector('.steps').remove();$('pageSubtitle').hidden=true;
 const connection=document.querySelector('.connection');const headset=workspaceSection('headsetSetup','1 · Headset setup',connection);headset.append(connection,$('signalPanel'));
 const writing=$('writingSetup');const paradigm=workspaceSection('writingParadigm','2 · Paradigm setup',writing);
 paradigm.append($('typingModes'),$('typingRequirements'),$('writingEditor'),$('typingCapture'),writing.querySelector('.writing-controls'),$('typingAccess'),$('typingCheckAccess'),$('typingRestart'));
 for(const id of ['typingRestart','typingExport','typingRequirements'])$(id).hidden=true;
 const preview=document.createElement('p');preview.id='typingCapturePreview';preview.className='capture-preview';preview.hidden=true;paradigm.append(preview);
 const results=workspaceSection('writingResults','3 · Results',$('writingAnalysis'));results.append($('typingStatus'),$('typingCounts'),$('writingAnalysis'));
 $('writingAnalysis').querySelector('.panel-heading').remove();writing.remove();
 // Keep model assumptions as its existing, independent disclosure.
 const context=$('writingAnalysis').querySelector(':scope > details');context.id='writingModelSettings';paradigm.append(context);
 const design=workspaceSection('experimentParadigm','2 · Paradigm setup',$('designSection'));design.append($('designSection'));
 const erpResults=workspaceSection('experimentResults','3 · Results',$('recordSection'));erpResults.append($('recordSection'));$('recordSection').classList.remove('hidden');
 erpResults.append(document.querySelector('.export-actions'));
 $('designSection').querySelector('.section-heading').hidden=true;
 const resultLabelNode=document.createElement('label');resultLabelNode.textContent='Experiment';resultLabelNode.hidden=true;const resultMenu=document.createElement('select');resultMenu.id='resultExperiment';resultLabelNode.append(resultMenu);erpResults.querySelector('summary').after(resultLabelNode);
 resultMenu.onchange=async()=>{++reviewRequest;clearTimeout(reviewTimer);try{selectedResult=resultMenu.value?await api('results/'+resultMenu.value):null;renderRevision='';updateResultExports();render()}catch(e){toast(e.message)}};
 erpResults.addEventListener('toggle',()=>{if(erpResults.open)refreshResultSessions().then(()=>{renderRevision='';if(state)render()}).catch(e=>toast(e.message))});
 refreshResultSessions().catch(e=>toast(e.message));

 const guide=document.createElement('details');guide.innerHTML='<summary>Recommended first ERP: visual oddball P300</summary><p>Silently count rare blue circles among frequent green circles. Select Visual oddball: pool TP9 and TP10, referenced to Fpz; compare target and standard mean amplitude at 300–500 ms. Start with 120 trials (about 3 minutes), or choose 240 for more usable targets. Blink during the breaks every 40 trials.</p><p>Muse validation supports this montage. Single-person detection remains uncertain; this is a Muse 2 adaptation with uncalibrated physical onset timing. Reward positivity is a supported second option. N400, ERN and phonetic decoding are less suitable as the first validation task for this setup.</p><a href="https://www.frontiersin.org/journals/neuroscience/articles/10.3389/fnins.2017.00109/full" target="_blank" rel="noreferrer">Krigolson et al. · Muse ERP validation</a>';/* Protocol help is already available on each activity. */

 $('recordSection').querySelector('h2').textContent='Recorded response';$('sessionSummary').textContent='No experiment recorded yet.';
 $('start').textContent='Review & start recording';
 const heading=$('signalPanel').querySelector('.panel-heading');heading.querySelector('p').textContent='Click an electrode name below to hide or restore its trace.';
 const controls=document.createElement('div');controls.className='display-filter-controls';controls.innerHTML='<label><input id="displayHighPass" type="checkbox" checked> High pass (Hz)<input id="displayLow" type="number" min="0.1" max="127.9" step="0.1" value="1"></label><label><input id="displayLowPass" type="checkbox" checked> Low pass (Hz)<input id="displayHigh" type="number" min="0.2" max="128" step="0.1" value="30"></label><span id="displayFilterNote" class="muted"></span>';
 heading.querySelector('.pill').remove();
 const filters=document.createElement('details');filters.className='signal-disclosure filter-disclosure';const filterSummary=document.createElement('summary');filterSummary.textContent='Filters';filters.append(filterSummary,controls);heading.querySelector('.inline').append(filters);
 const helpRow=document.createElement('div');helpRow.className='signal-help-row';heading.after(helpRow);
 function help(title,nodes){const d=document.createElement('details');d.className='signal-disclosure';const summary=document.createElement('summary');summary.textContent=title;const body=document.createElement('div');body.className='signal-help-body';body.append(...nodes);d.append(summary,body);helpRow.append(d);return d}
 help('Electrode contact',[$('signalPanel').querySelector('.contact-summary'),heading.querySelector('p')]);
 const supplementary=[...$('signalPanel').querySelectorAll(':scope > p:not(.artifact-key)')];const signalHelp=help('Signal details',[...supplementary,$('signalPanel').querySelector('.chart-footer')]);
 helpRow.append(filters);heading.hidden=true;$('traceMode').value='all';
 const scale=document.createElement('label');scale.textContent='Amplitude per half row';const select=document.createElement('select');select.id='displayScale';for(const n of [25,50,75,100,200,500]){const o=document.createElement('option');o.value=n;o.textContent=n+' µV';o.selected=n===75;select.append(o)}scale.append(select);signalHelp.lastChild.prepend(scale);
 const scaleLabel=document.createElement('p');scaleLabel.id='traceScaleLabel';scaleLabel.className='muted';scaleLabel.textContent='±75 µV per channel';$('trace').after(scaleLabel);scaleLabel.after(helpRow);select.onchange=()=>scaleLabel.textContent='±'+select.value+' µV per channel';
 const privacy=document.createElement('details');privacy.innerHTML='<summary>Display privacy</summary><p>Names are masked in displayed predictions and history using conservative local rules. Names can be missed, and other capitalized words may be masked. Original recordings are retained. Add names below for case-insensitive masking (one per line).</p><textarea id="redactNames" rows="3" aria-label="Additional names to redact" placeholder="One name per line"></textarea>';
 context.append(privacy);try{$('redactNames').value=JSON.parse(localStorage.getItem('decoderRedactNames')||'[]').join('\n')}catch{};$('redactNames').oninput=()=>{try{localStorage.setItem('decoderRedactNames',JSON.stringify($('redactNames').value.split('\n')))}catch{};if(state)renderTyping()};


 for(const id of ['displayLow','displayHigh','displayHighPass','displayLowPass'])$(id).onchange=()=>{const valid=+$('displayLow').value>=.1&&+$('displayHigh').value<=128&&+$('displayLow').value<+$('displayHigh').value;$('displayFilterNote').textContent=valid?'':'Enter 0.1 ≤ low < high ≤ 128 Hz.';if(!valid){$('displayHighPass').checked=false;$('displayLowPass').checked=false;}displayFilterKey='';displayFilterTime=-Infinity;displayFilterCache.clear();displayFilterState=[]};
 $('contactReadout').setAttribute('aria-label','Estimated electrode contact');
 $('typingRestart').onclick=async()=>{try{if(state?.typing?.running)await stopTyping('New recording requested');paradigm.open=true;paradigm.scrollIntoView({behavior:'smooth'});await $('typingStart').onclick()}catch(e){toast(e.message)}};
 erpResults.addEventListener('toggle',()=>{renderRevision='';if(state)render()});
}
let selectedResult=null;
function updateResultExports(){for(const a of document.querySelectorAll('#experimentResults .export-actions a')){const kind=a.dataset.exportKind||(a.dataset.exportKind=a.getAttribute('href').split('/')[3]);a.href='/api/export/'+kind+(selectedResult?'/'+selectedResult.session.id:'')}}
async function refreshResultSessions(){
 const select=$('resultExperiment');if(!select)return;
 const sessions=await api('sessions');const prior=select.value;select.replaceChildren();const current=document.createElement('option');current.value='';current.textContent=state?.session?resultLabel(state.session):'Select an experiment';select.append(current);
 for(const s of sessions){if(s.id===state?.session?.id)continue;const o=document.createElement('option');o.value=s.id;o.textContent=resultLabel(s);select.append(o)}select.value=prior; if(select.selectedIndex<0)select.value='';

}
function resultLabel(s){return (s.title||s.protocol||'Experiment')+' · '+new Date(s.started*1000).toLocaleString(undefined,{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'})}
const axisLimits=new Map();
// The gutter owns scale gestures. The graph interior stays available for
// time/frequency selection. Keys separate incompatible units on reused canvases.
function axisTicks(lo,hi){
 return Array.from({length:5},(_,i)=>Number((lo+(hi-lo)*i/4).toFixed(1)));
}
 // Round auto bounds outward. Never snap a dragged scale or an exact frequency domain.
function niceAxisBound(value){
  if(!Number.isFinite(value)||value===0)return value;
  const power=10**Math.floor(Math.log10(Math.abs(value)));
  const step=[1,1.5,2,2.5,3,4,5,6,8,10].find(n=>n*power>=Math.abs(value)*(1-1e-12))||10;
  return Math.sign(value)*Number((step*power).toPrecision(4));
}
function chartAxis(el,scope,low,high,box,redraw,mode='ends',slot=0){
 const key=(selectedResult?.session?.id||state?.session?.id||'')+'/'+el.id+'/'+scope;
 const auto=low<=0&&high>=0&&!/(hz|frequency|accuracy|surface|cognitive)/i.test(scope);
 const limits=axisLimits.get(key)||(auto?[niceAxisBound(low),niceAxisBound(high)]:[low,high]);
 if(!el._verticalAxes){
  el._verticalAxes=[];
  const hit=e=>{
   const rect=el.getBoundingClientRect(),vb=el.viewBox?.baseVal;
   const x=(e.clientX-rect.left)*(vb?.width||el.clientWidth||rect.width||1)/(rect.width||el.clientWidth||1);
   const sy=(vb?.height||Number(el.dataset?.logicalHeight)||el.clientHeight||rect.height||1)/(rect.height||el.clientHeight||1);
   const y=(e.clientY-rect.top)*sy;
   const axis=el._verticalAxes.find(a=>a&&x>=0&&x<a.box.l&&y>=a.box.t-14&&y<=a.box.b+14);
   return axis&&{...axis,sy,upper:y<=(axis.box.t+axis.box.b)/2};
  };
  let dragging=false;
  const moveOver=e=>{
   if(dragging){e.stopImmediatePropagation?.();return}
   if(hit(e)){el.style.cursor='grab';e.stopImmediatePropagation?.()}
   else if(el.style.cursor==='grab')el.style.cursor='';
  };
  const start=e=>{
   const a=hit(e);if(!a||e.button>0)return;
   e.preventDefault();e.stopImmediatePropagation?.();
   const origin=e.clientY,[lo,hi]=a.limits,span=hi-lo;
   const previous=document.body.style.cursor;
   dragging=true;el.style.cursor=document.body.style.cursor='grabbing';
   // Listen in capture phase, before the gutter suppresses plot hover events.
   const move=ev=>{
    const distance=(ev.clientY-origin)*a.sy/Math.max(1,a.box.b-a.box.t);
    const factor=Math.exp(Math.max(-5,Math.min(5,(a.upper?1:-1)*distance*1.6)));
    const next=Math.max(1e-6,Math.min(1e9,span*factor));
    const bounds=a.mode==='symmetric'?[-next/2,next/2]:a.mode==='positive'?[0,next]:
       a.upper?[lo,lo+next]:[hi-next,hi];
    axisLimits.set(a.key,bounds);if(axisLimits.size>256)axisLimits.delete(axisLimits.keys().next().value);
    a.redraw();
   };
   const finish=event=>{
    dragging=false;el.style.cursor=event&&hit(event)?'grab':'';
    window.removeEventListener('pointermove',move,true);window.removeEventListener('pointerup',finish);
    window.removeEventListener('pointercancel',finish);window.removeEventListener('blur',finish);
    document.body.style.cursor=previous;
   };
   window.addEventListener('pointermove',move,true);window.addEventListener('pointerup',finish);
   window.addEventListener('pointercancel',finish);window.addEventListener('blur',finish);
  };
  const reset=e=>{const a=hit(e);if(!a)return;e.preventDefault();e.stopImmediatePropagation?.();axisLimits.delete(a.key);a.redraw()};
  el.addEventListener('pointermove',moveOver,true);
  el.addEventListener('pointerdown',start,true);
  el.addEventListener('dblclick',reset,true);
  el.style.touchAction='none';
 }
 el._verticalAxes[slot]={key,limits,box,redraw,mode};
 return limits;
}
function setupAxisDrag(id,low,high,box,scope=''){
 const el=$(id),limits=chartAxis(el,scope,low,high,box,()=>el._redraw?.());
 el.title='Drag the left axis to scale. Double-click the axis to reset.';
 const position=e=>{const r=el.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
 el.onpointermove=e=>{const [x,y]=position(e);el.style.cursor=el._timeDomain&&x>=box.l&&x<=box.r&&y>=box.t&&y<=box.b?'crosshair':'default'};
 el.onpointerdown=e=>{
 const [x,y]=position(e),domain=el._timeDomain;
 if(!domain||x<box.l||x>box.r||y<box.t||y>box.b||active)return;
 e.preventDefault();const rect=el.getBoundingClientRect();
 const ms=px=>Math.max(-200,Math.min(800,Math.round((domain[0]+(px-box.l)/(box.r-box.l)*(domain[1]-domain[0]))*1000)));
 const anchor=ms(x);let lastUpdate=0,moved=false;reviewChannel=el._reviewChannel||null;
 document.body.style.cursor='crosshair';
 const move=event=>{const end=ms(event.clientX-rect.left),lo=Math.min(anchor,end),hi=Math.max(anchor,end);if(hi-lo<8)return;moved=true;$('reviewStart').value=lo;$('reviewEnd').value=hi;previewReviewWindow=[lo/1000,hi/1000];document.querySelectorAll('#channelERPs canvas').forEach(c=>c._redraw?.());if(performance.now()-lastUpdate>120){lastUpdate=performance.now();updateReviewWindow()}};
 const finish=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',finish);document.body.style.cursor='';if(!moved){$('reviewStart').value=anchor;$('reviewEnd').value=anchor;}updateReviewWindow();previewReviewWindow=null};
 window.addEventListener('pointermove',move);window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',finish);
 };
 return limits;
}
let previewReviewWindow=null,reviewChannel=null;
let reviewRequest=0,reviewTimer;
function syncReviewWindow(){
 let controls=$('reviewWindow');if(!controls){controls=document.createElement('div');controls.id='reviewWindow';controls.className='review-window';controls.innerHTML='<label>Comparison window (ms)<span class="input-pair"><input id="reviewStart" type="number" min="-200" max="800" step="10" aria-label="Comparison window start"><input id="reviewEnd" type="number" min="-200" max="800" step="10" aria-label="Comparison window end"></span></label><button id="reviewReset">Reset to recorded window</button><p id="reviewStatus" class="muted"></p><p class="muted">Enter a range or drag across an ERP plot to update comparisons automatically. Drag the top or bottom of the left axis to scale; double-click to reset. Window exploration is post hoc; p-values are uncorrected. Exports retain the recorded analysis window.</p>';$('resultExperiment').closest('label').after(controls);
 for(const id of ['reviewStart','reviewEnd'])$(id).oninput=()=>{clearTimeout(reviewTimer);reviewTimer=setTimeout(updateReviewWindow,180)};
 $('reviewReset').onclick=()=>{const s=selectedResult?.session||state.session,w=s.original_window||s.window;$('reviewStart').value=Math.round(w[0]*1000);$('reviewEnd').value=Math.round(w[1]*1000);updateReviewWindow()};}
 controls.hidden=state.session?.mode!=='erp'||state.session?.protocol==='speller';if(state.session?.mode!=='erp'){clearTimeout(reviewTimer);++reviewRequest;previewReviewWindow=null;reviewChannel=null;}if(controls.hidden)return;
 for(const [i,id]of ['reviewStart','reviewEnd'].entries())if(!previewReviewWindow&&document.activeElement!==$(id))$(id).value=Math.round(state.session.window[i]*1000);
 $('reviewStatus').textContent=state.session.review_window?'Exploratory window · statistics recalculated for each electrode.':'Recorded default window · '+state.session.window.map(v=>Math.round(v*1000)).join('–')+' ms';
}
async function updateReviewWindow(){
 const request=++reviewRequest,s=selectedResult?.session||state.session,start=Number($('reviewStart').value),end=Number($('reviewEnd').value);
 if(s?.mode!=='erp')return;
 if(!Number.isFinite(start)||!Number.isFinite(end)||start<-.2*1000||end>800||start>end){$('reviewStatus').textContent='Enter -200 ≤ start ≤ end ≤ 800 ms.';return}
 try{const channel=s.protocol==='speller'?reviewChannel:null;
 const r=await api('results/'+s.id+'/'+start/1000+'/'+end/1000+(channel?'/'+channel:''));if(request!==reviewRequest||s.id!==(selectedResult?.session||state.session)?.id)return;
 if(channel){const prior=selectedResult||state;selectedResult={...prior,session:{...prior.session,speller_review_windows_ms:{...prior.session.speller_review_windows_ms,[channel]:[start,end]}},analysis:{...prior.analysis,channels:{...prior.analysis.channels,[channel]:r.analysis.channels[channel]}}};}else selectedResult=r;renderRevision='';render()}catch(e){if(request===reviewRequest)$('reviewStatus').textContent=e.message}
}
