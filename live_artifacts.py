"""Provisional display annotations; no EOG-ground-truth validation.
Ocular features use frontal polarity and pulse/step shape. Vertical eye movements
remain ambiguous. Time bounds describe detected excursions, not physical onset.
"""
import numpy as np
from analysis import FS, CHANNELS, DEFAULT_THRESHOLDS, artifacts

# Analytical templates, independent of recorded voltages. The shared forehead
# reference can produce a negative TP pulse and a slower, positive rebound.
# Allow variable widths, relative heights and delays. Score the entire shape
# on both channels after centering and normalizing each separately.
def _blink_templates():
    seconds=np.arange(-32,57)/FS
    bank=[]
    for width,delay in ((.024,.10),(.030,.125),(.039,.15),(.047,.175)):
        dip=np.exp(-.5*(seconds/width)**2)
        recovery=np.exp(-.5*((seconds-delay)/(.045+width*.45))**2)
        for gain in (.22,.55,1.15,1.8):
            template=gain*recovery-dip
            template-=template.mean()
            bank.append(template/np.linalg.norm(template))
    return np.array(bank)

_BLINK_TEMPLATES=_blink_templates()
_SMOOTH=np.convolve(np.ones(4)/4,np.ones(9)/9)

def biphasic_blink(x,t,th,reasons,motion):
    """Causal fallback for short paired TP waves. Only label after rebound."""
    if len(t)<100 or (motion or {}).get('moving'):return None
    if not np.isfinite(t).all() or np.any(np.diff(t)<=0):return None
    if any(r.startswith(('data loss','flat signal','probable muscle'))
           for i in (0,3) for r in reasons[i]):return None
    pair=x[:,(0,3)]
    y=np.column_stack([np.convolve(v,_SMOOTH,'valid') for v in pair.T])
    peak=int(np.argmin(y.mean(axis=1)))
    if peak<32 or peak+56>=len(y):return None
    wave=y[peak-32:peak+57]
    wave=wave-np.median(wave[:12],axis=0)
    mean=wave.mean(axis=1)
    height=-mean[32]
    if height<.38*th['blink'] or np.min(-wave[32])<.55*height:return None
    rebound=32+int(np.argmax(mean[32:]))
    if not .065*FS<=rebound-32<=.205*FS:return None
    if not .10*height<mean[rebound]<2.2*height:return None
    if np.ptp(mean)<.65*th['blink'] or np.std(mean[:12])>.20*height:return None
    # A smooth shared waveform is stronger evidence than a large amplitude.
    centered=wave-wave.mean(axis=0)
    unit=centered/np.maximum(np.linalg.norm(centered,axis=0),1e-9)
    if unit[:,0]@unit[:,1]<.94:return None
    if np.max(np.min(_BLINK_TEMPLATES@unit,axis=1))<.94:return None
    # This fallback is specifically for temporal-dominant blinks. A large
    # frontal movement may be a saccade or facial action. Leave those to
    # the original detectors instead of assigning a second cause.
    frontal=x[peak-32:peak+57+len(_SMOOTH)-1,1:3]
    if not np.isfinite(frontal).all():return None
    if any(r.startswith(('probable muscle','flat signal','signal clipping','data loss'))
           for i in (1,2) for r in reasons[i]):return None
    if any(np.ptp(np.convolve(v,_SMOOTH,'valid'))>.55*np.ptp(mean) for v in frontal.T):return None
    # Veto abrupt steps that smoothing could otherwise turn into a pulse.
    raw=pair[peak-32:peak+57+len(_SMOOTH)-1]
    slow=(raw[:-3]+raw[1:-2]+raw[2:-1]+raw[3:])*.25
    if np.abs(np.diff(slow,axis=0)).max()>.23*np.ptp(mean):return None
    # Valid convolution places each value halfway between two raw samples.
    start=peak-32+int(np.argmax(mean[:33]<-.25*height))+5
    end=peak-32+rebound+6
    return dict(label='probable blink',channels=['TP9','TP10'],kind='ocular',
                onset=float(t[start]),offset=float(t[end]),evidence='paired dip and rebound')

