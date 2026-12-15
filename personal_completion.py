"""Saved-session completion from the administered test and captured clip intervals."""
import math

def personal_completion(record):
    kind=record.get('kind');answers=record.get('answers') or []
    expected=len(record.get('questionnaire_items') or answers)
    survey=None;survey_basis='No fixed questionnaire recorded'
    if kind in ('big5','enneagram','extraversion') and expected:
        survey=100*sum(v is not None for v in answers)/expected
        survey_basis=f'{sum(v is not None for v in answers)} / {expected} recorded questionnaire items answered'
    if kind=='matrix' and record.get('matrix_plan') and record.get('matrix_state'):
        state=record['matrix_state'];n=0 if state.get('stage')=='practice' else min(len(record['matrix_plan']),state.get('index',0))
        survey=100*n/len(record['matrix_plan']);survey_basis=f'{n} / {len(record["matrix_plan"])} test items administered (including timed-out items; practice excluded)'
    start,end=record.get('created'),record.get('ended');eeg=None;captured=0
    basis='Recording duration unavailable'
    if isinstance(start,(int,float)) and isinstance(end,(int,float)) and math.isfinite(start) and math.isfinite(end) and end>start:
        fixed=kind in ('reset','meditation','biofeedback','social_probe','eeg_profile')
        duration=sum(float(p[1]) for p in record.get('plan',[])) if fixed else end-start
        if kind=='cognitive':duration=185;fixed=True
        bound=min(end,start+duration) if fixed else end
        intervals=sorted((max(start,float(c['time'])-2),min(bound,float(c['time']))) for c in record.get('clips',[]) if isinstance(c.get('time'),(int,float)) and math.isfinite(c['time']))
        last=start
        for lo,hi in intervals:
            captured+=max(0,hi-max(lo,last));last=max(last,hi)
        if duration>0:eeg=min(100,100*captured/duration)
        basis='Captured EEG time / '+('planned recording duration' if fixed else 'actual questionnaire session duration')+'; artifact rejection does not reduce completion'
    return dict(eeg_percent=eeg,survey_percent=min(100,survey) if survey is not None else None,recorded_seconds=captured,eeg_basis=basis,survey_basis=survey_basis)
