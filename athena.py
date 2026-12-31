"""Muse S Athena acquisition for the desktop bridge. No optical data are persisted.

Frame layout and scaling references: muse-lsl muselsl/athena.py and constants.py,
OpenMuse OpenMuse/decode.py. The four scalp channels always precede any AUX.
"""
from collections import deque
import math
import struct

import numpy as np


def unpack(payload, bits):
    word = int.from_bytes(bytes(payload), 'little')
    mask = (1 << bits) - 1
    return [(word >> i) & mask for i in range(0, len(payload)*8-bits+1, bits)]


class SampleClock:
    """Anchor per-sensor block counters to host time, retaining packet gaps."""
    MAX_LEAD = .25
    gain = .002
    slew = .0001

    def __init__(self, hz):
        self.hz = hz
        self.seq = self.end = None
        self.missing = 0
        self.resync = False
        self.clock_skips = 0

    def advance(self, seq, count, arrival):
        end = arrival
        period = count/self.hz
        if self.end is not None and arrival - self.end < .75:
            step = (seq-self.seq) % 256
            if not 0 < step <= 127:
                return None
            self.missing += (step-1)*count
            predicted = self.end + step*period
            end = predicted + max(-self.slew, min(self.slew, self.gain*(arrival-predicted)))
            if self.resync or end-arrival > self.MAX_LEAD:
                # A delayed BLE burst or a host clock change can put the
                # next sample beyond the host clock. Never carry that lead
                # forward indefinitely or write overlapping timestamps.
                # Leave a visible gap before resuming on the host clock.
                if arrival < self.end + period + 1/self.hz:
                    self.seq = seq
                    self.missing += count
                    self.clock_skips += 1
                    self.resync = True
                    return None
                end = arrival
            elif arrival-end > .25:
                end = arrival
        self.resync = False
        self.seq, self.end = seq, end
        return end


class MotionClock(SampleClock):
    """IMU blocks can run near 53 Hz nominally 52. Track this small drift
    without copying Bluetooth arrival jitter into individual sample intervals.
    """
    gain = .05
    slew = .002

    def __init__(self):
        super().__init__(52)


