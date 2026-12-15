"""Local artifact examples and descriptive summaries, aligned to recorded UI cues."""
import json,re
from functools import lru_cache
from pathlib import Path
import numpy as np
from analysis import FS, CHANNELS
from artifact_protocol import SPEECH_ITEMS
from artifact_display import mean_interval,filter_recording
from artifact_time_frequency import trial_power,pack_ersp,TIMES,FREQUENCIES


def artifact_history(root):
    records=[]
    for p in sorted(Path(root).glob('*.json'),reverse=True):
        if p.is_symlink() or p.name.endswith(('.motion.json','.pending.json')):continue
        try:
            r=json.loads(p.read_text())
            if r.get('id') and p.with_suffix('.npz').is_file():
                row={k:r.get(k) for k in ('id','requested_action','started','cancelled','samples','source')}
                row['requested_action']=r.get('requested_action') or r.get('action') or 'unknown'
                row.update(completion_percent=artifact_completion(r),ended=r.get('stopped_at',r.get('ends')),subject_id=r.get('participant',{}).get('subject_id',''),experiment_session_id=r.get('participant',{}).get('experiment_session_id',''))
                records.append(row)
        except (ValueError,OSError):continue
    return records


@lru_cache(maxsize=2)
def _artifact_inputs(json_path,npz_path,json_stamp,npz_stamp,filter_key):
    # Bounded in-memory cache. File stamps invalidate edits/deletions; display filters
    # are shared across the three stages, never written into the saved recording.
    r=json.loads(Path(json_path).read_text())
    with np.load(npz_path,allow_pickle=False) as data:t=data['times'];raw=data['raw']
    x,options=filter_recording(t,raw,dict(filter_key))
    for array in (t,raw,x):array.setflags(write=False)
    return r,t,raw,x,options


def explore_artifact(root,identifier,grouping="condition",filters=None,stage="full",selection=None,trial_index=None):
    if stage not in ("waveform","power","full"):raise ValueError("Unknown analysis stage")
    if not isinstance(identifier,str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,80}',identifier):raise ValueError('Invalid recording ID')
    p=Path(root)/identifier
    if p.with_suffix('.json').is_symlink() or p.with_suffix('.npz').is_symlink():raise ValueError('Invalid recording path')
    from artifact_display import settings
    jp,npz=p.with_suffix('.json'),p.with_suffix('.npz')
    stamps=lambda f:(f.stat().st_mtime_ns,f.stat().st_size)
    r,t,raw,x,options=_artifact_inputs(str(jp.resolve()),str(npz.resolve()),stamps(jp),stamps(npz),tuple(sorted(settings(filters).items())))
    result=analyze_artifact(r,t,x,grouping=grouping,stage=stage,selection=selection,trial_index=trial_index)
    if any(options.values()):
        original=analyze_artifact(r,t,raw,grouping=grouping,live=True,stage="waveform",selection=selection)
        def restore_flags(a,b):
            if "detection" in b:a["detection"]=b["detection"]
            flags={e["number"]:e.get("flagged") for e in b.get("examples",[])}
            for e in a.get("examples",[]):e["flagged"]=flags.get(e["number"])
            for key in a.get("by_condition",{}):restore_flags(a["by_condition"][key],b["by_condition"][key])
        restore_flags(result,original)
    result["display_filters"]=options
    return result