def separate_mains(events, raw, notched, thresholds):
    """Distinguish line-dominated noise in the monitor. Never clear a trial.

    Require the existing 60 Hz notch to resolve BOTH amplitude tests and
    substantially reduce sample-to-sample variation. Keep raw safety flags,
    ocular events, and muscle labels even if the filtered trace is smaller.
    """
    if raw.shape != notched.shape or len(raw)<FS//2:
        return events
    th={**DEFAULT_THRESHOLDS, **thresholds}
    result=[]
    for event in events:
        if event['label']=='Contact / electrode noise' and len(event['channels'])==1:
            ch=CHANNELS.index(event['channels'][0])
            v,w=raw[:,ch],notched[:,ch]
            if (np.isfinite(v).all() and np.isfinite(w).all()
                and np.max(np.abs(v))<th['clip'] and np.std(w)>=th['flat_std']
                and np.ptp(w)<=th['peak_to_peak']):
                dv,dw=np.diff(v),np.diff(w)
                step=np.max(np.abs(dw))
                if (step<=th['step'] and step<.9*np.max(np.abs(dv))
                    and np.std(dw)<.75*np.std(dv)):
                    event={**event,'label':'60 Hz interference','mains_only':True}
        result.append(event)
    return result

def ocular_event(raw, times, thresholds=None):
    th={**DEFAULT_THRESHOLDS, **(thresholds or {})}
    x=np.asarray(raw,float); t=np.asarray(times)
    f=x[:,1:3]
    if len(f)<32 or not np.isfinite(f).all() or np.any(np.abs(f)>=th['clip']): return None
    # Smooth ~35 ms to avoid interpreting high-frequency noise as eye rotation.
    f=np.stack([np.convolve(f[:,i],np.ones(9)/9,'valid') for i in range(2)],axis=1)
    t=t[4:-4]; f-=np.median(f[:8],axis=0)
    amplitudes=np.max(np.abs(f),axis=0)
    if np.min(amplitudes)<th['blink']*.5 or np.max(amplitudes)<th['blink']: return None
    corr=float(np.corrcoef(f.T)[0,1]) if np.min(np.std(f,axis=0))>1 else 0
    common=np.mean(f,axis=1); differential=(f[:,0]-f[:,1])/2
    peak=int(np.argmax(np.abs(common)))
    recovered=np.max(np.abs(np.median(f[-8:],axis=0)))<np.max(amplitudes)*.3
    if corr>.75 and recovered and 8<peak<len(f)-8:
        label='probable blink'; channels=CHANNELS[:]; measure=np.abs(common)
    elif corr<-.7 and abs(np.median(differential[-8:]))>np.max(amplitudes)*.4:
        label='possible horizontal saccade'; channels=['AF7','AF8']; measure=np.abs(differential)
    else:
        label='possible eye movement (blink / vertical saccade unresolved)'; channels=['AF7','AF8']; measure=np.max(np.abs(f),axis=1)
    idx=np.flatnonzero(measure>max(th['blink']*.3,np.max(measure)*.25))
    if not len(idx): return None
    return dict(label=label,channels=channels,kind='ocular',onset=float(t[idx[0]]),offset=float(t[idx[-1]]))