class AthenaStream:
    def __init__(self):
        self.eeg = SampleClock(256)
        self.opt = SampleClock(64)
        self.imu = MotionClock()
        self.optics = deque(maxlen=64*42)
        self.last_motion = -math.inf
        self.motion_times = deque(maxlen=4096)
        self.monitor = None
        self.width = 0
        self.total = 0
        self.started = None
        # Session-local counts only. No BLE payloads or device IDs are logged.
        self.frame_counter = None
        self.frame_jumps = self.malformed = self.unknown = 0
        self.last_unknown = None
        self.eeg_gaps = self.eeg_skipped = self.near_status = self.near_parse = 0
        self.last_status = self.last_parse = -math.inf

    def _inspect(self, message, arrival):
        for seq in message.get('counters', ()):
            if self.frame_counter is not None and (seq-self.frame_counter)%256 != 1:
                self.frame_jumps += 1
            self.frame_counter = seq
        bad = message.get('invalid',0) + message.get('incomplete',0)
        tags = message.get('unknown',())
        if tags or bad:
            self.last_parse = arrival
            self.malformed += bad
            self.unknown += len(tags)
            if tags:
                self.last_unknown = hex(tags[-1])
        if any(b and b[0] in (0x88,0x98) for b in message['blocks']):
            self.last_status = arrival

    def feed(self, engine, message):
        arrival = float(message['received'])
        if not math.isfinite(arrival):
            return
        self._inspect(message, arrival)
        blocks = message['blocks']
        # Packets often carry several consecutive blocks of the same sensor.
        sizes = {17:4, 18:2, 52:3, 53:2, 54:1}
        remaining = sum(sizes.get(b[0],0) for b in blocks if b and b[0] in (17,18))
        optical = sum(sizes.get(b[0],0) for b in blocks if b and b[0] in (52,53,54))
        motion = 3*sum(len(b)==38 and b[0]==0x47 for b in blocks)
        samples, times = [], []
        for block in blocks:
            if len(block) < 3:
                continue
            tag, seq, *payload = block
            if tag in (0x11,0x12) and len(payload)==28:
                n = sizes[tag]
                remaining -= n
                prior = self.eeg.missing
                end = self.eeg.advance(seq,n,arrival-remaining/256)
                if self.eeg.missing > prior:
                    self.eeg_gaps += 1
                    self.near_status += int(0 <= arrival-self.last_status < .050)
                    self.near_parse += int(0 <= arrival-self.last_parse < .050)
                if end is None:
                    self.eeg_skipped += 1
                    engine.assembler.missing = self.eeg.missing
                    continue
                raw = unpack(payload,14)
                stride = 16//n
                for k in range(n):
                    samples.append([(v-8192)*(1450/16383) for v in raw[k*stride:k*stride+4]])
                    times.append(end-(n-1-k)/256)
                self.total += n
                if self.started is None:
                    self.started = times[0]
                engine.assembler.missing = self.eeg.missing
            elif tag in (0x34,0x35,0x36) and len(payload)==(30 if tag==0x34 else 40):
                n = sizes[tag]
                optical -= n
                width = {0x34:4, 0x35:8, 0x36:16}[tag]
                if self.width != width or (self.opt.end is not None and arrival-self.opt.end > 1):
                    self.optics.clear()
                    # A gap on the same connection should pause baseline
                    # collection. A new connection has a new AthenaStream.
                    if self.width != width:
                        self.monitor = None
                    self.motion_times.clear()
                    self.last_motion = -math.inf
                    self.opt = SampleClock(64)
                    self.width = width
                end = self.opt.advance(seq,n,arrival-optical/64)
                if end is None:
                    continue
                raw = unpack(payload,20)
                for k in range(n):
                    self.optics.append([end-(n-1-k)/64,*raw[k*width:(k+1)*width]])
            elif tag==0x47 and len(payload)==36:
                motion -= 3
                end = self.imu.advance(seq,3,arrival-motion/52)
                if end is None:
                    continue
                raw = struct.unpack('<18h',bytes(payload))
                for name, axis, scale in [('acc',0,.0000610352),('gyro',3,-.0074768)]:
                    rows = [[v*scale for v in raw[i:i+3]] for i in range(axis,18,6)]
                    if name=="gyro":
                        for i,row in enumerate(rows):
                            if any(abs(v)>10 for v in row):
                                self.last_motion = end-(2-i)/52
                                self.motion_times.append(self.last_motion)
                    engine.ingest_motion(dict(sensor=name,received=arrival,sample_end=end,values=rows))
            elif tag in (0x88,0x98) and len(payload)==2:
                engine.ingest_battery({'percent':int.from_bytes(bytes(payload),'little')/512})
        if samples:
            engine.ingest(np.asarray(times),np.asarray(samples))

    def summary(self, now):
        return dict(channels=self.width, eeg_samples=self.total, clock_skips=self.eeg.clock_skips,
                    diagnostics=dict(frame_jumps=self.frame_jumps, malformed=self.malformed,
                                     unknown=self.unknown, last_unknown=self.last_unknown,
                                     gaps=self.eeg_gaps, skipped=self.eeg_skipped,
                                     near_status=self.near_status, near_parse=self.near_parse),
                    optical_samples=len(self.optics), optical_missing=self.opt.missing,
                    recent_motion=[t for t in self.motion_times if now-t<=31],
                    optical_motion=self.last_motion if math.isfinite(self.last_motion) else None,
                    optical_live=bool(self.optics and now-self.optics[-1][0]<1))

    def view(self, now, after=None):
        """Send every acquired sample once, preserving gaps and the native 64 Hz."""
        if not self.optics or now-self.optics[-1][0]>=1:
            return []
        cutoff = self.optics[-1][0]-20.5
        if after is not None:
            cutoff = max(cutoff, float(after))
        rows = []
        for row in reversed(self.optics):
            if row[0] <= cutoff:
                break
            rows.append(row)
        return rows[::-1]


