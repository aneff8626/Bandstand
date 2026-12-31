"""Display-only, connection-local Athena transformations. No subject data saved.

Reference: Prahl (OMLC) https://omlc.org/spectra/hemoglobin/summary.html.
Both wavelengths use the same unknown effective path. The outputs are changes
in concentration times path length, in µM·cm, never absolute concentrations.
"""
import math
from collections import deque
from functools import lru_cache
import numpy as np

# Rows are 730, 850 nm. Columns are HbO, HbR. Decadic, M^-1 cm^-1.
_UNMIX = 1e6*np.linalg.inv(np.array([[390.,1102.2],[1058.,691.32]]))
# Wire indices in raw, time-free data, ordered outer 730,850 then inner 730,850.
_PAIRS = {16: (10,14,8,12), 8: (0,2,4,6), 4: (0,2)}


def hemoglobin(intensities, baseline):
    return -np.log10(intensities/baseline) @ _UNMIX.T


def _inverse_filter():
    # A fixed-lag, regularized inverse of a canonical double-gamma HRF.
    # Reconstruct the input six seconds ago from a 16 s trailing history.
    # Include prehistory in the design to avoid assuming zero initial activity.
    ticks = np.arange(64)
    lag = (ticks[:,None]-np.arange(-128,64)[None,:])/4
    t = np.clip(lag,0,32)
    design = np.exp(-t)*(t**5/math.factorial(5)-t**15/(6*math.factorial(15)))
    design[lag>32] = 0
    design /= design[0].sum()
    gram=design @ design.T + .1*np.eye(64)
    return np.linalg.solve(gram, design[:,-25]), np.linalg.inv(gram)


_INVERSE, _PRECISION = _inverse_filter()


def optical_segment_size(count, seconds):
    """Full window through 16 s. At 30 s use three overlapping 15 s segments."""
    from live_spectrum import WINDOWS
    if seconds not in WINDOWS:
        raise ValueError('Unknown optical spectrum window')
    sizes = (15,8,4) if seconds==30 else (16,8,4,2)
    return next((n*64 for n in sizes if n<=seconds and n*64<=count and (n>=4 or seconds==2)),None)