def lateral_step(x,t,th,reasons,motion):
    """An asymmetric frontal step can be small on one side. Require a
    simultaneous, smaller left-right change at the ears as corroboration."""
    if len(t)<64 or (motion or {}).get('moving'):return None
    if any(r.startswith(('data loss','flat signal','probable muscle','signal clipping'))
           for row in reasons for r in row):return None
    if not np.isfinite(t).all() or np.any(np.diff(t)<=0):return None
    # The shared reference cancels in both left-minus-right differences.
    v=np.column_stack([np.convolve(col,np.ones(9)/9,'valid') for col in x.T])
    step=np.median(v[-12:],axis=0)-np.median(v[:12],axis=0)
    front=step[1]-step[2]
    if abs(front)<.70*th['blink'] or step[1]*step[2]>=0:return None
    if min(abs(step[1]),abs(step[2]))<.15*abs(front):return None
    if not .15<(step[0]-step[3])/front<.85:return None
    if np.corrcoef(v[:,1],v[:,2])[0,1]>-.65:return None
    d=v[:,1]-v[:,2]
    progress=(d-np.median(d[:12]))/front
    if np.max(np.abs(np.diff(progress)))>.22 or np.max(progress)>1.7:return None
    if np.abs(np.diff(progress)).sum()>3.5:return None
    # Mark the transition, not the entire gaze hold.
    mid=int(np.argmax(progress>=.5))
    start=np.flatnonzero(progress[:mid]<.15)
    end=np.flatnonzero(progress[mid:]>.85)
    if not len(start) or not len(end):return None
    a,b=start[-1],mid+end[0]
    if not .016*FS<=b-a<=.2*FS:return None
    return dict(label='possible horizontal saccade',channels=['AF7','AF8'],
                kind='ocular',onset=float(t[a+4]),offset=float(t[b+4]))

def paired_blink(x,t,th,reasons,motion=None):
    """Recover a likely blink label, never the voltage lost to saturation.

    A blink at the forehead reference can dominate both temporal traces.
    Require a matched excursion with visible shoulders and recovery on the
    same pair. A rail, a step or a single large channel isn't enough.
    """
    if len(t)<64 or not np.isfinite(t).all() or np.any(np.diff(t)<=0):return None
    for pair in ((0,3),(1,2)):
        if any(r.startswith(('data loss','flat signal','probable muscle'))
               for i in pair for r in reasons[i]):continue
        temporal=pair==(0,3)
        v=x[:,pair]
        if np.min(np.ptp(v,axis=0))<th['blink']*(.8 if temporal else 1.):continue
        # Reject steps on a four-sample mean so 60 Hz pickup on a single
        # electrode does not overwhelm a shared slow deflection.
        slow=(v[:-3]+v[1:-2]+v[2:-1]+v[3:])*.25
        y=np.column_stack([np.convolve(col,np.ones(6)/6,'valid') for col in slow.T])
        y-=np.median(y[:8],axis=0)
        pulse=y.mean(axis=1)
        peak=int(np.argmax(np.abs(pulse)))
        if peak<6 or peak>=len(pulse)-6:continue
        height=abs(pulse[peak])
        if height<th['blink']*(.80 if temporal else 1.):continue
        tolerance=.45
        if temporal:
            moving=(motion or {}).get('moving')
            if moving and height<1.4*th['blink']:continue
            tolerance=.13
            # For smaller, very similar TP pulses, allow a left/right gain
            # difference if frontal signals are also quiet.
            if not moving and height<2.5*th['blink'] and np.isfinite(x[:,1:3]).all():
                frontal=(x[:-3,1:3]+x[1:-2,1:3]+x[2:-1,1:3]+x[3:,1:3])*.25
                if np.ptp(frontal,axis=0).max()<height*.75:tolerance=.25
        if np.max(np.abs(y[:,0]-y[:,1]))>tolerance*height:continue
        direction=np.sign(pulse[peak])
        pulse*=direction
        # The reference often rebounds past baseline. Allow a single
        # opposite lobe after recovery, but no repeated oscillations.
        if pulse[:peak].min()<-.3*height:continue
        if np.max(np.median(y[-8:]*direction,axis=0))>.30*height:continue
        if np.abs(np.diff(slow,axis=0)).max()>.22*height:continue
        if np.abs(np.diff(pulse)).sum()>4.5*height:continue
        half=np.flatnonzero(pulse>=.5*height)
        width=half[-1]-half[0]+1
        if not .08*FS<=width<=.28*FS or len(half)<.95*width:continue
        # Require gradual rise and fall even for a clipped flat top.
        if np.max(np.abs(np.diff(pulse)))>.14*height:continue
        if np.max(np.std(slow[2:-3]-y,axis=0))>.12*height:continue
        if temporal and height<1.4*th['blink']:
            # Require the smaller pulse to dominate local noise on both sides.
            if np.std(y[:12],axis=0).max()>.10*height:continue
        if temporal and height<2.5*th['blink']:
            # For smaller events demand a narrow negative peak followed by
            # rebound, as seen on the shared-reference temporal pair.
            if direction>0 or width>.15*FS or pulse[peak:].min()>-.10*height:continue
        if np.min(np.std(y,axis=0))<1 or np.corrcoef(y.T)[0,1]<.92:continue
        bounds=np.flatnonzero(pulse>.3*height)+4
        if bounds[0]<10 or bounds[-1]>=len(t)-10:continue
        return dict(label='probable blink',channels=[CHANNELS[i] for i in pair],
                    kind='ocular',onset=float(t[bounds[0]]),offset=float(t[bounds[-1]]))