class SyntheticOptics:
    """Display-only 64 Hz light counts. Never attached to the acquisition stream."""
    def __init__(self):
        self.optics = deque(maxlen=64*42)
        self.motion_times = ()
        self.monitor = None
        self.tick = None

    def advance(self, now):
        end = math.floor(now*64)
        # Prefill a baseline and enough history for the delayed activation view.
        if self.tick is None or end-self.tick > self.optics.maxlen or end < self.tick:
            self.optics.clear()
            self.monitor = None
            self.tick = end-self.optics.maxlen
            self.origin = self.tick
        if end == self.tick:
            return
        ticks = np.arange(self.tick+1, end+1)
        t = (ticks-self.origin)[:,None]*(2*np.pi/64)
        side = np.array([0., 1.])
        pulse = np.sin(1.2*t + .12*np.sin(.24*t) + .1*side)
        scalp = .003*pulse + .002*np.sin(.24*t) + .004*np.sin(.1*t+.35*side)
        slow = np.sin(.065*t + 1.7*side) + .35*np.sin(.13*t-.8*side)
        hbo, hbr = 4*slow, -1.6*slow + .4*np.sin(.04*t+side)
        # Athena's 16-value layout: L/R inner then L/R outer for each light.
        ambient = 410 + 15*side + 2*np.sin(2.3*t)
        counts = [117000*(1-scalp), 88000*(1-.8*scalp), ambient, ambient+35]
        for base, a, b in [(180000,390,1102.2),(240000,1058,691.32)]:
            deep = 1e-6*(a*hbo+b*hbr)
            counts.extend([base*10**(-scalp), .56*base*10**(-.74*scalp-deep)])
        self.optics.extend(np.column_stack([ticks/64, *counts]).tolist())
        self.tick = end

    view = AthenaStream.view


def _peak(x, low, high, radius, threshold):
    """Strongest periodic component per column, with a concentration check."""
    n = len(x)
    nfft = 1 << (n*4-1).bit_length()
    spectrum = np.abs(np.fft.rfft((x-x.mean(0))*np.hanning(n)[:,None], nfft, axis=0))**2
    freq = np.fft.rfftfreq(nfft, 1/64)
    band = (freq >= low) & (freq <= high)
    peaks = freq[band][spectrum[band].argmax(0)]
    near = np.abs(freq[:,None]-peaks) <= radius
    total = spectrum[(freq >= low*.72) & (freq <= high*1.7)].sum(0)
    score = (near*spectrum).sum(0)/np.maximum(total, 1e-16)
    return peaks, np.where(score >= threshold, score, 0)


def _pulse_band(x):
    # Reflect endpoints before FFT filtering. Used for display and modulation
    # of pulse amplitude only, never for acquisition or timing of events.
    padded = np.pad(x,64,mode='reflect')
    freq = np.fft.rfftfreq(len(padded),1/64)
    gain = np.clip((freq-.45)/.25,0,1)*np.clip((4.5-freq)/1.25,0,1)
    return np.fft.irfft(np.fft.rfft(padded)*gain,len(padded))[64:-64]


