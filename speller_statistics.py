"""Descriptive calibration ERPs and exploratory tests, clustered by cued letter.

Display every accepted calibration flash with equal weight. For comparisons
only, each letter block with both conditions contributes one matched pair.
"""
import numpy as np
from analysis import t_p, t_critical


def calibration_flashes(trials, channel, first=0, second=1):
    """Collect usable calibration epochs per condition, including unpaired letters."""
    groups = {first: [], second: []}
    for trial in trials:
        meta = trial.get('speller', {})
        value = trial.get('channel_trials', {}).get(channel, {})
        condition = trial.get('condition_index')
        if (meta.get('phase') != 'calibration' or condition not in groups
                or not value.get('accepted')):
            continue
        wave = np.asarray(value.get('wave', []), float)
        if wave.ndim != 1 or not wave.size or not np.isfinite(wave).all():
            continue
        groups[condition].append((trial.get('index'), meta.get('group'), wave))
    return groups[first], groups[second]


def flash_summary(flashes):
    """Flash-weighted ERP with a delete-one-letter jackknife standard error."""
    if not flashes:
        return None
    blocks = {}
    waves = []
    for _, letter, wave in flashes:
        waves.append(wave)
        blocks.setdefault(letter, []).append(wave)
    n = len(waves)
    total = np.sum(waves, axis=0)
    known = None not in blocks
    k = len(blocks) if known else None
    se = ci = None
    if known and k >= 2:
        # Recompute the same flash-weighted mean without each whole letter.
        # This retains unequal flash counts without treating flashes as independent.
        omitted = np.asarray([(total - np.sum(block, axis=0)) / (n - len(block))
                              for block in blocks.values()])
        se = np.sqrt((k - 1) / k * ((omitted - omitted.mean(0)) ** 2).sum(0))
        ci = (se * t_critical(k - 1)).tolist()
        se = se.tolist()
    return dict(n=n, letters=k, mean=(total / n).tolist(), se=se, ci95=ci)


def paired_means(groups):
    """Match the two conditions within letter blocks for inferential tests."""
    blocks = {}
    for condition, flashes in enumerate(groups):
        for _, letter, wave in flashes:
            if letter is not None:
                blocks.setdefault(letter, ([], []))[condition].append(wave)
    pairs = [v for v in blocks.values() if v[0] and v[1]]
    return [np.asarray([np.mean(v[c], axis=0) for v in pairs]) for c in (0, 1)]


def paired_waves(trials, channel, first=0, second=1):
    return paired_means(calibration_flashes(trials, channel, first, second))


def block_summary(waves):
    waves = np.asarray(waves)
    n = len(waves)
    if not n:
        return None
    se = waves.std(0, ddof=1)/np.sqrt(n) if n > 1 else np.zeros_like(waves[0])
    return dict(n=n, mean=waves.mean(0).tolist(), se=se.tolist(),
                ci95=(se*t_critical(n-1)).tolist() if n >= 2 else None)


def paired_compare(a, b):
    differences = np.asarray(a, float)-np.asarray(b, float)
    if len(differences) < 3:
        return dict(ready=False, reason='At least 3 calibration letters with both conditions required')
    variance = float(np.var(differences, ddof=1)/len(differences))
    if variance <= 1e-18:
        return dict(ready=False, reason='Insufficient between-letter variance for a t-test')
    t = float(differences.mean()/np.sqrt(variance))
    df = len(differences)-1
    return dict(ready=True, t=t, df=df, p=t_p(t, df))