# Keep the peak inside a half-second window with enough context to
# distinguish an isolated excursion from a blink followed by a rebound.
_EYE_KERNEL=np.hanning(17)/8
AXIS_LIMITS={'horizontal':70.,'vertical':95.}
AXIS_FLOORS={'horizontal':50.,'vertical':55.}

def axis_proposal(x,t,reasons,motion):
    """Independent, cue-blind eye movement proposal in microvolts.

    Smooth for morphology only. Leave raw quality decisions intact. The
    two differences cancel reference activity. The shared temporal signal
    is useful for vertical movement but can also be a blink or head motion.
    """
    if len(x)!=FS//2 or (motion or {}).get('moving'):return None
    if not np.isfinite(t).all() or np.any(np.diff(t)<=0):return None
    if any(r.startswith(('data loss','flat signal','signal clipping','probable muscle'))
           for row in reasons for r in row):return None
    z=np.column_stack([np.convolve(u,_EYE_KERNEL,'valid') for u in x.T])
    z-=np.median(z[:16],axis=0)
    front=z[:,1]-z[:,2]
    ears=z[:,0]-z[:,3]
    common=(z[:,0]+z[:,3])*.5
    def proposal(axis,signal,i,channels):
        amplitude=abs(signal[i])
        above=signal*np.sign(signal[i])>.3*amplitude
        before=np.flatnonzero(~above[:i])
        after=np.flatnonzero(~above[i:])
        if not len(before) or not len(after):return None
        a,b=before[-1]+1,i+after[0]
        if b-a<7 or b-a>85:return None
        return dict(axis=axis,strength=float(amplitude),channels=channels,kind='ocular',
                    label='possible horizontal saccade' if axis=='horizontal' else 'possible vertical eye movement',
                    onset=float(t[a+8]),offset=float(t[b+7]),uncertain=True,
                    evidence='opposed frontal and temporal differences' if axis=='horizontal' else 'shared temporal wave without blink rebound')
    h=int(np.argmax(abs(front)))
    if 24<=h<=75 and abs(front[h])>=AXIS_FLOORS['horizontal']:
        a,b=z[h,1:3]
        # Corroborate the opposed frontal movement at the ears.
        if (a*b<0 and .19<ears[h]/front[h]<.85 and min(abs(a),abs(b))>.15*abs(front[h])
            and np.std(front[:16])<.18*abs(front[h])):
            part=slice(h-23,h+32)
            if np.std(ears[part])>1 and np.corrcoef(front[part],ears[part])[0,1]>.75:
                return proposal('horizontal',front,h,['AF7','AF8'])
    k=int(np.argmax(abs(common)))
    amp=abs(common[k])
    if not 27<=k<=62 or amp<AXIS_FLOORS['vertical']:return None
    if abs(ears[k])>.35*amp or np.max(abs(front))>.85*amp or np.ptp(ears)>.65*amp:return None
    if np.max(abs(z[k,1:3]))>.5*amp or np.std(common[:16])>.14*amp:return None
    signed=common*np.sign(common[k])
    if np.min(signed[:k])<-.42*amp or np.min(signed[k:k+49])<-.22*amp:return None
    if not 13<=np.sum(signed>.5*amp)<=60:return None
    if np.min(np.std(z[:,(0,3)],axis=0))<1 or np.corrcoef(z[:,0],z[:,3])[0,1]<.86:return None
    return proposal('vertical',common,k,['TP9','TP10'])

