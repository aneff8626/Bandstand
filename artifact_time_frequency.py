"""Descriptive cue-locked STFT, computed on individual raw trials before averaging."""
import numpy as np
from analysis import FS

TIMES = np.arange(-12, 45) / 16  # Window centers: -.75 .. 2.75 s.
FREQUENCIES = np.fft.rfftfreq(FS // 2, 1 / FS)[1:51]


def trial_power(times, values, onset, eligible=True, centers=TIMES):
    """0.5 s periodic Hann; 62.5 ms hop. Invalid windows remain missing."""
    out = np.full((50, len(centers)), np.nan)
    if not eligible:
        return out
    n = FS // 2
    window = np.hanning(n + 1)[:-1]
    for i, center in enumerate(centers):
        start = onset + center - .25
        a = np.searchsorted(times, start)
        t, x = times[a:a+n], values[a:a+n]
        if (len(x) != n or abs(t[0]-start) >= 1.75/FS or
                not np.isfinite(x).all() or np.std(x) <= .01 or
                np.max(np.abs(x)) >= 999 or np.any(np.diff(t) >= 1.75/FS)):
            continue
        p = np.abs(np.fft.rfft((x-x.mean())*window))**2/(FS*np.sum(window**2))
        p[1:-1] *= 2
        out[:, i] = p[1:51]
    # Keep valid windows for absolute-power inspection; baseline eligibility is
    # enforced separately by pack_ersp, never filled from post-cue samples.
    return out


def pack_ersp(powers, centers=TIMES):
    """Ratio of mean trial power to mean pre-cue power, then dB; never FFT the ERP."""
    shape = (50, len(centers))
    baseline_mask=(centers>=-.75)&(centers<=-.25)
    absolute=absolute_power_map(powers)
    if not powers:
        return dict(db=None, n=0, counts=None,**absolute)
    p = np.asarray(powers)
    usable = np.isfinite(p[:, :, baseline_mask]).all(axis=(1, 2))
    p = p[usable]
    if not len(p):
        return dict(db=None, n=0, counts=None,**absolute)
    count = np.isfinite(p).sum(axis=0)
    mean = np.divide(np.nansum(p, axis=0), count, out=np.full(shape, np.nan), where=count>0)
    baseline = p[:, :, baseline_mask].mean(axis=(0, 2))
    db = 10*np.log10(np.maximum(mean, 1e-12)/np.maximum(baseline[:, None], 1e-12))
    # A numerically empty frequency baseline cannot support a meaningful ratio.
    db[baseline < 1e-10] = np.nan
    return dict(db=[[float(v) if np.isfinite(v) else None for v in row] for row in db],
                n=len(p), counts=count.tolist(),**absolute)


def absolute_power_map(powers):
    """Mean single-trial power in dB re 1 µV²/Hz; no subtraction or baseline."""
    if not powers:return dict(absolute_db=None,absolute_n=0)
    p=np.asarray(powers);count=np.isfinite(p).sum(axis=0)
    mean=np.divide(np.nansum(p,axis=0),count,out=np.full(p.shape[1:],np.nan),where=count>0)
    if not np.any(count):return dict(absolute_db=None,absolute_n=0)
    db=10*np.log10(np.maximum(mean,1e-12))
    return dict(absolute_db=[[float(v) if np.isfinite(v) else None for v in row] for row in db],absolute_n=int(np.any(np.isfinite(p),axis=(1,2)).sum()))
