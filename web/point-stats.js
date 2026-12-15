/* On-demand pointwise analysis. No trial arrays leave the local service. */
let pointStatsContext=null,pointStatsData=null,pointStatsRequest=0,pointStatsBusy=false,pointStatsTimer=null,pointStatsRevision='';
const graphStatsChoices=new Map(),graphStatsData={},graphStatsErrors={};
function statsIcon(kind){const e=document.createElementNS('http://www.w3.org/2000/svg','svg');e.setAttribute('viewBox','0 0 24 24');e.setAttribute('aria-hidden','true');e.classList.add('result-action-icon');e.innerHTML={stats:'<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/>',trash:'<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/>',book:'<path d="M12 5C9 2 4 3 2 4v15c3-1 7-1 10 2 3-3 7-3 10-2V4c-2-1-7-2-10 1v16"/>'}[kind];return e}
function graphStatsKey(id){return pointStatsSession()?.id+':'+id}
function graphStatsEnabled(id){return graphStatsChoices.get(graphStatsKey(id))===true}
function syncGraphStatsControls(){
 document.querySelectorAll('canvas[id^="erp-"],canvas[id^="stageERP-"],canvas[id*="-spectrum-"],canvas[id*="-tf-"]').forEach(c=>{
  if(!c.closest('#channelERPs,#stageChannelERPs'))return;
  if(c.closest('#channelERPs')&&pointStatsSession()?.mode==='erp')return;
  if(c.closest('#stageChannelERPs')&&state?.session?.protocol==='alpha')return;
  let row=c.nextElementSibling;if(!row?.classList.contains('graph-significance')){row=personalElement('div',undefined,'graph-significance');const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';label.append(check,document.createTextNode(c.id.includes('spectrum')?'Highlight significant frequencies':'Highlight significant time-windows'));const method=document.createElement('select');method.setAttribute('aria-label','Significance correction for '+c.id);for(const [v,t]of [['bh','Corrected (FDR)'],['by','FDR (BY)'],['holm','Corrected (Holm)'],['none','Uncorrected']])method.add(new Option(t,v));const status=personalElement('small',undefined,'graph-significance-status');status.setAttribute('role','status');row.append(label,method,status);c.after(row);check.onchange=async()=>{graphStatsChoices.set(graphStatsKey(c.id),check.checked);if(check.checked){const domain=c.id.includes('-tf-')?'map':'points';$('pointDomain').value=domain;await fetchPointStats(true,domain)}redrawPointStats()};method.onchange=()=>{$('pointCorrection').value=method.value;$('pointCorrection').dispatchEvent(new Event('change'));};}
  row.querySelector('input').checked=graphStatsEnabled(c.id);row.querySelector('select').value=$('pointCorrection').value;
  const status=row.querySelector('.graph-significance-status'),domain=c.id.includes('-tf-')?'map':'points',data=graphStatsData[domain],channel=c._pointTFChannel||c.id.split('-').at(-1),points=data?.session===pointStatsSession()?.id?data.channels[channel]?.points:undefined;
  status.hidden=!graphStatsEnabled(c.id);status.textContent=graphStatsErrors[domain]||(!points?'Calculating…':!points.some(p=>p.ready)?'Not enough usable data':points.some(p=>p.significant)?(domain==='points'?'Top bars':'Outlines')+' · '+(data.correction==='none'?'uncorrected':'corrected')+' p < .05':'No significant '+(domain==='map'?'cells':data.mode==='tf'?'frequencies':'timepoints'));

 });
}
function mountStatsActions(panel,step){
 let bar=step==='summary'?$('experimentResults')?.querySelector('.session-actions .button-row'):null;
 if(!bar){bar=$('runStatsActions');if(!bar){bar=personalElement('div',undefined,'button-row run-stats-actions');bar.id='runStatsActions';$('stageChannelERPs')?.before(bar)}}
 if(bar&&panel.parentElement!==bar)bar.append(panel);
 if(step==='summary'&&pointStatsSession()?.mode==='erp'){panel.hidden=true;panel.open=false}
 const quality=$('trialProgress')?.closest('section');let extra=$('supplementalResults');
 if(quality&&!extra){extra=personalElement('details',undefined,'results-supplementary');extra.id='supplementalResults';extra.append(personalElement('summary','Supplementary results'),personalElement('div',undefined,'supplemental-body'));extra.querySelector('div').append(quality);}
 if(extra){const target=step==='summary'?$('recordSection'):bar;if(step==='summary'){extra.hidden=false;if(extra.dataset.record!==pointStatsSession()?.id){extra.open=false;extra.dataset.record=pointStatsSession()?.id||''}}if(target&&extra.parentElement!==target)target.append(extra);const body=extra.querySelector('.supplemental-body'),exports=document.querySelector('#experimentResults .export-actions');if(step==='summary'&&exports&&exports.parentElement!==body)body.append(exports);const about=$('spellerSummary')?.querySelector('.results-supplementary');if(about){const paragraph=about.querySelector('p');if(paragraph){body.querySelector('.speller-analysis-help')?.remove();paragraph.classList.add('speller-analysis-help');body.append(paragraph)}about.remove();}else if(pointStatsSession()?.protocol!=='speller')body.querySelector('.speller-analysis-help')?.remove();}

}
function sessionRange(current){if(current?.session?.mode==='tf')return current.analysis?.band||current.session.band;return current?.session?.window?.map(v=>v*1000)}
function pointStatsSession(){return (!active&&selectedResult?selectedResult:state)?.session}
function redrawPointStats(){document.querySelectorAll('canvas[id^="erp-"],canvas[id^="stageERP-"],canvas[id*="-spectrum-"],canvas[id*="-tf-"]').forEach(c=>c._redraw?.())}
function clearPointStats(){pointStatsData=null;redrawPointStats()}
function significantRuns(points){
 const gaps=points.slice(1).map((p,i)=>p.x-points[i].x).filter(v=>v>0).sort((a,b)=>a-b),step=gaps[Math.floor(gaps.length/2)]||1,runs=[];let run=null;
 for(const p of points){if(!p.ready||!p.significant){run=null;continue}if(!run||p.x-run[1]>step*1.5){run=[p.x,p.x];runs.push(run)}else run[1]=p.x;}
 return runs.map(([lo,hi])=>[lo-step/2,hi+step/2]);
}
function pointStatsOverlay(id,view){
 if(id.startsWith('erp-')&&journeyStep==='summary')return;
 const data=graphStatsData.points;if(!data||!graphStatsEnabled(id)||data.session!==pointStatsSession()?.id)return;
 const channel=id.split('-').at(-1),points=data.channels[channel]?.points||[],spectral=data.mode==='tf';
 const {ctx,x,box}=view;ctx.save();ctx.fillStyle='#7046ad';
 for(const [lo,hi]of significantRuns(points)){const left=Math.max(box.l,x(spectral?lo:lo/1000)),right=Math.min(box.r,x(spectral?hi:hi/1000));if(right>=left)ctx.fillRect(left,box.t+2,Math.max(2,right-left),4)}
 ctx.restore();
}
function pointStatsMapOverlay(id,tf,{ctx,left,top,cw,ch}){
 const el=$(id),data=graphStatsData.map;if(!data||!graphStatsEnabled(id)||data.session!==pointStatsSession()?.id)return;
 if(![Number($('pointFirst').value),Number($('pointSecond').value)].includes(el._pointTFCondition))return;
 const cells=new Set();
 for(const p of data.channels[el._pointTFChannel]?.points||[]){if(!p.significant)continue;const j=tf.times.findIndex(t=>Math.abs(t-p.time)<1e-5),k=tf.frequencies.findIndex(f=>Math.abs(f-p.x)<1e-5);if(j>=0&&k>=0)cells.add(`${j},${k}`)}
 ctx.save();ctx.strokeStyle='#7035ad';ctx.lineWidth=2;ctx.beginPath();
 for(const cell of cells){const [j,k]=cell.split(',').map(Number),x=left+j*cw,y=top+(tf.frequencies.length-1-k)*ch;
  if(!cells.has(`${j-1},${k}`)){ctx.moveTo(x,y);ctx.lineTo(x,y+ch)}
  if(!cells.has(`${j+1},${k}`)){ctx.moveTo(x+cw,y);ctx.lineTo(x+cw,y+ch)}
  if(!cells.has(`${j},${k+1}`)){ctx.moveTo(x,y);ctx.lineTo(x+cw,y)}
  if(!cells.has(`${j},${k-1}`)){ctx.moveTo(x,y+ch);ctx.lineTo(x+cw,y+ch)}
 }ctx.stroke();ctx.restore();if(cells.size)text(ctx,'Outline: '+(data.correction==='none'?'uncorrected':'corrected')+' p < .05',left+4,top-5,'#7035ad',9);
}
function syncStatsSpectralControls(session,current){
 const host=$('statsSpectralControls');if(!host)return;host.hidden=session.mode!=='tf';
 if(session.mode!=='tf')return;
 if(host.dataset.session!==session.id){host.replaceChildren();host.dataset.session=session.id;tfBandControl(host,session,current.analysis||{band:session.band});const label=personalElement('label','Plot'),selector=document.createElement('select');selector.id='statsPlotMode';selector.setAttribute('aria-label','Plot by condition or block');selector.add(new Option('By condition','condition'));selector.add(new Option('Each block','block'));label.append(selector);host.append(label);selector.onchange=()=>{for(const id of ['channelERPs','stageChannelERPs']){const parent=$(id);if(parent?._tfSession?.id!==session.id)continue;parent.dataset.tfKey='';drawTFChannels(id,parent._tfAnalysis,session,id==='stageChannelERPs')}};}
 const band=current.analysis?.band||session.band;host.querySelectorAll('.tf-band-control input').forEach((el,i)=>{if(document.activeElement!==el&&band)el.value=band[i]});
}
function initPointStats(){
 if($('pointStatsPanel'))return;
 const panel=document.createElement('details');panel.id='pointStatsPanel';panel.hidden=true;
 const button=document.createElement('summary');button.append(statsIcon('stats'),document.createTextNode('Stats · Provisional'));panel.append(button);
 const body=personalElement('div',undefined,'point-stats-body'),header=personalElement('div',undefined,'point-stats-heading');
 header.append(personalElement('h3','Stats · Provisional'),personalButton('×',()=>{panel.open=false}));header.lastChild.setAttribute('aria-label','Close statistics');body.append(header);const spectralControls=personalElement('div');spectralControls.id='statsSpectralControls';body.append(spectralControls);
 const controls=personalElement('div',undefined,'point-stats-controls');
 const field=(name,el)=>{const label=personalElement('label',name);el.setAttribute('aria-label',name);label.append(el);controls.append(label);return el};
 const select=(id,options)=>{const el=document.createElement('select');el.id=id;options.forEach(([value,label])=>{const o=new Option(label,value);el.add(o)});return el};
 field('Analysis',select('pointDomain',[['points','ERP / power spectrum'],['map','Time–frequency map']]));
 field('Compare',select('pointFirst',[]));field('With',select('pointSecond',[]));
 field('Test',select('pointMode',[['range','Each point in range'],['single','Single point']]));
 for(const [id,label]of [['pointLow','From'],['pointHigh','To']]){const el=document.createElement('input');el.type='number';el.id=id;field(label,el)}
 field('Correction',select('pointCorrection',[['bh','Corrected (FDR · BH)'],['by','Corrected (FDR · BY)'],['holm','Holm · family-wise'],['none','None · uncorrected']]));

 const live=document.createElement('input');live.type='checkbox';live.id='pointAuto';field('Update as completed trials arrive',live);
 body.append(controls,personalButton('Recalculate',()=>fetchPointStats()),personalButton('Use plot selection',()=>{const current=(!active&&selectedResult?selectedResult:state);const range=sessionRange(current);if(!range)return;$('pointMode').value='range';$('pointLow').value=range[0];$('pointHigh').value=range[1];queue()}),headsetHelp('Pointwise inference',[personalElement('p','ERP: a separate two-sided Welch test at each recorded time sample, using all accepted trials separately for each electrode (minimum 3 per condition). Spectra: tests at each native 0.5 Hz bin use the existing moving-block bootstrap of non-overlapping 2-second log-power segments, preserving gaps and trial boundaries. Only completed trials/blocks are used here.'),personalElement('p','The correction family is the full recorded ERP epoch or full 2–40 Hz spectrum × every recorded electrode, even when inspecting a narrower range. Time–frequency maps test each aligned cell across separate blocks (minimum 3 per condition), correcting all recorded cells × all four electrodes. Overlapping windows are separate tested coordinates, never independent observations. This controls the family for the chosen condition pair, including unavailable tests as p=1. Holm controls family-wise error without requiring independence between tests. BY controls FDR under general dependence; BH assumes independent or positively dependent tests. Corrections require valid underlying p-values.'),personalElement('p','These are exploratory within-session comparisons. They do not correct for choosing ranges after viewing data, testing other pairs, repeated live updates, trial dependence, or condition/order confounding. The spectral bootstrap is provisional and its minimum p-value is 0.001, which can limit discoveries with large correction families. Speller tests use paired attended/unattended means across calibration-letter blocks (minimum 3), not overlapping flashes as independent trials. These remain exploratory; letter blocks can still share drift, and live repeated looks are uncorrected. The baseline contains preceding flash responses. This is not held-out decoding validation. Purple marks indicate p < .05 using the selected corrected or uncorrected method; each graph has its own highlight checkbox. Graph correction menus and Stats stay synchronized. Uncorrected marks do not control multiple comparisons. Marks and remain when the drawer closes; a significant sample does not establish component onset or duration. These settings do not alter recording or standard exports.') ]));
 const status=personalElement('p','Choose a range to calculate.','muted');status.id='pointStatsStatus';status.setAttribute('role','status');body.append(status);const output=personalElement('div');output.id='pointStatsOutput';body.append(output);panel.append(body);document.body.append(panel);
 const queue=()=>{clearTimeout(pointStatsTimer);++pointStatsRequest;delete graphStatsData.points;delete graphStatsData.map;delete graphStatsErrors.points;delete graphStatsErrors.map;syncGraphStatsControls();clearPointStats();$('pointStatsOutput').replaceChildren();$('pointStatsStatus').textContent='Updating…';$('pointHigh').closest('label').hidden=$('pointMode').value==='single';pointStatsTimer=setTimeout(async()=>{await fetchPointStats(true);const other=$('pointDomain').value==='map'?'points':'map';if([...document.querySelectorAll('.graph-significance input:checked')].some(el=>{const id=el.closest('.graph-significance').previousElementSibling.id;return (id.includes('-tf-')?'map':'points')===other}))await fetchPointStats(true,other)},350)};
 controls.querySelectorAll('input,select').forEach(el=>el.addEventListener(el.type==='number'?'input':'change',queue));
 panel.addEventListener('toggle',()=>{if(panel.open){if($('supplementalResults'))$('supplementalResults').open=false;fetchPointStats()}else{clearTimeout(pointStatsTimer)}});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel.open)panel.open=false});
 setInterval(()=>{
  const current=(!active&&selectedResult?selectedResult:state),session=current?.session,step=document.body.dataset.journeyStep;
  if(step==='summary'&&(session?.mode==='erp'||session?.protocol==='alpha'||document.body.classList.contains('artifact-session-open')||document.body.classList.contains('writing-session-open'))){
   panel.hidden=true;panel.open=false;return;
  }
  const visible=['run','summary'].includes(step)&&['erp','tf'].includes(session?.mode)&&[...document.querySelectorAll('#channelERPs canvas,#stageChannelERPs canvas,#spellerSummary canvas')].some(c=>c.getClientRects().length);
  panel.hidden=!visible;if($('supplementalResults'))$('supplementalResults').hidden=step!=='summary'&&!visible;if(!visible){if(panel.open)panel.open=false;return}
  mountStatsActions(panel,step);syncStatsSpectralControls(session,current);syncGraphStatsControls();
  if(pointStatsContext!==session.id){pointStatsContext=session.id;delete graphStatsData.points;delete graphStatsData.map;delete graphStatsErrors.points;delete graphStatsErrors.map;++pointStatsRequest;clearPointStats();pointStatsRevision='';$('pointStatsOutput').replaceChildren();const spectral=session.mode==='tf';$('pointDomain').value='points';$('pointDomain').closest('label').hidden=!spectral;for(const id of ['pointFirst','pointSecond']){const el=$(id);el.replaceChildren();session.conditions.forEach((c,i)=>el.add(new Option(c,String(i))))}$('pointSecond').value='1';for(const [id,val]of [['pointLow',spectral?2:0],['pointHigh',spectral?40:800]]){const el=$(id);el.min=spectral?2:-200;el.max=spectral?40:800;el.step=spectral?.5:1;el.value=val;el.closest('label').firstChild.textContent=(id==='pointLow'?'From':'To')+(spectral?' (Hz)':' (ms)');el.setAttribute('aria-label',el.closest('label').firstChild.textContent)}if(panel.open)fetchPointStats()}
  const map=$('pointDomain').value==='map';for(const id of ['pointMode','pointLow','pointHigh'])$(id).closest('label').hidden=map||(id==='pointHigh'&&$('pointMode').value==='single');
  const revision=String((!active&&selectedResult?selectedResult:state)?.analysis?.trial_count||0);
  if(panel.open&&$('pointAuto').checked&&!pointStatsBusy&&revision!==pointStatsRevision){pointStatsRevision=revision;fetchPointStats()}
 },1000);
}
async function fetchPointStats(force=false,domainOverride=null){
 const panel=$('pointStatsPanel'),session=pointStatsSession();if((!panel?.open&&!force)||panel.hidden||!session)return;const domain=domainOverride||$('pointDomain').value;
 const request=++pointStatsRequest,low=Number($('pointLow').value),single=$('pointMode').value==='single',high=single?low:Number($('pointHigh').value);
 if(domain===$('pointDomain').value){clearPointStats();$('pointStatsOutput').replaceChildren()}
 if($('pointDomain').value!=='map'&&($('pointLow').value===''||(!single&&$('pointHigh').value==='')||!Number.isFinite(low)||!Number.isFinite(high)||high<low)){$('pointStatsStatus').textContent='Enter a valid range.';return}
 const params=new URLSearchParams({low:domain==='points'?(session.mode==='tf'?2:-200):low,high:domain==='points'?(session.mode==='tf'?40:800):high,single:domain==='points'?false:single,first:$('pointFirst').value,second:$('pointSecond').value,correction:$('pointCorrection').value,full:true,domain});
 delete graphStatsErrors[domain];pointStatsBusy=request;if(domain===$('pointDomain').value)$('pointStatsStatus').textContent='Calculating…';
 try{const data=await api(`point-statistics/${session.id}?${params}`);if(request!==pointStatsRequest||session.id!==pointStatsSession()?.id)return;graphStatsData[domain]={...data,session:session.id};if(domain===$('pointDomain').value){pointStatsData=graphStatsData[domain];const inspected=domain==='points'?{...data,channels:Object.fromEntries(Object.entries(data.channels).map(([ch,c])=>[ch,{...c,points:single?c.points.filter(p=>p.x===c.points.reduce((best,v)=>Math.abs(v.x-low)<Math.abs(best.x-low)?v:best,c.points[0])?.x):c.points.filter(p=>p.x>=low&&p.x<=high)}]))}:data;renderPointStats(inspected)}redrawPointStats()}
 catch(e){if(request===pointStatsRequest){graphStatsErrors[domain]=e.message;$('pointStatsStatus').textContent=e.message}}
 finally{if(pointStatsBusy===request)pointStatsBusy=false;syncGraphStatsControls()}
}
function renderPointStats(data){
 const map=data.mode==='tf-map';
 const count=Object.values(data.channels).reduce((n,c)=>n+c.points.filter(p=>p.significant).length,0);
 $('pointStatsStatus').textContent=`${data.conditions.join(' − ')} · ${data.ready_count}/${data.family_size} tests available (through ${data.trial_count} completed trials/blocks) · ${count} displayed points below ${data.correction==='none'?'uncorrected':'adjusted'} p = .05`;
 const output=$('pointStatsOutput');output.replaceChildren(personalElement('small',data.method+' · completed trials/blocks only'));
 if(data.calibration)output.append(personalElement('p','Calibration data · exploratory, not held-out accuracy.','muted'));
 for(const [ch,c]of electrodeEntries(data.channels)){
  const section=personalElement('section'),heading=personalElement('h4',electrodeLabel(ch));section.append(heading);
  const plot=document.createElement('canvas');plot.hidden=map;plot.id='point-probability-'+ch;plot.height=120;section.append(plot);
  const detail=document.createElement('details');detail.append(personalElement('summary','Point values'));const table=document.createElement('table'),head=document.createElement('tr');for(const s of [...(map?['Time (s)']:[]),data.unit,'Δ','n A/B','p','Adjusted p'])head.append(personalElement('th',s));table.append(head);
  const fmt=v=>v==null?'—':Number(v).toPrecision(3);
  (map?c.points.filter(p=>p.significant).slice(0,200):c.points).forEach(p=>{const row=document.createElement('tr');row.classList.toggle('point-significant',p.significant);for(const value of [...(map?[p.time]:[]),Number(p.x.toFixed(2)),fmt(p.difference),p.n.join('/'),fmt(p.p),fmt(p.adjusted_p)])row.append(personalElement('td',String(value)));if(p.reason)row.title=p.reason;table.append(row)});detail.append(table);section.append(detail);if(map)section.append(personalElement('small',`${c.points.filter(p=>p.significant).length} ${data.correction==='none'?'uncorrected':'corrected'} cells; point table shows up to 200 discoveries. Open Time–frequency power below the electrode plot to view outlines.`));
  const unavailable=c.points.filter(p=>!p.ready);if(unavailable.length)section.append(personalElement('small',[...new Set(unavailable.map(p=>p.reason))].join(' · ')));
  output.append(section);
  const draw=()=>{const {ctx,w,h}=canvas(plot.id),pts=c.points,lo=pts[0]?.x??0,hi=pts.at(-1)?.x??lo+1,x=v=>30+(v-lo)/(hi-lo||1)*(w-42),ceiling=chartAxis(plot,'logp',0,5,{l:30,t:15,b:h-25},draw,'positive')[1],y=p=>h-25+Math.log10(Math.max(p,1e-12))*(h-40)/ceiling;ctx.save();ctx.beginPath();ctx.rect(0,13,w,h-36);ctx.clip();line(ctx,[[30,y(.05)],[w-12,y(.05)]],'#9b8cae',1);text(ctx,'.05',0,y(.05)+3,'#786b88',9);for(const p of pts){if(!p.ready)continue;ctx.beginPath();ctx.fillStyle=p.significant?'#7046ad':'#9ca5b0';ctx.arc(hi===lo?w/2:x(p.x),y(p.adjusted_p),2.3,0,Math.PI*2);ctx.fill()}ctx.restore();text(ctx,'Adjusted p (log scale)',30,11,'#786b88',9);text(ctx,String(Number(lo.toFixed(1))),30,h-7);if(hi!==lo)text(ctx,String(Number(hi.toFixed(1)))+' '+data.unit,w-57,h-7)};plot._redraw=draw;if(!map)draw();
 }
}

