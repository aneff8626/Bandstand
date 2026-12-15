/* Shared saved-results conventions. Plot choices reflect available analyses. */
const resultsPlotOptions={trials:true,ci:true,comparisons:true};
function mountResultsDisplayOptions(){
 if(journeyStep!=='summary'||document.body.classList.contains('results-browser')||document.body.classList.contains('artifact-session-open')||document.body.classList.contains('writing-session-open'))return;
 const panel=$('channelERPs'),session=(!active&&selectedResult?selectedResult:state)?.session;
 if(!panel||!session||session.protocol==='speller'||!['erp','tf'].includes(session.mode))return;
 if(session.mode==='tf'&&session.protocol==='alpha'){if($('sharedResultsControls')){$('sharedResultsControls').hidden=true;$('sharedResultsControls').querySelectorAll('details').forEach(d=>d.open=false)}return}
 let row=$('sharedResultsControls');if(!row){row=personalElement('div',undefined,'shared-results-controls');row.id='sharedResultsControls';panel.before(row)}
 row.hidden=false;if(session.mode==='erp')mountERPTrialControls(row,panel,session);else row.querySelector('.erp-trial-controls')?.remove();
 const review=$('reviewWindow'),stats=$('pointStatsPanel');if(review&&stats&&review.parentElement!==stats)stats.append(review);
 const modebar=session.protocol==='speller'?document.querySelector('#spellerSummary .speller-result-modes'):$('resultSpectralSwitch');
 if(modebar){const old=row.querySelector('.results-plot-modes');if(old&&old!==modebar)old.remove();modebar.classList.add('results-plot-modes');row.querySelector('.erp-trial-controls')?row.querySelector('.erp-trial-controls').after(modebar):row.prepend(modebar)}
 let options=row.querySelector('.shared-display-options');
 if(!options){options=personalElement('details',undefined,'shared-display-options');options.append(personalElement('summary','Display options'));const body=personalElement('div',undefined,'shared-display-body');
  for(const [key,label]of [['trials','Individual voltage trials'],['ci','95% voltage confidence interval'],['comparisons','Window / band comparison plots']]){const wrap=personalElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=resultsPlotOptions[key];input.dataset.plotOption=key;input.onchange=()=>{resultsPlotOptions[key]=input.checked;applyResultsDisplayOptions();for(const c of panel.querySelectorAll('canvas[id^="erp-"]'))c._redraw?.()};wrap.append(input,document.createTextNode(label));body.append(wrap)}
  const filters=personalElement('p','Additional voltage filters · not yet implemented','muted');body.append(filters);options.append(body);row.append(options);
 }
 // Time-frequency controls provide their own working band and correction options.
 const spectral=typeof resultSpectralMode!=='undefined'&&resultSpectralMode==='spectral'&&session.protocol!=='speller';options.hidden=spectral;
 const spectralOptions=panel.querySelector('.shared-display-options');if(spectralOptions){row.querySelector('[data-spectral-options]')?.remove();spectralOptions.dataset.spectralOptions='true';row.append(spectralOptions);panel.querySelector('.results-options-row')?.remove()}
 if(!spectral)row.querySelector('[data-spectral-options]')?.remove();
 options.querySelectorAll('[data-plot-option]').forEach(input=>{input.closest('label').hidden=(input.dataset.plotOption==='comparisons')===(session.mode==='erp')});
 if(session.mode==='tf')for(const detail of panel.querySelectorAll('details'))if(detail.querySelector('summary')?.textContent==='Time–frequency power')detail.hidden=true;
 configureResultsOptions(options);if(spectralOptions)configureResultsOptions(spectralOptions);
 let workspace=panel.parentElement;if(!workspace.classList.contains('results-display-workspace')){workspace=personalElement('div',undefined,'results-display-workspace');row.before(workspace);workspace.append(row,panel)}
 panel.classList.add('results-display-plots');
 applyResultsDisplayOptions();
}
function applyResultsDisplayOptions(){
 const panel=$('channelERPs');if(!panel)return;
 for(const c of panel.querySelectorAll('canvas[id^="comparison-"],canvas[id*="-power-"]')){
  c.hidden=!resultsPlotOptions.comparisons;const title=c.previousElementSibling;if(title?.matches('h3'))title.hidden=!resultsPlotOptions.comparisons;
  const note=c.nextElementSibling;if(note?.matches('p'))note.hidden=!resultsPlotOptions.comparisons;
 }
}
const resultsOriginalChannelDraw=drawChannelERPs;
drawChannelERPs=function(){resultsOriginalChannelDraw();mountResultsDisplayOptions();if(journeyStep==='summary'&&$('pointStatsPanel')&&state?.session&&['erp','tf'].includes(state.session.mode))mountStatsActions($('pointStatsPanel'),'summary');
 const s=state?.session;
 if(journeyStep!=='summary'||s?.mode!=='erp'||s.running)return;
 const more=$('supplementalResults')?.querySelector('.supplemental-body');if(!more)return;
 let counts=more.querySelector('.voltage-counts');
 if(!counts){counts=personalElement('div',undefined,'voltage-counts');more.prepend(counts)}
 counts.replaceChildren();
 for(const [ch,a] of electrodeEntries(state.analysis?.channels))counts.append(personalElement('p',electrodeLabel(ch)+' · '+a.groups.map(g=>g.label+' '+g.accepted+' accepted / '+g.rejected+' rejected').join(' · ')));
 if(s.protocol==='speller'){
  const old=more.querySelector('.voltage-test-notes');
  if(old&&savedVoltage?.id!==s.id)old.remove();
  return
 }
 const panel=$('channelERPs');
 if(erpTrialView.single||resultSpectralMode!=='voltage'){
  if(savedVoltage?.id===s.id)savedVoltage.enabled=false;
  $('experimentResults').querySelector('.voltage-stats-toggle')?.setAttribute('aria-pressed','false');
  const notes=more.querySelector('.voltage-test-notes');if(notes)notes.hidden=true;return
 }
 setupVoltageStats(s,panel,[...panel.querySelectorAll('canvas[id^="erp-"]')],more);
};


// The same right-side, collapsible settings treatment for saved EEG viewers.
function configureResultsOptions(options){
 if(options.dataset.dockReady)return;
 options.dataset.dockReady='true';
 const summary=options.querySelector(':scope > summary');

 const close=personalButton('›',()=>{options.open=false;summary.focus()});close.className='results-settings-collapse';close.setAttribute('aria-label','Close display options');options.append(close);
 options.addEventListener('toggle',()=>{summary.setAttribute('aria-expanded',String(options.open));requestAnimationFrame(()=>{if(typeof resultSpectralMode!=='undefined'&&resultSpectralMode==='spectral')drawErspResults();for(const c of document.querySelectorAll('#channelERPs canvas'))c._redraw?.()})});
 summary.setAttribute('aria-expanded',String(options.open));
}
