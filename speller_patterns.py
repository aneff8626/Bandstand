"""Experimental voltage/spectral pattern decoding with nested whole-letter checks.

No intended spelling text enters training. Failed/missing electrodes stay absent.
"""
import numpy as np
from analysis import CHANNELS, FS, spectrum, band_weights

FAMILIES=('temporal','spectral','combined')
LABELS={'temporal':'Voltage pattern','spectral':'Spectral power','combined':'Voltage + spectral power'}


def examples(trials,events):
    lookup={e['index']:e for e in events if e.get('kind')=='stimulus' and 'speller' in e}
    rows=[]
    for trial in trials:
        event=lookup.get(trial['index'])
        if not event:continue
        meta=event['speller'];times=np.asarray(trial['times']);features={}
        for ch,value in trial.get('channel_trials',{}).items():
            if not value.get('accepted') or value.get('wave') is None:continue
            wave=np.asarray(value['wave']);masks=[(times>=lo)&(times<lo+.05) for lo in np.arange(16)*.05]
            if not all(m.any() for m in masks) or not np.isfinite(wave).all():continue
            temporal=np.array([wave[m].mean() for m in masks])
            f,p=spectrum(wave[(times>=0)&(times<.8),None])
            spectral=np.array([np.log10(max(float((p[:,0]*band_weights(f,band)).sum()),1e-12)) for band in [(4,8),(8,13),(13,30)]])
            features[ch]={'temporal':temporal,'spectral':spectral,'combined':np.r_[temporal,spectral]}
        rows.append(dict(index=trial['index'],features=features,**meta))
    return rows


def attended(row):
    return row['line'] in (row['target']//6,6+row['target']%6)


def fit(rows,family):
    model={}
    for ch in CHANNELS:
        usable=[r for r in rows if ch in r['features']]
        y=np.array([attended(r) for r in usable],bool)
        if y.sum()<8 or (~y).sum()<24:continue
        x=np.array([r['features'][ch][family] for r in usable]);mean=x.mean(0);scale=np.maximum(x.std(0),1e-6)
        z=(x-mean)/scale;a=z[y].mean(0);b=z[~y].mean(0);res=z-np.where(y[:,None],a,b)
        cov=res.T@res/max(len(res)-2,1);cov=.2*cov+.8*np.eye(len(a))*max(float(np.trace(cov)/len(a)),.01)
        w=np.linalg.solve(cov,a-b);norm=max(float(np.sqrt(w@cov@w)),.1)
        model[ch]=(mean,scale,w/norm,float((a+b)@w/(2*norm)))
    return model


def scores(row,model,family):
    return {ch:float(((row['features'][ch][family]-m)/s)@w-b)
            for ch,(m,s,w,b) in model.items() if ch in row['features']}


def decode(rows,model,family):
    from speller import decode as base_decode
    # Reuse the same missing-line/coverage rule and row/column decision.
    converted=[{**r,'features':{ch:v[family] for ch,v in r['features'].items()}} for r in rows]
    return base_decode(converted,model)


def evaluate(train,test,family):
    model=fit(train,family);prediction=decode(test,model,family)
    distributions={ch:[[],[]] for ch in model};all_scores=[[],[]]
    for row in test:
        values=scores(row,model,family);label=int(attended(row))
        for ch,value in values.items():distributions[ch][label].append(value)
        if values:all_scores[label].append(float(np.mean(list(values.values()))))
    a,b=map(np.asarray,all_scores);auc=None
    if len(a) and len(b):
        d=b[:,None]-a[None,:];auc=float(np.mean((d>0)+.5*(d==0)))
    return dict(group=test[0]['group'],expected=test[0]['target'],predicted=prediction.get('index'),auc=auc,
                family=family,distributions=distributions)


def select(rows):
    groups=sorted({r['group'] for r in rows});rankings=[]
    for family in FAMILIES:
        folds=[evaluate([r for r in rows if r['group']!=g],[r for r in rows if r['group']==g],family) for g in groups]
        aucs=[r['auc'] for r in folds if r['auc'] is not None]
        correct=sum(r['predicted']==r['expected'] for r in folds)
        rankings.append((correct,float(np.mean(aucs)) if aucs else -1,-FAMILIES.index(family),family))
    return max(rankings)[-1]


def calibrate(rows):
    from speller import calibration_quality
    groups=sorted({r['group'] for r in rows});predictions=[]
    if len(groups)<4:raise ValueError('Complete four calibration letters before checking pattern evidence.')
    for g in groups:
        train=[r for r in rows if r['group']!=g];test=[r for r in rows if r['group']==g]
        predictions.append(evaluate(train,test,select(train)))
    family=select(rows);model=fit(rows,family)
    if not model:raise ValueError('No usable channels for pattern analysis.')
    evidence={ch:[] for ch in CHANNELS}
    for fold in predictions:
        for ch,values in fold.pop('distributions').items():
            if all(values):evidence[ch].append(dict(group=fold['group'],unattended=float(np.mean(values[0])),attended=float(np.mean(values[1]))))
    return model,dict(family=family,label=LABELS[family],validation=predictions,
                      quality=calibration_quality(predictions),evidence=evidence,
                      note='Outer held-out letters; family selected inside training letters. Scores are not probabilities. Each dot is one held-out letter mean; no intended spelling text is used.')


def request(engine):
    """Fit off the native JSON dispatch thread so BLE packet ingestion continues."""
    import threading
    from collections import Counter
    with engine.lock:
        if not engine.session or engine.session.get('protocol')!='speller':raise ValueError('Start a spelling session first.')
        sid=engine.session['id'];trials=list(engine.trials);events=list(engine.events)
        counts=Counter(t.get('speller',{}).get('group') for t in trials if t.get('speller',{}).get('phase')=='calibration')
        complete=tuple(sorted(g for g,n in counts.items() if g is not None and n==60))
        key=(sid,complete);job=getattr(engine,'speller_pattern_job',{})
        if len(complete)<4:return dict(busy=False,reason='Complete four calibration letters for held-out pattern evidence.')
        if job.get('key')==key or job.get('busy'):
            return dict(busy=job.get('busy',False),report=engine.session.get('speller_pattern_report'),reason=job.get('error'))
        job={'key':key,'busy':True};engine.speller_pattern_job=job
        previous_report=engine.session.get('speller_pattern_report')
    def work():
        try:
            rows=[r for r in examples(trials,events) if r['phase']=='calibration' and r['group'] in complete]
            model,report=calibrate(rows)
            with engine.lock:
                if not engine.session or engine.session['id']!=sid:return
                engine.speller_pattern_model=model;engine.session['speller_pattern_report']=report
                from pathlib import Path
                from private_storage import DATA_ROOT
                from preview_storage import recording_directory
                np.savez_compressed(recording_directory(DATA_ROOT,engine.session,archived=getattr(engine,'readonly_saved',False))/'speller-pattern-model.npz',family=report['family'],
                                    **{ch:np.concatenate([v[0],v[1],v[2],[v[3]]]) for ch,v in model.items()})
                if not getattr(engine,'readonly_saved',False):engine.save_metadata()
        except Exception as error:job['error']=str(error)
        finally:job['busy']=False
    threading.Thread(target=work,daemon=True).start()
    return dict(busy=True,report=previous_report)