// Saved voltage comparisons. A scan is independent of the selected window.
// Keep one context per displayed session, never an accumulating history of EEG.
let savedVoltage=null;
function voltageContext(session){
 if(savedVoltage?.id!==session.id){
  const window=session.recordType==='artifact'?[.1,.4]:session.protocol==='speller'?[.3,.5]:session.window||[.3,.5];
  savedVoltage={id:session.id,schedule:session.protocol==='speller',enabled:false,range:window.slice(),first:0,second:1,show:true,method:'bh',request:0};
 }
 return savedVoltage;
}
function voltageAction(host,record){
 const artifact=record.recordType==='artifact';
 if(!artifact&&record.mode!=='erp')return;
 const v=voltageContext(record);
 const button=personalButton('',()=>{
  if(savedVoltage!==v)return;
  v.enabled=!v.enabled;
  if(artifact){
   if(v.enabled){artifactSingleTrials=false;artifactResultMode=artifactExampleMode='waveform'}
   renderSavedArtifact(artifactSavedRecord,artifactOriginalData,artifactResultCondition);
  }else if(record.protocol==='speller'){
   const ui=spellerSavedReview;
   if(v.enabled){ui.mode='voltage';ui.single=false;ui.openCalibration()}
   ui.draw();
  }else{
   if(v.enabled){erpTrialView.single=false;resultSpectralMode='voltage'}
   renderRevision='';render();
  }
 });
 button.className='voltage-stats-toggle';button.append(statsIcon('stats'));
 button.title='Show voltage statistics on averages';button.setAttribute('aria-label','Voltage statistics');
 button.setAttribute('aria-pressed',String(v.enabled));host.append(button);
}
// Only repaint the markers' host plots on a few keyframes. Never re-run
// statistics or change the time coordinates of the significant samples.
function cueVoltageHighlights(v){
 clearTimeout(v.cueTimer);v.markerShift=0;v.markerHeight=4;
 if(!v.enabled||!v.show||!v.scan||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 const plots=v.plots.filter(el=>v.scan[el._channel]?.[v.method]?.length);
 if(!plots.length)return;
 const frames=[[0,2,2],[65,0,6],[155,0,4],[1000,-1.5,4],[1070,1,4],[1140,-.5,4],[1210,0,4]];
 const start=performance.now();
 function tick(i){
  if(v!==savedVoltage||!v.enabled||!v.show||!v.grid?.isConnected)return;
  const [,shift,height]=frames[i];v.markerShift=shift;v.markerHeight=height;
  if(i)for(const el of plots)if(el.isConnected&&el._voltage===v)el._redraw?.();
  if(i+1<frames.length)v.cueTimer=setTimeout(()=>tick(i+1),Math.max(0,start+frames[i+1][0]-performance.now()));
 }
 tick(0);
}
function paintVoltageSelection(el,ctx,box,x,axis){
 const v=el._voltage;
 if(!v||savedVoltage!==v||!v.enabled)return;
 const [a,b]=v.preview||v.range;
 ctx.save();ctx.beginPath();ctx.rect(box.l,box.t,box.r-box.l,box.b-box.t);ctx.clip();
 ctx.fillStyle='rgba(63,104,172,.15)';ctx.fillRect(x(a),box.t,Math.max(2,x(b)-x(a)),box.b-box.t);
 if(v.show){
  const scan=v.scan?.[el._channel],hits=scan?.[v.method]||[];
  ctx.fillStyle='#7543ae';
  if(scan&&!hits.length){
   const label=scan.tested?'No significant windows':'Insufficient data for pointwise tests';
   ctx.font='600 11px system-ui';ctx.textAlign='center';ctx.textBaseline='top';
   const center=(box.l+box.r)/2,width=box.r-box.l-6;
   ctx.strokeStyle='rgba(255,255,255,.95)';ctx.lineWidth=3;ctx.lineJoin='round';
   ctx.strokeText(label,center,box.t+3,width);ctx.fillText(label,center,box.t+3,width);
  }
  const step=(axis[1]-axis[0])/2;
  for(let i=0;i<hits.length;i++){
   const start=hits[i];while(i+1<hits.length&&hits[i+1]===hits[i]+1)i++;
   const left=x(axis[start]-step),right=x(axis[hits[i]]+step);
   ctx.fillRect(left,box.t+2+(v.markerShift||0),Math.max(2,right-left),v.markerHeight||4);
  }
 }
 ctx.restore();
}
function bindVoltageSelection(el,ctx,box,x,axis){
 if(!el._voltage||axis.length<2)return;
 const v=el._voltage;paintVoltageSelection(el,ctx,box,x,axis);
 el.title='Click for a sample or drag to compare a time window.';
 const where=e=>{const r=el.getBoundingClientRect();return [(e.clientX-r.left)*el.clientWidth/r.width,(e.clientY-r.top)*el.clientHeight/r.height]};
 const inside=e=>{const [px,py]=where(e);return px>=box.l&&px<=box.r&&py>=box.t&&py<=box.b};
 const snap=e=>axis[Math.min(axis.length-1,Math.max(0,Math.round((where(e)[0]-box.l)/(box.r-box.l)*(axis.length-1))))];
 el._statsDown=e=>{
  if(e.button!==0||!inside(e)||v!==savedVoltage||!v.enabled)return;
  e.preventDefault();e.stopImmediatePropagation();const anchor=snap(e);
  const move=ev=>{const end=snap(ev);v.preview=[Math.min(anchor,end),Math.max(anchor,end)];if(!v.frame)v.frame=requestAnimationFrame(()=>{v.frame=null;if(v===savedVoltage&&el.isConnected)el._redraw?.()})};
  const end=ev=>{
   window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',end);
   if(v!==savedVoltage||!el.isConnected)return;
   if(ev.type==='pointerup'){move(ev);v.range=v.preview}
   v.preview=null;refreshVoltage(v);
  };
  window.addEventListener('pointermove',move);window.addEventListener('pointerup',end);window.addEventListener('pointercancel',end);
 };
 if(!el._statsBound){el.addEventListener('pointerdown',ev=>el._statsDown?.(ev),true);el._statsBound=true}
}
function voltageControls(v,el){
 const area=personalElement('div',undefined,'voltage-statistics'),row=personalElement('div',undefined,'voltage-highlight'),label=personalElement('label'),check=document.createElement('input');
 check.type='checkbox';check.checked=v.show;label.append(check,document.createTextNode('Highlight significant time windows'));
 const method=document.createElement('select');method.setAttribute('aria-label','Multiple comparisons correction');
 method.add(new Option('Corrected (FDR)','bh'));method.add(new Option('Uncorrected','none'));method.value=v.method;
 const heading=personalElement('strong','Calculating…'),plot=personalElement('canvas');plot.height=192;plot.dataset.logicalHeight='192';plot.style.height='192px';plot.id='volt-window-'+el.id;
 row.append(label,method);area.append(row,heading,plot);el.after(area);
 const change=()=>{v.show=check.checked;v.method=method.value;cueVoltageHighlights(v);updateVoltagePanels(v)};
 check.onchange=method.onchange=change;
 el._statsPanel={area,heading,plot,check,method};
}
function drawVoltageComparison(plotEl,row,result){
 const {ctx,w,h}=canvas(plotEl.id);
 const [a,b]=row.values,baseline=result.baseline,groups=baseline?[a]:[a,b],values=groups.flat();
 const min=Math.min(0,...values),max=Math.max(0,...values),pad=Math.max(1,max-min)*.18;
 const l=46,r=w-12,t=26,bottom=h-29;
 const [lo,hi]=setupAxisDrag(plotEl.id,min-pad,max+pad,{l,r,t,b:bottom},'comparison');
 const y=value=>bottom-(value-lo)/(hi-lo)*(bottom-t);
 for(let i=0;i<=3;i++){
  const val=lo+(hi-lo)*i/3;line(ctx,[[l,y(val)],[r,y(val)]],'#e3e9ee');text(ctx,val.toFixed(1),2,y(val)+3,'#708292',10);
 }
 text(ctx,'µV',2,13,'#708292',10);
 if(baseline&&lo<=0&&hi>=0){line(ctx,[[l,y(0)],[r,y(0)]],'#8794a1',1.4);text(ctx,'Pre-cue mean',l+2,y(0)-3,'#586879',10)}
 const pos=i=>l+(i+1)*(r-l)/(groups.length+1);
 groups.forEach((arr,j)=>{
  const x=pos(j),color=colors[j];ctx.save();ctx.beginPath();ctx.rect(l,t,r-l,bottom-t);ctx.clip();ctx.save();ctx.fillStyle=color;ctx.globalAlpha=.42;
  arr.forEach((n,i)=>{ctx.beginPath();ctx.arc(x+Math.sin(7.1*i)*Math.min(24,(r-l)*.09),y(n),3,0,Math.PI*2);ctx.fill()});ctx.restore();
  if(arr.length){
   const mean=arr.reduce((a,b)=>a+b,0)/arr.length;
   const se=arr.length>1?Math.sqrt(arr.reduce((a,b)=>a+(b-mean)**2,0)/(arr.length*(arr.length-1))):0;
   line(ctx,[[x-16,y(mean)],[x+16,y(mean)]],color,3);
   if(!result.schedule){line(ctx,[[x,y(mean-se)],[x,y(mean+se)]],color,2);
   for(const z of [mean-se,mean+se])line(ctx,[[x-7,y(z)],[x+7,y(z)]],color,1.8)}
  }
  ctx.restore();ctx.save();ctx.fillStyle=color;ctx.textAlign='center';ctx.font='11px system-ui';ctx.fillText(result.labels[j],x,h-10,(r-l)/(groups.length+1)-4);ctx.restore();
 });
 const stat=row.stats;
 if(stat.ready){
  if(!baseline)line(ctx,[[pos(0),23],[pos(0),17],[pos(1),17],[pos(1),23]],'#617382');
  const s=stat.p<.001?'***':stat.p<.01?'**':stat.p<.05?'*':'ns';
  text(ctx,s,(l+r)/2-6,13,'#425568',12);
 }else text(ctx,'Insufficient data for a test',l,14,'#667788',11);
}
function updateVoltagePanels(v){
 if(v!==savedVoltage||!v.enabled||!v.grid?.isConnected)return;
 const result=v.result;
 const notes=v.notes;notes.replaceChildren();
 if(result)notes.append(personalElement('p',result.method+(result.schedule?'. Dots show individual flashes and bars show the means. We keep the EEG in order and try 99,999 alternative target schedules with the same usable target count and row and column timing. The p-value measures how often the absolute difference is at least this large. Position, gaze and intervening flashes can contribute.':'. Dots show observations, bars show mean ± SE.')+' Selected-window tests are exploratory and uncorrected. Top bars use '+(v.method==='bh'?'Benjamini–Hochberg FDR':'uncorrected p-values')+' at .05 across '+result.family_size+' samples and electrodes for this comparison. Repeated looks and overlapping events can affect interpretation.'));
 const pairedNotes=[];
 for(const el of v.plots){
  const {check,method,heading,plot}=el._statsPanel;check.checked=v.show;method.value=v.method;method.disabled=!v.show;
  el._redraw?.();
  const row=result?.channels[el._channel];
  plot.style.visibility=row?'visible':'hidden';
  if(!row){heading.textContent=v.error||(v.schedule?'Testing flash schedules…':'Calculating…');continue}
  const [a,b]=result.interval.map(n=>Math.round(n*1000)),interval=a===b?a:a+'–'+b;
  heading.textContent='Mean voltage · '+interval+' ms'+(result.schedule?' · Randomization test':'');
  const s=row.stats,summary=!s.ready?s.reason:result.schedule?'Attended − unattended '+s.difference.toFixed(2)+' µV · '+fmtP(s.p):fmtP(s.p)+' · t('+s.df.toFixed(1)+') = '+s.t.toFixed(3);
  if(row.paired){
   const p=row.paired,stat=p.stats,n=p.n[0],scanned=v.scan?.[el._channel]?.paired;
   const mean=a=>a.reduce((a,b)=>a+b,0)/a.length;
   const delta=n?(mean(p.values[1])-mean(p.values[0])).toFixed(2)+' µV · ':'';
   const detail=stat.ready?'t('+stat.df+') = '+(-stat.t).toFixed(3)+' · '+fmtP(stat.p):stat.reason;
   pairedNotes.push(electrodeLabel(el._channel)+' · '+n+' paired '+(n===1?'letter':'letters')+' · '+delta+detail+(scanned?.tested?' · '+scanned[v.method].length+' of '+scanned.tested+' timepoints significant':''));
  }
  const count=v.scan?.[el._channel]?.[v.method]?.length;
  const tested=v.scan?.[el._channel]?.tested;
  const scanText=tested?count+' of '+tested+' timepoints significant':'Not enough data for pointwise tests';
  notes.append(personalElement('p',electrodeLabel(el._channel)+' · n = '+(result.baseline?row.n[0]:row.n.join(' / '))+' · '+interval+' ms · '+summary+' · '+scanText));
  check.title=count?count+' significant samples':v.scan?.[el._channel]?.tested?'No significant samples':'Insufficient data for pointwise tests';
  plot._redraw=()=>{if(plot.isConnected&&plot.clientWidth)drawVoltageComparison(plot,row,result)};plot._redraw();
 }
 if(pairedNotes.length){
  notes.append(personalElement('h4','Paired-letter analysis'),personalElement('p','For the same window, each calibration letter with both flash types contributes one attended minus unattended difference. The paired t-test needs at least three letters.'));
  for(const note of pairedNotes)notes.append(personalElement('p',note));
 }
}
async function refreshVoltage(v){
 const token=++v.request;v.error='';v.result=null;updateVoltagePanels(v);
 const [low,high]=v.range,scan=!v.scan;
 try{
  if(v.schedule&&v.pending){
   await v.pending.catch(()=>{});
   if(v!==savedVoltage||v.request!==token||!v.enabled||!v.grid?.isConnected)return;
  }
  const request=v.artifact?api('developer/explore',{...v.artifact,compact:true,stage:'statistics',low,high,scan})
    :api('point-statistics/'+v.id+'?'+new URLSearchParams({domain:'voltage',first:v.first,second:v.second,low,high,scan:Number(scan),...(v.schedule?{test:'schedule'}:{})}));
  if(v.schedule)v.pending=request;
  const result=await request;
  if(v.pending===request)v.pending=null;
  if(savedVoltage!==v||token!==v.request||!v.grid?.isConnected)return;
  if(scan){v.scan=result.channels;cueVoltageHighlights(v)}v.result=result;v.range=result.interval;
 }catch(e){if(token!==v.request)return;v.error=e.message}
 updateVoltagePanels(v);
}
function setupVoltageStats(session,grid,plots,more,artifact=null){
 const v=voltageContext(session);v.schedule=session.protocol==='speller';
 if(!artifact&&session.protocol!=='speller'&&!v.key&&session.window)v.range=session.window.slice();
 const button=(artifact?$('savedArtifactSession'):$('experimentResults')).querySelector('.voltage-stats-toggle');
 button?.setAttribute('aria-pressed',String(v.enabled));
 if(!more||!grid)return;
 const key=JSON.stringify(artifact||[session.id,v.first,v.second]);
 if(key!==v.key){v.key=key;v.request++;v.scan=null;v.result=null}
 clearTimeout(v.cueTimer);v.markerShift=0;v.markerHeight=4;
 v.artifact=artifact;v.grid=grid;v.plots=plots;
 let notes=more.querySelector('.voltage-test-notes');
 if(!notes){notes=personalElement('div',undefined,'voltage-test-notes');more.append(notes)}
 v.notes=notes;notes.hidden=!v.enabled;
 grid.querySelectorAll('.voltage-statistics,.voltage-pair').forEach(el=>el.remove());
 for(const el of plots){el._voltage=null;el._statsDown=null}
 if(!v.enabled||!plots.length)return;
 if(session.conditions?.length>2&&!artifact){
  const pair=personalElement('div',undefined,'voltage-pair');
  for(const name of ['first','second']){
   const select=document.createElement('select');select.setAttribute('aria-label',name+' condition');
   session.conditions.forEach((label,i)=>select.add(new Option(label,i)));select.value=v[name];
   select.onchange=()=>{const other=name==='first'?'second':'first';if(+select.value===v[other])v[other]=v[name];v[name]=+select.value;renderRevision='';render()};pair.append(select)
  }
  grid.prepend(pair);
 }
 for(const el of plots){el._voltage=v;el._channel=el.id.split('-').at(-1);voltageControls(v,el)}
 if(v.result){cueVoltageHighlights(v);updateVoltagePanels(v)}else void refreshVoltage(v);
}