def physiology(rows, now, moving=False, *, preferred=None, include_trace=True, estimate_breaths=True):
    """Experimental pulse and breath-rate estimates from optical intensity.

    No wavelength assumptions. A pulse-amplitude envelope can also be driven
    by motion, so abstain on movement, weak pulsatility or unstable peaks.
    """
    result = dict(pulse=None, breaths=None, trace=[], channel=None, status='Waiting for optical samples')
    if not rows or now-rows[-1][0] >= 1:
        return result
    if moving:
        result['bad']=True
        result['moving']=True
        result['status']='Motion detected · hold still'
        return result
    data = np.asarray(rows,dtype=float)
    t = data[:,0]
    dt = np.diff(t)
    gaps = np.flatnonzero((dt <= 0) | (dt > .13))
    start = gaps[-1]+1 if len(gaps) else 0
    t, data = t[start:], data[start:,1:]
    if len(t)<720 or t[-1]-t[0]<11.96:
        result['status']='Collecting 12 s of continuous PPG…'
        return result
    length = next(n for n in (40,30,20,12) if t[-1]-t[0]>=n-.04 and len(t)>=60*n)
    grid = t[-1]+np.arange(1-length*64,1)/64
    x = np.column_stack([np.interp(grid,t,ch) for ch in data.T])
    p = x[-768:]
    valid = (p.min(0)>0) & (p.max(0)<1048575) & (np.ptp(p,axis=0)>3)
    valid &= np.ptp(p,axis=0) < .25*np.median(p,axis=0)
    result['bad']=True
    result['status']='No consistent pulse · check fit and hold still'
    # Optics16 wire slots 5–8 are ambient readings, never pulse sources.
    if len(valid)==16:
        valid[4:8] = False
    if not valid.any():
        return result
    channels = np.flatnonzero(valid)
    p = p[:,valid]
    heart, quality = _peak(p,.7,3,.14,.48)
    for half in np.split(p,2):
        f, score = _peak(half,.7,3,.23,.36)
        quality[(np.abs(f-heart)>.15) | (score==0)] = 0
    if not quality.any():
        return result
    i = int(quality.argmax())
    # Avoid switching the live waveform between similarly strong pulse sources.
    if isinstance(preferred, int):
        keep = np.flatnonzero(channels + 1 == preferred)
        if len(keep) and quality[keep[0]] >= .85 * quality[i]:
            i = int(keep[0])
    ch = channels[i]
    wave = _pulse_band(p[:,i])
    if np.max(np.abs(wave)) > 7*np.std(wave) or np.std(wave)<.8:
        return result
    # A marginal peak or disagreement across usable detectors is displayed
    # with a quality warning, never counted as independent confirmation.
    weak = bool(quality[i]<.62 or np.any((quality>.85*quality[i]) & (abs(heart-heart[i])>.14)))
    result.update(bad=weak,pulse=round(float(heart[i])*60),channel=int(ch+1),
                  trace=np.round(-wave[-640:],3).tolist() if include_trace else [],status='')
    if not estimate_breaths:return result
    if length<20:
        result['status']='Collecting 20 s of pulse data…'
        return result
    result['status']='No consistent breathing rhythm'
    # At most one wavelength per detector. Optics16 and Optics8 are
    # wavelength-major with four detectors. Optics4 has only the inner pair.
    sites=2 if x.shape[1]==4 else 4
    votes={}
    for j in np.argsort(-quality):
        site = channels[j]%sites
        if not quality[j] or abs(heart[j]-heart[i])>.12 or site in votes:
            continue
        levels=x[:,channels[j]]
        if levels.min()<=0 or levels.max()>=1048575 or np.ptp(levels)>.25*np.median(levels):
            continue
        candidate=_respiration(levels,float(heart[j]))
        if candidate:votes[site]=candidate
    if not votes:return result
    rates=np.array([v['breaths'] for v in votes.values()])
    center=np.median(rates)
    agree=[v for v in votes.values() if abs(v['breaths']-center)<=1.5]
    if len(agree)<=len(votes)/2:return result
    if x.shape[1] in (4,8,16) and len(agree)<2 and (center<9 or agree[0]['breath_weak']):
        return result
    result.update(min(agree,key=lambda v:abs(v['breaths']-center)))
    result['breaths']=round(float(center))
    result['breath_weak']=bool(weak or len(agree)<2 and x.shape[1] in (4,8,16)
                               or all(v['breath_weak'] for v in agree))
    if not include_trace:result.pop('breath_wave',None)
    return result