def _power(values, good, limit, seconds):
    n = optical_segment_size(len(values), seconds)
    if n is None:
        return None
    w = np.hanning(n)
    total = []
    for end in range(len(values),n-1,-n//2):
        if not good[end-n:end].all():
            continue
        x = values[end-n:end]
        psd = abs(np.fft.rfft((x-x.mean(0))*w[:,None],axis=0))**2/(64*(w@w))
        psd[1:-1] *= 2
        total.append(psd[:1+limit*n//64])
    if not total:
        return None
    return dict(hz=64/n,values=np.mean(total,axis=0).T.tolist())


class OpticalMonitor:
    def __init__(self):
        self.baselines = {}
        self.last = None
        self.since = -math.inf
        self.width = None

    def read(self, rows, now, motion, stage, limit=None, reset=False, *, seconds=8):
        if stage not in ('tissue','cortical','activation') or limit not in (None,1,3,5,10,32):
            raise ValueError('Unknown optical view')
        if not rows or now-rows[-1][0]>=1:
            return None
        data = np.asarray(rows,dtype=float)
        width = data.shape[1]-1
        if width not in _PAIRS:
            return None
        times = data[:,0]
        if reset or width!=self.width or (self.last is not None and
                                          (self.last<times[0]-1 or self.last>times[-1])):
            self.baselines.clear()
        if reset:
            self.since = times[-1]
        self.width = width
        self.last = times[-1]
        # Restart after missing samples. Never bridge a gap for deconvolution.
        gaps = np.flatnonzero((np.diff(times)>1.5/64)|(np.diff(times)<=0))
        start = gaps[-1]+1 if len(gaps) else 0
        start = max(start,int(np.searchsorted(times,self.since)))
        times = times[start:]
        if len(times)<32:return dict(end=float(self.last),sides=[dict(message="Starting baseline…")]*2)
        moves = np.asarray(motion)
        still = np.ones(len(times),bool)
        if len(moves):
            still = np.searchsorted(moves,times+.2)==np.searchsorted(moves,times-.6)
        out = dict(end=float(times[-1]),sides=[])
        for side in range(2):
            x = data[start:,1+side+np.array(_PAIRS[width])]
            out['sides'].append(self._side(x,times,still,side,stage,limit,seconds))
        return out

    def _side(self,x,t,still,side,stage,limit,seconds):
        adjusted = stage!='tissue'
        if adjusted and x.shape[1]!=4:
            return dict(message='Inner and outer detectors required')
        # Flat, saturated and absent samples are excluded, even during baseline.
        ok = (x>0)&(x<1048575)&np.isfinite(x)
        if len(x)>=32:
            blocks = len(x)//32
            flat = np.ptp(x[:32*blocks].reshape(blocks,32,-1),axis=1)<=3
            ok[:32*blocks] &= ~flat.repeat(32,axis=0)
        ok[1:] &= np.abs(np.diff(x,axis=0))<.06*np.maximum(x[:-1],1)
        valid = ok[:,:2].all(1)
        if not valid.any():
            return dict(message='Check optical contact')
        pairs = valid & still
        if x.shape[1]==4:
            pairs &= ok[:,2:].all(1)
        # Hold a fixed outer reference. A poor inner detector must not prevent
        # viewing uncorrected tissue changes.
        ref_key = (side,'reference')
        if ref_key not in self.baselines:
            rest = np.flatnonzero(still & valid)[:1280]
            if not len(rest):
                return dict(message='Hold still for baseline')
            if len(rest)>=1280:
                self.baselines[ref_key] = np.median(x[rest,:2],axis=0)
            else:
                return dict(message=f'Baseline {len(rest)//64} / 20 s')
        ref = self.baselines[ref_key]
        outer = hemoglobin(np.where(ok[:,:2],x[:,:2],ref),ref)
        if adjusted:
            if side not in self.baselines:
                clean = np.flatnonzero(pairs)[:1280]
                if len(clean)<1280:
                    return dict(message=f'Paired baseline {len(clean)//64} / 20 s')
                # Per-wavelength short-channel regression, fitted only at rest.
                base = np.median(x[clean],axis=0)
                od = -np.log10(x[clean]/base)
                od -= od.mean(0)
                energy = np.sum(od[:,2:]**2,axis=0)
                if np.min(energy)<1e-10:
                    return dict(message='Check inner detector')
                gain = np.sum(od[:,2:]*od[:,:2],axis=0)/energy
                self.baselines[side] = (base,gain)
            base,gain = self.baselines[side]
            od = -np.log10(np.where(ok,x,base)/base)
            outer = (od[:,:2]-gain*od[:,2:]) @ _UNMIX.T
            valid &= ok[:,2:].all(1)
        hb = np.column_stack((outer,outer.sum(1)))
        if limit and stage!='activation':
            # Keep the baseline and superficial correction fixed across window changes.
            start=max(len(t)-64*seconds, np.searchsorted(t,t[-1]-seconds,side='right'))
            power = _power(hb[start:],valid[start:],limit,seconds)
            if power is None:
                return dict(message='Waiting for continuous optical data')
            return dict(power=power,poor=not bool(still[start:].all()))
        # 250 ms block means suppress fast fluctuations in the trend. Anchor
        # blocks to the source clock so polling never shifts the sampling grid.
        skip = (-round(t[0]*64)) % 16
        stop = skip + ((len(t)-skip)//16)*16
        if stop<=skip:
            return dict(message='Waiting for optical samples')
        sl = slice(skip,stop)
        ts = t[sl].reshape(-1,16).mean(1)
        y = hb[sl].reshape(-1,16,3).mean(1)
        good = valid[sl].reshape(-1,16).all(1)
        quiet = still[sl].reshape(-1,16).all(1)
        if stage=='activation':
            if len(y)<64:
                return dict(message='Collecting 16 s of continuous data')
            # Directional contrast is a model input, not an oxygen percentage.
            y = np.convolve((y[:,0]-y[:,1])/2,_INVERSE[::-1],'valid')[:,None]
            ts = ts[63:]-6
            good = np.convolve(good.astype(int),np.ones(64),'valid')==64
            quiet = np.convolve(quiet.astype(int),np.ones(64),'valid')==64
            if not good.any():
                return dict(message='Need 16 s without optical dropout')
        return dict(samples=[[float(ti),bool(q),*(v.tolist() if g else [None]*len(v))]
                             for ti,q,v,g in zip(ts[-84:],quiet[-84:],y[-84:],good[-84:])])


# Headset preview only. The separate Writing Decoder retains its strict
# acquisition-time quality contract in OpticalMonitor above.


@lru_cache(maxsize=256)
def _masked_inverse(missing):
    """Refit the same ridge inverse with missing observations left out."""
    if not missing:
        return _INVERSE
    mask = np.asarray(missing)
    # A short gap near the peak can matter more than a longer, distant gap.
    if len(mask) > 16 or np.sum(_INVERSE[mask]**2) > .25*(_INVERSE @ _INVERSE):
        return None
    # Principal submatrix downdate, equivalent to solving on the kept rows.
    weights = _INVERSE - _PRECISION[:,mask] @ np.linalg.solve(
        _PRECISION[np.ix_(mask,mask)], _INVERSE[mask])
    weights[mask] = 0
    return weights


def _activation(signal, valid, repaired):
    windows = np.lib.stride_tricks.sliding_window_view
    values = windows(signal,64)
    missing = ~windows(valid,64)
    corrections = windows(repaired,64)
    estimates = np.convolve(signal,_INVERSE[::-1],'valid')
    # Mark material changes only; tiny far-tail weights shouldn't turn an
    # entire 16-second stretch amber. Suppressed estimates are always red.
    influence = (missing | corrections) @ (_INVERSE**2)
    amber = influence >= .01*(_INVERSE @ _INVERSE)
    for j in np.flatnonzero(missing.any(axis=1)):
        w = _masked_inverse(tuple(np.flatnonzero(missing[j])))
        estimates[j] = np.nan if w is None else values[j] @ w
    return estimates[:,None], np.isfinite(estimates), amber


class _PreviewSide:
    """Process each 250 ms block once with one block of lookahead."""
    def __init__(self, width):
        self.width = width
        self.carry = [None]*width
        self.previous = None
        self.offset = np.zeros(width)
        self.history = deque(maxlen=4*42)
        self.reference = {}
        self.saved = {2:[],4:[]}
        self.reseated = False

    def _clean(self, block, following, moving):
        # Work in log intensity so an abrupt change in optical coupling is
        # additive. Thresholds are preview heuristics, not device calibration.
        x = np.vstack((block,following))
        ok = (x>0) & (x<1048575) & np.isfinite(x)
        log = np.log(np.where(ok,x,1))
        valid = ok[:16].all(axis=0) & (np.ptp(log[:16],axis=0)>0)
        repaired = np.zeros(self.width,bool)
        prev = self.previous
        self.previous = block
        if prev is None:
            prev = np.full_like(block,np.nan)
        prior = np.log(np.where((prev>0)&(prev<1048575),prev,1))
        # A stable large change relative to the fitted sensor level suggests
        # a new placement. Discard only this side's baseline and history.
        base = self.reference.get(self.width)
        if base is None and self.saved[self.width]:
            base = np.median(self.saved[self.width][0],axis=0)
        if base is not None:
            changed = np.abs(np.median(log,axis=0)-base)>.16
            if np.any(changed & ok.all(axis=0) & (np.ptp(log,axis=0)<.04)):
                self.__init__(self.width)
                self.reseated = True
                self.previous = block
                return log[:16], np.zeros_like(valid), repaired

        # A gyro excursion alone never vetoes a sample. Lower the threshold
        # for corroborating optical jumps when the headset has moved.
        delta = np.diff(np.vstack((prior[-1],log)),axis=0)
        noise = np.median(np.abs(delta),axis=0)
        threshold = np.clip(10*noise,.004 if moving else .012,.04)
        jumps = np.abs(delta)>threshold
        corrected = log[:16].copy()
        flat = np.ptp(np.vstack((prev,block)),axis=0)<=3
        for k in range(self.width):
            carry,self.carry[k] = self.carry[k],None
            if not valid[k]:
                continue
            if flat[k]:
                valid[k]=False
                continue
            if not (0<prev[-1,k]<1048575):
                jumps[0,k]=False
            events = np.flatnonzero(jumps[:,k])
            # Resume a spike already repaired across the last block boundary.
            if carry is not None:
                tail = carry
                corrected[:len(tail),k]=tail
                events = events[events>len(tail)]
                repaired[k]=bool(len(tail))
            while len(events) and events[0]<16:
                a = events[0]
                before = log[a-1,k] if a else prior[-1,k]
                # Only interpolate isolated out-and-back excursions bounded
                # by measured, valid samples. Never interpolate a lost packet.
                if len(events)>=2:
                    b = events[1]
                    if (b-a<=16 and ok[a:b+1,k].all() and
                            abs(log[b,k]-before)<threshold[k]*.7):
                        bridge = np.linspace(before,log[b,k],b-a+1,endpoint=False)[1:]
                        corrected[a:min(b,16),k]=bridge[:16-a]
                        if b>=16:
                            self.carry[k]=bridge[16-a:]
                        repaired[k]=True
                        events=events[2:]
                        continue
                # A stable level step can be aligned at the jump. Keep the
                # offset across rolling buffers, without flattening slow trends.
                after = log[a:a+17,k]
                step = log[a,k]-before
                if (ok[a:a+17,k].all() and np.ptp(after)<min(.02,abs(step)*.6)
                        and abs(step)<.15 and (moving or abs(step)>.03)
                        and not repaired[k]):
                    # Preserve the local slope through the step, rather than
                    # subtracting both the displacement and a physiological increment.
                    around=np.r_[prior[-4:,k],log[:a+4,k]]
                    slope=np.median(np.r_[np.diff(around[a:a+4]),np.diff(after[:4])])
                    step-=np.clip(slope,-abs(step)*.2,abs(step)*.2)
                    corrected[:a,k]+=step
                    self.offset[k]+=step
                    repaired[k]=True
                else:
                    valid[k]=False
                break
            if not repaired[k] and np.ptp(log[:16,k])>(.018 if moving else .045):
                valid[k]=False
        return corrected-self.offset,valid,repaired

    def add(self, stamp, block, following, moving):
        if block is None:
            self.previous=None
            self.carry=[None]*self.width
            self.history.append((stamp,np.zeros((16,self.width)),np.zeros(self.width,bool),np.zeros(self.width,bool)))
            return
        clean,valid,repaired = self._clean(block,following,moving)
        self.history.append((stamp,clean,valid,repaired))
        for n in (2,4):
            if n>self.width or n in self.reference or not valid[:n].all() or repaired[:n].any():
                continue
            samples=self.saved[n]
            samples.append(clean[:,:n])
            if len(samples)==80:
                data=np.vstack(samples)
                base=np.median(data,axis=0)
                if n==4:
                    centered=data-data.mean(axis=0)
                    energy=np.sum(centered[:,2:]**2,axis=0)
                    if np.any(energy<1e-9):
                        samples.pop(0)
                        continue
                    self.gain=np.sum(centered[:,2:]*centered[:,:2],axis=0)/energy
                self.reference[n]=base
                samples.clear()

    def view(self, stage, limit, seconds):
        n=2 if stage=='tissue' else 4
        if n>self.width:
            return dict(message='Inner and outer detectors required')
        if n not in self.reference:
            count=len(self.saved[n])
            label='New baseline' if self.reseated else 'Baseline'
            paused=bool(self.history and (not self.history[-1][2][:n].all() or self.history[-1][3][:n].any()))
            return dict(message=f'{label} {count//4} / 20 s'+(' · paused' if paused else ''))
        ts,blocks,valid,repaired=map(np.asarray,zip(*self.history))
        good=valid[:,:n].all(axis=1)
        amber=repaired[:,:n].any(axis=1)
        od=(self.reference[n]-blocks[:,:,:n])/np.log(10.)
        od[~good]=0
        if n==4:
            od=od[:,:,:2]-self.gain*od[:,:,2:]
        hb=od @ _UNMIX.T
        hb=np.concatenate([hb,hb.sum(axis=2,keepdims=True)],axis=2)
        if limit and stage!='activation':
            start=max(0,len(ts)-seconds*4)
            power=_power(hb[start:].reshape(-1,3),good[start:].repeat(16),limit,seconds)
            if power is None:
                return dict(message='Waiting for usable optical data')
            return dict(power=power,poor=False,corrected=bool(amber[start:].any() or not good[start:].all()))
        y=hb.mean(axis=1)
        if stage=='activation':
            if len(y)<64:
                return dict(message='Collecting 16 s of history')
            y,good,amber=_activation((y[:,0]-y[:,1])/2,good,amber)
            ts=ts[63:]-6
        return dict(samples=[[float(t),bool(g),*(v.tolist() if g else [None]*len(v))]
                            for t,g,v in zip(ts[-84:],good[-84:],y[-84:])],
                    corrected=[float(t) for t in ts[-84:][(amber & good)[-84:]]])


class PreviewOpticalMonitor:
    """Connection-local display state, independent of the recording pipeline."""
    def __init__(self):
        self.width=None
        self.cursor=None
        self.since=-math.inf

    def read(self, rows, now, motion, stage, limit=None, reset=False, *, seconds=8):
        if stage not in ('tissue','cortical','activation') or limit not in (None,1,3,5,10,32):
            raise ValueError('Unknown optical view')
        if not rows or now-rows[-1][0]>=1:
            return None
        width=len(rows[-1])-1
        if width not in _PAIRS:
            return None
        if reset or width!=self.width or (self.cursor is not None and rows[-1][0]<self.cursor):
            self.width=width
            self.cursor=None
            self.since=rows[-1][0] if reset else -math.inf
            self.sides=[_PreviewSide(len(_PAIRS[width])) for _ in range(2)]
        # A long sleep or hidden preview can span more than the entire
        # buffer. Restart the plot history, preserving the connection baseline.
        if self.cursor is not None and rows[0][0]>self.cursor+42:
            self.cursor=None
            for side in self.sides:
                side.history.clear()
                side.previous=None
                side.carry=[None]*side.width
        data=np.asarray(rows,float)
        t=data[:,0]
        start=np.searchsorted(t,self.cursor,side='right') if self.cursor is not None else np.searchsorted(t,self.since)
        moves=np.asarray(motion)
        while start+32<=len(t):
            # Preserve the time axis across gaps. A block containing a gap
            # has no measured value and cannot enter the baseline or a PSD.
            if self.cursor is not None and t[start]-self.cursor>1.5/64:
                missing=round((t[start]-self.cursor)*64)-1
                for _ in range((missing+15)//16):
                    stamp=self.cursor+8.5/64
                    for side in self.sides:
                        side.add(stamp,None,None,False)
                    self.cursor+=.25
                start=np.searchsorted(t,self.cursor,side='right')
                continue
            if np.any(np.diff(t[start:start+16])>1.5/64):
                if self.cursor is None:
                    self.cursor=t[start]-1/64
                # Leave the missing quarter second empty even for a single lost sample.
                for side in self.sides:
                    side.add(self.cursor+8.5/64,None,None,False)
                self.cursor+=.25
                start=np.searchsorted(t,self.cursor,side='right')
                continue
            stamp=t[start:start+16].mean()
            moving=np.searchsorted(moves,stamp+.325)!=np.searchsorted(moves,stamp-.725)
            complete=np.all(np.diff(t[start+15:start+32])<=1.5/64)
            for i,side in enumerate(self.sides):
                channels=1+i+np.array(_PAIRS[width])
                block=data[start:start+16,channels]
                future=data[start+16:start+32,channels] if complete else np.full_like(block,np.nan)
                side.add(stamp,block,future,moving)
            self.cursor=t[start+15]
            start+=16
        return dict(end=float(t[-1]),sides=[s.view(stage,limit,seconds) for s in self.sides])
