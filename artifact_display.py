"""Reversible offline display filtering and repetition-level mean intervals."""
import math
import numpy as np
from functools import lru_cache
from analysis import FS,t_critical

@lru_cache(maxsize=256)
def critical(n):return t_critical(n-1)

def mean_interval(values):
    if not values:return dict(mean=None,ci95=None,n=0)
    x=np.asarray(values,float);mean=x.mean(axis=0)
    ci=x.std(axis=0,ddof=1)/math.sqrt(len(x))*critical(len(x)) if len(x)>1 else None
    return dict(mean=mean.tolist(),ci95=ci.tolist() if ci is not None else None,n=len(x))

def settings(value):
    value=value or {}
    if not isinstance(value,dict):raise ValueError('Invalid display filters')
    out={k:float(value.get(k,0) or 0) for k in ('highpass','lowpass')}
    if any(not np.isfinite(v) or v<0 or v>=120 for v in out.values()):raise ValueError('Filter frequencies must be between 0 and 120 Hz')
    if out['highpass'] and out['highpass']<.1:raise ValueError('High pass must be at least 0.1 Hz')
    if out['lowpass'] and out['highpass']>=out['lowpass']:raise ValueError('High pass must be below low pass')
    out['notch']=bool(value.get('notch',False));return out

def filter_recording(t,x,options):
    """Causal second-order Butterworth sections, 60-Hz Q30 notch; reset at gaps.

    Initialize to the first sample's DC steady state. First second after a
    reset is unavailable; raw clipped/nonfinite samples remain unavailable.
    """
    opts=settings(options);coefs=[]
    for kind,f in [('highpass',opts['highpass']),('lowpass',opts['lowpass']),('notch',60 if opts['notch'] else 0)]:
        if not f:continue
        w=2*np.pi*f/FS;c=np.cos(w);alpha=np.sin(w)/(60 if kind=='notch' else np.sqrt(2))
        b=np.array([1,-2*c,1]) if kind=='notch' else np.array([1+c,-2*(1+c),1+c])/2 if kind=='highpass' else np.array([1-c,2*(1-c),1-c])/2
        a=np.array([1+alpha,-2*c,1-alpha]);coefs.append((b/a[0],a/a[0]))
    if not coefs:return x.copy(),opts
    out=np.full_like(x,np.nan)
    for ch in range(x.shape[1]):
        z=None;age=0
        for i,v in enumerate(x[:,ch]):
            if not np.isfinite(v) or abs(v)>=999:z=None;continue
            if i and t[i]-t[i-1]>=1.75/FS:z=None
            if z is None:
                z=[];initial=v;age=0
                for b,a in coefs:
                    steady=initial*b.sum()/a.sum();z.append([steady-b[0]*initial,b[2]*initial-a[2]*steady]);initial=steady
            for j,(b,a) in enumerate(coefs):
                y=b[0]*v+z[j][0];z[j]=[b[1]*v-a[1]*y+z[j][1],b[2]*v-a[2]*y];v=y
            if age>=FS:out[i,ch]=v
            age+=1
    return out,opts
