"""Local, on-demand event-related spectral power. Never transforms averaged ERPs."""
import copy
from functools import lru_cache
from urllib.parse import urlsplit, parse_qs
import numpy as np
from analysis import FS, CHANNELS, artifacts, compare
from point_statistics import adjust_pvalues

FREQUENCIES = np.arange(2., 41.)
TIMES = np.round(np.arange(-.2, .801, .02), 4)
BASELINE = (-1., -.2)


def wavelet_power(values, times, targets):
    """Three-cycle Morlet, unit-energy kernels; mask unsupported edges and gaps."""
    values = np.asarray(values, float); times = np.asarray(times, float)
    result = np.full((len(FREQUENCIES), len(targets)), np.nan)
    if len(times) < 3 or len(values) != len(times) or not np.isfinite(values).all(): return result
    for k, frequency in enumerate(FREQUENCIES):
        sigma = 3 / (2 * np.pi * frequency)
        radius = int(np.ceil(3.5 * sigma * FS))
        t = np.arange(-radius, radius+1) / FS
        kernel = (np.exp(2j*np.pi*frequency*t)-np.exp(-4.5))*np.exp(-t*t/(2*sigma*sigma))
        kernel /= np.sqrt(np.sum(abs(kernel)**2))
        power = abs(np.convolve(values-values.mean(), kernel, mode='full')[radius:radius+len(values)])**2
        for j, center in enumerate(targets):
            index = int(np.argmin(abs(times-center)))
            lo, hi = index-radius, index+radius
            if lo < 0 or hi >= len(times) or abs(times[index]-center)>1/FS: continue
            if np.any(np.diff(times[lo:hi+1])>1.5/FS): continue
            result[k,j] = power[index]
    return result


def summarize_maps(groups, correction):
    summaries = []
    for values in groups:
        a = np.asarray(values)
        if not len(a): summaries.append(dict(n=0, mean=None)); continue
        count = np.isfinite(a).sum(0)
        mean = np.divide(np.nansum(a,axis=0),count,out=np.full(a.shape[1:],np.nan),where=count>0)
        summaries.append(dict(n=len(a), mean=mean.tolist()))
    pvalues=[]; ready=[]
    shape=(len(FREQUENCIES),len(TIMES))
    for k,j in np.ndindex(shape):
        values=[np.asarray([a[k,j] for a in g if np.isfinite(a[k,j])]) for g in groups[:2]]
        stat=compare(*values,minimum=3) if len(values)==2 else {'ready':False}
        ready.append(stat['ready']);pvalues.append(stat.get('p',1.))
    return summaries,pvalues,ready


def compute_erp(trials, session, continuous, correction='bh', first=0, second=1):
    conditions=session['conditions']
    if first==second or not all(0<=v<len(conditions) for v in (first,second)): raise ValueError('Choose two different conditions')
    baseline_times=np.arange(BASELINE[0],BASELINE[1]+.001,.02)
    targets=np.concatenate([baseline_times,TIMES]); channels={}; family=[]; readiness=[]
    trials=[t for t in trials if session.get('protocol')!='speller' or t.get('speller',{}).get('phase')=='calibration']
    for channel in session.get('channels',CHANNELS):
        ci=CHANNELS.index(channel); groups=[[],[]]
        for trial in trials:
            condition=trial['condition_index']
            if condition not in (first,second) or not trial.get('channel_trials',{}).get(channel,{}).get('accepted'):continue
            onset=trial['onset']; mask=(continuous[:,0]>=onset-1.9)&(continuous[:,0]<=onset+1.7)
            segment=continuous[mask]; times=segment[:,0]-onset
            if not len(times):continue
            raw=segment[:,1:5]; baseline=(times>=-1)&(times<=-.2)
            if baseline.sum()<int(.78*FS) or artifacts(raw[baseline],times[baseline],session['thresholds'],[ci]):continue
            x=raw[:,ci]
            if session.get('protocol')=='reward':x=x-raw[:,[0,3]].mean(1)
            power=wavelet_power(x,times,targets)
            base=power[:,:len(baseline_times)]
            # Require the entire baseline's wavelet support; do not pad missing data.
            valid=np.isfinite(base).all(1)
            denominator=np.maximum(np.nan_to_num(base,nan=0).mean(1),1e-12)
            db=10*np.log10(np.maximum(power[:,len(baseline_times):],1e-12)/denominator[:,None])
            db[~valid,:]=np.nan
            if np.isfinite(db).any():groups[0 if condition==first else 1].append(db)
        summaries,p,r=summarize_maps(groups,correction)
        channels[channel]={'groups':summaries};family.extend(p);readiness.extend(r)
    q=adjust_pvalues(family,correction);size=len(FREQUENCIES)*len(TIMES)
    for i,entry in enumerate(channels.values()):
        entry['significant']=np.asarray([r and v<.05 for r,v in zip(readiness[i*size:(i+1)*size],q[i*size:(i+1)*size])]).reshape(len(FREQUENCIES),len(TIMES)).tolist()
    return dict(kind='ersp',times=TIMES.tolist(),frequencies=FREQUENCIES.tolist(),channels=channels,conditions=[conditions[first],conditions[second]],correction=correction,family_size=len(family),units='dB relative to pre-event baseline',note='Three-cycle Morlet power computed per accepted electrode/trial, then normalized to −1.0 to −0.2 s. Unsupported edges and gaps are blank. Baseline can include preceding stimuli in rapid tasks; this is not a resting baseline. Outlines compare conditions using Welch tests across trials, corrected across all displayed cells and electrodes. Exploratory: overlapping epochs and repeated inspection limit inference.')


@lru_cache(maxsize=3)
def _cached(directory, stamp, serialized, correction, first, second):
    import json
    from pathlib import Path
    session,trials=json.loads(serialized)
    path=Path(directory)/'continuous.csv'
    if not path.exists():raise ValueError('This recording has no continuous EEG file for ERSP analysis.')
    data=np.loadtxt(path,delimiter=',',skiprows=1,usecols=(0,1,2,3,4),ndmin=2)
    return compute_erp(trials,session,data,correction,first,second)


def request_ersp(engine,path):
    import json
    from private_storage import DATA_ROOT
    url=urlsplit(path);args=parse_qs(url.query);ident=url.path.rsplit('/',1)[-1]
    view=engine.saved_view(ident)
    with view.lock:
        session=copy.deepcopy(view.session);trials=copy.deepcopy(view.trials)
    if session.get('mode')!='erp':raise ValueError('ERSP requires an event-related recording.')
    if session.get('running'):raise ValueError('Finish this recording to review ERSP results.')
    if 'trial' in args:
        index=int(args['trial'][0]);trials=[t for t in trials if t.get('index')==index]
        if not trials:raise ValueError('Saved trial not found.')
    correction=args.get('correction',['bh'])[0]
    if correction not in ('bh','by','holm','none'):raise ValueError('Invalid correction')
    first=int(args.get('first',[0])[0]);second=int(args.get('second',[1])[0])
    directory=DATA_ROOT/ident;file=directory/'continuous.csv'
    if not file.exists():raise ValueError('Continuous EEG is unavailable for this saved recording.')
    return _cached(str(directory),file.stat().st_mtime_ns,json.dumps([session,trials]),correction,first,second)
