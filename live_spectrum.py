"""Rolling, per-electrode Welch spectra for display only."""
import numpy as np

WINDOWS = (2, 4, 8, 16, 30)
BANDS = [('Delta', 1, 4), ('Theta', 4, 8), ('Alpha', 8, 13), ('Low beta', 13, 20), ('High beta', 20, 30), ('Gamma', 30, 40)]

def rolling_spectra(times, values, fs=256):
    t, x = np.asarray(times), np.asarray(values, dtype=float)
    if len(t) < 2*fs or x.ndim != 2:
        return {}
    f = np.fft.rfftfreq(2*fs, 1/fs)
    keep = (f >= 1) & (f <= fs/2)
    result = {}
    for seconds in WINDOWS:
        take = t >= t[-1] - seconds + .5/fs
        tt, xx = t[take], x[take]
        channels = []
        for ch in range(x.shape[1]):
            segments = []
            for start in range(0, len(xx)-2*fs+1, fs):
                segment = xx[start:start+2*fs, ch]
                ts = tt[start:start+2*fs]
                if not np.isfinite(segment).all() or np.any(np.diff(ts) > 1.5/fs):
                    continue
                window = np.hanning(2*fs+1)[:-1]
                f = np.fft.rfftfreq(2*fs, 1/fs)
                power = np.abs(np.fft.rfft((segment-segment.mean())*window))**2 / (fs*np.sum(window**2))
                power[1:-1] *= 2
                segments.append(power)
            if not segments:
                channels.append(None)
                continue
            power = np.mean(segments, axis=0)
            keep = (f >= 1) & (f <= fs/2)
            channels.append(dict(psd=power[keep].tolist(), bands=[float(np.sum(power[(f>=lo)&(f<hi)])*(f[1]-f[0])) for _,lo,hi in BANDS], segments=len(segments)))
        result[str(seconds)] = dict(frequencies=f[keep].tolist(), channels=channels, duration=min(seconds,float(t[-1]-tt[0]+1/fs)))
    return result


def _monitor_channel(t, values, fs, gaps, excluded=None):
    """Use the longest available segment size. Never fill, bridge or compress gaps."""
    good = np.isfinite(values)
    gap = bool(gaps.any() or not good.all())
    if excluded is not None:
        good &= ~excluded
    starts = np.flatnonzero(good & np.r_[True, gaps | ~good[:-1]])
    stops = np.flatnonzero(good & np.r_[gaps | ~good[1:], True])+1
    spans = [(a,b) for a,b in zip(starts,stops) if b-a >= fs//2]
    if not spans:
        return None
    longest = max(b-a for a,b in spans)
    n = next(k for k in (2*fs, fs, fs//2) if k <= longest)
    chunks = np.stack([values[i:i+n] for a,b in spans for i in range(a,b-n+1,n//2)])
    window = np.hanning(n+1)[:-1]
    # Zero padding keeps the monitor grid fixed. Resolution still depends on n.
    centered = chunks-chunks.mean(axis=1,keepdims=True)
    power = np.mean(abs(np.fft.rfft(centered*window,n=2*fs))**2,axis=0)/(fs*(window@window))
    power[1:-1] *= 2
    return dict(psd=power[2:].tolist(),
                bands=[float(power[2*lo:2*hi].sum()*.5) for _,lo,hi in BANDS],
                segments=len(chunks), segment_seconds=n/fs,
                gap=gap)


def monitor_spectra(times, notched, raw, fs=256, *, regions=(), channel_names=()):
    """Display only. Saved results and inferential spectra keep their own QC."""
    t=np.asarray(times,float)
    if len(t)<fs//2:
        return {}
    arrays=[np.asarray(v,float) for v in (notched,raw)]
    # Mask only the named electrodes and use the original sample clock.
    # Mains-only events are handled by the independent notch switch.
    excluded=np.zeros(arrays[0].shape,dtype=bool)
    indices={name:i for i,name in enumerate(channel_names)}
    for region in regions:
        if region.get('mains_only'):
            continue
        a,b=region['onset'],region['offset']
        if b<t[0] or a>t[-1]:
            continue
        hit=(t>=a)&(t<=b)
        for name in region['channels']:
            if name in indices:
                excluded[:,indices[name]] |= hit
    result={}
    frequencies=np.fft.rfftfreq(2*fs,1/fs)[2:].tolist()
    for seconds in WINDOWS:
        start=np.searchsorted(t,t[-1]-seconds+.5/fs)
        tt=t[start:]
        dt=np.diff(tt)
        gaps=(dt>1.5/fs)|(dt<=0)
        entry=dict(frequencies=frequencies,duration=min(seconds,float(t[-1]-tt[0]+1/fs)))
        for key,values in zip(('channels','raw_channels'),arrays):
            channels=[]
            for x,mask in zip(values[start:].T,excluded[start:].T):
                count=int(mask.sum())
                spectrum=_monitor_channel(tt,x,fs,gaps,mask)
                # A fully contaminated trace is useful for troubleshooting
                # only. Never mix it into a usable estimate.
                preview=spectrum is None and count>0
                if preview:
                    spectrum=_monitor_channel(tt,x,fs,gaps)
                if spectrum is not None:
                    spectrum.update(excluded_seconds=count/fs,preview_only=preview,
                                    mask_end=float(tt[np.flatnonzero(mask)[-1]]) if count else None)
                channels.append(spectrum)
            entry[key]=channels
        result[str(seconds)]=entry
    return result


def motion_spectra(streams, now, seconds=8):
    """Per-axis live IMU power. No interpolation or smoothing."""
    if seconds not in WINDOWS:
        raise ValueError('Unknown motion spectrum window')
    nominal = 52
    out = {}
    for sensor, rows in streams.items():
        if len(rows)<100 or now-rows[-1][0]>1:
            continue
        recent=[r for r in rows if r[0] > rows[-1][0]-seconds+1e-6]
        t=np.array([r[0] for r in recent])
        values=np.array([r[1] for r in recent],float)
        dt=np.diff(t)
        split=(dt<.5/nominal)|(dt>1.5/nominal)|~np.isfinite(dt)
        if (~split).sum()<99:
            continue
        # A 51.3 Hz stream has only 103 samples in a two-second interval.
        # Use the observed cadence without counting gaps as slow samples.
        fs=float(1/dt[~split].mean())
        if not 50<=fs<=54:
            continue
        n=round(2*fs)
        taper=np.hanning(n+1)[:-1]
        edges=np.r_[0,np.flatnonzero(split)+1,len(t)]
        chunks=[]
        for a,b in zip(edges,edges[1:]):
            if b-a<n:
                continue
            count=1+round((b-a-n)/fs)
            for stop in np.linspace(b,a+n,count).round().astype(int):
                chunk=values[stop-n:stop]
                if not np.isfinite(chunk).all() or abs((t[stop-1]-t[stop-n])*fs-(n-1))>2:
                    continue
                chunks.append(chunk)
        if not chunks:
            continue
        x=np.stack(chunks)
        # Demean separately per segment and axis, including static gravity.
        x=(x-x.mean(axis=1,keepdims=True))*taper[None,:,None]
        power=np.mean(abs(np.fft.rfft(x,axis=1))**2,axis=0)/(fs*(taper@taper))
        power[1:1+(n-1)//2]*=2
        out[sensor]=dict(power=power.T.tolist(),hz=fs/n,segments=len(chunks),seconds=seconds)
    return out
