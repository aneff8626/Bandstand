"""Bounded Run preview: recent completed cues, never full-session time-frequency work."""
import numpy as np
from analysis import FS, CHANNELS

MAX_PREVIEW_TRIALS = 6

def preview_artifact(record, rows, selection=None, *, notch=True, notched=None):
    from artifact_explorer import analyze_artifact
    if not rows:return None
    # Only complete trials enter the preview. Preserve all acquired samples on disk;
    # this is a rolling descriptive view, not the saved session analysis.
    t_last=float(rows[-1][0]);cues=record.get('cues',[])
    observed={v['index']:v['displayed_at'] for v in record.get('displayed_cues',[])}
    pairs=[]
    for i,cue in enumerate(cues):
        if not cue.get('active') or (i and cues[i-1].get('active')):continue
        onset=observed.get(cue['index'])
        if onset is None or abs(onset-cue['onset'])>.25:continue
        end=next((v for v in cues[i+1:] if not v.get('active')),None)
        required=max(onset+1.5,observed.get(end['index'],end['onset']) if end else onset+1.5)
        if t_last>=required:pairs.append((cue,end))
    if not pairs:return None
    action=record.get('requested_action') or record['action']
    conditions=list(dict.fromkeys(v.get('action',action) for v in cues if v.get('active')))
    # Pool speech for an inexpensive speech-versus-rest spectrum. Never pool
    # opposing eye/head/tongue directions into a cancelling voltage average.
    chosen=selection if selection in conditions else (None if action=='talking' else pairs[-1][0].get('action',action))
    if chosen:pairs=[pair for pair in pairs if pair[0].get('action',action)==chosen]
    pairs=pairs[-MAX_PREVIEW_TRIALS:]
    if not pairs:return None
    selected=[v for pair in pairs for v in pair if v is not None]
    subset={**record,'cues':selected,'channels':CHANNELS}
    action=record.get('requested_action') or record['action']
    mode='power' if action in ('talking','jaw_clench','smile') else 'waveform'
    x=np.asarray(rows,float).reshape(-1,9)
    raw=x[:,1:5]
    values=raw
    if notch:
        if notched is not None and len(notched)==len(raw):
            values=np.asarray(notched,float)
        else:
            # Direct callers without the live engine's parallel notch stream.
            from analysis import Filters
            values=Filters(notch_only=True).process(raw)
        # A smaller filtered value must not conceal unusable input.
        values=np.where(np.isfinite(raw)&(np.abs(raw)<999),values,np.nan)
    data=analyze_artifact(subset,x[:,0],values,condition='all',members=list({v.get('action',action) for v in selected}),live=True,stage=mode)
    # Send only the four plots' ingredients; do not serialize example waveforms,
    # return maps or all utterance/place/manner groups into the UI every few seconds.
    names=('id','action','channels')+(('times','waveform','quiet_waveform') if mode=='waveform' else ('frequencies','spectra'))
    result={k:data[k] for k in names}
    result.update(preview=True,notch=notch,mode=mode,action=chosen or action,preview_limit=MAX_PREVIEW_TRIALS,completed_cues=len(pairs),conditions=[] if action=='talking' else conditions)
    return result