def axis_hit(axis,strength,limits):
    return strength>=max(AXIS_FLOORS[axis],limits.get(axis,AXIS_LIMITS[axis]))

def detect_events(raw,times,thresholds=None,profile=None,motion=None,*,athena=False,proposals=None,axis_limits=None):
    if profile is not None and profile.get('method')=='local-linear-v1':
        from artifact_personalization import apply_profile
        return apply_profile(raw,times,profile,detect_events(raw,times,thresholds,None,motion,athena=athena,axis_limits=profile.get('axis_limits')))
    th={**DEFAULT_THRESHOLDS,**(thresholds or {})}; x=np.asarray(raw,float); t=np.asarray(times)
    if len(x)<32:return []
    channel_reasons=[artifacts(x,t,th,[i]) for i in range(4)]
    frontal_unreliable=any(any(r.startswith(('probable muscle','signal clipping','flat signal','data loss')) for r in channel_reasons[i]) for i in (1,2))
    eye=None if frontal_unreliable else ocular_event(x,t,th)
    if profile is None and eye and 'horizontal' in eye['label']:
        # The two frontal traces alone can also oppose during a blink or
        # head movement. Require corroboration for a directional label.
        eye=None
    if profile is None and (not eye or 'unresolved' in eye['label']):
        blink=paired_blink(x,t,th,channel_reasons,motion)
        if athena and not blink:
            blink=biphasic_blink(x,t,th,channel_reasons,motion)
        if blink:
            if eye and min(eye['offset'],blink['offset'])>=max(eye['onset'],blink['onset']):
                blink['channels']=CHANNELS[:]
            eye=blink
        elif not frontal_unreliable:
            eye=lateral_step(x,t,th,channel_reasons,motion) or eye
    if profile is None and (not eye or 'unresolved' in eye['label']):
        candidate=axis_proposal(x,t,channel_reasons,motion)
        if candidate:
            axis=candidate['axis']
            if proposals is not None:proposals[axis]=candidate['strength']
            if axis_hit(axis,candidate['strength'],axis_limits or {}):
                eye=candidate
    if eye and eye['label']=='probable blink':
        segment=x[(t>=eye['onset']) & (t<=eye['offset'])]
        clipped=[ch for i,ch in enumerate(CHANNELS) if ch in eye['channels']
                 and np.any(np.abs(segment[:,i])>=th['clip'])]
        if clipped:eye['clipped_channels']=clipped
    events=[eye] if eye else []
    if profile is not None:
        from calibrated_artifacts import classify
        events=classify(x,t,profile,motion); eye=None
    for i,ch in enumerate(CHANNELS):
        reasons=[r for r in channel_reasons[i] if r!='probable blink']
        if eye and ch in eye['channels']: reasons=[r for r in reasons if not r.startswith('large EEG')]
        if profile is not None and any(ch in e['channels'] for e in events):
            reasons=[r for r in reasons if r.startswith(('data loss','signal clipping','flat signal'))]
        if not reasons:continue
        severe=[r for r in reasons if r.startswith(('data loss','signal clipping','flat signal'))]
        label=severe[0] if severe else 'probable muscle artifact' if 'probable muscle artifact' in reasons else 'channel noise'
        v=x[:,i]
        if label=='signal clipping': mask=np.abs(v)>=th['clip']
        elif label=='channel noise':
            baseline=np.nanmedian(v[:8]); mask=(np.abs(v-baseline)>th['peak_to_peak']*.5)
            mask[1:]|=np.abs(np.diff(v))>th['step']
        else:mask=np.ones(len(v),dtype=bool)
        idx=np.flatnonzero(mask)
        if not len(idx):idx=np.arange(len(v))
        events.append(dict(label=('Contact / electrode noise' if label=='channel noise' else 'Muscle tension' if label=='probable muscle artifact' else label),channels=[ch],kind='noise',onset=float(t[idx[0]]),offset=float(t[idx[-1]]),uncertain=not label.startswith(('signal clipping','data loss'))))
    return events
