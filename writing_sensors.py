"""Local, causal sensor snapshots for Writing Decoder. No screen or audio inputs."""
from collections import deque
import threading
import time
import numpy as np
from athena import physiology
from athena_optics import OpticalMonitor, _PAIRS

# Feature dimensions are part of the on-disk format. One independent model per
# group lets Muse 2 and poor optical contact fall back without imputing readings.
SIZES = {'motion': 12, 'pulse': 4, 'density': 12, 'tissue': 12,
         'cortical': 12, 'activation': 6}


def valid_groups(values):
    if not isinstance(values, dict):
        return {}
    return {key: v for key, v in values.items() if key in SIZES and
            isinstance(v, list) and len(v) == SIZES[key] and
            all(isinstance(n, (int, float)) and np.isfinite(n) for n in v)}


def trend(x):
    """Level, variability and change over the last eight seconds per channel."""
    return np.concatenate((x.mean(0), x.std(0),
                           x[-len(x)//4:].mean(0)-x[:len(x)//4].mean(0))).tolist()


def features(monitor, now, motion, rows, moves):
    groups = {}
    axes = []
    for key in ('acc', 'gyro'):
        recent = [v for t, v in motion.get(key, ()) if 0 <= now-t < 4]
        if len(recent) < 100:
            break
        x = np.asarray(recent)
        axes.extend(np.r_[x.mean(0), x.std(0)].tolist())
    if len(axes) == 12:
        groups['motion'] = axes
    if not rows or now-rows[-1][0] >= 1 or len(rows[-1])-1 not in _PAIRS:
        return valid_groups(groups)
    t = rows[-1][0]
    motion_recent = bool(moves and now-moves[-1] < 3)
    pulse = physiology(rows, now, motion_recent, estimate_breaths=False)
    if pulse.get('pulse') and not pulse.get('bad'):
        wave = np.asarray(pulse['trace'],float)
        if len(wave) >= 512:
            # Relative pulse strength, independent of optical detector gain.
            dc = np.mean([r[pulse['channel']] for r in rows[-len(wave):]])
            rms = wave[-512:].reshape(8,64).std(1)/max(1,dc)
            groups['pulse'] = [pulse['pulse']/60, 1000*rms.mean(),
                               1000*rms.std(), 1000*(rms[-2:].mean()-rms[:2].mean())]
    width = len(rows[-1])-1
    # Include optical density only for intact, quiet samples; never mix ambient
    # or red readings into the 730/850 nm hemoglobin paths.
    if len(rows)>=512 and (not moves or t-moves[-1]>8):
        raw = np.asarray(rows[-512:],float)
        dt = np.diff(raw[:,0])
        ix = [1+i+side for side in (0,1) for i in _PAIRS[width][:2]]
        x = raw[:,ix]
        if (np.all((dt>0)&(dt<=1.5/64)) and np.all((x>0)&(x<1048575))
                and np.all(np.ptp(x,axis=0)>3) and np.all(abs(np.diff(x,axis=0))<.06*x[:-1])):
            groups['density'] = trend(-1000*np.log10(x/x[:128].mean(0)))
    for stage in ('tissue','cortical','activation'):
        result = monitor.read(rows,now,moves,stage)
        if not result:
            continue
        channels = []
        for side in result['sides']:
            # Activation is labelled six seconds earlier than its availability.
            sample = side.get('samples', [])[-32:]
            if len(sample)<32 or not all(s[1] and all(v is not None for v in s[2:]) for s in sample):
                break
            channels.append(np.array([s[2:4] for s in sample]))
        if len(channels)==2:
            groups[stage] = trend(np.hstack(channels))
    return valid_groups(groups)


class SensorHistory:
    """At most one in-flight computation. Skip busy ticks, never queue BLE work."""
    def __init__(self):
        self.monitor = OpticalMonitor()
        self.history = deque(maxlen=16)
        self.next_tick = 0
        self.busy = False
        self.failed = False

    def tick(self, motion, stream):
        now = time.time()
        if self.busy or now < self.next_tick:
            return
        self.next_tick = now+1
        if not stream and not any(motion.values()):
            return
        self.busy = True
        # Called under the engine lock. Ingest never mutates prior sample rows.
        raw = list(stream.optics) if stream else []
        moves = list(stream.motion_times) if stream else []
        motion = {k:list(v) for k,v in motion.items()}
        def run():
            try:
                values = features(self.monitor,now,motion,raw,moves)
                # Never backdate an estimate to a physiological timestamp.
                available = max(time.time(), raw[-1][0] if raw else now)
                self.history.append((available,values))
                self.failed = False
            except Exception:
                self.failed = True
                self.history.append((time.time(),{}))
            finally:
                self.busy = False
        threading.Thread(target=run,daemon=True,name='Writing sensors').start()

    def before(self, cutoff):
        for t, values in reversed(self.history.copy()):
            if t < cutoff:
                return (t,values) if cutoff-t<2.5 else (0,{})
        return 0,{}