def _respiration(levels, heart):
    """Estimate rate from pulse modulation. Require support across signals
    or an exceptionally narrow and repeatable peak. Motion and contact gate
    the upstream pulse. No waveform is reconstructed from the chosen rate.
    """
    wave = _pulse_band(levels)
    period = 64/heart
    envelope = np.sqrt(np.convolve(wave**2,np.ones(80)/80,'same'))
    signals = []
    ratio = envelope[128:-128].std()/max(envelope[128:-128].mean(),1e-12)
    if .025 < ratio < .45:
        signals.append(('Pulse amplitude',envelope))
    dc = np.convolve(levels,np.ones(round(period))/round(period),'same')
    if np.std(dc[128:-128])>.025*wave.std():
        signals.append(('Pulse baseline',dc))
    # Local maxima, with a refractory period to reject secondary pulse peaks.
    peaks = np.flatnonzero((wave[1:-1]>wave[:-2])&(wave[1:-1]>=wave[2:])&
                           (wave[1:-1]>.15*wave.std()))+1
    keep=[]
    for k in peaks:
        if keep and k-keep[-1]<.58*period:
            if wave[k]>wave[keep[-1]]:keep[-1]=k
        else:
            keep.append(k)
    if len(keep)>10:
        picks=np.array(keep)
        delta=.5*(wave[picks-1]-wave[picks+1])/(wave[picks-1]-2*wave[picks]+wave[picks+1])
        peaks=picks+delta
        ibi=np.diff(peaks)
        valid=(ibi>.65*period)&(ibi<1.45*period)
        if valid.mean()>.85 and len(ibi)>.85*len(wave)/period and ibi[valid].std()>.6:
            signals.append(('Beat spacing',np.interp(np.arange(len(wave)),
                            ((peaks[1:]+peaks[:-1])/2)[valid],ibi[valid])))
    if not signals:return {}
    # Compare relative spectral support, not just each feature's highest
    # frequency. Detrend and winsorize to limit the influence of isolated jumps.
    x=np.stack([v[128:-128:8] for _,v in signals],axis=1)
    u=np.linspace(-1,1,len(x))
    x=x-x.mean(0)-np.outer(u,u@x/(u@u))
    scale=np.median(abs(x-np.median(x,axis=0)),axis=0)
    x=np.clip(x,-6*scale,6*scale)
    freq=np.fft.rfftfreq(1024,1/8)
    rr=(freq>=.09375)&(freq<=min(.5,.45*heart))
    def spectrum(z):
        p=abs(np.fft.rfft((z-z.mean(0))*np.hanning(len(z))[:,None],1024,axis=0))**2
        total=p[(freq>=.065)&(freq<.67)].sum(0)
        return p/np.maximum(total,1e-12)
    p=spectrum(x)
    # Normalizing tiny sidebands of the pulse can turn baseline noise into
    # apparently strong evidence. Check its size before allowing that vote.
    for j,(name,_) in enumerate(signals):
        if name=='Pulse baseline':
            win=np.hanning(len(x))
            raw_power=abs(np.fft.rfft(x[:,j]*win,1024)[rr])**2
            if np.sqrt(2*raw_power.sum()/1024/(win@win))<.03*wave.std():
                p[:,j]=0
    # Allow agreement within about two breaths/minute, including slow drift.
    smoothed=np.stack([np.convolve(s,np.hanning(11),'same') for s in p.T],axis=1)
    score=smoothed.sum(1)+smoothed.max(1)*.2
    k=np.argmax(score*rr)
    f=freq[k]
    width=max(.04,1.25/(len(x)/8))
    q=p[abs(freq-f)<=width].sum(0)
    halves=[spectrum(z) for z in np.array_split(x,2)]
    consistency=np.minimum(*[s[abs(freq-f)<=max(.067,width*1.5)].sum(0) for s in halves])
    good=(q>=.29)&(consistency>=.23)
    if f<.14:
        # Slow peaks need agreement between distinct modulation types.
        peaks_hz=freq[(p*rr[:,None]).argmax(0)]
        good &= abs(peaks_hz-f)<.035
    best=int(np.argmax(q+.25*consistency))
    votes=int(good.sum())
    if votes>=2:
        if q.max()<.39:return {}
    else:
        # Slow baseline drift and vasomotor rhythms can masquerade as
        # breathing. A lone slow pulse modulation cannot establish a rate.
        if f<.14 or q[best]<.76 or consistency[best]<.61:return {}
    name,signal=signals[best]
    low=len(levels)<40*64 or votes<2 or q[best]<.55
    return dict(breaths=round(float(f)*60),breath_weak=bool(low),breath_source=name,
                breath_wave=x[-160:,best].round(6).tolist(),status='')


def optical_spectrum(rows, now, limit=3, *, seconds=8):
    """One-sided PSD of log-intensity change. No interpolation across gaps."""
    limit = int(limit)
    if limit not in (1, 3, 5, 10, 32):
        raise ValueError('Invalid optical frequency range')
    if not rows or now-rows[-1][0] >= 1:
        return None
    from athena_optics import optical_segment_size
    data = np.asarray(rows[-64*seconds:], dtype=float)
    data = data[data[:,0] > data[-1,0]-seconds]
    # Window offsets are relative to each continuous run.
    gaps = np.flatnonzero((np.diff(data[:,0]) <= 0) | (np.diff(data[:,0]) > 1.5/64))+1
    runs = np.split(data[:,1:],gaps)
    n = optical_segment_size(max(map(len,runs)),seconds)
    if not n:
        return None
    segments = np.stack([r[end-n:end] for r in runs for end in range(len(r),n-1,-n//2)])
    usable = np.isfinite(segments).all(1) & (segments.min(1)>0) & (segments.max(1)<1048575) & (np.ptp(segments,axis=1)>3)
    # The constant log10(reference intensity) drops out on demeaning.
    x = -np.log10(np.where(usable[:,None,:],segments,1.))
    x -= x.mean(1,keepdims=True)
    window = np.hanning(n)
    power = abs(np.fft.rfft(x*window[None,:,None],axis=1))**2 / (64*np.dot(window,window))
    power[:,1:-1] *= 2
    count = usable.sum(0)
    avg = power.sum(0)/np.maximum(count,1)
    return dict(hz=64/n,segments=len(segments),gap=bool(len(gaps)),
                count=count.tolist(),end=float(data[-1,0]),
                power=[col.tolist() if c else None for col,c in zip(avg[:limit*n//64+1].T,count)])
