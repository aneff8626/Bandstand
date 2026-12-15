"""Saved calibration diagnostics. Fixed time bins; no live decoder changes.

Every point holds out a whole cued letter. No bin selection or fitting uses that
letter. This is retrospective within-session validation, not external validation.
"""
import threading
import numpy as np
from analysis import CHANNELS
from speller import channel_model, decode

EDGES=np.round(np.arange(-.2,.801,.05),8)


def calibration_trials(trials):
    return [t for t in trials if t.get('speller',{}).get('phase')=='calibration']


def trial_view(trials, ordinal, calibration_only=True):
    rows=calibration_trials(trials) if calibration_only else trials
    if not rows:return dict(total=0,channels={},times=[])
    ordinal=max(0,min(len(rows)-1,int(ordinal)));trial=rows[ordinal]
    return dict(total=len(rows),ordinal=ordinal,index=trial['index'],condition=trial.get('condition_index'),
                label='Attended' if trial.get('condition_index')==1 else 'Unattended',times=trial['times'],
                channels={ch:dict(wave=v.get('wave') if v.get('accepted') else None,accepted=bool(v.get('accepted')))
                          for ch,v in trial.get('channel_trials',{}).items()})


def feature_rows(trials):
    rows=[]
    for trial in calibration_trials(trials):
        meta=trial['speller'];target=meta.get('target')
        if type(target) is not int or not 0<=target<36:continue
        times=np.asarray(trial['times']);masks=[(times>=lo)&(times<hi) for lo,hi in zip(EDGES[:-1],EDGES[1:])]
        if not all(m.any() for m in masks):continue
        features={}
        for ch,v in trial.get('channel_trials',{}).items():
            if not v.get('accepted') or v.get('wave') is None:continue
            wave=np.asarray(v['wave'],float)
            if len(wave)!=len(times) or not np.isfinite(wave).all():continue
            features[ch]=np.array([wave[m].mean() for m in masks])
        rows.append(dict(features=features,group=meta['group'],line=meta['line'],target=target))
    return rows


def attended(row):return row['line'] in (row['target']//6,6+row['target']%6)


def timewise_report(trials):
    rows=feature_rows(trials);groups=sorted({r['group'] for r in rows})
    if len(groups)<4:return dict(available=False,reason='At least four calibration letters with saved epochs are needed for this check.')
    channels={}
    for ch in CHANNELS:
        points=[]
        for bin_index,(lo,hi) in enumerate(zip(EDGES[:-1],EDGES[1:])):
            correct=0;decoded=0;aucs=[]
            for group in groups:
                train=[r for r in rows if r['group']!=group and ch in r['features']]
                test=[r for r in rows if r['group']==group]
                labels=np.array([attended(r) for r in train],bool)
                if labels.sum()<8 or (~labels).sum()<24:continue
                model=channel_model(np.array([r['features'][ch] for r in train]),labels,bin_index,bin_index+1)
                prediction=decode(test,{ch:model});decoded+=prediction.get('index') is not None
                correct+=prediction.get('index')==test[0]['target']
                m,s,w,b=model;values=[[],[]]
                for row in test:
                    if ch in row['features']:values[int(attended(row))].append(float(((row['features'][ch]-m)/s)@w-b))
                if all(values):
                    d=np.array(values[1])[:,None]-np.array(values[0])[None,:]
                    aucs.append(float(np.mean((d>0)+.5*(d==0))))
            points.append(dict(start_ms=round(lo*1000),end_ms=round(hi*1000),time_ms=round((lo+hi)*500),
                               correct=int(correct),total=len(groups),decoded=int(decoded),
                               accuracy=correct/len(groups) if decoded else None,
                               auc=float(np.mean(aucs)) if aucs else None))
        channels[ch]=points
    return dict(available=True,channels=channels,letters=len(groups),window_ms=50,
                note='Fixed 50 ms mean-voltage classifiers, each fitted on all other calibration letters. No time-window selection. Letter accuracy counts abstentions as incorrect; gaps mean no letters could be decoded. AUC is averaged within held-out letters; 0.5 is chance. Calibration flashes overlap and this retrospective curve is not independent confirmation. Selecting its best point would require a new test. Does not modify the live decoder.')


def request(engine,body):
    if engine.session.get('protocol')!='speller' and (body['action']!='review-trial' or engine.session.get('mode')!='erp'):raise ValueError('Select a saved ERP session.')
    if engine.session.get('running'):raise ValueError('Save this recording before reviewing calibration.')
    with engine.lock:
        trials=list(engine.trials)
        if body['action']=='review-trial':
            calibration=engine.session.get('protocol')=='speller'
            result=trial_view(trials,body.get('ordinal',0),calibration)
            if calibration and result['total']:
                from speller import flash_offsets
                result['flash_offsets'],result['flash_conditions']=flash_offsets(getattr(engine,'events',[]) or trials,result['index'],with_conditions=True)
            return result
        job=getattr(engine,'speller_timewise_job',None)
        if job:return dict(busy=job['busy'],report=job.get('report'),reason=job.get('error'))
        job={'busy':True};engine.speller_timewise_job=job
    def work():
        try:job['report']=timewise_report(trials)
        except Exception as e:job['error']=str(e)
        finally:job['busy']=False
    threading.Thread(target=work,daemon=True,name='speller-review').start()
    return dict(busy=True)
