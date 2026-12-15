"""Within-recording randomization of P300 flash schedules. No decoder fitting."""
from functools import lru_cache
import numpy as np
from speller_statistics import calibration_flashes

DRAWS = 99_999


def schedule_strata(rows):
    """Condition on row vs column positions. Each 12-flash cycle has one hit of each type."""
    slots = {}
    targets = {}
    for i, row in enumerate(rows):
        meta = row['speller']
        line, target, group = (meta.get(k) for k in ('line', 'target', 'group'))
        if (row.get('index') != i or group != i // 60 or not isinstance(line, int)
                or not 0 <= line < 12 or not isinstance(target, int) or not 0 <= target < 36
                or targets.setdefault(group, target) != target
                or row.get('condition_index') != int(line in (target // 6, 6 + target % 6))):
            return None
        cycle = slots.setdefault((i // 12, line // 6), {})
        if line in cycle:
            return None
        cycle[line] = i
    # Missing positions in a final, incomplete cycle are unobserved slots.
    return tuple(tuple(c.values()) for c in slots.values())


@lru_cache(maxsize=4)
def assignments(strata, n_hit, draws):
    """Draw exactly n_hit usable target slots, without rejection sampling.

    Each stratum has six equally likely target slots. If k survived QC,
    its hit probability is k/6. Condition the joint draw on the observed
    total, using the distribution of counts in the remaining strata.
    Cache only integer positions, never voltages or participant identifiers.
    """
    fixed = [s for s in strata if len(s) == 6]
    partial = [s for s in strata if 0 < len(s) < 6]
    need = n_hit - len(fixed)
    if not 0 <= need <= len(partial):
        raise ValueError('Flash counts do not match the recorded schedule.')
    suffix = np.zeros((len(partial)+1,need+2))
    suffix[-1,0] = 1
    for i in reversed(range(len(partial))):
        p = len(partial[i])/6
        suffix[i,1:] = p*suffix[i+1,:-1]
        suffix[i] += (1-p)*suffix[i+1]
    rng = np.random.default_rng(63915)
    result = np.empty((draws,n_hit),dtype=np.uint16)
    for i,s in enumerate(fixed):
        result[:,i] = rng.choice(s,draws)
    left = np.full(draws,need,dtype=int)
    for i,s in enumerate(partial):
        if not left.any():
            break
        prob = np.divide(len(s)/6*suffix[i+1,:-1],suffix[i,1:],
                         out=np.zeros(need+1),where=suffix[i,1:]>0)
        use = (left>0) & (rng.random(draws)<prob[left-1])
        result[use,n_hit-left[use]] = rng.choice(s,int(use.sum()))
        left[use] -= 1
    if left.any():
        raise ValueError('Could not match the recorded flash count.')
    result.flags.writeable = False
    return result


def schedule_p(y, is_target, strata, draws=DRAWS):
    """Columns hold outcomes. Rows are usable flashes in recorded order."""
    n_hit = int(is_target.sum())
    n_other = len(y)-n_hit
    total = y.sum(0)
    observed = np.abs(y[is_target].mean(0)-y[~is_target].mean(0))
    exceed = np.zeros(y.shape[1],dtype=int)
    indices = assignments(strata,n_hit,draws)
    # Bound peak memory even for long calibrations. Use the same schedules
    # at every latency and when the user moves the selected window.
    for start in range(0,draws,1024):
        idx = indices[start:start+1024]
        if y.shape[1]==1:
            sums = y[:,0][idx].sum(1)[:,None]
        else:
            sums = np.zeros((len(idx),y.shape[1]))
            for column in idx.T:
                sums += y[column]
        simulated = sums/n_hit-(total-sums)/n_other
        exceed += (np.abs(simulated)>=observed-1e-10).sum(0)
    return (exceed+1)/(draws+1)


def schedule_statistics(rows, session, paired, first, second, scan, adjust):
    axis = np.asarray(rows[0]['times'])
    lo, hi = paired['interval']
    window = (axis>=lo)&(axis<=hi)
    slots = schedule_strata(rows)
    channels = {}
    family = []
    for ch in session['channels']:
        groups = calibration_flashes(rows,ch,first,second)
        vals = [[float(w[window].mean()) for _,_,w in group] for group in groups]
        counts = list(map(len,vals))
        entry = dict(n=counts, values=vals, paired=paired['channels'][ch])
        channels[ch] = entry
        if slots is None or not min(counts):
            reason = ('Missing or inconsistent flash schedule' if slots is None
                      else 'Both flash types need usable EEG')
            entry['stats'] = dict(ready=False,reason=reason)
            if scan:
                entry.update(tested=0,none=[],bh=[])
                family.extend([1.]*len(axis))
            continue
        # The target slots are condition 1 regardless of display order.
        attended,other = (groups[0],groups[1]) if first==1 else (groups[1],groups[0])
        flashes = sorted(attended+other,key=lambda row:row[0])
        positions = {row[0]:i for i,row in enumerate(flashes)}
        strata = tuple(tuple(positions[i] for i in slot if i in positions) for slot in slots)
        partial = [len(slot) for slot in strata if 0 < len(slot) < 6]
        if (not any(len(slot)==6 for slot in strata) and
                len(attended)==len(partial) and all(k==1 for k in partial)):
            entry['stats'] = dict(ready=False,reason='Only one usable assignment of attended flashes')
            if scan:
                entry.update(tested=0,none=[],bh=[])
                family.extend([1.]*len(axis))
            continue
        # Index draws chronologically so a reordering of the display cannot
        # change the null sample.
        y = np.asarray([row[2] for row in flashes])
        target = np.array([row[0] for row in attended])
        is_target = np.isin([row[0] for row in flashes],target)
        selected = y[:,window].mean(1)
        values = np.column_stack((selected,y)) if scan else selected[:,None]
        probs = schedule_p(values,is_target,strata)
        entry['stats'] = dict(ready=True,p=float(probs[0]),difference=float(
            selected[is_target].mean()-selected[~is_target].mean()))
        if scan:
            family.extend(probs[1:])
            entry.update(tested=len(axis),none=np.flatnonzero(probs[1:]<.05).tolist())
    if scan:
        q = np.array(adjust(family,'bh')).reshape(len(channels),len(axis))
        for row,adjusted in zip(channels.values(),q):
            row['bh'] = np.flatnonzero(adjusted<.05).tolist()
    return {**paired,'channels':channels,'schedule':True,'draws':DRAWS,
            'method':'Two-sided flash-schedule randomization within this recording'}