def analyze_artifact(r,t,x,condition=None,live=False,grouping="condition",members=None,stage="full",selection=None,trial_index=None):
    identifier=r['id']
    if x.shape!=(len(t),4) or r.get('channels',CHANNELS)!=CHANNELS:raise ValueError('Unsupported recording layout')
    if not np.isfinite(t).all() or np.any(np.diff(t)<=0):raise ValueError('Recording timestamps are not strictly increasing')
    conditions=list(dict.fromkeys(c.get('action') for c in r.get('cues',[]) if c.get('action')))
    speech=any(c in SPEECH_ITEMS for c in conditions)
    if grouping not in ('condition','place','manner'):raise ValueError('Unknown artifact grouping')
    if len(conditions)>1 and condition is None:
        groups={name:[name] for name in conditions}
        if speech and grouping in ('place','manner'):
            groups={}
            for name in conditions:
                key=SPEECH_ITEMS.get(name,{}).get(grouping,'unknown');groups.setdefault(key,[]).append(name)
        # Preserve legacy schedules; new grouped recordings also offer a pooled view.
        if r.get('presentation') in ('identification-v4','identification-v5','identification-v6'):groups={'all':conditions,**groups}
        labels={name:('All utterances' if speech else 'All movements') if name=='all' else SPEECH_ITEMS[name]['label'] if name in SPEECH_ITEMS else {'smile_teeth':'Teeth showing','smile_closed':'No teeth showing'}.get(name,name.replace('_',' ')) for name in groups}
        return dict(id=identifier,action=r.get('requested_action') or r.get('action') or 'unknown',started=r['started'],cancelled=r.get('cancelled',False),channels=CHANNELS,conditions=list(groups),condition_labels=labels,grouping=grouping,speech=speech,analysis_stage=stage,
                    by_condition={name:analyze_artifact(r,t,x,condition=name,live=live,grouping=grouping,members=selected,stage=stage,selection=selection,trial_index=trial_index) for name,selected in groups.items() if selection is None or name==(selection if selection in groups else next(iter(groups)))})
    observed={c['index']:c['displayed_at'] for c in r.get('displayed_cues',[]) if isinstance(c.get('displayed_at'),(int,float)) and np.isfinite(c['displayed_at'])}
    cues=r.get('cues',[]);action=(condition if condition!='all' else None) or r.get('requested_action') or r.get('action') or 'unknown';events=[]
    for i,c in enumerate(cues):
        active=c.get('active',i%2==0);previous=cues[i-1].get('active',(i-1)%2==0) if i else False
        kind='action' if active and not previous else 'return' if not active and previous and action!='blink' else None
        if not kind or condition is not None and c.get('action') not in (members or [condition]):continue
        actual=observed.get(c['index']);at=actual if actual is not None else c['onset']
        events.append(dict(index=c['index'],kind=kind,label=c['label'],time=at,planned=c['onset'],observed=actual is not None,eligible=actual is not None and abs(actual-c['onset'])<=.25))
    rel=np.arange(-FS//2,3*FS//2)/FS
    has_return=any(e['kind']=='return' for e in events)
    timeline_length=int(4.5*FS) if has_return else 2*FS
    timeline_times=np.arange(-FS//2,timeline_length-FS//2)/FS
    tf_centers=np.arange(-48,57)/16 if has_return else TIMES
    def valid(a,tt):
        return len(a)>1 and np.isfinite(a).all() and np.std(a)>.01 and np.max(np.abs(a))<999 and np.all((np.diff(tt)>0)&(np.diff(tt)<1.75/FS))
    def epoch(event,ch,length=2*FS):
        if not event['eligible']:return None
        first=np.searchsorted(t,event['time']-.5);values=x[first:first+length,ch];tt=t[first:first+length]
        if len(values)!=length or abs(tt[0]-(event['time']-.5))>=1.75/FS or not valid(values,tt):return None
        return values-values[:FS//2].mean()
    # Non-overlapping, two-second quiet segments before Ready. These have no cue;
    # their reference is a segment boundary, never an invented behavioral event.
    quiet_end=r['action_onset']-2
    quiet_events=[dict(time=float(start+.5),eligible=True) for start in np.arange(r.get('quiet_started',r['started']),quiet_end-2+1e-7,2)]
    def wave_summary(kind,ch,length=2*FS):
        candidates=quiet_events if kind=='quiet' else [e for e in events if e['kind']==kind]
        trials=[dict(number=i+1,values=v.tolist()) for i,e in enumerate(candidates) for v in [epoch(e,ch,length)] if v is not None]
        completed=sum(bool(len(t) and t[-1]>=e['time']+length/FS-.5-1/FS) for e in candidates)
        return dict(**mean_interval([v['values'] for v in trials]),excluded=max(0,completed-len(trials)),trials=trials)
    # Short visual speech uses half-second segments entirely inside each utterance.
    speech_short=r.get('presentation')=='identification-v6' and speech
    segment=FS//2 if speech_short else FS
    frequencies=np.fft.rfftfreq(segment,1/FS);keep=(frequencies>=1)&(frequencies<=100);window=np.hanning(segment+1)[:-1]
    def powers(lo,hi,ch):
        if stage=="waveform":return []
        start=np.searchsorted(t,lo);end=np.searchsorted(t,hi);out=[]
        for a in range(start,end-segment+1,segment//2):
            v=x[a:a+segment,ch];tt=t[a:a+segment]
            if not valid(v,tt):continue
            psd=np.abs(np.fft.rfft((v-v.mean())*window))**2/(FS*np.sum(window**2));psd[1:-1]*=2;out.append(psd[keep])
        return out
    def pack_power(values):return dict(n=len(values),psd=np.mean(values,axis=0).tolist() if values else None)
    actions=[e for e in events if e['kind']=='action'];examples=[];action_powers=[[] for _ in CHANNELS]
    annotations=r.get('artifact_annotations',[])
    tf_trials=[[] for _ in CHANNELS];return_tf_trials=[[] for _ in CHANNELS];detected=[]
    for number,e in enumerate(actions):
        if live and (not len(t) or t[-1]<e['time']+1.5-1/FS):continue
        end_cue=next((c for c in cues if c['index']>e['index'] and not c.get('active',c['index']%2==0)),None)
        end=observed.get(end_cue['index'],end_cue['onset']) if end_cue else min(e['time']+2,r['ends'])
        start_idx=np.searchsorted(t,e['time']-1);end_idx=np.searchsorted(t,e['time']+4 if has_return else e['time']+3);tt=t[start_idx:end_idx];raw=x[start_idx:end_idx]
        values=[];quality=[];example_psd=[]
        for ch in range(4):
            used=epoch(e,ch) is not None
            quality.append('Included in action average' if used else 'Not in average: missing/late cue, clipping, gap, or incomplete epoch')
            baseline=(tt>=e['time']-.5)&(tt<e['time']);v=raw[:,ch].copy()
            if np.any(baseline) and np.isfinite(v[baseline]).all():v-=np.mean(v[baseline])
            if len(tt)>1:v[np.flatnonzero(np.diff(tt)>1.75/FS)+1]=np.nan
            values.append([float(a) if np.isfinite(a) else None for a in v])
            end_observed=end_cue is not None and end_cue['index'] in observed and abs(observed[end_cue['index']]-end_cue['onset'])<=.25
            ps=powers(e['time'],max(end,e['time']+1) if action=='blink' else end,ch) if e['eligible'] and end_observed and len(t) and t[-1]>=end-1/FS else [];action_powers[ch].extend(ps);example_psd.append(pack_power(ps))
        markers=[dict(time=c['time']-e['time'],label=('Go · ' if c['kind']=='action' else 'Return · ')+c['label'],observed=c['observed']) for c in events if e['time']-1<=c['time']<e['time']+3]
        highlights=[dict(start=max(-1,a['onset']-e['time']),end=min(3,a['offset']-e['time']),label=a['label'],kind=a.get('kind','ocular' if any(word in a['label'].lower() for word in ('eye','blink','saccade')) else 'noise'),channels=a['channels']) for a in annotations if a.get('offset',0)>=e['time']-1 and a.get('onset',0)<e['time']+3]
        tf=[];return_tf=[]
        return_event=next((v for v in events if v['kind']=='return' and end_cue and v['index']==end_cue['index']),None)
        if not live and stage=="full":
            for ch in range(4):
                power=trial_power(t,x[:,ch],e['time'],e['eligible'],centers=tf_centers)
                tf_trials[ch].append(power)
                if selection is None or trial_index==number:tf.append(pack_ersp([power if e['eligible'] else trial_power(t,x[:,ch],e['time'],centers=tf_centers)],centers=tf_centers))
                rp=trial_power(t,x[:,ch],return_event['time'],return_event['eligible'],centers=tf_centers) if return_event else None
                if rp is not None:return_tf_trials[ch].append(rp)
                if selection is None or trial_index==number:return_tf.append(pack_ersp([rp if return_event['eligible'] else trial_power(t,x[:,ch],return_event['time'],centers=tf_centers)] if return_event else [],centers=tf_centers))
        # This measures temporal overlap with a cue, not correct identification of behavior.
        eligible=e['eligible'] and end_observed and len(t) and t[-1]>=end-1/FS
        usable_channels=[CHANNELS[ch] for ch in range(4) if eligible and valid(x[(t>=e['time'])&(t<end),ch],t[(t>=e['time'])&(t<end)])]
        hits=[a for a in annotations if a.get('offset',0)>e['time'] and a.get('onset',0)<end and any(ch in a.get('channels',[]) for ch in usable_channels)]
        if usable_channels and 'artifact_annotations' in r:detected.append(bool(hits))
        examples.append(dict(cue_time=e['time'],cue_verified=e['eligible'],return_verified=bool(return_event and return_event['eligible']),return_observed=bool(return_event and return_event['observed']),ersp=tf,return_ersp=return_tf,return_offset=return_event['time']-e['time'] if return_event else None,flagged=bool(hits) if usable_channels else None,number=number+1,times=(tt-e['time']).tolist(),values=values,markers=markers,highlights=highlights,quality=quality,spectra=example_psd,observed=e['observed']))
    spectra=[]
    for ch in range(4):
        trial_ps=[e['spectra'][ch]['psd'] for e in examples if e['spectra'][ch]['psd'] is not None]
        stats=mean_interval(trial_ps)
        spectra.append(dict(rest=pack_power(powers(r.get('quiet_started',r['started']),r['action_onset']-2,ch)),action=dict(n=len(action_powers[ch]),psd=stats['mean'],trial_n=stats['n'],ci95=stats['ci95'],trials=trial_ps)))
    return dict(id=identifier,analysis_stage=stage,action=action,started=r['started'],cancelled=r.get('cancelled',False),participant=r.get('participant',{}),channels=CHANNELS,
                timeline_times=timeline_times.tolist(),timeline_waveform=[wave_summary('action',ch,timeline_length) for ch in range(4)],times=rel.tolist(),waveform=[wave_summary('action',ch) for ch in range(4)],return_waveform=[wave_summary('return',ch) for ch in range(4)],quiet_waveform=[wave_summary('quiet',ch) for ch in range(4)],
                frequencies=frequencies[keep].tolist(),spectra=spectra,examples=examples,psd_segment_seconds=segment/FS,
                ersp=[pack_ersp(p,centers=tf_centers) for p in tf_trials] if not live and stage=="full" else [],return_ersp=[pack_ersp(p,centers=tf_centers) for p in return_tf_trials] if not live and stage=="full" else [],ersp_times=tf_centers.tolist(),ersp_frequencies=FREQUENCIES.tolist(),
                has_return=any(e['kind']=='return' for e in events),detection=dict(flagged=sum(detected),eligible=len(detected),total=len(actions),percent=100*sum(detected)/len(detected) if detected else None),
                note=('Visual speech uses 0.5-second PSD segments (2-Hz bins) within the short response periods. ' if speech_short else '')+'Go/return markers are software display times, not measured movement onset. Dashed markers were planned but not observed; missing or >250 ms late cues do not enter averages. Individual time–frequency maps can still be inspected using a labeled planned or delayed cue; they remain excluded from verified-cue averages. Absolute power (dB re 1 µV²/Hz) requires no baseline or second condition and preserves valid windows when a baseline is unavailable. Waveforms subtract the preceding 0.5-second mean separately at action and return; the return baseline may contain the held action. The movement sequence average spans −0.5 to +4 seconds and retains both cues on one action-aligned time axis; only complete valid sequences enter that average. Separate short cue-aligned summaries retain −0.5 to +1.5 seconds. Quiet rest uses non-overlapping two-second segments before Ready, aligned to an arbitrary reference 0.5 seconds into each segment, not an actual cue. A two-second initial rest supplies only one segment and no confidence interval. Quiet rest segments are reused as context across movement categories and must not be counted again as new observations. Shading is the saved provisional detector estimate, not confirmation of the requested action. Power uses EEG with the selected display filters (off by default): Hann Welch segments (1 second, or 0.5 seconds for visual speech), 50% overlap, segment means removed. Action power uses observed timely action cues until the return/relax boundary; rest uses the initial quiet interval before countdown. Clipped, flat, nonfinite or gapped segments are omitted per electrode; the intended blink/movement/muscle signal is retained. Each movement direction is analyzed separately. Faint lines are individual repetitions; the bold line is their mean. PSD averages each repetition’s Welch segments first, then gives each repetition equal weight. 95% pointwise t intervals use repetition-level standard errors (n ≥ 2); they assume independent, approximately normal repetition estimates and are exploratory within this session, not population or simultaneous bands. No interval is inferred from overlapping Welch segments or from a single trial. Single-trial plots have no confidence interval. Filters are causal second-order high/low pass and a Q30 60-Hz notch, applied to a copy of the continuous data with resets at gaps; the first second after each reset is blank. Filtering can shift or distort transients; recordings and saved detector annotations stay unchanged. ERSP uses individual raw trials, 0.5-second Hann windows and 62.5-ms steps (2-Hz bins); values are 10 log10(mean power / mean pre-cue power). Baseline window centers are −0.75 to −0.25 s and contain only pre-cue samples. Near-zero baselines, gaps and invalid windows are blank. Summary averages power before taking the ratio; it is not the spectrum of the averaged waveform. Action ERSP is aligned to the action cue and uses its pre-action baseline; Return ERSP is aligned to the return/relax cue and uses its own preceding baseline, which may contain the held action. They therefore measure different contrasts. Later cues can occur within the displayed epoch. Quiet-rest ERSP is not estimated from a short, single baseline. Warm colors mean increased power, blue decreased power, and green approximately unchanged; one fixed ±12-dB scale applies to all plots. Flagged during cues counts trials with any saved detector annotation overlapping the action on a usable electrode. It is not validated accuracy: actual movements were not independently verified, other artifacts may trigger flags, and there is no tongue-specific detector. Intentionally produced artifacts are retained. Speech groups describe the initial sound in broad American English, not every sound in the utterance or an isolated articulator. A/E begin with vowels; place/manner comparisons also differ in words and durations. New visual speech recordings have no listening phase or spoken prompts. Older recordings retain their local audio-prompt schedule. Onset markers identify the response cue, not measured voice onset; anticipation, reading and speech can all contribute. No significance tests or automatic detector training.')


def artifact_completion(record):
    actions=[c for c in record.get('cues',[]) if c.get('active') and c.get('transition',True)]
    if not actions:return None
    observed={c['index']:c.get('displayed_at') for c in record.get('displayed_cues',[])}
    stopped=record.get('stopped_at',record.get('ends',0))
    completed=sum(c['index'] in observed and isinstance(observed[c['index']],(int,float)) and observed[c['index']]+c.get('duration',1)<=stopped+.01 for c in actions)
    return round(100*completed/len(actions))
